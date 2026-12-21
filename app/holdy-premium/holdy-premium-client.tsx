"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import HoldyNetworkLive from "@/components/holdy-network-live";


type PaymentState =
  | "idle"
  | "starting"
  | "verifying"
  | "success"
  | "error";

export default function HoldyPremiumPage() {
  const [managerEmail, setManagerEmail] = useState("");
  const [accountLoading, setAccountLoading] = useState(true);
  const [paymentState, setPaymentState] = useState<PaymentState>("idle");
  const [message, setMessage] = useState("");
  const [premiumExpiry, setPremiumExpiry] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadAccountAndVerifyPayment() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        if (!cancelled) {
          setAccountLoading(false);
          setMessage("Please sign in to purchase Holdy Premium.");
        }
        return;
      }

      const { data: manager } = await supabase
        .from("manager_accounts")
        .select("contact_email")
        .eq("auth_user_id", session.user.id)
        .maybeSingle();

      if (!cancelled) {
        setManagerEmail(manager?.contact_email ?? session.user.email ?? "");
      }

      // Retrieve the current membership from the server.
      try {
        const statusResponse = await fetch("/api/paystack/status", {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          cache: "no-store",
        });

        const statusResult = await statusResponse.json();

        if (!statusResponse.ok || !statusResult.success) {
          throw new Error(statusResult.error || "Could not check membership.");
        }

        if (!cancelled) {
          setPremiumExpiry(statusResult.premiumExpiresAt ?? "");
        }
      } catch (error) {
        if (!cancelled) {
          setMessage(
            error instanceof Error
              ? error.message
              : "Could not check Premium membership."
          );
          setPaymentState("error");
        }
      }

      if (!cancelled) {
        setAccountLoading(false);
      }

      // Paystack returns the customer with a transaction reference.
      const params = new URLSearchParams(window.location.search);
      const reference = params.get("reference") || params.get("trxref");

      if (!reference) return;

      if (!cancelled) {
        setPaymentState("verifying");
        setMessage("Confirming your payment securely with Paystack...");
      }

      try {
        const response = await fetch("/api/paystack/verify", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ reference }),
        });

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.error || "We could not confirm your payment yet.",
          );
        }

        if (!cancelled) {
          setPaymentState("success");
          setMessage(
            result.alreadyApplied
              ? "Your Premium payment was already confirmed."
              : "Payment confirmed! Your Holdy Premium membership is active.",
          );

          setPremiumExpiry(result.premiumExpiresAt ?? "");

          // Remove the payment reference from the visible URL.
          window.history.replaceState(
            {},
            "",
            window.location.pathname,
          );
        }
      } catch (error) {
        if (!cancelled) {
          setPaymentState("error");
          setMessage(
            error instanceof Error
              ? error.message
              : "Payment verification failed. Please try again.",
          );
        }
      }
    }

    loadAccountAndVerifyPayment();

    return () => {
      cancelled = true;
    };
  }, []);

  async function startPayment() {
    setPaymentState("starting");
    setMessage("Preparing your secure Paystack checkout...");

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        throw new Error("Please sign in before purchasing Premium.");
      }

      const response = await fetch("/api/paystack/initialize", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      const result = await response.json();

      if (!response.ok || !result.success || !result.accessCode) {
        throw new Error(result.error || "Could not start payment.");
      }

      const { default: Paystack } = await import("@paystack/inline-js");
      const popup = new Paystack();

      popup.resumeTransaction(result.accessCode, {
        onSuccess: async (transaction) => {
          setPaymentState("verifying");
          setMessage("Payment received. Verifying securely...");

          try {
            const verifyResponse = await fetch("/api/paystack/verify", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${session.access_token}`,
              },
              body: JSON.stringify({ reference: transaction.reference }),
            });

            const verifyResult = await verifyResponse.json();

            if (!verifyResponse.ok || !verifyResult.success) {
              throw new Error(
                verifyResult.error || "Payment verification failed."
              );
            }

            setPaymentState("success");
            setMessage("Payment confirmed! Your Holdy Premium membership is active.");
            setPremiumExpiry(verifyResult.premiumExpiresAt ?? "");
          } catch (error) {
            setPaymentState("error");
            setMessage(
              error instanceof Error
                ? error.message
                : "Payment verification failed. Please try again."
            );
          }
        },
        onCancel: () => {
          setPaymentState("idle");
          setMessage("Payment cancelled. You can try again whenever you're ready.");
        },
        onError: (error) => {
          setPaymentState("error");
          setMessage(error.message || "Could not open Paystack checkout.");
        },
      });
    } catch (error) {
      setPaymentState("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.",
      );
    }
  }

  const busy =
    paymentState === "starting" || paymentState === "verifying";

  const premiumActive =
    !!premiumExpiry && new Date(premiumExpiry).getTime() > Date.now();

  const daysRemaining = premiumActive
    ? Math.ceil(
        (new Date(premiumExpiry).getTime() - Date.now()) /
          (1000 * 60 * 60 * 24)
      )
    : 0;

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#070817] text-white">
      <div className="pointer-events-none absolute -left-40 top-20 h-96 w-96 rounded-full bg-purple-700/20 blur-[130px]" />
      <div className="pointer-events-none absolute -right-40 top-80 h-96 w-96 rounded-full bg-cyan-500/10 blur-[130px]" />

      <div className="relative mx-auto max-w-6xl px-5 py-8 sm:px-8">
        <header className="flex items-center justify-between">
          <a
            href="/dashboard"
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-gray-300 transition hover:bg-white/10"
          >
            ← Dashboard
          </a>

          <span className="text-sm font-semibold tracking-wide text-purple-200">
            ✨ HOLDY PREMIUM
          </span>
        </header>

        <section className="mx-auto mt-16 max-w-3xl text-center">
          <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-3xl border border-purple-300/30 bg-gradient-to-br from-purple-500/30 to-cyan-400/10 text-4xl shadow-[0_0_55px_rgba(139,92,246,0.25)]">
            ✨
          </div>

          <p className="text-xs font-bold uppercase tracking-[0.35em] text-cyan-300">
            The next level of productivity
          </p>

          <h1 className="mt-4 bg-gradient-to-r from-white via-purple-200 to-cyan-200 bg-clip-text text-4xl font-black tracking-tight text-transparent sm:text-6xl">
            Unlock Holdy Premium
          </h1>

          <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-gray-400">
            Give your business assistant more freedom. Unlock uninterrupted
            access to Holdy AI and its intelligent business tools.
          </p>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {[
              "Advanced AI assistance",
              "Business intelligence",
              "Attendance insights",
              "Priority access",
            ].map((feature) => (
              <span
                key={feature}
                className="rounded-full border border-purple-300/15 bg-purple-400/[0.07] px-4 py-2 text-xs text-purple-100"
              >
                ✓ {feature}
              </span>
            ))}
          </div>
        </section>

        <HoldyNetworkLive />

        <section className="mx-auto mt-10 grid max-w-5xl gap-7 lg:grid-cols-2">
          <div className="relative overflow-hidden rounded-3xl border border-purple-300/25 bg-gradient-to-br from-[#21133d] via-[#111329] to-[#0b172a] p-7 shadow-[0_0_65px_rgba(124,58,237,0.12)] sm:p-9">
            <div className="absolute -right-16 -top-16 h-48 w-48 rounded-full border border-purple-300/10" />
            <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full border border-cyan-300/10" />

            <div className="relative">
              <span className="rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1.5 text-xs font-bold tracking-wider text-cyan-200">
                PREMIUM MEMBERSHIP
              </span>

              <h2 className="mt-8 text-3xl font-black">One month.</h2>
              <h2 className="text-3xl font-black text-purple-200">
                Unlimited possibilities.
              </h2>

              <p className="mt-4 text-sm leading-6 text-gray-400">
                Get 30 days of Holdy Premium after your payment is successfully
                verified.
              </p>

              <div className="mt-9 space-y-5">
                {[
                  ["30-day access", "One month of Premium membership"],
                  ["No daily AI limit", "Use Holdy without the trial timer"],
                  ["Account-wide access", "Share entitlement across linked usernames"],
                  ["Secure checkout", "Your card details stay with the payment provider"],
                ].map(([title, description]) => (
                  <div key={title} className="flex gap-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-purple-400/15 text-sm text-purple-200">
                      ✓
                    </span>
                    <div>
                      <p className="text-sm font-semibold">{title}</p>
                      <p className="mt-1 text-xs text-gray-400">{description}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-10 rounded-2xl border border-white/10 bg-black/20 p-5">
                <p className="text-xs uppercase tracking-widest text-gray-400">
                  Your membership
                </p>
                <p className="mt-2 text-2xl font-black text-white">30 Days</p>
                <p className="mt-1 text-xs text-gray-400">
                  Begins after successful payment verification.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#101225]/90 p-7 shadow-2xl sm:p-9">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-purple-300">
              Secure subscription
            </p>

            <h2 className="mt-3 text-2xl font-black">Choose your country</h2>

            <p className="mt-2 text-sm text-gray-400">
              Select your payment option for a 30-day membership.
            </p>

            <div className="mt-7 space-y-4">
              <div className="rounded-2xl border border-cyan-300 bg-cyan-300/10 p-5 shadow-[0_0_25px_rgba(34,211,238,0.08)]">
                <div className="flex items-center justify-between">
                  <span className="text-3xl">🇳🇬</span>
                  <span className="rounded-full bg-emerald-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    Available
                  </span>
                </div>

                <p className="mt-3 font-bold">Nigeria</p>
                <p className="mt-1 text-xs text-gray-400">
                  Nigerian Naira · NGN
                </p>
                <p className="mt-3 text-3xl font-black text-cyan-200">
                  ₦3,000
                </p>
                <p className="text-xs text-gray-400">30-day membership</p>
              </div>


            </div>

            <button
              type="button"
              onClick={startPayment}
              disabled={busy || accountLoading || !managerEmail || premiumActive}
              className="mt-7 w-full rounded-xl bg-gradient-to-r from-purple-600 to-cyan-500 px-5 py-4 font-bold text-white shadow-[0_0_30px_rgba(139,92,246,0.25)] transition hover:scale-[1.02] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {paymentState === "starting"
                ? "Preparing checkout..."
                : paymentState === "verifying"
                  ? "Verifying payment..."
                  : premiumActive
                    ? "✓ Premium Membership Active"
                    : "💎 Subscribe for ₦3,000"}
            </button>

            {message && (
              <div
                className={`mt-5 rounded-xl border p-4 text-sm ${
                  paymentState === "success"
                    ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-300"
                    : paymentState === "error"
                      ? "border-red-400/20 bg-red-400/10 text-red-300"
                      : "border-cyan-400/20 bg-cyan-400/10 text-cyan-200"
                }`}
              >
                {message}
              </div>
            )}

            {premiumExpiry && (
              <p className="mt-3 text-xs text-gray-400">
                Premium active until:{" "}
                {new Date(premiumExpiry).toLocaleString()}
                {premiumActive && (
                  <span className="mt-2 block text-emerald-300">
                    {daysRemaining} {daysRemaining === 1 ? "day" : "days"} remaining.
                    You can subscribe again after your membership expires.
                  </span>
                )}
              </p>
            )}

            <div className="mt-5 flex items-start gap-3 rounded-xl border border-emerald-400/10 bg-emerald-400/[0.04] p-4">
              <span className="text-lg">🔒</span>
              <p className="text-xs leading-5 text-gray-400">
                Your card details are collected securely by Paystack.
                Attendance Holder never stores your card number or CVV.
              </p>
            </div>

            <p className="mt-5 text-center text-[11px] text-gray-500">
              {accountLoading
                ? "Checking account..."
                : managerEmail
                  ? `Signed in as ${managerEmail}`
                  : "Please sign in to manage your membership."}
            </p>
          </div>
        </section>

        <footer className="pb-8 pt-14 text-center text-xs text-gray-600">
          Holdy Premium · Attendance Holder
        </footer>
      </div>
    </main>
  );
}
