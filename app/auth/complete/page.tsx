"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { rememberAccount } from "@/lib/account-history";

export default function CompleteAuthPage() {
  const [message, setMessage] = useState("Verifying your account...");

  useEffect(() => {
    let active = true;

    async function completeLogin() {
      const url = new URL(window.location.href);
      const tokenHash = url.searchParams.get("token_hash");
      const type = url.searchParams.get("type");

      window.history.replaceState({}, "", "/auth/complete");

      if (
        !tokenHash ||
        (type !== "magiclink" && type !== "recovery")
      ) {
        window.location.replace("/login?verification=invalid");
        return;
      }

      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type,
      });

      if (error) {
        console.error("Authentication completion failed:", error.message);
        window.location.replace(
          type === "recovery"
            ? "/reset-password?verification=failed"
            : "/login?verification=failed"
        );
        return;
      }

      if (active) {
        if (type === "magiclink") {
          const { data: userData } = await supabase.auth.getUser();

          if (userData.user) {
            const { data: manager } = await supabase
              .from("manager_accounts")
              .select("username")
              .eq("auth_user_id", userData.user.id)
              .maybeSingle();

            if (manager?.username) {
              rememberAccount(manager.username);
            }
          }
        }

        if (type === "recovery") {
          setMessage("Recovery verified! Choose your new password...");
          window.location.replace("/update-password");
        } else {
          setMessage("Email verified! Opening your account...");
          window.location.replace("/");
        }
      }
    }

    completeLogin();

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 text-white">
      <div className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-8 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-400 text-2xl font-black text-slate-950">
          A
        </div>

        <h1 className="mt-6 text-2xl font-black">
          Attendance <span className="text-emerald-400">Holder</span>
        </h1>

        <p className="mt-4 text-sm text-slate-300">
          {message}
        </p>

        <div className="mx-auto mt-6 h-6 w-6 animate-spin rounded-full border-2 border-slate-600 border-t-emerald-400" />
      </div>
    </main>
  );
}
