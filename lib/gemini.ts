// Server-only Gemini client for the ROUO shopping assistant.
// The API key never reaches the browser: route handlers call this module and
// return only plain text + product ids. Everything degrades gracefully when the
// key is missing, rejected, rate limited or the project has no usable quota.

export const defaultChatModel = () => (process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash").trim();
export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY?.trim());

export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

export type GeminiErrorCode = "missing_key" | "auth" | "rate_limited" | "billing" | "bad_request" | "api_error" | "timeout";

export type GeminiResult =
  | { text: string; finishReason?: string; truncated?: boolean }
  | { error: string; code: GeminiErrorCode; status: number };

const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";

export async function generateContent(input: {
  system: string;
  parts: GeminiPart[];
  json?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  /**
   * Cap on the model's private reasoning tokens. Omit to leave the model's
   * default (used by chat, where thinking improves outfit matching). Pass 0 for
   * short structured tasks such as the sale-banner copy, so the whole output
   * budget goes to the answer and replies stay fast.
   */
  thinkingBudget?: number;
}): Promise<GeminiResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      error: "The ROUO assistant is not connected to Gemini yet. Add GEMINI_API_KEY to the server environment to enable full AI answers and outfit matching.",
      code: "missing_key",
      status: 503,
    };
  }

  const model = defaultChatModel();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs ?? 30_000);
  type GeminiPayload = {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
    error?: { message?: string; status?: string };
  };

  try {
    // `thinkingBudget` is not accepted by every model family; if the API
    // rejects the field with a 400, the same request is retried once without it.
    const budgets: (number | undefined)[] = input.thinkingBudget === undefined ? [undefined] : [input.thinkingBudget, undefined];
    let res: Response | null = null;
    let data: GeminiPayload | null = null;
    for (let index = 0; index < budgets.length; index += 1) {
      const budget = budgets[index];
      res = await fetch(`${API_ROOT}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        cache: "no-store",
        signal: controller.signal,
        body: JSON.stringify({
          system_instruction: { parts: [{ text: input.system }] },
          contents: [{ role: "user", parts: input.parts }],
          generationConfig: {
            temperature: input.temperature ?? 0.55,
            maxOutputTokens: input.maxOutputTokens ?? 900,
            ...(input.json ? { responseMimeType: "application/json" } : {}),
            ...(budget !== undefined ? { thinkingConfig: { thinkingBudget: budget } } : {}),
          },
        }),
      });
      data = (await res.json().catch(() => null)) as GeminiPayload | null;
      if (res.ok || res.status !== 400 || budget === undefined) break;
      console.error("Gemini rejected thinkingConfig; retrying without it", res.status);
    }
    if (!res) {
      return { error: "Gemini did not answer just now. Please try again in a moment.", code: "api_error", status: 502 };
    }

    if (!res.ok) {
      const message = data?.error?.message || "";
      console.error("Gemini chat failed", res.status, message.slice(0, 300));
      if (res.status === 429) {
        return { error: "Gemini's rate limit was reached. Please try again in a minute.", code: "rate_limited", status: 429 };
      }
      if (/billing|free tier|paid tier|quota project/i.test(message)) {
        return {
          error: "Gemini is not available for this project until billing is enabled on the key's Google Cloud project, or a key from a project with an active quota is used.",
          code: "billing",
          status: 402,
        };
      }
      if (res.status === 401 || res.status === 403 || /api key|credential|permission|not valid|disabled/i.test(message)) {
        return { error: "Gemini rejected the server's API key. Check GEMINI_API_KEY and that the Generative Language API is enabled.", code: "auth", status: 502 };
      }
      if (res.status === 400) {
        return { error: "Gemini could not read that request. Try a smaller photo or a shorter question.", code: "bad_request", status: 400 };
      }
      if (res.status === 404) {
        return { error: `The model ${model} is not available to this API key. Set GEMINI_CHAT_MODEL to a model your project can use.`, code: "api_error", status: 502 };
      }
      return { error: "Gemini did not answer just now. Please try again in a moment.", code: "api_error", status: 502 };
    }

    // Thinking models may return `thought` parts beside the answer; only the
    // answer parts are joined so callers receive just the visible reply.
    const text = (data?.candidates?.[0]?.content?.parts || [])
      .filter(part => !part.thought)
      .map(part => part.text || "")
      .join("")
      .trim();
    const finishReason = data?.candidates?.[0]?.finishReason || "";
    if (!text) {
      const blocked = data?.promptFeedback?.blockReason || finishReason;
      return {
        error: blocked ? "The assistant could not answer that request. Try rephrasing your question." : "Gemini returned an empty answer. Please try again.",
        code: "api_error",
        status: 502,
      };
    }
    // MAX_TOKENS means the reply stopped mid-sentence (often mid-JSON), which
    // callers such as the banner generator use to retry with a tighter prompt.
    return { text, finishReason, truncated: finishReason === "MAX_TOKENS" };
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    return {
      error: timedOut ? "The assistant took too long to answer. Please try again." : "Could not reach Gemini from the server. Check the connection and try again.",
      code: timedOut ? "timeout" : "api_error",
      status: timedOut ? 504 : 502,
    };
  } finally {
    clearTimeout(timer);
  }
}
