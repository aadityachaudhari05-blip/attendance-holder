import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

const EXPECTED_AMOUNT = 300000;
const EXPECTED_CURRENCY = "NGN";

export async function POST(request: Request) {
  try {
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    const signature = request.headers.get("x-paystack-signature");

    if (!secretKey || !signature) {
      return NextResponse.json(
        { error: "Invalid webhook configuration." },
        { status: 401 },
      );
    }

    const rawBody = await request.text();

    const expectedSignature = createHmac("sha512", secretKey)
      .update(rawBody)
      .digest("hex");

    const received = Buffer.from(signature, "hex");
    const expected = Buffer.from(expectedSignature, "hex");

    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      return NextResponse.json(
        { error: "Invalid webhook signature." },
        { status: 401 },
      );
    }

    const event = JSON.parse(rawBody);

    if (event.event !== "charge.success") {
      return NextResponse.json({ received: true });
    }

    const transaction = event.data;
    const reference = transaction?.reference;

    if (typeof reference !== "string") {
      return NextResponse.json(
        { error: "Missing payment reference." },
        { status: 400 },
      );
    }

    const { data: payment, error: paymentError } = await supabaseAdmin
      .from("holdy_payments")
      .select("reference, normalized_email, amount_kobo, currency, status")
      .eq("reference", reference)
      .maybeSingle();

    if (paymentError || !payment) {
      console.error("Webhook payment record not found:", reference);
      return NextResponse.json(
        { error: "Payment record not found." },
        { status: 404 },
      );
    }

    if (payment.status === "paid") {
      return NextResponse.json({ received: true, alreadyApplied: true });
    }

    if (
      payment.status !== "pending" ||
      payment.amount_kobo !== EXPECTED_AMOUNT ||
      payment.currency !== EXPECTED_CURRENCY
    ) {
      return NextResponse.json(
        { error: "Payment does not match the expected order." },
        { status: 400 },
      );
    }

    // Independently verify the transaction with Paystack.
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
        },
        cache: "no-store",
      },
    );

    const result = await response.json();
    const verified = result.data;

    if (
      !response.ok ||
      !result.status ||
      verified?.status !== "success" ||
      verified?.reference !== reference ||
      verified?.amount !== EXPECTED_AMOUNT ||
      verified?.currency !== EXPECTED_CURRENCY ||
      String(verified?.customer?.email ?? "").trim().toLowerCase() !==
        payment.normalized_email
    ) {
      console.error("Paystack webhook transaction verification failed:", reference);

      return NextResponse.json(
        { error: "Transaction verification failed." },
        { status: 400 },
      );
    }

    const { error: activationError } = await supabaseAdmin.rpc(
      "holdy_apply_premium_payment",
      { p_reference: reference },
    );

    if (activationError) {
      console.error("Webhook Premium activation failed:", activationError.message);

      return NextResponse.json(
        { error: "Premium activation failed." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      received: true,
      premiumActivated: true,
    });
  } catch (error) {
    console.error("Paystack webhook error:", error);

    return NextResponse.json(
      { error: "Webhook processing failed." },
      { status: 500 },
    );
  }
}
