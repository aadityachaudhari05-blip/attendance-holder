import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: Request) {
  try {
    const { user, company } = await verifyCompanyManager(request);

    const { data, error } = await supabaseAdmin
      .from("ai_conversations")
      .select("id, title, messages, created_at, updated_at")
      .eq("owner_id", user.id)
      .eq("company_id", company.id)
      .order("updated_at", { ascending: false });

    if (error) throw error;

    return NextResponse.json({ conversations: data ?? [] });
  } catch (error) {
    const e = error as { message?: string; code?: string; details?: string; hint?: string };
    console.error("Load conversations error:", {
      message: e.message ?? String(error),
      code: e.code,
      details: e.details,
      hint: e.hint,
    });
    return NextResponse.json(
      { error: "Could not load your chat history." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { user, company } = await verifyCompanyManager(request);

    const { data, error } = await supabaseAdmin
      .from("ai_conversations")
      .insert({
        owner_id: user.id,
        company_id: company.id,
        title: "New Chat",
        messages: [],
      })
      .select("id, title, messages, created_at, updated_at")
      .single();

    if (error) throw error;

    return NextResponse.json({ conversation: data });
  } catch (error) {
    console.error("Create conversation error:", error);
    return NextResponse.json(
      { error: "Could not create a new chat." },
      { status: 500 }
    );
  }
}
