import { NextRequest, NextResponse } from "next/server";
import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";


export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");

  if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
    return NextResponse.redirect(
      new URL("/login?verification=invalid", request.url)
    );
  }

  const tokenHash = createHash("sha256")
    .update(token)
    .digest("hex");

  const { data: accountId, error: verifyError } =
    await supabaseAdmin.rpc("verify_manager_email", {
      p_token_hash: tokenHash,
    });

  if (verifyError || !accountId) {
    console.error("Verification failed:", verifyError?.message);

    return NextResponse.redirect(
      new URL("/login?verification=invalid", request.url)
    );
  }

  const { data: manager, error: managerError } = await supabaseAdmin
    .from("manager_accounts")
    .select("auth_user_id")
    .eq("id", accountId)
    .single();

  if (managerError || !manager) {
    return NextResponse.redirect(
      new URL("/login?verification=failed", request.url)
    );
  }

  const { data: authData, error: authError } =
    await supabaseAdmin.auth.admin.getUserById(manager.auth_user_id);

  const authEmail = authData.user?.email;

  if (authError || !authEmail) {
    return NextResponse.redirect(
      new URL("/login?verification=failed", request.url)
    );
  }

  const { data: linkData, error: linkError } =
    await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: authEmail,
    });

  const tokenHashForLogin = linkData?.properties?.hashed_token;

  if (linkError || !tokenHashForLogin) {
    console.error("Login link generation failed:", linkError?.message);

    return NextResponse.redirect(
      new URL("/login?verification=failed", request.url)
    );
  }

  const loginUrl = new URL("/auth/complete", request.url);

  loginUrl.searchParams.set("token_hash", tokenHashForLogin);
  loginUrl.searchParams.set("type", "magiclink");

  return NextResponse.redirect(loginUrl);
}
