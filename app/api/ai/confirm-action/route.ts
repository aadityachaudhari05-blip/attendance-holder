import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { executeAttendanceTool } from "@/lib/ai/attendance-tools";
import { requireHoldyAccess } from "@/lib/ai/require-holdy-access";

const ALLOWED_ACTIONS = [
  "add_employees",
  "remove_employees",
  "sync_google_sheets",
  "request_attendance_export",
] as const;

export async function POST(request: Request) {
  try {
    const { company, normalizedEmail } = await verifyCompanyManager(request);
    const body = await request.json();

    const access = await requireHoldyAccess(normalizedEmail, body.sessionId);

    if (!access.allowed) {
      return NextResponse.json(
        {
          error: access.error,
          entitlement: access.entitlement,
        },
        { status: access.statusCode },
      );
    }

    if (
      typeof body.action !== "string" ||
      !ALLOWED_ACTIONS.includes(
        body.action as (typeof ALLOWED_ACTIONS)[number]
      )
    ) {
      return NextResponse.json(
        { error: "This action is not supported." },
        { status: 400 }
      );
    }

    const args =
      body.args && typeof body.args === "object" && !Array.isArray(body.args)
        ? body.args
        : {};

    const result = await executeAttendanceTool(
      body.action,
      args,
      company
    );

    if (
      result &&
      typeof result === "object" &&
      "error" in result
    ) {
      return NextResponse.json(
        { error: result.error },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      action: body.action,
      result,
    });
  } catch (error) {
    console.error(
      "Holdy confirmation action failed:",
      error instanceof Error ? error.message : String(error)
    );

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
      { status: 500 }
    );
  }
}
