import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";

const MODEL = "@cf/zai-org/glm-4.7-flash";

type Stage = "idle" | "collect_details" | "confirm" | "ready_to_send";
type Category = "complaint" | "suggestion" | "bug" | "feedback";

const stages: Stage[] = ["idle", "collect_details", "confirm", "ready_to_send"];
const categories: Category[] = ["complaint", "suggestion", "bug", "feedback"];

export async function POST(request: Request) {
  try {
    await verifyCompanyManager(request);

    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const apiToken = process.env.CLOUDFLARE_API_TOKEN;

    if (!accountId || !apiToken) {
      return NextResponse.json(
        { error: "Cloudflare AI is not configured." },
        { status: 500 }
      );
    }

    const body = await request.json();
    const message = typeof body.message === "string" ? body.message.trim() : "";
    const state = body.state ?? {};

    if (!message || message.length > 3000) {
      return NextResponse.json(
        { error: "Please enter a valid message." },
        { status: 400 }
      );
    }

    const stage: Stage = stages.includes(state.stage) ? state.stage : "idle";
    const category: Category = categories.includes(state.category)
      ? state.category
      : "feedback";

    const previousDetails =
      typeof state.details === "string" ? state.details.slice(0, 2500) : "";

    const previousSummary =
      typeof state.summary === "string" ? state.summary.slice(0, 1200) : "";

    const result = (
      nextStage: Stage,
      nextCategory: Category,
      details: string,
      summary: string,
      reply: string,
      readyToSend = false
    ) =>
      NextResponse.json({
        handled: true,
        stage: nextStage,
        category: nextCategory,
        details,
        summary,
        reply,
        readyToSend,
      });

    // Collect the explanation and immediately prepare the forwarding button.
    if (stage === "collect_details" || stage === "confirm") {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);

      try {
        const response = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/v1/chat/completions`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiToken}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: MODEL,
              messages: [
                {
                  role: "system",
                  content:
                    "Summarize the user's product complaint or feedback in one concise sentence. Preserve the exact meaning and important details. Do not ask questions, give advice, troubleshoot, or invent information. Return only the summary.",
                },
                {
                  role: "user",
                  content: `Previous explanation: ${previousDetails}\nAdditional explanation: ${message}`,
                },
              ],
              max_completion_tokens: 120,
              temperature: 0.1,
              chat_template_kwargs: { enable_thinking: false },
            }),
            signal: controller.signal,
          }
        );

        if (!response.ok) {
          console.error("Cloudflare summary error:", response.status);
          return NextResponse.json(
            { error: "Could not summarize your feedback. Please try again." },
            { status: 502 }
          );
        }

        const data = await response.json();
        const content = data.choices?.[0]?.message?.content;

        const summary =
          typeof content === "string" && content.trim()
            ? content.trim().slice(0, 1200)
            : message.slice(0, 1200);

        const details = [previousDetails, message]
          .filter(Boolean)
          .join("\n")
          .slice(0, 2500);

        return result(
          "ready_to_send",
          category,
          details,
          summary,
          "I've summarized your feedback. Please review it below. You can forward it to the developer using the button.",
          true
        );
      } finally {
        clearTimeout(timeout);
      }
    }

    // The button, not a typed "yes", controls email forwarding.
    if (stage === "ready_to_send") {
      if (/^(cancel|cancel feedback|discard feedback)$/i.test(message)) {
        return result(
          "idle",
          "feedback",
          "",
          "",
          "No problem. Your feedback has not been forwarded."
        );
      }

      // Allow unrelated messages to continue to normal Holdy chat.
      return NextResponse.json({
        handled: false,
        stage: "ready_to_send",
        category,
        details: previousDetails,
        summary: previousSummary,
        reply: "",
        readyToSend: true,
      });
    }

    // Recognize feedback expressions without interrupting ordinary chat.
    const feedbackIntent =
      /\b(complaint|complain|suggestion|feedback|bug report|report a bug|something is not working|something isn't working|not working|problem with|issue with|my ai is slow|my ai is too slow|ai is too slow|ai responds slowly|ai is not speaking fast|ai isn't speaking fast)\b/i.test(message);

    if (!feedbackIntent) {
      return NextResponse.json({
        handled: false,
        stage: "idle",
        category: "feedback",
        details: "",
        summary: "",
        reply: "",
        readyToSend: false,
      });
    }

    const nextCategory: Category =
      /\b(suggestion|idea|improvement)\b/i.test(message)
        ? "suggestion"
        : /\b(bug|error|crash)\b/i.test(message)
          ? "bug"
          : /\b(complaint|complain)\b/i.test(message)
            ? "complaint"
            : "feedback";

    return result(
      "collect_details",
      nextCategory,
      "",
      "",
      "I'm sorry to hear that. Please tell me what went wrong. I'm listening."
    );
  } catch (error) {
    console.error("Feedback assistant error:", error);
    return NextResponse.json(
      { error: "Could not process your feedback." },
      { status: 500 }
    );
  }
}
