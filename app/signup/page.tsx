"use client";

import { useState } from "react";

export default function SignupPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [age, setAge] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleSignup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    if (password.length < 6) {
      setMessage("Your password must be at least 6 characters long.");
      return;
    }

    if (/\s/.test(password)) {
      setMessage("Your password must not contain spaces.");
      return;
    }

    if (!/[^a-zA-Z0-9]/.test(password)) {
      setMessage("Your password must contain at least one special character.");
      return;
    }

    if (password !== confirmPassword) {
      setMessage("Your passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          fullName,
          email,
          age,
          username,
          password,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setMessage(result.error || "Registration failed. Please try again.");
        return;
      }

      setSubmitted(true);
      setMessage(result.message);
    } catch {
      setMessage("Unable to connect. Please check your internet connection.");
    } finally {
      setLoading(false);
    }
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
          Create your independent Attendance Holder manager account.
        </p>

        {!submitted && (
          <>
            <label className="mt-7 block text-sm font-semibold">
              Full name
            </label>
            <input
              type="text"
              required
              maxLength={100}
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="Your full name"
            />

            <label className="mt-5 block text-sm font-semibold">
              Email address
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="you@example.com"
            />

            <label className="mt-5 block text-sm font-semibold">
              Age
            </label>
            <input
              type="number"
              required
              min="1"
              max="120"
              value={age}
              onChange={(e) => setAge(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="Your age"
            />

            <label className="mt-5 block text-sm font-semibold">
              Username
            </label>
            <input
              type="text"
              required
              minLength={6}
              maxLength={40}
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="Example: Manager2026"
            />
            <p className="mt-2 text-xs text-slate-500">
              At least 6 characters, one letter and two numbers. No spaces.
              Usernames must be unique.
            </p>

            <label className="mt-5 block text-sm font-semibold">
              Create password
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="At least 6 characters and one special character"
            />

            <label className="mt-5 block text-sm font-semibold">
              Confirm password
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
              placeholder="Enter your password again"
            />

            <button
              type="submit"
              disabled={loading}
              className="mt-6 w-full rounded-xl bg-emerald-400 px-5 py-3 font-bold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
            >
              {loading ? "Creating account..." : "Create account"}
            </button>
          </>
        )}

        {submitted && (
          <div className="mt-6 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4">
            <p className="font-semibold text-emerald-400">
              Check your email!
            </p>
            <p className="mt-2 break-words text-sm text-slate-300">
              {message}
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
