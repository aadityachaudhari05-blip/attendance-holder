"use client";

import { useEffect } from "react";
import { supabase } from "@/lib/supabase";
import {
  rememberAccount,
  saveAccountSession,
} from "@/lib/account-history";

export default function AccountSessionRecorder() {
  useEffect(() => {
    let active = true;

    const { data: { subscription } } =
      supabase.auth.onAuthStateChange((event, session) => {
        if (
          !session ||
          !["INITIAL_SESSION", "SIGNED_IN", "TOKEN_REFRESHED", "USER_UPDATED"].includes(event)
        ) {
          return;
        }

        const userId = session.user.id;

        // Run outside the auth callback to avoid blocking Supabase auth.
        window.setTimeout(async () => {
          if (!active) return;

          try {
            const { data: manager, error } = await supabase
              .from("manager_accounts")
              .select("username")
              .eq("auth_user_id", userId)
              .maybeSingle();

            if (!active || error || !manager?.username) return;

            const { data: latest } = await supabase.auth.getSession();

            if (
              !latest.session ||
              latest.session.user.id !== userId
            ) {
              return;
            }

            rememberAccount(manager.username);
            saveAccountSession(manager.username, latest.session);
          } catch (error) {
            console.error("Could not save account session:", error);
          }
        }, 0);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  return null;
}
