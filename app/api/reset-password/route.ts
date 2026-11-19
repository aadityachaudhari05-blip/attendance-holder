import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { sendPasswordResetEmail } from "@/lib/mailer";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const username = String(body.username || "").trim().toLowerCase();
    const email = String(body.email || "").trim().toLowerCase();

    if (!username || !email) {
      return NextResponse.json(
        { error: "Please enter both your username and email address." },
        { status: 400 }
      );
    }

    const genericMessage =
      "If the username and registered email address match a verified account, a password-reset link will be sent to that email address.";

    const { data: manager, error: managerError } = await supabaseAdmin
      .from("manager_accounts")
      .select("auth_user_id, contact_email, email_verified_at")
      .eq("normalized_username", username)
      .eq("normalized_email", email)
      .maybeSingle();

    if (managerError || !manager || !manager.email_verified_at) {
      return NextResponse.json({ message: genericMessage });
    }

    const { data: authData, error: authError } =
      await supabaseAdmin.auth.admin.getUserById(manager.auth_user_id);

    if (authError || !authData.user?.email) {
      console.error("Password reset account lookup failed.");
      return NextResponse.json({ message: genericMessage });
    }

    const { data: linkData, error: linkError } =
      await supabaseAdmin.auth.admin.generateLink({
        type: "recovery",
        email: authData.user.email,
      });

    if (linkError || !linkData.properties.hashed_token) {
      console.error("Password reset link generation failed.");
      return NextResponse.json({ message: genericMessage });
    }

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

    if (!siteUrl) {
      throw new Error("NEXT_PUBLIC_SITE_URL is missing.");
    }

    const resetLink = new URL("/auth/complete", siteUrl);
    resetLink.searchParams.set(
      "token_hash",
      linkData.properties.hashed_token
    );
    resetLink.searchParams.set("type", "recovery");

    await sendPasswordResetEmail(
      manager.contact_email,
      resetLink.toString()
    );

    return NextResponse.json({ message: genericMessage });
  } catch (error) {
    console.error("Password reset request failed:", error);

    return NextResponse.json(
      { error: "Unable to process your request. Please try again later." },
      { status: 500 }
    );
  }
}
