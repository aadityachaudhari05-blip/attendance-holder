"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function AuthCallbackPage() {
  const [message, setMessage] = useState("Completing Google sign-in...");

  useEffect(() => {
    async function completeLogin() {
      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);

        if (error) {
          setMessage("Google sign-in failed: " + error.message);
          return;
        }
      } else {
        const { data, error } = await supabase.auth.getSession();

        if (error || !data.session) {
          setMessage("Unable to complete Google sign-in. Please try again.");
          return;
        }
      }

      window.location.replace("/");
    }

    completeLogin();
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 text-white">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
        <h1 className="text-xl font-bold text-emerald-400">
          Attendance Holder
        </h1>
        <p className="mt-4 text-sm text-slate-300">{message}</p>
      </div>
    </main>
  );
}
