import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";

const validCategories = ["complaint", "suggestion", "bug", "feedback"];

export async function POST(request: Request) {
  try {
    await verifyCompanyManager(request);

    const apiKey = process.env.BREVO_API_KEY;
    const toEmail = process.env.FEEDBACK_TO_EMAIL;
    const fromEmail = process.env.FEEDBACK_FROM_EMAIL;

    if (!apiKey || !toEmail || !fromEmail) {
      return NextResponse.json(
        { error: "Feedback email is not configured." },
        { status: 500 }
      );
    }

    const body = await request.json();

    const category =
      typeof body.category === "string" &&
      validCategories.includes(body.category)
        ? body.category
        : "feedback";

    const details =
      typeof body.details === "string" ? body.details.trim() : "";

    if (!details || details.length > 2500) {
      return NextResponse.json(
        { error: "Please provide valid feedback details." },
        { status: 400 }
      );
    }

    const emailResponse = await fetch(
      "https://api.brevo.com/v3/smtp/email",
      {
        method: "POST",
        headers: {
          "api-key": apiKey,
          "Content-Type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          sender: {
            name: "Attendance Holder",
            email: fromEmail,
          },
          to: [{ email: toEmail }],
          subject: `Holdy feedback: ${category}`,
          textContent: [
            "New feedback from Attendance Holder / Holdy AI",
            "",
            `Category: ${category}`,
            "",
            "Feedback:",
            details,
          ].join("\n"),
        }),
        signal: AbortSignal.timeout(20000),
      }
    );

    if (!emailResponse.ok) {
      console.error("Brevo email error:", emailResponse.status);

      return NextResponse.json(
        { error: "Could not forward your feedback. Please try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Feedback email error:", error);

    return NextResponse.json(
      { error: "Could not send feedback." },
      { status: 500 }
    );
  }
}
