import { NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { getGoogleOAuthClient, GOOGLE_SHEETS_SCOPE } from "@/lib/google/oauth";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";


export async function GET(request: Request) {
  try {
    const { user, company } = await verifyCompanyManager(request);

    const state = randomBytes(32).toString("hex");
    const stateHash = createHash("sha256").update(state).digest("hex");

    await supabaseAdmin
      .from("google_oauth_states")
      .delete()
      .lt("expires_at", new Date().toISOString());

    const { error } = await supabaseAdmin
      .from("google_oauth_states")
      .insert({
        state_hash: stateHash,
        company_id: company.id,
        user_id: user.id,
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      });

    if (error) {
      throw new Error("Could not prepare Google authentication.");
    }

    const oauthClient = getGoogleOAuthClient();

    const authorizationUrl = oauthClient.generateAuthUrl({
      access_type: "offline",
      prompt: "consent",
      scope: [GOOGLE_SHEETS_SCOPE],
      state,
    });

    return NextResponse.json({ authorizationUrl });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Google connection failed.";

    return NextResponse.json({ error: message }, { status: 401 });
  }
}
