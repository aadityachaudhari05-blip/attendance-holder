"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  rememberAccount,
  saveAccountSession,
} from "@/lib/account-history";

export default function AuthCallbackPage() {
  const [message, setMessage] = useState("Completing Google sign-in...");
  const [accounts, setAccounts] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [loadingUsername, setLoadingUsername] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAccounts() {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);

        if (error) {
          if (active) setMessage("Google sign-in failed. Please try again.");
          return;
        }
      }

      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        if (active) setMessage("Unable to complete Google sign-in.");
        return;
      }

      const response = await fetch("/api/google-manager-accounts", {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok) {
        if (active) {
          setMessage(result.error || "Unable to find your manager accounts.");
        }
        return;
      }

      if (!Array.isArray(result.accounts) || result.accounts.length === 0) {
        if (active) {
          setMessage("No verified manager accounts were found for this Google email.");
        }
        return;
      }

      if (active) {
        setAccounts(result.accounts);
        setReady(true);
        setMessage("Choose the manager account you want to open.");
      }
    }

    loadAccounts().catch(() => {
      if (active) setMessage("Something went wrong during Google sign-in.");
    });

    return () => {
      active = false;
    };
  }, []);

  async function selectAccount(username: string) {
    if (loadingUsername) return;

    setLoadingUsername(username);
    setMessage("Opening " + username + "...");

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        throw new Error("Your Google session has expired. Please sign in again.");
      }

      const response = await fetch("/api/google-manager-accounts/select", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ username }),
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.token_hash) {
        throw new Error(result.error || "Unable to open that account.");
      }

      const { data, error } = await supabase.auth.verifyOtp({
        token_hash: result.token_hash,
        type: "magiclink",
      });

      if (error || !data.session) {
        throw new Error(error?.message || "Unable to establish manager session.");
      }

      rememberAccount(result.username);
      saveAccountSession(result.username, data.session);

      window.location.replace("/");
    } catch (error) {
      setLoadingUsername("");
      setMessage(
        error instanceof Error ? error.message : "Unable to open the account."
      );
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 text-white">
      <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-400 text-2xl font-black text-slate-950">
          A
        </div>

        <h1 className="mt-6 text-2xl font-black">
          Attendance <span className="text-emerald-400">Holder</span>
        </h1>

        <p className="mt-4 text-sm text-slate-300">{message}</p>

        {ready && (
          <div className="mt-7 space-y-3 text-left">
            {accounts.map((username) => (
              <button
                key={username}
                type="button"
                disabled={Boolean(loadingUsername)}
                onClick={() => selectAccount(username)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-700 bg-slate-800 px-5 py-4 font-semibold transition hover:border-emerald-400 disabled:opacity-50"
              >
                <span>{username}</span>
                <span className="text-emerald-400">→</span>
              </button>
            ))}
          </div>
        )}

        {!ready && (
          <div className="mx-auto mt-6 h-6 w-6 animate-spin rounded-full border-2 border-slate-600 border-t-emerald-400" />
        )}

        <button
          type="button"
          onClick={() => window.location.replace("/login")}
          className="mt-7 text-sm text-slate-400 underline hover:text-white"
        >
          Back to login
        </button>
      </div>
    </main>
  );
}
