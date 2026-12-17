import { connection } from "next/server";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: Request) {
  await connection();

  try {
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return NextResponse.json(
        { error: "Google authentication is required." },
        { status: 401 }
      );
    }

    const token = authorization.slice(7).trim();

    const {
      data: { user: googleUser },
      error: googleAuthError,
    } = await supabaseAdmin.auth.getUser(token);

    if (googleAuthError || !googleUser || !googleUser.email) {
      return NextResponse.json(
        { error: "Your Google session is invalid or expired." },
        { status: 401 }
      );
    }

    const providers = googleUser.app_metadata?.providers;
    const isGoogle =
      googleUser.app_metadata?.provider === "google" ||
      (Array.isArray(providers) && providers.includes("google"));

    if (!isGoogle || !googleUser.email_confirmed_at) {
      return NextResponse.json(
        { error: "Please use a verified Google account." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const username =
      typeof body.username === "string" ? body.username.trim() : "";

    if (!username) {
      return NextResponse.json(
        { error: "Please select a manager account." },
        { status: 400 }
      );
    }

    const email = googleUser.email.trim().toLowerCase();

    // The selected manager must belong to this verified Google email.
    const { data: manager, error: managerError } = await supabaseAdmin
      .from("manager_accounts")
      .select("id, username, auth_user_id")
      .eq("normalized_username", username.toLowerCase())
      .eq("normalized_email", email)
      .not("email_verified_at", "is", null)
      .maybeSingle();

    if (managerError) {
      console.error("Selected manager lookup failed:", managerError.message);

      return NextResponse.json(
        { error: "Unable to verify the selected account." },
        { status: 500 }
      );
    }

    if (!manager) {
      return NextResponse.json(
        { error: "That manager account does not belong to your verified Google email." },
        { status: 403 }
      );
    }

    const { data: authData, error: authError } =
      await supabaseAdmin.auth.admin.getUserById(manager.auth_user_id);

    const internalEmail = authData.user?.email;

    if (authError || !internalEmail) {
      return NextResponse.json(
        { error: "Unable to prepare the selected manager account." },
        { status: 500 }
      );
    }

    // Generate a one-time token for the selected manager's existing Auth user.
    const { data: linkData, error: linkError } =
      await supabaseAdmin.auth.admin.generateLink({
        type: "magiclink",
        email: internalEmail,
      });

    const tokenHash = linkData?.properties?.hashed_token;

    if (linkError || !tokenHash) {
      console.error("Manager login token generation failed:", linkError?.message);

      return NextResponse.json(
        { error: "Unable to sign in to the selected manager account." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        token_hash: tokenHash,
        username: manager.username,
      },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("Google manager selection error:", error);

    return NextResponse.json(
      { error: "Unable to complete manager account selection." },
      { status: 500 }
    );
  }
}
