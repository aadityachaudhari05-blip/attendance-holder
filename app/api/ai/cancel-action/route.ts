import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { requireHoldyAccess } from "@/lib/ai/require-holdy-access";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    const { user, company, normalizedEmail } =
      await verifyCompanyManager(request);

    const body = await request.json();

    const access = await requireHoldyAccess(
      normalizedEmail,
      body.sessionId,
    );

    if (!access.allowed) {
      return NextResponse.json(
        {
          error: access.error,
          entitlement: access.entitlement,
        },
        { status: access.statusCode },
      );
    }

    const pendingActionId = body.pendingActionId;

    if (
      typeof pendingActionId !== "string" ||
      !UUID_PATTERN.test(pendingActionId)
    ) {
      return NextResponse.json(
        { error: "A valid action proposal is required." },
        { status: 400 },
      );
    }

    const { data, error } = await supabaseAdmin
      .from("holdy_pending_actions")
      .update({ status: "cancelled" })
      .eq("id", pendingActionId)
      .eq("owner_id", user.id)
      .eq("company_id", company.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("Holdy cancellation failed:", error.message);
      return NextResponse.json(
        { error: "Could not cancel this action proposal." },
        { status: 500 },
      );
    }

    if (!data) {
      return NextResponse.json(
        {
          error:
            "This proposal is no longer pending. It may have expired, been cancelled, or already been used.",
        },
        { status: 409 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown error";

    console.error("Holdy cancellation error:", message);

    if (
      message.includes("Authentication") ||
      message.includes("session") ||
      message.includes("manager") ||
      message.includes("company")
    ) {
      return NextResponse.json({ error: message }, { status: 401 });
    }

    return NextResponse.json(
      { error: "The action could not be cancelled." },
      { status: 500 },
    );
  }
}
