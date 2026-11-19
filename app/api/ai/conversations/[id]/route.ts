import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const { user, company } = await verifyCompanyManager(request);
    const { id } = await context.params;

    const { data, error } = await supabaseAdmin
      .from("ai_conversations")
      .select("id, title, messages, created_at, updated_at")
      .eq("id", id)
      .eq("owner_id", user.id)
      .eq("company_id", company.id)
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: "Conversation not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ conversation: data });
  } catch (error) {
    console.error("Get conversation error:", error);
    return NextResponse.json(
      { error: "Could not open this conversation." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { user, company } = await verifyCompanyManager(request);
    const { id } = await context.params;
    const body = await request.json();
    const messages = body.messages;

    if (
      !Array.isArray(messages) ||
      messages.length === 0 ||
      messages.length > 100 ||
      messages.some(
        (message) =>
          !message ||
          !["user", "assistant"].includes(message.role) ||
          typeof message.content !== "string" ||
          !message.content.trim() ||
          message.content.length > 10000
      )
    ) {
      return NextResponse.json(
        { error: "Invalid conversation messages." },
        { status: 400 }
      );
    }

    const firstUserMessage = messages.find(
      (message) => message.role === "user"
    );
    const title = firstUserMessage
      ? firstUserMessage.content.trim().slice(0, 60)
      : "New Chat";

    const { data, error } = await supabaseAdmin
      .from("ai_conversations")
      .update({
        messages,
        title,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("owner_id", user.id)
      .eq("company_id", company.id)
      .select("id, title, messages, created_at, updated_at")
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return NextResponse.json(
        { error: "Conversation not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ conversation: data });
  } catch (error) {
    console.error("Save conversation error:", error);
    return NextResponse.json(
      { error: "Could not save this conversation." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const { user, company } = await verifyCompanyManager(request);
    const { id } = await context.params;

    const { data, error } = await supabaseAdmin
      .from("ai_conversations")
      .delete()
      .eq("id", id)
      .eq("owner_id", user.id)
      .eq("company_id", company.id)
      .select("id")
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return NextResponse.json(
        { error: "Conversation not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Delete conversation error:", error);
    return NextResponse.json(
      { error: "Could not delete this conversation." },
      { status: 500 }
    );
  }
}
