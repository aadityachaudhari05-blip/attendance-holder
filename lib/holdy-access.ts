import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function checkHoldyAccess(
  normalizedEmail: string,
  sessionId: unknown,
) {
  if (
    typeof sessionId !== "string" ||
    !UUID_PATTERN.test(sessionId)
  ) {
    throw new Error("A valid Holdy session is required.");
  }

  const { data, error } = await supabaseAdmin.rpc(
    "holdy_check_access",
    {
      p_normalized_email: normalizedEmail,
      p_session_id: sessionId,
    },
  );

  if (error) {
    console.error("Holdy entitlement check failed:", error.message);
    throw new Error("Could not verify Holdy Premium access. Please try again.");
  }

  return (data ?? {}) as {
    allowed?: boolean;
    status?: string;
    remaining_seconds?: number;
    cooldown_until?: string;
    trial_expires_at?: string;
    premium_expires_at?: string;
  };
}

export function holdyAccessMessage(status?: string) {
  switch (status) {
    case "expired":
      return "Your 30-day Holdy AI trial has ended. Subscribe to Holdy Premium to continue.";
    case "cooldown":
      return "Your 10-minute Holdy AI allowance has been used. Please wait until your next allowance is available.";
    case "session_replaced":
    case "inactive_session":
      return "This Holdy session is no longer active. Please refresh the page.";
    case "not_started":
      return "Your Holdy AI session has not started. Please refresh the page.";
    default:
      return "Holdy AI is currently locked. Please check your Premium access.";
  }
}
