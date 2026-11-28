import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

const EXPECTED_AMOUNT = 300000;
const EXPECTED_CURRENCY = "NGN";

export async function POST(request: Request) {
  try {
    const { normalizedEmail } = await verifyCompanyManager(request);

    const secretKey = process.env.PAYSTACK_SECRET_KEY;

    if (!secretKey) {
      return NextResponse.json(
        { error: "Payment service is not configured." },
        { status: 503 },
      );
    }

    let body: { reference?: unknown };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request." },
        { status: 400 },
      );
    }

    const reference = body.reference;

    if (
      typeof reference !== "string" ||
      !/^holdy-[0-9a-f-]{36}$/i.test(reference)
    ) {
      return NextResponse.json(
        { error: "Invalid payment reference." },
        { status: 400 },
      );
    }

    const { data: payment, error: paymentError } = await supabaseAdmin
      .from("holdy_payments")
      .select("reference, normalized_email, amount_kobo, currency, status")
      .eq("reference", reference)
      .eq("normalized_email", normalizedEmail)
      .maybeSingle();

    if (paymentError || !payment) {
      return NextResponse.json(
        { error: "Payment record not found." },
        { status: 404 },
      );
    }

    if (payment.status === "paid") {
      const { data: entitlement } = await supabaseAdmin
        .from("holdy_entitlements")
        .select("premium_expires_at")
        .eq("normalized_email", normalizedEmail)
        .maybeSingle();

      return NextResponse.json({
        success: true,
        alreadyApplied: true,
        premiumExpiresAt: entitlement?.premium_expires_at ?? null,
      });
    }

    if (
      payment.status !== "pending" ||
      payment.amount_kobo !== EXPECTED_AMOUNT ||
      payment.currency !== EXPECTED_CURRENCY
    ) {
      return NextResponse.json(
        { error: "This payment cannot be verified." },
        { status: 400 },
      );
    }

    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
      },
    );

    const result = await response.json();
    const transaction = result.data;

    if (!response.ok || !result.status || !transaction) {
      return NextResponse.json(
        { error: "Could not verify payment with the provider." },
        { status: 502 },
      );
    }

    const actualAmount = transaction.amount;
    const requestedAmount = transaction.requested_amount;
    const transactionFees = transaction.fees;

    // Accept either the exact plan price or the exact Paystack
    // fee-inclusive amount, while checking the original requested price.
    const amountMatches =
      requestedAmount === EXPECTED_AMOUNT &&
      Number.isInteger(actualAmount) &&
      actualAmount >= requestedAmount &&
      (
        actualAmount === requestedAmount ||
        (
          Number.isInteger(transactionFees) &&
          actualAmount - requestedAmount === transactionFees
        )
      );

    const checks = {
      transactionStatus: transaction.status,
      actualAmount,
      requestedAmount,
      transactionFees,
      expectedAmount: EXPECTED_AMOUNT,
      actualCurrency: transaction.currency,
      expectedCurrency: EXPECTED_CURRENCY,
      amountMatches,
      referenceMatches: transaction.reference === reference,
      customerEmailMatches:
        String(transaction.customer?.email ?? "").trim().toLowerCase() ===
        normalizedEmail,
    };

    console.log("Holdy Paystack verification diagnostics:", checks);

    if (
      transaction.status !== "success" ||
      transaction.reference !== reference ||
      !amountMatches ||
      transaction.currency !== EXPECTED_CURRENCY ||
      String(transaction.customer?.email ?? "").trim().toLowerCase() !==
        normalizedEmail
    ) {
      return NextResponse.json(
        { error: "Payment has not been confirmed successfully." },
        { status: 402 },
      );
    }

    const { data: activation, error: activationError } =
      await supabaseAdmin.rpc("holdy_apply_premium_payment", {
        p_reference: reference,
      });

    if (activationError) {
      console.error("Premium activation failed:", activationError.message);

      return NextResponse.json(
        {
          error:
            "Payment was verified, but Premium activation needs attention. Please contact support.",
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      premiumExpiresAt: activation?.premium_expires_at ?? null,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Payment verification failed.";

    const status =
      /authentication|required|session is invalid|verify your email|manager account/i.test(
        message,
      )
        ? 401
        : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
