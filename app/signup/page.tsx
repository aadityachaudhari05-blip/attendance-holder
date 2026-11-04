"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleSignup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setLoading(true);

    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });

    setLoading(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    setSubmitted(true);
    setMessage(
      "Your account has been created! Check your email and click the confirmation link to activate your account."
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-10 text-white">
      <form
        onSubmit={handleSignup}
        className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl"
      >
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-400 text-xl font-black text-slate-950">
          A
        </div>

        <h1 className="text-3xl font-black">
          Create <span className="text-emerald-400">Account</span>
        </h1>

        <p className="mt-3 text-sm leading-6 text-slate-400">
          Create your manager account using your email and password.
        </p>

        {!submitted && (
          <>
            <label htmlFor="email" className="mt-7 block text-sm font-semibold">
              Email address
            </label>

            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="you@example.com"
            />

            <label
              htmlFor="password"
              className="mt-5 block text-sm font-semibold"
            >
              Create password
            </label>

            <input
              id="password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="At least 8 characters"
            />

            <button
              type="submit"
              disabled={loading}
              className="mt-6 w-full rounded-xl bg-emerald-400 px-5 py-3 font-bold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
            >
              {loading ? "Please wait..." : "Create account"}
            </button>
          </>
        )}

        {submitted && (
          <div className="mt-6 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4">
            <p className="font-semibold text-emerald-400">
              Check your email!
            </p>
            <p className="mt-2 break-words text-sm text-slate-300">
              We sent a confirmation link to {email}. Click it to activate
              your account.
            </p>
          </div>
        )}

        {message && !submitted && (
          <p
            role="status"
            className="mt-4 break-words rounded-xl bg-slate-800 p-3 text-sm"
          >
            {message}
          </p>
        )}

        <p className="mt-6 text-center text-sm text-slate-400">
          Already have an account?{" "}
          <a
            href="/login"
            className="font-semibold text-emerald-400 hover:text-emerald-300"
          >
            Sign in
          </a>
        </p>

        <a
          href="/"
          className="mt-4 block text-center text-sm text-slate-400 hover:text-emerald-400"
        >
          ← Back to homepage
        </a>
      </form>
    </main>
  );
}