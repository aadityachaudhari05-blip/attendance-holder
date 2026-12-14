import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { CURRENT_PASSWORD_POLICY_VERSION } from "@/lib/password-policy";

export async function GET(request: NextRequest) {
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

    const username = (
      request.nextUrl.searchParams.get("username") || ""
    ).trim();

    if (
      username.length < 6 ||
      username.length > 40 ||
      !/[a-zA-Z]/.test(username) ||
      !/[0-9].*[0-9]/.test(username) ||
      /\s/.test(username)
    ) {
      return NextResponse.json(
        { error: "Please enter a valid username." },
        { status: 400 }
      );
    }

    const { data: manager, error: managerError } = await supabaseAdmin
      .from("manager_accounts")
      .select("id, password_policy_version")
      .eq("auth_user_id", user.id)
      .maybeSingle();

    if (managerError || !manager) {
      return NextResponse.json(
        { error: "Manager profile not found." },
        { status: 404 }
      );
    }

    if (manager.password_policy_version !== CURRENT_PASSWORD_POLICY_VERSION) {
      return NextResponse.json(
        { error: "Please update your password to continue." },
        { status: 403 }
      );
    }

    const { data: existing, error: lookupError } = await supabaseAdmin
      .from("manager_accounts")
      .select("id")
      .eq("normalized_username", username.toLowerCase())
      .neq("auth_user_id", user.id)
      .maybeSingle();

    if (lookupError) {
      console.error("Username availability error:", lookupError.message);
      return NextResponse.json(
        { error: "Unable to check username availability." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      available: !existing,
      message: existing
        ? "That username is already taken."
        : "Username is available.",
    });
  } catch (error) {
    if (
      error instanceof Error &&
      "digest" in error &&
      error.digest === "NEXT_PRERENDER_INTERRUPTED"
    ) {
      throw error;
    }

    console.error("Username check error:", error);
    return NextResponse.json(
      { error: "Unable to check username availability." },
      { status: 500 }
    );
  }
}
