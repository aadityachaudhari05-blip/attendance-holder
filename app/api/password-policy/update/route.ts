import { connection } from "next/server";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  CURRENT_PASSWORD_POLICY_VERSION,
  validateManagerPassword,
} from "@/lib/password-policy";

export async function POST(request: Request) {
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
        { error: "Your session is invalid or expired. Please log in again." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const password = typeof body.password === "string" ? body.password : "";

    const validationError = validateManagerPassword(password);

    if (validationError) {
      return NextResponse.json(
        { error: validationError },
        { status: 400 }
      );
    }

    const { data: manager, error: managerError } = await supabaseAdmin
      .from("manager_accounts")
      .select("auth_user_id")
      .eq("auth_user_id", user.id)
      .maybeSingle();

    if (managerError) {
      console.error("Manager lookup failed:", managerError.message);
      return NextResponse.json(
        { error: "Unable to verify your manager account." },
        { status: 500 }
      );
    }

    if (!manager) {
      return NextResponse.json(
        { error: "Manager account not found." },
        { status: 404 }
      );
    }

    const { error: passwordError } =
      await supabaseAdmin.auth.admin.updateUserById(user.id, {
        password,
      });

    if (passwordError) {
      console.error("Password update failed:", passwordError.message);
      return NextResponse.json(
        { error: passwordError.message },
        { status: 400 }
      );
    }

    const { error: policyError } = await supabaseAdmin
      .from("manager_accounts")
      .update({
        password_policy_version: CURRENT_PASSWORD_POLICY_VERSION,
      })
      .eq("auth_user_id", user.id);

    if (policyError) {
      console.error("Password policy completion failed:", policyError.message);
      return NextResponse.json(
        {
          error:
            "Your password changed, but account activation could not be completed. Please submit the same password again.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Your password has been updated successfully.",
    });
  } catch (error) {
    console.error("Password policy update error:", error);

    return NextResponse.json(
      { error: "Unable to update your password. Please try again." },
      { status: 500 }
    );
  }
}
