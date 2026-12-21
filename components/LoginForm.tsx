"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Portal = "customer" | "admin";
type Mode = "login" | "signup" | "forgot";

type Props = {
  initialPortal: Portal;
  next?: string;
};

const safeNext = (value: string | undefined, portal: Portal): string | null => {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  if (portal === "admin") return value.startsWith("/admin") ? value : null;
  return value.startsWith("/admin") ? null : value;
};

export function LoginForm({ initialPortal, next }: Props) {
  const router = useRouter();
  const [portal, setPortal] = useState<Portal>(initialPortal);
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  function switchPortal(nextPortal: Portal) {
    setPortal(nextPortal);
    if (nextPortal === "admin") setMode("login");
    setError("");
    setNotice("");
  }

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    setError("");
    setNotice("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (mode === "signup" && password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "forgot") {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) setError(data.error || "Could not send that request. Please try again.");
        else setNotice(data.message || "If an account exists for that email, our team has been notified.");
        return;
      }

      if (mode === "signup") {
        const res = await fetch("/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error || "We could not create your account. Please check your details.");
          return;
        }
        router.push(safeNext(next, "customer") || data.redirect || "/account");
        router.refresh();
        return;
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, portal }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "That email and password don't match our records.");
        return;
      }
      const destination = portal === "admin" ? "/admin" : safeNext(next, "customer") || data.redirect || "/account";
      router.push(destination);
      router.refresh();
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-shell">
      <section className="login-intro">
        <p className="eyebrow">MY ROUO</p>
        <h1>{portal === "admin" ? "Admin sign in" : "Welcome back"}</h1>
        <p>
          {portal === "admin"
            ? "The dashboard is restricted to ROUO staff. Customer accounts cannot open it."
            : "Sign in to see your orders, keep your wishlist in one place and check out faster."}
        </p>
        <ul className="login-points">
          <li>Secure, server-verified sessions</li>
          <li>Your details never live in the browser</li>
          <li>Sign out from any shared device</li>
        </ul>
      </section>

      <section className="login-card">
        <div className="login-tabs" role="tablist" aria-label="Choose account type">
          <button
            type="button"
            role="tab"
            aria-selected={portal === "customer"}
            className={portal === "customer" ? "active" : ""}
            onClick={() => switchPortal("customer")}
          >
            Login as Customer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={portal === "admin"}
            className={portal === "admin" ? "active" : ""}
            onClick={() => switchPortal("admin")}
          >
            Login as Admin
          </button>
        </div>

        <h2>
          {portal === "admin"
            ? "Staff access"
            : mode === "signup"
              ? "Create your account"
              : mode === "forgot"
                ? "Reset your password"
                : "Customer sign in"}
        </h2>

        <form className="login-form" onSubmit={submit} noValidate>
          {mode === "signup" && portal === "customer" && (
            <label>
              Full name
              <input
                value={name}
                onChange={event => setName(event.target.value)}
                autoComplete="name"
                placeholder="Your name"
                required
                minLength={2}
              />
            </label>
          )}

          <label>
            Email address
            <input
              type="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="you@example.com"
              required
            />
          </label>

          {mode !== "forgot" && (
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={event => setPassword(event.target.value)}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                placeholder={mode === "signup" ? "At least 8 characters" : "Your password"}
                required
              />
            </label>
          )}

          {mode === "signup" && (
            <label>
              Confirm password
              <input
                type="password"
                value={confirm}
                onChange={event => setConfirm(event.target.value)}
                autoComplete="new-password"
                placeholder="Repeat your password"
                required
              />
            </label>
          )}

          {error && <p className="login-error" role="alert">{error}</p>}
          {notice && <p className="login-notice" role="status">{notice}</p>}

          <button className="button dark-button login-submit" disabled={busy}>
            {busy
              ? "Please wait…"
              : mode === "signup"
                ? "Create account"
                : mode === "forgot"
                  ? "Send reset request"
                  : portal === "admin"
                    ? "Sign in to dashboard"
                    : "Sign in"}
          </button>
        </form>

        {portal === "customer" ? (
          <div className="login-links">
            {mode !== "login" && (
              <button type="button" className="account-switch" onClick={() => switchMode("login")}>
                Back to sign in
              </button>
            )}
            {mode === "login" && (
              <>
                <button type="button" className="account-switch" onClick={() => switchMode("forgot")}>
                  Forgot password?
                </button>
                <button type="button" className="account-switch" onClick={() => switchMode("signup")}>
                  New to ROUO? Create an account
                </button>
              </>
            )}
          </div>
        ) : (
          <p className="login-footnote">
            Admin accounts are created by ROUO staff through a secure server process. Self-registration is disabled.
          </p>
        )}

        <p className="login-footnote">
          By continuing you agree to our <Link href="/terms">terms</Link> and <Link href="/privacy">privacy policy</Link>.
        </p>
      </section>
    </div>
  );
}
