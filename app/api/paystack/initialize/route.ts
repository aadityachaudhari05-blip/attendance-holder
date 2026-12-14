import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

const AMOUNT_KOBO = 300000;
const CURRENCY = "NGN";

export async function POST(request: Request) {
  try {
    const { normalizedEmail } = await verifyCompanyManager(request);

    // Prevent purchasing another membership while Premium is active.
    const { data: entitlement, error: entitlementError } = await supabaseAdmin
      .from("holdy_entitlements")
      .select("premium_expires_at")
      .eq("normalized_email", normalizedEmail)
      .maybeSingle();

    if (entitlementError) {
      throw new Error("Could not verify your Premium membership.");
    }

    if (
      entitlement?.premium_expires_at &&
      new Date(entitlement.premium_expires_at).getTime() > Date.now()
    ) {
      return NextResponse.json(
        {
          error: "Your Holdy Premium membership is already active.",
          premiumExpiresAt: entitlement.premium_expires_at,
        },
        { status: 409 },
      );
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

    if (!secretKey || !siteUrl) {
      console.error("Paystack server configuration is missing.");

      return NextResponse.json(
        { error: "Payment service is not configured." },
        { status: 503 },
      );
    }

    const reference = `holdy-${randomUUID()}`;

    const { error: insertError } = await supabaseAdmin
      .from("holdy_payments")
      .insert({
        normalized_email: normalizedEmail,
        reference,
        amount_kobo: AMOUNT_KOBO,
        currency: CURRENCY,
        status: "pending",
      });

    if (insertError) {
      console.error("Payment record creation failed:", insertError.message);

      return NextResponse.json(
        { error: "Could not create your payment. Please try again." },
        { status: 500 },
      );
    }

    const response = await fetch(
      "https://api.paystack.co/transaction/initialize",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: normalizedEmail,
          amount: String(AMOUNT_KOBO),
          currency: CURRENCY,
          reference,
          channels: ["card", "apple_pay"],
          callback_url:
            process.env.PAYSTACK_CALLBACK_URL ||
            `${siteUrl}/holdy-premium`,
          metadata: {
            product: "Holdy Premium",
            membership_days: 30,
          },
        }),
        cache: "no-store",
      },
    );

    const result = await response.json();

    if (
      !response.ok ||
      !result.status ||
      !result.data?.access_code
    ) {
      console.error("Paystack initialization failed:", result.message);

      await supabaseAdmin
        .from("holdy_payments")
        .update({ status: "failed" })
        .eq("reference", reference);

      return NextResponse.json(
        { error: "Could not start checkout. Please try again." },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      accessCode: result.data.access_code,
      reference,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Payment initialization failed.";

    const status =
      /authentication|required|session is invalid|verify your email|manager account/i.test(
        message,
      )
        ? 401
        : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
