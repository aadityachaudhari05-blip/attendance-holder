"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { rememberAccount } from "@/lib/account-history";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      // Keep email login working for existing accounts.
      if (username.includes("@")) {
        const { error } = await supabase.auth.signInWithPassword({
          email: username.trim(),
          password,
        });

        if (error) {
          setMessage("Login failed. Check your email and password.");
          return;
        }
      } else {
        // Username login for new manager accounts.
        const response = await fetch("/api/resolve-username", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          cache: "no-store",
          body: JSON.stringify({
            username: username.trim(),
            password,
          }),
        });

        const result = await response.json();

        if (!response.ok) {
          setMessage(result.error || "Invalid username or password.");
          return;
        }

        const { error } = await supabase.auth.setSession({
          access_token: result.access_token,
          refresh_token: result.refresh_token,
        });

        if (error) {
          setMessage("Unable to complete login. Please try again.");
          return;
        }
      }

      if (!username.includes("@")) {
        rememberAccount(username);
      }

      window.location.href = "/";
    } catch {
      setMessage("Unable to sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setMessage("");
    setGoogleLoading(true);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        queryParams: {
          access_type: "offline",
          prompt: "select_account",
        },
      },
    });

    if (error) {
      setGoogleLoading(false);
      setMessage(error.message);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 text-white">
      <form
        onSubmit={handleLogin}
        className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl"
      >
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-400 text-xl font-black text-slate-950">
          A
        </div>

        <h1 className="text-3xl font-black">
          Manager <span className="text-emerald-400">Login</span>
        </h1>

        <p className="mt-3 text-sm leading-6 text-slate-400">
          Sign in to your Attendance Holder manager account.
        </p>

        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={googleLoading}
          className="mt-7 flex w-full items-center justify-center gap-3 rounded-xl border border-slate-700 bg-white px-5 py-3 font-bold text-slate-900 transition hover:bg-slate-200 disabled:opacity-50"
        >
          <span className="text-xl font-black text-blue-600">G</span>
          {googleLoading ? "Connecting..." : "Continue with Google"}
        </button>

        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-700" />
          <span className="text-xs text-slate-500">OR</span>
          <div className="h-px flex-1 bg-slate-700" />
        </div>

        <label htmlFor="username" className="block text-sm font-semibold">
          Username or email address
        </label>

        <input
          id="username"
          type="text"
          autoComplete="username"
          required
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
          placeholder="Enter your username or email"
        />

        <label
          htmlFor="password"
          className="mt-5 block text-sm font-semibold"
        >
          Password
        </label>

        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
          placeholder="Enter your password"
        />

        <button
          type="submit"
          disabled={loading}
          className="mt-6 w-full rounded-xl bg-emerald-400 px-5 py-3 font-bold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
        >
          {loading ? "Signing in..." : "Sign in"}
        </button>

        {message && (
          <p
            role="status"
            className="mt-4 rounded-xl bg-slate-800 p-3 text-sm"
          >
            {message}
          </p>
        )}

        <a
          href="/reset-password"
          className="mt-6 block text-center text-sm font-semibold text-emerald-400 hover:text-emerald-300"
        >
          Forgot Password?
        </a>

        <a
          href="/"
          className="mt-3 block text-center text-sm text-slate-400 hover:text-emerald-400"
        >
          ← Back to homepage
        </a>
      </form>
    </main>
  );
}
