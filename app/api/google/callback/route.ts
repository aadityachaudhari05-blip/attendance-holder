import { connection, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { google } from "googleapis";
import { getGoogleOAuthClient } from "@/lib/google/oauth";
import { encryptGoogleToken } from "@/lib/google/token-encryption";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { CURRENT_PASSWORD_POLICY_VERSION } from "@/lib/password-policy";


export async function GET(request: Request) {
  await connection();
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    "https://attendance-holder.vercel.app"
  ).replace(/\/$/, "");

  try {
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");

    if (!code || !state) {
      throw new Error("Google authentication response is incomplete.");
    }

    const stateHash = createHash("sha256").update(state).digest("hex");

    const { data: savedState, error: stateError } = await supabaseAdmin
      .from("google_oauth_states")
      .select("id, company_id, user_id, expires_at")
      .eq("state_hash", stateHash)
      .maybeSingle();

    if (
      stateError ||
      !savedState ||
      new Date(savedState.expires_at).getTime() < Date.now()
    ) {
      throw new Error("Google authentication expired. Please try again.");
    }

    const { data: manager, error: managerError } = await supabaseAdmin
      .from("manager_accounts")
      .select("password_policy_version")
      .eq("auth_user_id", savedState.user_id)
      .maybeSingle();

    if (
      managerError ||
      !manager ||
      manager.password_policy_version !== CURRENT_PASSWORD_POLICY_VERSION
    ) {
      throw new Error("Please update your manager password before connecting Google.");
    }

    await supabaseAdmin
      .from("google_oauth_states")
      .delete()
      .eq("id", savedState.id);

    const oauthClient = getGoogleOAuthClient();
    const { tokens } = await oauthClient.getToken(code);

    if (!tokens.refresh_token) {
      throw new Error("Google did not provide a refresh token. Please reconnect and approve access.");
    }

    oauthClient.setCredentials(tokens);

    const sheets = google.sheets({
      version: "v4",
      auth: oauthClient,
    });

    const spreadsheet = await sheets.spreadsheets.create({
      requestBody: {
        properties: {
          title: "Attendance Holder - Company Attendance",
        },
        sheets: [
          {
            properties: {
              title: "Attendance",
            },
          },
        ],
      },
    });

    const spreadsheetId = spreadsheet.data.spreadsheetId;

    if (!spreadsheetId) {
      throw new Error("Google could not create the spreadsheet.");
    }

    const encryptedToken = encryptGoogleToken(tokens.refresh_token);

    const { error: saveError } = await supabaseAdmin
      .from("company_google_sheets")
      .upsert(
        {
          company_id: savedState.company_id,
          spreadsheet_id: spreadsheetId,
          refresh_token_encrypted: encryptedToken.encrypted,
          refresh_token_iv: encryptedToken.iv,
          refresh_token_tag: encryptedToken.tag,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "company_id" }
      );

    if (saveError) {
      throw new Error("Could not securely save the Google connection.");
    }

    return NextResponse.redirect(`${siteUrl}/employees?google=connected`);
  } catch (error) {
    console.error("Google callback error:", error);

    return NextResponse.redirect(
      `${siteUrl}/employees?google_error=connection_failed`
    );
  }
}
