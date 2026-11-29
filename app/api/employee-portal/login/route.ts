import { NextResponse } from "next/server";
import { createHmac, randomBytes } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  EMPLOYEE_SESSION_COOKIE,
  hashEmployeeToken,
} from "@/lib/employee-portal-auth";

const SESSION_DURATION_SECONDS = 30 * 24 * 60 * 60;

function getHashedClientIp(request: Request) {
  const ipAddress =
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();

  if (!ipAddress) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Could not determine client IP address.");
    }

    return createHmac(
      "sha256",
      process.env.SUPABASE_SECRET_KEY!
    )
      .update("local-development")
      .digest("hex");
  }

  const secret = process.env.SUPABASE_SECRET_KEY;

  if (!secret) {
    throw new Error("Server security configuration is missing.");
  }

  return createHmac("sha256", secret)
    .update(ipAddress)
    .digest("hex");
}

export async function POST(request: Request) {
  try {
    const ipHash = getHashedClientIp(request);

    const { data: allowed, error: rateLimitError } =
      await supabaseAdmin.rpc("holdy_check_employee_login_rate", {
        p_ip_hash: ipHash,
      });

    if (rateLimitError) {
      throw rateLimitError;
    }

    if (allowed !== true) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again in 15 minutes." },
        {
          status: 429,
          headers: { "Retry-After": "900" },
        }
      );
    }

    let body: { accessCode?: string };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request." },
        { status: 400 }
      );
    }

    const accessCode = body.accessCode?.trim();

    if (!accessCode || accessCode.length !== 32) {
      return NextResponse.json(
        { error: "Please enter a valid employee access code." },
        { status: 400 }
      );
    }

    const credentialHash = hashEmployeeToken(accessCode);

    const { data: credential, error: credentialError } =
      await supabaseAdmin
        .from("employee_portal_credentials")
        .select("employee_id")
        .eq("credential_hash", credentialHash)
        .is("revoked_at", null)
        .maybeSingle();

    if (credentialError) {
      throw credentialError;
    }

    if (!credential) {
      return NextResponse.json(
        { error: "Invalid or revoked access code." },
        { status: 401 }
      );
    }

    const { data: employee, error: employeeError } = await supabaseAdmin
      .from("employees")
      .select("id, name, company_id, is_active")
      .eq("id", credential.employee_id)
      .maybeSingle();

    if (employeeError) {
      throw employeeError;
    }

    if (!employee || !employee.is_active) {
      return NextResponse.json(
        { error: "This employee account is inactive." },
        { status: 403 }
      );
    }

    const sessionToken = randomBytes(32).toString("base64url");
    const tokenHash = hashEmployeeToken(sessionToken);

    const expiresAt = new Date(
      Date.now() + SESSION_DURATION_SECONDS * 1000
    ).toISOString();

    const { error: sessionError } = await supabaseAdmin
      .from("employee_portal_sessions")
      .insert({
        employee_id: employee.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
      });

    if (sessionError) {
      throw sessionError;
    }

    const response = NextResponse.json({
      success: true,
      employee: {
        id: employee.id,
        name: employee.name,
        companyId: employee.company_id,
      },
    });

    response.cookies.set({
      name: EMPLOYEE_SESSION_COOKIE,
      value: sessionToken,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DURATION_SECONDS,
    });

    return response;
  } catch (error) {
    console.error("Employee login error:", error);

    return NextResponse.json(
      { error: "Could not sign in. Please try again." },
      { status: 500 }
    );
  }
}
