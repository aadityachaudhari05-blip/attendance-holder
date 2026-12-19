import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { requireHoldyAccess } from "@/lib/ai/require-holdy-access";
import {
  attendanceToolDeclarations,
  executeAttendanceTool,
} from "@/lib/ai/attendance-tools";



const READ_ONLY_TOOLS = new Set([
  "get_today_attendance",
  "get_attendance_summary",
  "get_attendance_trends",
  "get_weekly_attendance_details",
  "get_attendance_by_date",
  "get_absent_employees",
  "get_employee_attendance",
  "list_employees",
]);

const cloudflareTools = attendanceToolDeclarations
  .filter((tool) => READ_ONLY_TOOLS.has(tool.name))
  .map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type ToolCall = {
  id: string;
  function: {
    name: string;
    arguments: string;
  };
};

type Completion = {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: ToolCall[];
    };
  }>;
};

async function callCloudflare(
  messages: Record<string, unknown>[],
  reasoningEffort: "low" | "medium" | "high",
): Promise<Completion> {
  const agentUrl = process.env.HOLDY_AGENT_URL?.replace(/\/+$/, "");
  const agentSecret = process.env.HOLDY_AGENT_SHARED_SECRET;

  if (!agentUrl || !agentSecret) {
    throw new Error("Holdy AI gateway is not configured.");
  }

  const response = await fetch(
    `${agentUrl}/agents/holdy-agent/holdy-ai-gateway/completion`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${agentSecret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "deepseek/deepseek-v4.1-flash:free",
        messages,
        tools: cloudflareTools,
        tool_choice: "auto",
        parallel_tool_calls: false,
        max_tokens: 1400,
        reasoning_effort: reasoningEffort,
        provider: { allow_fallbacks: true },
      }),
      signal: AbortSignal.timeout(90000),
    },
  );

  if (!response.ok) {
    const details = await response.text();
    console.error("Holdy Attendance AI gateway failed:", response.status, details.slice(0, 1000));
    throw new Error(
      response.status === 429
        ? "Attendance Intelligence is temporarily busy. Please try again shortly."
        : "Attendance Intelligence could not respond right now.",
    );
  }

  return response.json() as Promise<Completion>;
}

export async function POST(request: Request) {
  try {
    const { user, company, normalizedEmail } = await verifyCompanyManager(request);

    if (
      !process.env.HOLDY_AGENT_URL ||
      !process.env.HOLDY_AGENT_SHARED_SECRET
    ) {
      throw new Error("Holdy AI gateway is not configured.");
    }

    const body = await request.json();
    const speedMode =
      body.speedMode === "balanced" || body.speedMode === "deep"
        ? body.speedMode
        : "fast";
    const reasoningEffort =
      speedMode === "deep" ? "high" : speedMode === "balanced" ? "medium" : "low";

    const access = await requireHoldyAccess(normalizedEmail, body.sessionId);

    if (!access.allowed) {
      return NextResponse.json(
        {
          error: access.error,
          entitlement: access.entitlement,
        },
        { status: access.statusCode },
      );
    }

    const messages = body.messages;
    const conversationId = body.conversationId;

    if (
      !Array.isArray(messages) ||
      messages.length === 0 ||
      messages.length > 20
    ) {
      return NextResponse.json(
        { error: "Invalid conversation. Please try again." },
        { status: 400 },
      );
    }

    if (body.image) {
      return NextResponse.json(
        { error: "Image questions should use the main Holdy assistant." },
        { status: 400 },
      );
    }

    const validMessages: ChatMessage[] = messages.map((message) => {
      if (
        !message ||
        !["user", "assistant"].includes(message.role) ||
        typeof message.content !== "string" ||
        !message.content.trim() ||
        message.content.length > 10000
      ) {
        throw new Error("Invalid message.");
      }

      return {
        role: message.role,
        content: message.content.trim(),
      };
    });

    if (validMessages[validMessages.length - 1].role !== "user") {
      return NextResponse.json(
        { error: "Your latest message must be a user message." },
        { status: 400 },
      );
    }

    const systemInstruction = `
You are Holdy's Attendance Intelligence AI, a specialist in employee attendance analytics for Attendance Holder.

You are assisting the authenticated manager of "${company.name}".

YOUR RESPONSIBILITIES
- Answer questions about daily, weekly and monthly attendance.
- Analyse custom date ranges.
- Explain Present, Late and Absent statistics.
- Identify employees by their actual registered names.
- Report actual arrival times.
- Explain attendance percentages and trends.
- Prepare clear daily, weekly and monthly attendance summaries.

DATA ACCURACY
- Always retrieve attendance facts using the available tools.
- Supabase is the single source of truth.
- Never invent employee names, attendance records, dates, arrival times, counts or percentages.
- Never estimate missing attendance figures.
- Clearly explain when data is unavailable.
- Distinguish Present from Late.
- Absent employees are calculated from the company's active employee register.
- Use the company's local date and timezone as provided by the tools.
- For requests about the last 7 days, use the weekly attendance details tool when actual employee names are needed.
- For numerical trends, use get_attendance_trends.
- For daily totals, use get_attendance_summary.
- For employee-specific history, use get_employee_attendance.
- Retrieve additional pages when a report indicates more records are available.

SECURITY
- Only discuss "${company.name}".
- Never reveal another company's information.
- You are strictly a read-only attendance assistant.
- Never add, remove, edit or archive employees.
- Never modify attendance records.
- Never export or synchronise spreadsheets.
- Never claim to have performed an action outside your read-only permissions.

CHARTS
- When asked for a chart, use verified attendance trend data.
- Explain the actual figures and suggest the appropriate chart.
- Never fabricate chart values.

RESPONSE STYLE
- Be professional, clear, friendly and concise.
- Use headings and tables when they improve readability.
- Highlight important attendance figures.
- Explain percentages in simple language.
- Answer in the language used by the manager.
`;

    const history: Record<string, unknown>[] = [
      { role: "system", content: systemInstruction },
      ...validMessages,
    ];

    let answer = "";

    for (let round = 0; round < 8; round++) {
      const completion = await callCloudflare(
        history,
        reasoningEffort,
      );

      const assistantMessage = completion.choices?.[0]?.message;

      if (!assistantMessage) {
        throw new Error("Attendance Intelligence returned an empty response.");
      }

      const toolCalls = assistantMessage.tool_calls ?? [];

      if (toolCalls.length === 0) {
        answer = assistantMessage.content?.trim() ?? "";
        break;
      }

      history.push({
        role: "assistant",
        content: assistantMessage.content ?? "",
        tool_calls: toolCalls,
      });

            const toolResults = await Promise.all(
        toolCalls.map(async (call) => {
          const name = call.function?.name ?? "";

          try {
            if (!READ_ONLY_TOOLS.has(name)) {
              throw new Error("This tool is not permitted.");
            }

            const args = JSON.parse(call.function.arguments || "{}");

            if (!args || typeof args !== "object" || Array.isArray(args)) {
              throw new Error("Invalid tool arguments.");
            }

            const result = await executeAttendanceTool(name, args, company);

            return {
              role: "tool",
              tool_call_id: call.id,
              content: JSON.stringify(result),
            };
          } catch (error) {
            console.error(
              `Attendance Intelligence tool ${name} failed:`,
              error instanceof Error ? error.message : String(error),
            );

            return {
              role: "tool",
              tool_call_id: call.id,
              content: JSON.stringify({
                error: "The requested attendance information could not be retrieved.",
              }),
            };
          }
        }),
      );

      history.push(...toolResults);
    }

    if (!answer) {
      throw new Error("Attendance Intelligence could not complete the report.");
    }

    const savedMessages = [
      ...validMessages,
      { role: "assistant" as const, content: answer },
    ];

    const firstUserMessage = savedMessages.find(
      (message) => message.role === "user",
    );

    const title = firstUserMessage
      ? firstUserMessage.content.slice(0, 60)
      : "New Chat";

    let savedConversationId: string | null = null;
    let saved = false;

    try {
      if (typeof conversationId === "string" && conversationId) {
        const { data, error } = await supabaseAdmin
          .from("ai_conversations")
          .update({
            messages: savedMessages,
            title,
            updated_at: new Date().toISOString(),
          })
          .eq("id", conversationId)
          .eq("owner_id", user.id)
          .eq("company_id", company.id)
          .select("id")
          .maybeSingle();

        if (error) throw error;
        if (!data) throw new Error("Conversation not found.");

        savedConversationId = data.id;
      } else {
        const { data, error } = await supabaseAdmin
          .from("ai_conversations")
          .insert({
            owner_id: user.id,
            company_id: company.id,
            title,
            messages: savedMessages,
          })
          .select("id")
          .single();

        if (error) throw error;
        savedConversationId = data.id;
      }

      saved = true;
    } catch (error) {
      console.error(
        "Attendance Intelligence conversation save failed:",
        error instanceof Error ? error.message : String(error),
      );

      savedConversationId =
        typeof conversationId === "string" ? conversationId : null;
    }

    const events = [
      { type: "chunk", text: answer },
      {
        type: "done",
        conversationId: savedConversationId,
        saved,
        warning: saved
          ? undefined
          : "Your answer was generated, but this conversation could not be saved.",
      },
    ];

    return new Response(
      events.map((event) => JSON.stringify(event)).join("\n") + "\n",
      {
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
        },
      },
    );
  } catch (error) {
    console.error(
      "Attendance Intelligence error:",
      error instanceof Error ? error.message : String(error),
    );

    const message =
      error instanceof Error ? error.message : "Unknown error";

    if (
      message.includes("Authentication") ||
      message.includes("session") ||
      message.includes("manager") ||
      message.includes("company")
    ) {
      return NextResponse.json({ error: message }, { status: 401 });
    }

    return NextResponse.json(
      {
        error:
          message === "Holdy AI gateway is not configured."
            ? message
            : "Attendance Intelligence couldn't respond right now. Please try again.",
      },
      { status: 500 },
    );
  }
}
