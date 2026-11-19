"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  getAccountHistory,
  rememberAccount,
  removeAccount,
  getAccountSession,
  removeAccountSession,
} from "@/lib/account-history";

export default function SwitchAccountPage() {
  const router = useRouter();

  const [accounts, setAccounts] = useState<string[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setAccounts(getAccountHistory());
  }, []);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setLoading(true);

    try {
      const response = await fetch("/api/resolve-username", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({ username, password }),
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
        setMessage("Unable to switch accounts. Please try again.");
        return;
      }

      rememberAccount(username);
      window.location.href = "/";
    } catch {
      setMessage("Unable to connect. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectAccount(account: string) {
    setUsername(account);
    setPassword("");
    setMessage("");

    const savedSession = getAccountSession(account);

    if (!savedSession) {
      setMessage("Please enter this account's password once to save its session.");
      return;
    }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.setSession(savedSession);

      if (error || !data.session) {
        removeAccountSession(account);
        setMessage("This saved session has expired. Please log in with your password.");
        return;
      }

      const { data: userData, error: userError } =
        await supabase.auth.getUser();

      if (userError || !userData.user) {
        removeAccountSession(account);
        setMessage("This saved session is no longer valid. Please log in again.");
        return;
      }

      const { data: manager, error: managerError } = await supabase
        .from("manager_accounts")
        .select("username")
        .eq("auth_user_id", userData.user.id)
        .maybeSingle();

      if (
        managerError ||
        !manager?.username ||
        manager.username.toLowerCase() !== account.toLowerCase()
      ) {
        await supabase.auth.signOut();
        removeAccountSession(account);
        setMessage("We couldn't verify this saved account. Please log in again.");
        return;
      }

      rememberAccount(manager.username);
      window.location.href = "/";
    } catch {
      setMessage("Unable to switch accounts. Please try logging in again.");
    } finally {
      setLoading(false);
    }
  }

  function handleRemove(account: string) {
    removeAccount(account);
    setAccounts(getAccountHistory());

    if (username.toLowerCase() === account.toLowerCase()) {
      setUsername("");
      setPassword("");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 py-10 text-white">
      <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
        <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-400 text-xl font-black text-slate-950">
          A
        </div>

        <h1 className="text-3xl font-black">
          Switch <span className="text-emerald-400">Account</span>
        </h1>

        <p className="mt-3 text-sm leading-6 text-slate-400">
          Choose a previously used account or sign in with another manager account.
        </p>

        <section className="mt-7">
          <h2 className="font-bold">Previously used accounts</h2>

          {accounts.length === 0 ? (
            <p className="mt-3 rounded-xl bg-slate-950 p-4 text-sm text-slate-400">
              No saved accounts on this device yet.
            </p>
          ) : (
            <div className="mt-3 space-y-2">
              {accounts.map((account) => (
                <div
                  key={account}
                  className="flex items-center gap-2 rounded-xl border border-slate-700 p-3"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectAccount(account)}
                    disabled={loading}
                    className={`flex-1 text-left font-semibold ${
                      username === account
                        ? "text-emerald-400"
                        : "text-white"
                    }`}
                  >
                    {account}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemove(account)}
                    aria-label={`Remove ${account}`}
                    className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:bg-slate-800 hover:text-red-400"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <form onSubmit={handleLogin} className="mt-7">
          <h2 className="font-bold">Log in to an account</h2>

          <label htmlFor="username" className="mt-4 block text-sm font-semibold">
            Manager username
          </label>
          <input
            id="username"
            type="text"
            required
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
            placeholder="Enter manager username"
          />

          <label htmlFor="password" className="mt-5 block text-sm font-semibold">
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-emerald-400"
            placeholder="Enter account password"
          />

          <button
            type="submit"
            disabled={loading}
            className="mt-6 w-full rounded-xl bg-emerald-400 px-5 py-3 font-bold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
          >
            {loading ? "Switching account..." : "Switch account"}
          </button>

          {message && (
            <p role="status" className="mt-4 rounded-xl bg-slate-800 p-3 text-sm">
              {message}
            </p>
          )}

          <a
            href={`/reset-password${username ? `?username=${encodeURIComponent(username)}` : ""}`}
            className="mt-5 block text-center text-sm font-semibold text-emerald-400 hover:text-emerald-300"
          >
            Forgot Password?
          </a>
        </form>

        <div className="my-7 border-t border-slate-800" />

        <a
          href="/login"
          className="block w-full rounded-xl border border-slate-700 px-5 py-3 text-center font-semibold hover:bg-slate-800"
        >
          Log in to another account
        </a>

        <a
          href="/signup?switch=1"
          className="mt-3 block w-full rounded-xl border border-emerald-400/40 px-5 py-3 text-center font-semibold text-emerald-400 hover:bg-emerald-400/10"
        >
          Create a new account and switch
        </a>

        <button
          type="button"
          onClick={() => router.push("/")}
          className="mt-5 w-full text-center text-sm text-slate-400 hover:text-emerald-400"
        >
          Cancel and return to dashboard
        </button>
      </div>
    </main>
  );
}
