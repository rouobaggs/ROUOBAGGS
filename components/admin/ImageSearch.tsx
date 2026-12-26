"use client";

import { useMemo, useState } from "react";
import {
  Badge,
  Card,
  Empty,
  Field,
  Icon,
  Loading,
  Notice,
  SearchBox,
  Stat,
  Toggle,
  api,
  dateTime,
  errorText,
  timeAgo,
  useApi,
} from "@/components/admin/ui";

type SearchLog = {
  id: string;
  at: string;
  ok: boolean;
  matches: number;
  topScore: number;
  durationMs: number;
  code?: string;
};

type Payload = {
  configured: boolean;
  index: { configured: boolean; model: string; dimensions: number; total: number; indexed: number; pending: number; updatedAt: string };
  model: string;
  dimensions: number;
  settings: { enabled: boolean; threshold: number; maxUploadMb: number; dailyLimit: number };
  logs: SearchLog[];
  analytics: {
    today: number;
    week: number;
    all: number;
    successRate: number | null;
    averageDuration: number;
    noResults: number;
    failures: number;
    failureCodes: Record<string, number>;
    daily: { date: string; label: string; searches: number; matches: number; failures: number }[];
  };
};

type Report = {
  configured: boolean;
  total: number;
  indexed: number;
  pending: number;
  embedded: number;
  skipped: number;
  failed: { id: number; name: string; error: string }[];
  fatal: string | null;
};

const FAILURE_TEXT: Record<string, string> = {
  billing: "Legacy Gemini billing failure from before the local engine was installed.",
  auth: "Legacy Gemini key failure from before the local engine was installed.",
  missing_key: "Legacy Gemini key failure from before the local engine was installed.",
  index_unavailable: "The product index could not be built (a product photo was unreachable or could not be decoded).",
  limit: "The daily search limit was reached.",
  disabled: "A customer tried while the feature was paused.",
  too_large: "The uploaded photo exceeded the size limit.",
  invalid_upload: "The upload body could not be parsed.",
  no_file: "The request had no image field.",
  empty_file: "An empty file was uploaded.",
  format: "A file that was not JPG, PNG or WebP was uploaded.",
  bad_image: "A product photo could not be fetched or decoded while indexing.",
  timeout: "The request timed out.",
  network: "The request failed at the network level.",
  unknown: "An unclassified failure. Open the log time to reproduce it.",
};

export default function ImageSearch() {
  const { data, error, loading, reload } = useApi<Payload>("/api/admin/search");
  const [tab, setTab] = useState<"history" | "settings">("history");
  const [query, setQuery] = useState("");
  const [onlyFailures, setOnlyFailures] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [threshold, setThreshold] = useState<string | null>(null);
  const [maxUploadMb, setMaxUploadMb] = useState<string | null>(null);
  const [dailyLimit, setDailyLimit] = useState<string | null>(null);

  const config = data?.settings;
  const analytics = data?.analytics;
  const index = data?.index;

  const form = {
    enabled: enabled ?? config?.enabled ?? true,
    threshold: threshold ?? String(config?.threshold ?? 0.5),
    maxUploadMb: maxUploadMb ?? String(config?.maxUploadMb ?? 8),
    dailyLimit: dailyLimit ?? String(config?.dailyLimit ?? 500),
  };

  const logs = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (data?.logs || []).filter(log => {
      if (onlyFailures && log.ok) return false;
      if (!term) return true;
      return `${log.code || ""} ${log.ok ? "match" : "failed"} ${log.matches} ${log.topScore}`.toLowerCase().includes(term);
    });
  }, [data, query, onlyFailures]);

  const maxDaily = Math.max(...(analytics?.daily || []).map(day => day.searches), 1);

  async function rebuild(force: boolean) {
    if (!window.confirm(force ? "Re-index every product photo? Nothing leaves this server and no API credits are used." : "Index product photos that are new or changed?")) return;
    setBusy(true);
    setNotice("");
    setReport(null);
    try {
      const result = await api<{ report: Report }>("/api/admin/search", { method: "POST", json: { force, max: 24 } });
      setReport(result.report);
      setNotice(
        result.report.embedded
          ? `${result.report.embedded} photo${result.report.embedded === 1 ? "" : "s"} indexed. ${result.report.indexed} of ${result.report.total} products are searchable.`
          : result.report.failed.length
            ? `Nothing new could be indexed. ${result.report.failed[0].name}: ${result.report.failed[0].error}`
            : "Nothing to do. Every current product photo is already indexed.",
      );
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveConfig() {
    setBusy(true);
    try {
      await api("/api/admin/search", {
        method: "PATCH",
        json: {
          enabled: form.enabled,
          threshold: Number(form.threshold),
          maxUploadMb: Number(form.maxUploadMb),
          dailyLimit: Number(form.dailyLimit),
        },
      });
      setEnabled(null);
      setThreshold(null);
      setMaxUploadMb(null);
      setDailyLimit(null);
      setNotice("Search settings saved. The storefront search uses them on the next request.");
      await reload();
    } catch (cause) {
      setNotice(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <Loading label="Reading the visual index" />;
  if (error && !data) return <Notice kind="error">{error}</Notice>;

  const indexedRatio = index && index.total ? Math.round((index.indexed / index.total) * 100) : 0;
  const failureEntries = Object.entries(analytics?.failureCodes || {}).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <div className="adm-page-head">
        <p className="adm-page-desc" style={{ margin: 0 }}>
          Every customer search is logged here, including rejected uploads. Matching runs locally on this server
          against the visual index — no Gemini or other paid AI credits are used.
        </p>
        <div className="adm-page-actions">
          <button type="button" className="adm-btn ghost" onClick={() => void reload()} disabled={loading}>
            <Icon name="refresh" size={14} /> Refresh
          </button>
          <button type="button" className="adm-btn" onClick={() => void rebuild(false)} disabled={busy}>
            <Icon name="sparkles" size={14} /> {busy ? "Working…" : "Build index"}
          </button>
        </div>
      </div>

      {notice ? <Notice kind={/not configured|rejected|error|failed|could not|not available|larger|invalid|above|below/i.test(notice) ? "error" : "ok"}>{notice}</Notice> : null}

      <div className="adm-stats">
        <Stat label="Searches today" value={analytics?.today || 0} icon="camera" foot={`${analytics?.all || 0} logged in total`} />
        <Stat
          label="Success rate"
          value={analytics?.successRate === null || analytics?.successRate === undefined ? "—" : `${analytics.successRate}%`}
          icon="check"
          foot="Completed searches, last 7 days"
        />
        <Stat label="Index ready" value={`${index?.indexed || 0}/${index?.total || 0}`} icon="image" foot={`${indexedRatio}% of product photos`} />
        <Stat label="Failures (7d)" value={analytics?.failures || 0} icon="alert" foot={analytics?.noResults ? `${analytics.noResults} honest no-matches` : "No-match replies are not failures"} />
      </div>

      <div className="adm-grid-2">
        <Card
          title="Index health"
          subtitle={`${data?.model} · ${data?.dimensions} dimensions`}
          tools={
            <button type="button" className="adm-btn sm ghost" onClick={() => void rebuild(true)} disabled={busy}>
              Rebuild all
            </button>
          }
        >
          <div className="adm-inline" style={{ marginBottom: 10 }}>
            <Badge tone="good">Local engine · zero AI credits</Badge>
            <Badge tone={index?.pending ? "warn" : "good"}>{index?.pending ? `${index.pending} pending` : "Fully indexed"}</Badge>
            <span className="adm-mini">{index?.updatedAt ? `Updated ${timeAgo(index.updatedAt)}` : "Never built"}</span>
          </div>
          <div className="adm-bar-track" style={{ height: 9 }}>
            <div className="adm-bar-fill" style={{ width: `${Math.max(2, indexedRatio)}%` }} />
          </div>
          <p className="adm-hint" style={{ marginTop: 8 }}>
            {index?.indexed || 0} of {index?.total || 0} products have a current visual descriptor. Photos are
            re-indexed only when they change.
          </p>
          {report ? (
            <div className="adm-note" style={{ marginTop: 10 }}>
              <strong>Last run:</strong> {report.embedded} embedded, {report.skipped} skipped, {report.failed.length} failed.
              {report.failed.length ? (
                <ul style={{ margin: "6px 0 0 16px", padding: 0 }}>
                  {report.failed.slice(0, 3).map(item => (
                    <li key={item.id}>
                      {item.name}: {item.error}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          <p className="adm-hint" style={{ marginTop: 8 }}>
            Indexing downloads each product photo once and computes colour, shape and structure descriptors on this
            server. Customer photos get the same treatment; nothing is sent to a third-party AI service.
          </p>
        </Card>

        <Card title="Searches, last 14 days" subtitle="All attempts, including failures">
          {analytics?.daily.some(day => day.searches > 0) ? (
            <div className="adm-bars">
              {analytics.daily.map(day => (
                <div className="adm-bar-row" key={day.date}>
                  <div className="adm-bar-label">
                    <span>{day.label}</span>
                    <span>
                      {day.searches} search{day.searches === 1 ? "" : "es"}
                      {day.failures ? ` · ${day.failures} failed` : ""}
                    </span>
                  </div>
                  <div className="adm-bar-track">
                    <div
                      className="adm-bar-fill"
                      style={{ width: `${Math.max(2, (day.searches / maxDaily) * 100)}%`, opacity: day.failures && !day.matches ? 0.45 : 1 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="adm-chart-empty">No searches recorded yet. Upload a photo on the storefront to log the first one.</div>
          )}
        </Card>
      </div>

      {failureEntries.length ? (
        <Card title="Why searches failed" subtitle="Last 7 days, grouped by the error the API returned">
          <div className="adm-stack" style={{ gap: 10 }}>
            {failureEntries.map(([code, count]) => (
              <div key={code} className="adm-inline" style={{ alignItems: "flex-start" }}>
                <Badge tone="bad">{code}</Badge>
                <span style={{ flex: 1 }}>
                  <span style={{ fontSize: 12 }}>{FAILURE_TEXT[code] || FAILURE_TEXT.unknown}</span>
                </span>
                <strong style={{ fontSize: 12 }}>{count}</strong>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <div className="adm-toolbar" style={{ marginTop: 16 }}>
        <div className="adm-tabs">
          <button type="button" className={`adm-tab ${tab === "history" ? "is-active" : ""}`} onClick={() => setTab("history")}>
            Search history
          </button>
          <button type="button" className={`adm-tab ${tab === "settings" ? "is-active" : ""}`} onClick={() => setTab("settings")}>
            Configuration
          </button>
        </div>
      </div>

      {tab === "history" ? (
        <Card
          title="Search history"
          subtitle={`${logs.length} of ${data?.logs.length || 0} recent entries`}
          tools={
            <div className="adm-inline">
              <SearchBox value={query} onChange={setQuery} placeholder="Filter by error or result…" />
              <Toggle checked={onlyFailures} onChange={setOnlyFailures} label="Failures only" />
            </div>
          }
        >
          {logs.length ? (
            <div className="adm-scroll">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Result</th>
                    <th className="num">Matches</th>
                    <th className="num">Top score</th>
                    <th className="num">Time</th>
                    <th>Code</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map(log => (
                    <tr key={log.id}>
                      <td className="tight">{dateTime(log.at)}</td>
                      <td>
                        <Badge tone={log.ok ? (log.matches ? "good" : "warn") : "bad"}>
                          {log.ok ? (log.matches ? "Matched" : "No match") : "Failed"}
                        </Badge>
                      </td>
                      <td className="num">{log.ok ? log.matches : "—"}</td>
                      <td className="num">{log.ok ? `${Math.round(log.topScore * 100)}%` : "—"}</td>
                      <td className="num">{log.durationMs ? `${(log.durationMs / 1000).toFixed(1)}s` : "—"}</td>
                      <td>{log.code ? <Badge tone="neutral">{log.code}</Badge> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty
              icon="camera"
              title={data?.logs.length ? "No entries match" : "No searches yet"}
              text={data?.logs.length ? "Clear the filter to see every entry." : "Every storefront image search is recorded here with its result."}
            />
          )}
        </Card>
      ) : null}

      {tab === "settings" ? (
        <div className="adm-grid-2">
          <Card title="Matching" subtitle="Changes apply to the next customer search">
            <div className="adm-stack" style={{ gap: 14 }}>
              <Toggle checked={form.enabled} onChange={setEnabled} label={form.enabled ? "Visual search is live" : "Visual search is paused"} />
              <Field
                label={`Match threshold — ${Number(form.threshold).toFixed(2)}`}
                hint="Higher is stricter. Below 0.35 unrelated bags start to appear."
              >
                <input
                  type="range"
                  min="0.2"
                  max="0.95"
                  step="0.01"
                  value={form.threshold}
                  onChange={event => setThreshold(event.target.value)}
                  style={{ width: "100%", accentColor: "#b97767" }}
                />
              </Field>
              <div className="adm-form-grid">
                <Field label="Max upload (MB)" hint="1–20 MB.">
                  <input className="adm-input" type="number" min="1" max="20" value={form.maxUploadMb} onChange={event => setMaxUploadMb(event.target.value)} />
                </Field>
                <Field label="Daily limit" hint="0 means unlimited. Counts every attempt.">
                  <input className="adm-input" type="number" min="0" max="10000" value={form.dailyLimit} onChange={event => setDailyLimit(event.target.value)} />
                </Field>
              </div>
              <div className="adm-inline">
                <span className="adm-mini">Avg. successful search {analytics?.averageDuration ? `${(analytics.averageDuration / 1000).toFixed(1)}s` : "—"}</span>
                <button type="button" className="adm-btn" style={{ marginLeft: "auto" }} disabled={busy} onClick={() => void saveConfig()}>
                  {busy ? "Saving…" : "Save configuration"}
                </button>
              </div>
            </div>
          </Card>

          <Card title="How matching works" subtitle="What the panel can and cannot do on its own">
            <ol className="adm-hint" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
              <li>Each product photo is embedded once and cached in <code>data/visual-index.json</code>.</li>
              <li>A customer photo is embedded with the same model and compared by cosine similarity.</li>
              <li>Results above the threshold are shown, best first, up to eight.</li>
              <li>No match is reported honestly rather than showing unrelated bags.</li>
            </ol>
            <div className="adm-note" style={{ marginTop: 12 }}>
              The Gemini free tier is not available for every Google project. If rebuilding returns a billing error,
              enable billing on that project or supply a key from a project where it is enabled. The storefront shows a
              colour-based preview until then.
            </div>
          </Card>
        </div>
      ) : null}
    </>
  );
}
