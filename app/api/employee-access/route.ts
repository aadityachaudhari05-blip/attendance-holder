import { NextResponse } from "next/server";
import { randomBytes, createHash } from "node:crypto";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function GET(request: Request) {
  try {
    const { company } = await verifyCompanyManager(request);

    const { data: employees, error: employeeError } = await supabaseAdmin
      .from("employees")
      .select("id")
      .eq("company_id", company.id)
      .eq("is_active", true);

    if (employeeError) throw employeeError;

    const employeeIds = (employees ?? []).map((employee) => employee.id);

    if (employeeIds.length === 0) {
      return NextResponse.json({ success: true, activeEmployeeIds: [] });
    }

    const { data: credentials, error: credentialError } = await supabaseAdmin
      .from("employee_portal_credentials")
      .select("employee_id")
      .in("employee_id", employeeIds)
      .is("revoked_at", null);

    if (credentialError) throw credentialError;

    return NextResponse.json({
      success: true,
      activeEmployeeIds: (credentials ?? []).map(
        (credential) => credential.employee_id
      ),
    });
  } catch (error) {
    console.error("Employee access status error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not load employee access status.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { company } = await verifyCompanyManager(request);

    let body: { employeeId?: string; action?: string };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request." },
        { status: 400 }
      );
    }

    const employeeId = body.employeeId?.trim();
    const action = body.action;

    if (
      !employeeId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(employeeId)
    ) {
      return NextResponse.json(
        { error: "A valid employee ID is required." },
        { status: 400 }
      );
    }

    if (action !== "generate" && action !== "revoke") {
      return NextResponse.json(
        { error: "Invalid access-code action." },
        { status: 400 }
      );
    }

    const { data: employee, error: employeeError } = await supabaseAdmin
      .from("employees")
      .select("id, is_active")
      .eq("id", employeeId)
      .eq("company_id", company.id)
      .maybeSingle();

    if (employeeError) throw employeeError;

    if (!employee) {
      return NextResponse.json(
        { error: "Employee not found in your company." },
        { status: 404 }
      );
    }

    if (!employee.is_active) {
      return NextResponse.json(
        { error: "Access cannot be issued to an inactive employee." },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();

    if (action === "revoke") {
      const { error: credentialError } = await supabaseAdmin
        .from("employee_portal_credentials")
        .update({
          revoked_at: now,
          updated_at: now,
        })
        .eq("employee_id", employee.id)
        .is("revoked_at", null);

      if (credentialError) throw credentialError;

      const { error: sessionError } = await supabaseAdmin
        .from("employee_portal_sessions")
        .update({ revoked_at: now })
        .eq("employee_id", employee.id)
        .is("revoked_at", null);

      if (sessionError) throw sessionError;

      return NextResponse.json({
        success: true,
        message: "Employee portal access has been revoked.",
      });
    }

    const accessCode = randomBytes(24).toString("base64url");
    const credentialHash = hashToken(accessCode);

    const { error: saveError } = await supabaseAdmin
      .from("employee_portal_credentials")
      .upsert(
        {
          employee_id: employee.id,
          credential_hash: credentialHash,
          created_at: now,
          updated_at: now,
          revoked_at: null,
        },
        { onConflict: "employee_id" }
      );

    if (saveError) throw saveError;

    const { error: sessionError } = await supabaseAdmin
      .from("employee_portal_sessions")
      .update({ revoked_at: now })
      .eq("employee_id", employee.id)
      .is("revoked_at", null);

    if (sessionError) throw sessionError;

    return NextResponse.json({
      success: true,
      accessCode,
      message:
        "Access code generated. Save it securely; it will only be shown once.",
    });
  } catch (error) {
    console.error("Employee access API error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not manage employee access.",
      },
      { status: 500 }
    );
  }
}
