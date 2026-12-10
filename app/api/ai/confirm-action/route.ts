import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { executeAttendanceTool } from "@/lib/ai/attendance-tools";
import { requireHoldyAccess } from "@/lib/ai/require-holdy-access";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  let claimedActionId: string | null = null;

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

    // Atomically claim the exact proposal approved by the manager.
    // Only a pending, unexpired proposal belonging to this manager
    // and company can be claimed.
    const now = new Date().toISOString();

    const { data: proposal, error: claimError } = await supabaseAdmin
      .from("holdy_pending_actions")
      .update({ status: "executing" })
      .eq("id", pendingActionId)
      .eq("owner_id", user.id)
      .eq("company_id", company.id)
      .eq("status", "pending")
      .gt("expires_at", now)
      .select("id, action, args")
      .maybeSingle();

    if (claimError) {
      console.error("Holdy proposal claim failed:", claimError.message);
      return NextResponse.json(
        { error: "Could not verify this action proposal." },
        { status: 500 },
      );
    }

    if (!proposal) {
      return NextResponse.json(
        {
          error:
            "This action proposal has expired, was cancelled, or has already been used. Ask Holdy to prepare it again.",
        },
        { status: 409 },
      );
    }

    claimedActionId = proposal.id;

    const result = await executeAttendanceTool(
      proposal.action,
      proposal.args,
      company,
    );

    if (
      result &&
      typeof result === "object" &&
      "error" in result
    ) {
      await supabaseAdmin
        .from("holdy_pending_actions")
        .update({ status: "failed" })
        .eq("id", proposal.id)
        .eq("owner_id", user.id)
        .eq("company_id", company.id)
        .eq("status", "executing");

      claimedActionId = null;

      return NextResponse.json(
        { error: result.error },
        { status: 400 },
      );
    }

    const { error: completionError } = await supabaseAdmin
      .from("holdy_pending_actions")
      .update({
        status: "completed",
        executed_at: new Date().toISOString(),
      })
      .eq("id", proposal.id)
      .eq("owner_id", user.id)
      .eq("company_id", company.id)
      .eq("status", "executing");

    if (completionError) {
      console.error(
        "Holdy proposal completion update failed:",
        completionError.message,
      );

      // The action may already have executed. Do not retry it automatically.
      claimedActionId = null;

      return NextResponse.json(
        {
          error:
            "The action was processed, but its final status could not be saved. Please check the result before trying again.",
          result,
        },
        { status: 500 },
      );
    }

    claimedActionId = null;

    return NextResponse.json({
      success: true,
      action: proposal.action,
      result,
    });
  } catch (error) {
    console.error(
      "Holdy confirmation action failed:",
      error instanceof Error ? error.message : String(error),
    );

    if (claimedActionId) {
      await supabaseAdmin
        .from("holdy_pending_actions")
        .update({ status: "failed" })
        .eq("id", claimedActionId)
        .eq("status", "executing");
    }

    const message =
      error instanceof Error ? error.message : "Unknown error";

    if (
      message.includes("Authentication") ||
      message.includes("session") ||
      message.includes("manager") ||
      message.includes("company")
    ) {
      return NextResponse.json({ error: message }, { status: 401 });
    }

    return NextResponse.json(
      { error: "The confirmed action could not be completed." },
      { status: 500 },
    );
  }
}
