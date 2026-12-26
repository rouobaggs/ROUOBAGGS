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

// Customer sign-in page: email + password only. The staff portal lives at
// /login?portal=admin and asks for a third factor (the staff access code from
// ADMIN_ACCESS_CODE) alongside email and password. There is deliberately no
// visible "Login as Admin" switch on the customer view.
export function LoginForm({ initialPortal, next }: Props) {
  const router = useRouter();
  const portal: Portal = initialPortal;
  const isStaff = portal === "admin";
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  function switchMode(nextMode: Mode) {
    setMode(nextMode);
    setError("");
    setNotice("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");

    if (!isStaff && mode === "signup" && password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    if (isStaff && !accessCode.trim()) {
      setError("Enter the staff access code along with your email and password.");
      return;
    }

    setBusy(true);
    try {
      if (!isStaff && mode === "forgot") {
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

      if (!isStaff && mode === "signup") {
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
        body: JSON.stringify(
          isStaff ? { email, password, portal: "admin", accessCode: accessCode.trim() } : { email, password, portal: "customer" },
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "That email and password don't match our records.");
        return;
      }
      if (!isStaff) {
        router.push(safeNext(next, "customer") || data.redirect || "/account");
        router.refresh();
        return;
      }
      // Clear the access code from memory as soon as the session is issued.
      setAccessCode("");
      router.push(safeNext(next, "admin") || data.redirect || "/admin");
      router.refresh();
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (isStaff) {
    return (
      <div className="login-shell login-shell-staff">
        <section className="login-intro">
          <p className="eyebrow">ROUO STUDIO</p>
          <h1>Staff sign in</h1>
          <p>This entrance is for the ROUO team only. Three details are required: your work email, your password and the staff access code.</p>
          <ul className="login-points">
            <li>Access code checked before any account lookup</li>
            <li>Secure, server-verified sessions</li>
            <li>Failed attempts are rate limited</li>
          </ul>
        </section>

        <section className="login-card">
          <h2>Staff access</h2>
          <form className="login-form" onSubmit={submit} noValidate>
            <label>
              Work email
              <input
                type="email"
                value={email}
                onChange={event => setEmail(event.target.value)}
                autoComplete="username"
                placeholder="name@rouo.com"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={event => setPassword(event.target.value)}
                autoComplete="current-password"
                placeholder="Your password"
                required
              />
            </label>
            <label className="login-code-field">
              Staff access code
              <input
                type="password"
                value={accessCode}
                onChange={event => setAccessCode(event.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="Access code"
                required
              />
            </label>

            {error && (
              <p className="login-error" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="button dark-button login-submit" disabled={busy}>
              {busy ? "Verifying…" : "Sign in to dashboard"}
            </button>
          </form>

          <p className="login-footnote">
            Staff accounts are created by ROUO through a secure server process. Self-registration is disabled and customer accounts cannot open the
            dashboard.
          </p>
          <p className="login-footnote login-back">
            <Link href="/login">← Customer sign in</Link>
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="login-shell">
      <section className="login-intro">
        <p className="eyebrow">MY ROUO</p>
        <h1>{mode === "signup" ? "Join the circle" : mode === "forgot" ? "Let's get you back in" : "Welcome back"}</h1>
        <p>Sign in to see your orders, keep your wishlist in one place and check out faster.</p>
        <ul className="login-points">
          <li>Secure, server-verified sessions</li>
          <li>Your details never live in the browser</li>
          <li>Sign out from any shared device</li>
        </ul>
      </section>

      <section className="login-card">
        <h2>{mode === "signup" ? "Create your account" : mode === "forgot" ? "Reset your password" : "Customer sign in"}</h2>

        <form className="login-form" onSubmit={submit} noValidate>
          {mode === "signup" && (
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

          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="login-notice" role="status">
              {notice}
            </p>
          )}

          <button type="submit" className="button dark-button login-submit" disabled={busy}>
            {busy
              ? "Please wait…"
              : mode === "signup"
                ? "Create account"
                : mode === "forgot"
                  ? "Send reset request"
                  : "Sign in"}
          </button>
        </form>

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

        <p className="login-footnote">
          By continuing you agree to our <Link href="/terms-and-conditions">terms</Link> and <Link href="/privacy-policy">privacy policy</Link>.
        </p>
      </section>
    </div>
  );
}
