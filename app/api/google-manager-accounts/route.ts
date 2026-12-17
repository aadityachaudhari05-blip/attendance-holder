import { connection } from "next/server";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

async function getVerifiedGoogleUser(request: Request) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return { user: null, error: "Google authentication is required." };
  }

  const token = authorization.slice(7).trim();

  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(token);

  if (error || !user) {
    return { user: null, error: "Your Google session is invalid or expired." };
  }

  const providers = user.app_metadata?.providers;
  const isGoogle =
    user.app_metadata?.provider === "google" ||
    (Array.isArray(providers) && providers.includes("google"));

  if (!isGoogle || !user.email || !user.email_confirmed_at) {
    return {
      user: null,
      error: "Please sign in using a verified Google account.",
    };
  }

  return { user, error: null };
}

export async function GET(request: Request) {
  await connection();

  try {
    const { user, error } = await getVerifiedGoogleUser(request);

    if (error || !user?.email) {
      return NextResponse.json(
        { error: error || "Google authentication required." },
        { status: 401 }
      );
    }

    const email = user.email.trim().toLowerCase();

    const { data: managers, error: managerError } = await supabaseAdmin
      .from("manager_accounts")
      .select("username")
      .eq("normalized_email", email)
      .not("email_verified_at", "is", null)
      .order("username", { ascending: true });

    if (managerError) {
      console.error("Google manager lookup failed:", managerError.message);

      return NextResponse.json(
        { error: "Unable to find your manager accounts." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        accounts: (managers || []).map((manager) => manager.username),
      },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("Google account-list error:", error);

    return NextResponse.json(
      { error: "Unable to load your manager accounts." },
      { status: 500 }
    );
  }
}
