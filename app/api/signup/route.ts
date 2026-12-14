import { NextRequest, NextResponse } from "next/server";
import { randomBytes, createHash, randomUUID } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { sendVerificationEmail } from "@/lib/mailer";
import { CURRENT_PASSWORD_POLICY_VERSION } from "@/lib/password-policy";


export async function POST(request: NextRequest) {
  let authUserId: string | null = null;
  let managerAccountId: string | null = null;

  try {
    const body = await request.json();

    const fullName = String(body.fullName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    const age = Number(body.age);

    if (!fullName || !email || !username || !password || !body.age) {
      return NextResponse.json(
        { error: "Please complete all registration fields." },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (!Number.isInteger(age) || age < 1 || age > 120) {
      return NextResponse.json(
        { error: "Please enter a valid age." },
        { status: 400 }
      );
    }

    if (
      username.length < 6 ||
      !/[a-zA-Z]/.test(username) ||
      !/[0-9].*[0-9]/.test(username) ||
      /\s/.test(username)
    ) {
      return NextResponse.json(
        {
          error:
            "Username must have at least 6 characters, one letter and two numbers. Spaces are not allowed.",
        },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must contain at least 6 characters." },
        { status: 400 }
      );
    }

    if (/\s/.test(password)) {
      return NextResponse.json(
        { error: "Password must not contain spaces." },
        { status: 400 }
      );
    }

    if (!/[^a-zA-Z0-9]/.test(password)) {
      return NextResponse.json(
        { error: "Password must contain at least one special character." },
        { status: 400 }
      );
    }

    const accountId = randomUUID();

    // This internal email is only used by Supabase Auth.
    // The manager's real email is stored separately.
    const authEmail = `manager-${accountId}@accounts.attendance-holder.vercel.app`;

    const { data: authData, error: authError } =
      await supabaseAdmin.auth.admin.createUser({
        email: authEmail,
        password,
        email_confirm: true,
      });

    if (authError || !authData.user) {
      console.error("Manager Auth creation failed:", authError?.message);

      return NextResponse.json(
        { error: "Unable to create the manager account. Please try again." },
        { status: 500 }
      );
    }

    authUserId = authData.user.id;

    const { data: managerData, error: managerError } =
      await supabaseAdmin
        .from("manager_accounts")
        .insert({
          auth_user_id: authUserId,
          full_name: fullName,
          contact_email: email,
          age,
          username,
          password_policy_version: CURRENT_PASSWORD_POLICY_VERSION,
        })
        .select("id")
        .single();

    if (managerError || !managerData) {
      console.error("Manager record creation failed:", managerError?.message);

      await supabaseAdmin.auth.admin.deleteUser(authUserId);
      authUserId = null;

      const message = managerError?.message || "";

      if (managerError?.code === "23505") {
        return NextResponse.json(
          { error: "That username is already taken. Please choose another." },
          { status: 409 }
        );
      }

      if (message.includes("five-account limit")) {
        return NextResponse.json(
          {
            error:
              "This email address has reached its five-manager-account limit.",
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        { error: "Unable to save your manager account. Please try again." },
        { status: 500 }
      );
    }

    managerAccountId = managerData.id;

    // Generate a random, single-use verification token.
    const token = randomBytes(32).toString("hex");

    const tokenHash = createHash("sha256")
      .update(token)
      .digest("hex");

    const expiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1000
    ).toISOString();

    const { error: verificationError } = await supabaseAdmin
      .from("manager_email_verifications")
      .insert({
        manager_account_id: managerAccountId,
        token_hash: tokenHash,
        expires_at: expiresAt,
      });

    if (verificationError) {
      throw new Error("Unable to create the email verification record.");
    }

    await sendVerificationEmail(email, token);

    return NextResponse.json({
      success: true,
      message:
        "Registration received! Please check your email to verify your account.",
    });
  } catch (error) {
    console.error(
      "Signup error:",
      error instanceof Error ? error.message : "Unknown error"
    );

    // Clean up incomplete accounts if registration fails.
    if (managerAccountId) {
      await supabaseAdmin
        .from("manager_accounts")
        .delete()
        .eq("id", managerAccountId);
    }

    if (authUserId) {
      await supabaseAdmin.auth.admin.deleteUser(authUserId);
    }

    return NextResponse.json(
      {
        error:
          "Registration could not be completed. Please try again.",
      },
      { status: 500 }
    );
  }
}
