import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  EMPLOYEE_SESSION_COOKIE,
  hashEmployeeToken,
  verifyEmployeeSession,
} from "@/lib/employee-portal-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(EMPLOYEE_SESSION_COOKIE)?.value;

    if (!token) {
      return NextResponse.json(
        { error: "Please sign in to your employee portal." },
        { status: 401 }
      );
    }

    const session = await verifyEmployeeSession(token);

    if (!session) {
      const response = NextResponse.json(
        { error: "Your session has expired. Please sign in again." },
        { status: 401 }
      );

      response.cookies.delete(EMPLOYEE_SESSION_COOKIE);
      return response;
    }

    const { data: company, error } = await supabaseAdmin
      .from("companies")
      .select("id, name")
      .eq("id", session.employee.companyId)
      .maybeSingle();

    if (error) {
      throw error;
    }

    return NextResponse.json({
      success: true,
      employee: session.employee,
      company,
    });
  } catch (error) {
    console.error("Employee session lookup error:", error);

    return NextResponse.json(
      { error: "Could not verify your employee session." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(EMPLOYEE_SESSION_COOKIE)?.value;

    if (token) {
      const tokenHash = hashEmployeeToken(token);

      const { error } = await supabaseAdmin
        .from("employee_portal_sessions")
        .update({ revoked_at: new Date().toISOString() })
        .eq("token_hash", tokenHash)
        .is("revoked_at", null);

      if (error) {
        throw error;
      }
    }

    const response = NextResponse.json({
      success: true,
      message: "You have been signed out.",
    });

    response.cookies.delete(EMPLOYEE_SESSION_COOKIE);
    return response;
  } catch (error) {
    console.error("Employee logout error:", error);

    return NextResponse.json(
      { error: "Could not sign out. Please try again." },
      { status: 500 }
    );
  }
}
