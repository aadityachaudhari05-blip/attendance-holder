import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";


const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type AccessAction = "begin" | "heartbeat" | "pause" | "check";

const RPC_FUNCTIONS: Record<AccessAction, string> = {
  begin: "holdy_begin_session",
  heartbeat: "holdy_heartbeat",
  pause: "holdy_pause_session",
  check: "holdy_check_access",
};

export async function GET(request: Request) {
  try {
    const { normalizedEmail } = await verifyCompanyManager(request);

    const { data, error } = await supabaseAdmin
      .from("holdy_entitlements")
      .select(
        "trial_started_at, usage_seconds, cooldown_until, premium_expires_at",
      )
      .eq("normalized_email", normalizedEmail)
      .maybeSingle();

    if (error) {
      console.error("Holdy status lookup failed:", error.message);
      return NextResponse.json(
        { error: "Could not load Holdy status. Please try again." },
        { status: 503 },
      );
    }

    const now = Date.now();

    if (!data) {
      return NextResponse.json({
        entitlement: { status: "not_started" },
      });
    }

    const trialExpiresAt =
      new Date(data.trial_started_at).getTime() + 30 * 24 * 60 * 60 * 1000;

    const premiumExpiresAt = data.premium_expires_at
      ? new Date(data.premium_expires_at).getTime()
      : null;

    const cooldownUntil = data.cooldown_until
      ? new Date(data.cooldown_until).getTime()
      : null;

    let status = "trial";
    let effectiveUsage = data.usage_seconds;

    if (premiumExpiresAt && premiumExpiresAt > now) {
      status = "premium";
    } else if (now >= trialExpiresAt) {
      status = "expired";
    } else if (cooldownUntil && cooldownUntil > now) {
      status = "cooldown";
    } else if (cooldownUntil && cooldownUntil <= now) {
      effectiveUsage = 0;
    }

    return NextResponse.json({
      entitlement: {
        status,
        usage_seconds: effectiveUsage,
        remaining_seconds: Math.max(0, 600 - effectiveUsage),
        cooldown_until: data.cooldown_until,
        cooldown_remaining_seconds: cooldownUntil
          ? Math.max(0, Math.ceil((cooldownUntil - now) / 1000))
          : 0,
        trial_expires_at: new Date(trialExpiresAt).toISOString(),
        premium_expires_at: data.premium_expires_at,
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Authentication failed.";

    const status =
      /authentication|required|session is invalid|verify your email|manager account/i.test(
        message,
      )
        ? 401
        : 403;

    return NextResponse.json({ error: message }, { status });
  }
}

export async function POST(request: Request) {
  try {
    const { normalizedEmail } = await verifyCompanyManager(request);

    let body: { action?: unknown; sessionId?: unknown };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request." },
        { status: 400 },
      );
    }

    const action = body.action;

    if (
      typeof action !== "string" ||
      !Object.prototype.hasOwnProperty.call(RPC_FUNCTIONS, action)
    ) {
      return NextResponse.json(
        { error: "Invalid access action." },
        { status: 400 },
      );
    }

    if (
      typeof body.sessionId !== "string" ||
      !UUID_PATTERN.test(body.sessionId)
    ) {
      return NextResponse.json(
        { error: "A valid session ID is required." },
        { status: 400 },
      );
    }

    const selectedAction = action as AccessAction;

    const { data, error } = await supabaseAdmin.rpc(
      RPC_FUNCTIONS[selectedAction],
      {
        p_normalized_email: normalizedEmail,
        p_session_id: body.sessionId,
      },
    );

    if (error) {
      console.error("Holdy access RPC failed:", error.message);

      return NextResponse.json(
        { error: "Could not check Holdy access. Please try again." },
        { status: 503 },
      );
    }

    return NextResponse.json({
      entitlement: data ?? {},
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Authentication failed.";

    const status =
      /authentication|required|session is invalid|verify your email|manager account/i.test(
        message,
      )
        ? 401
        : 403;

    return NextResponse.json({ error: message }, { status });
  }
}
