import { connection } from "next/server";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { CURRENT_PASSWORD_POLICY_VERSION } from "@/lib/password-policy";

export async function GET(request: Request) {
  await connection();
  try {
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const token = authorization.slice(7).trim();

    const {
      data: { user },
      error: authError,
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !user) {
      return NextResponse.json(
        { error: "Your session is invalid or expired." },
        { status: 401 }
      );
    }

    const { data: manager, error: managerError } = await supabaseAdmin
      .from("manager_accounts")
      .select("password_policy_version")
      .eq("auth_user_id", user.id)
      .maybeSingle();

    if (managerError) {
      console.error("Password policy status lookup failed:", managerError.message);
      return NextResponse.json(
        { error: "Unable to check your account's password status." },
        { status: 500 }
      );
    }

    if (!manager) {
      return NextResponse.json(
        { error: "Manager account not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      required:
        manager.password_policy_version !== CURRENT_PASSWORD_POLICY_VERSION,
    });
  } catch (error) {
    console.error("Password policy status error:", error);

    return NextResponse.json(
      { error: "Unable to check password status." },
      { status: 500 }
    );
  }
}
