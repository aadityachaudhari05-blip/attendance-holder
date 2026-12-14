import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { CURRENT_PASSWORD_POLICY_VERSION } from "@/lib/password-policy";

async function verifyManager(request: Request) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Authentication required.");
  }

  const accessToken = authorization.slice(7).trim();

  const {
    data: { user },
    error: authError,
  } = await supabaseAdmin.auth.getUser(accessToken);

  if (authError || !user) {
    throw new Error("Your session is invalid or expired.");
  }

  const { data: manager, error: managerError } = await supabaseAdmin
    .from("manager_accounts")
    .select("password_policy_version")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (managerError || !manager) {
    throw new Error("Manager account not found.");
  }

  if (manager.password_policy_version !== CURRENT_PASSWORD_POLICY_VERSION) {
    throw new Error("PASSWORD_UPDATE_REQUIRED");
  }

  const { data: company, error } = await supabaseAdmin
    .from("companies")
    .select("id")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !company) {
    throw new Error("No company was found for this manager.");
  }

  return company;
}

export async function GET(request: Request) {
  try {
    const company = await verifyManager(request);

    const { data, error } = await supabaseAdmin
      .from("leave_notification_settings")
      .select("email_enabled")
      .eq("company_id", company.id)
      .maybeSingle();

    if (error) throw error;

    return NextResponse.json({
      success: true,
      emailEnabled: data?.email_enabled ?? false,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not load notification settings.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const company = await verifyManager(request);
    const body = await request.json();

    if (typeof body.emailEnabled !== "boolean") {
      return NextResponse.json(
        { error: "A valid notification setting is required." },
        { status: 400 }
      );
    }

    const { error } = await supabaseAdmin
      .from("leave_notification_settings")
      .upsert(
        {
          company_id: company.id,
          email_enabled: body.emailEnabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "company_id" }
      );

    if (error) throw error;

    return NextResponse.json({
      success: true,
      emailEnabled: body.emailEnabled,
      message: body.emailEnabled
        ? "Leave email notifications enabled."
        : "Leave email notifications disabled.",
    });
  } catch (error) {
    console.error("Leave notification settings error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not save notification settings.",
      },
      { status: 500 }
    );
  }
}
