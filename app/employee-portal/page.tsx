"use client";

import { useEffect, useState } from "react";

export default function EmployeePortalLoginPage() {
  const [accessCode, setAccessCode] = useState("");
  const [message, setMessage] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkSession() {
      try {
        const response = await fetch("/api/employee-portal/session", {
          method: "GET",
          cache: "no-store",
        });

        if (response.ok && active) {
          window.location.replace("/employee-portal/home");
          return;
        }
      } catch {
        // If session verification fails, show the sign-in form.
      }

      if (active) {
        setCheckingSession(false);
      }
    }

    checkSession();

    return () => {
      active = false;
    };
  }, []);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    const code = accessCode.trim();

    if (code.length !== 32) {
      setMessage("Your access code must contain exactly 32 characters.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/employee-portal/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({ accessCode: code }),
      });

      const result = await response.json();

      if (!response.ok) {
        setMessage(result.error || "Unable to sign in. Check your access code.");
        return;
      }

      window.location.href = "/employee-portal/home";
    } catch {
      setMessage("Unable to connect. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (checkingSession) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 text-white">
        <p className="text-sm text-slate-400">Checking your session...</p>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-10 text-white">
      <form
        onSubmit={handleLogin}
        className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl"
      >
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-400 text-xl font-black text-slate-950">
          A
        </div>

        <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-400">
          Attendance Holder
        </p>

        <h1 className="mt-3 text-3xl font-black">
          Employee <span className="text-emerald-400">Portal</span>
        </h1>

        <p className="mt-3 text-sm leading-6 text-slate-400">
          Sign in securely to view your attendance and manage your leave
          requests.
        </p>

        <label
          htmlFor="accessCode"
          className="mt-8 block text-sm font-semibold"
        >
          Employee access code
        </label>

        <input
          id="accessCode"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={32}
          value={accessCode}
          onChange={(event) =>
            setAccessCode(event.target.value.replace(/\s/g, ""))
          }
          placeholder="Enter your 32-character code"
          className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 font-mono text-sm tracking-wider outline-none transition focus:border-emerald-400"
        />

        <p className="mt-2 text-xs text-slate-500">
          Your company manager must generate this code for you.
        </p>

        <button
          type="submit"
          disabled={loading || accessCode.trim().length !== 32}
          className="mt-6 w-full rounded-xl bg-emerald-400 px-5 py-3 font-bold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Signing in..." : "Access Employee Portal"}
        </button>

        {message && (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300"
          >
            {message}
          </p>
        )}

        <div className="mt-7 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
          <p className="text-sm font-semibold text-slate-300">
            Don't have an access code?
          </p>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Contact your company manager and ask them to set up your Employee
            Portal access.
          </p>
        </div>

        <a
          href="/"
          className="mt-6 block text-center text-sm text-slate-400 transition hover:text-emerald-400"
        >
          ← Back to homepage
        </a>
      </form>
    </main>
  );
}
