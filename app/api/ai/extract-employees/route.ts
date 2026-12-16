import { NextResponse } from "next/server";
import { createWorker } from "tesseract.js";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { requireHoldyAccess } from "@/lib/ai/require-holdy-access";


const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const { normalizedEmail } = await verifyCompanyManager(request);

    const apiKey = process.env.NUMES_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "Holdy AI is not configured." },
        { status: 503 }
      );
    }

    const formData = await request.formData();
    const image = formData.get("image");
    const typedNames = formData.get("names");

    const access = await requireHoldyAccess(
      normalizedEmail,
      formData.get("sessionId")
    );

    if (!access.allowed) {
      return NextResponse.json(
        {
          error: access.error,
          entitlement: access.entitlement,
        },
        { status: access.statusCode }
      );
    }

    if (typeof typedNames !== "string" || typedNames.length > 10000) {
      return NextResponse.json(
        { error: "Invalid employee names." },
        { status: 400 }
      );
    }

    let extractedText = typedNames.trim();

    if (image instanceof File) {
      const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

      if (!allowedTypes.includes(image.type)) {
        return NextResponse.json(
          { error: "Please upload a JPG, PNG, or WebP image." },
          { status: 400 }
        );
      }

      if (image.size === 0 || image.size > MAX_IMAGE_SIZE) {
        return NextResponse.json(
          { error: "Images must be smaller than 5 MB." },
          { status: 400 }
        );
      }

      const worker = await createWorker("eng");

      try {
        const bytes = Buffer.from(await image.arrayBuffer());
        const result = await worker.recognize(bytes);
        extractedText +=
          (extractedText ? "\n" : "") + result.data.text;
      } finally {
        await worker.terminate();
      }
    }

    if (!extractedText.trim()) {
      return NextResponse.json(
        { error: "Enter employee names or upload an image." },
        { status: 400 }
      );
    }

    const numesResponse = await fetch(
      "https://api.numes.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "deepseek/deepseek-v4.1-flash:free",
          messages: [
            {
              role: "system",
              content:
                'Extract employee names from the supplied text. Return valid JSON only in this exact format: {"names":["Name One","Name Two"]}. Include only clearly identifiable names. Preserve spelling. Ignore headings, company names, dates, phone numbers and other text. Remove duplicates. Never invent or guess unclear names.',
            },
            {
              role: "user",
              content: extractedText,
            },
          ],
          temperature: 0.1,
          max_tokens: 2048,
          provider: { allow_fallbacks: true },
          response_format: { type: "json_object" },
        }),
      }
    );

    if (!numesResponse.ok) {
      const errorText = await numesResponse.text();
      console.error("Numes extraction error:", errorText);
      throw new Error("The name extraction service is unavailable.");
    }

    const result = await numesResponse.json();
    const content = result.choices?.[0]?.message?.content;

    if (typeof content !== "string" || !content.trim()) {
      throw new Error("No names were returned.");
    }

    const parsed = JSON.parse(content);

    if (!Array.isArray(parsed.names)) {
      throw new Error("Invalid extraction response.");
    }

    const seen = new Set<string>();
    const names = parsed.names
      .filter(
        (name: unknown): name is string =>
          typeof name === "string" &&
          name.trim().length > 0 &&
          name.trim().length <= 100
      )
      .map((name: string) => name.trim())
      .filter((name: string) => {
        const key = name.toLocaleLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 100);

    return NextResponse.json({
      success: true,
      names,
      count: names.length,
    });
  } catch (error) {
    console.error(
      "Holdy employee extraction error:",
      error instanceof Error ? error.message : String(error)
    );

    const message = error instanceof Error ? error.message : "";

    if (
      message.includes("Authentication") ||
      message.includes("session") ||
      message.includes("manager") ||
      message.includes("company")
    ) {
      return NextResponse.json({ error: message }, { status: 401 });
    }

    return NextResponse.json(
      { error: "Could not recognise employee names. Please try again." },
      { status: 500 }
    );
  }
}
