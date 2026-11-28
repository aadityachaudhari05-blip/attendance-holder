import { supabaseAdmin } from "@/lib/supabase-admin";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function requireHoldyAccess(
  normalizedEmail: string,
  sessionId: unknown,
) {
  if (typeof sessionId !== "string" || !UUID_PATTERN.test(sessionId)) {
    return {
      allowed: false,
      statusCode: 400,
      error: "A valid Holdy session is required.",
      entitlement: {},
    };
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

    return {
      allowed: false,
      statusCode: 503,
      error: "Could not verify Holdy access. Please try again.",
      entitlement: {},
    };
  }

  const entitlement =
    data && typeof data === "object"
      ? (data as Record<string, unknown>)
      : {};

  if (entitlement.allowed === true) {
    return {
      allowed: true,
      statusCode: 200,
      error: null,
      entitlement,
    };
  }

  return {
    allowed: false,
    statusCode: 402,
    error: "Holdy AI is currently locked.",
    entitlement,
  };
}
