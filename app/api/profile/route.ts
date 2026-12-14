import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { CURRENT_PASSWORD_POLICY_VERSION } from "@/lib/password-policy";

async function getManager(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return { error: "Authentication required.", status: 401 as const };
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    return { error: "Authentication required.", status: 401 as const };
  }

  const {
    data: { user },
    error: authError,
  } = await supabaseAdmin.auth.getUser(token);

  if (authError || !user) {
    return {
      error: "Your session is invalid or expired. Please log in again.",
      status: 401 as const,
    };
  }

  const { data: manager, error: managerError } = await supabaseAdmin
    .from("manager_accounts")
    .select("password_policy_version")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (managerError || !manager) {
    return { error: "Manager profile not found.", status: 404 as const };
  }

  if (manager.password_policy_version !== CURRENT_PASSWORD_POLICY_VERSION) {
    return {
      error: "Please update your password to continue.",
      status: 403 as const,
    };
  }

  return { user };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await getManager(request);

    if ("error" in auth) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const { data: manager, error } = await supabaseAdmin
      .from("manager_accounts")
      .select("id, full_name, username, avatar_url")
      .eq("auth_user_id", auth.user.id)
      .maybeSingle();

    if (error || !manager) {
      return NextResponse.json(
        { error: "Manager profile not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ profile: manager });
  } catch (error) {
    console.error("Profile fetch error:", error);
    return NextResponse.json(
      { error: "Unable to load your profile." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await getManager(request);

    if ("error" in auth) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const body = await request.json();
    const username = String(body.username || "").trim();

    if (
      username.length < 6 ||
      username.length > 40 ||
      !/[a-zA-Z]/.test(username) ||
      !/[0-9].*[0-9]/.test(username) ||
      /\s/.test(username)
    ) {
      return NextResponse.json(
        {
          error:
            "Username must have 6–40 characters, one letter and two numbers. Spaces are not allowed.",
        },
        { status: 400 }
      );
    }

    const { data: manager, error: lookupError } = await supabaseAdmin
      .from("manager_accounts")
      .select("id, username")
      .eq("auth_user_id", auth.user.id)
      .maybeSingle();

    if (lookupError || !manager) {
      return NextResponse.json(
        { error: "Manager profile not found." },
        { status: 404 }
      );
    }

    if (manager.username === username) {
      return NextResponse.json({
        success: true,
        message: "Your username is unchanged.",
        username: manager.username,
      });
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from("manager_accounts")
      .update({ username })
      .eq("auth_user_id", auth.user.id)
      .select("username")
      .single();

    if (updateError) {
      if (updateError.code === "23505") {
        return NextResponse.json(
          { error: "That username is already taken. Please choose another." },
          { status: 409 }
        );
      }

      console.error("Profile update error:", updateError.message);
      return NextResponse.json(
        { error: "Unable to update your username. Please try again." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Username updated successfully.",
      username: updated.username,
    });
  } catch (error) {
    console.error("Profile update error:", error);
    return NextResponse.json(
      { error: "Unable to update your profile." },
      { status: 500 }
    );
  }
}
