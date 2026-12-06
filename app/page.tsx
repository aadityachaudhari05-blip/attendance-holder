"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { supabase } from "@/lib/supabase";

export default function Home() {
  const [checking, setChecking] = useState(true);
  const [managerReady, setManagerReady] = useState(false);
  const [managerUsername, setManagerUsername] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function checkAccount() {
      try {
        const { data: { user }, error: authError } =
          await supabase.auth.getUser();

        if (!active) return;

        if (authError || !user) {
          setChecking(false);
          return;
        }

        const { data: company, error: companyError } = await supabase
          .from("companies")
          .select("id")
          .eq("owner_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!active) return;

        if (companyError) {
          console.error("Company lookup failed:", companyError.message);
          setError("We couldn't load your company. Please refresh the page.");
          setChecking(false);
          return;
        }

        if (company) {
          window.location.replace("/dashboard");
          return;
        }

        const { data: manager } = await supabase
          .from("manager_accounts")
          .select("username")
          .eq("auth_user_id", user.id)
          .maybeSingle();

        if (!active) return;

        setManagerUsername(manager?.username || "");
        setManagerReady(true);
        setChecking(false);
      } catch (err) {
        console.error("Account check failed:", err);
        if (active) setChecking(false);
      }
    }

    checkAccount();

    return () => {
      active = false;
    };
  }, []);

  async function createCompany(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const name = companyName.trim();
    if (!name) return;

    setCreating(true);

    try {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        window.location.href = "/login";
        return;
      }

      const { data: existing, error: lookupError } = await supabase
        .from("companies")
        .select("id")
        .eq("owner_id", user.id)
        .limit(1)
        .maybeSingle();

      if (lookupError) throw lookupError;

      if (existing) {
        window.location.href = "/dashboard";
        return;
      }

      const { error: insertError } = await supabase
        .from("companies")
        .insert({ name, owner_id: user.id });

      if (insertError) throw insertError;

      window.location.href = "/employees";
    } catch (err) {
      console.error("Company creation failed:", err);
      setError(
        err instanceof Error
          ? err.message
          : "We couldn't create your company. Please try again.",
      );
      setCreating(false);
    }
  }

  if (checking) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#080808] text-white">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-[#b88b35] border-t-transparent" />
          <p className="mt-5 text-sm tracking-widest text-[#c9a45c]">
            ATTENDANCE HOLDER
          </p>
          <p className="mt-2 text-xs text-white/50">Preparing your experience...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="ah-landing relative min-h-screen overflow-hidden bg-[#080808] text-white">
      <div className="absolute inset-0">
        <video
          className="ah-video absolute inset-0 h-full w-full object-cover"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/attendance-holder-logo.png"
          aria-hidden="true"
        >
          <source src="/videos/attendance-gold.mp4" type="video/mp4" />
        </video>
        <div className="absolute inset-0 bg-black/65" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/35 to-black/90" />
        <div className="ah-glow absolute -left-40 top-1/4 h-96 w-96 rounded-full bg-[#a87925]/10 blur-[120px]" />
        <div className="ah-glow absolute -right-40 bottom-0 h-96 w-96 rounded-full bg-[#d4a84e]/10 blur-[120px]" />
      </div>

      <div className="relative z-10">
        <header className="mx-auto flex max-w-7xl items-center justify-between border-b border-white/10 px-5 py-5 sm:px-8 lg:px-12">
          <a href="/" aria-label="Attendance Holder home" className="flex items-center">
            <Image
              src="/attendance-holder-logo.png"
              alt="Attendance Holder"
              width={190}
              height={70}
              priority
              className="h-12 w-auto object-contain sm:h-14"
            />
          </a>

          <nav className="flex items-center gap-3 sm:gap-7">
            <a href="#features" className="hidden text-sm text-white/70 transition hover:text-[#e6bd70] sm:block">
              Features
            </a>
            <a href="/about" className="hidden text-sm text-white/70 transition hover:text-[#e6bd70] sm:block">
              About
            </a>
            {managerReady ? (
              <button
                onClick={() => setShowForm(true)}
                className="rounded-full border border-[#c49a4b]/70 px-5 py-2.5 text-sm font-semibold text-[#f0d49b] transition hover:bg-[#c49a4b]/15"
              >
                Set up company
              </button>
            ) : (
              <>
                <a href="/login" className="text-sm font-semibold text-white/85 transition hover:text-[#e6bd70]">
                  Sign in
                </a>
                <a href="/signup" className="rounded-full bg-gradient-to-r from-[#e5c27b] to-[#ad792c] px-4 py-2.5 text-sm font-bold text-black shadow-lg shadow-[#a87925]/20 transition hover:brightness-110 sm:px-6">
                  Get started
                </a>
              </>
            )}
          </nav>
        </header>

        <section className="mx-auto flex min-h-[76vh] max-w-7xl items-center px-6 py-20 sm:px-10 lg:min-h-[78vh] lg:px-16">
          <div className="ah-hero max-w-4xl">
            <div className="mb-8 inline-flex items-center gap-3 rounded-full border border-[#c49a4b]/35 bg-black/35 px-5 py-2.5 backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-[#e6bd70] shadow-[0_0_12px_#e6bd70]" />
              <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-[#e8c987] sm:text-xs">
                The smarter way to manage your workforce
              </span>
            </div>

            <h1 className="max-w-4xl text-5xl font-black leading-[1.08] tracking-tight sm:text-6xl lg:text-8xl">
              Your workforce.
              <span className="ah-gold block">In perfect sync.</span>
            </h1>

            <p className="mt-8 max-w-2xl text-base leading-8 text-white/70 sm:text-lg">
              Bring attendance, employee management, leave tracking and
              workforce insights together in one powerful platform.
              A better way to manage every workday.
            </p>

            <div className="mt-10 flex flex-col gap-4 sm:flex-row">
              {managerReady ? (
                <button
                  onClick={() => setShowForm(true)}
                  className="rounded-full bg-gradient-to-r from-[#e5c27b] to-[#ad792c] px-9 py-4 text-center font-bold text-black shadow-xl shadow-[#a87925]/20 transition hover:-translate-y-1 hover:brightness-110"
                >
                  Create your company →
                </button>
              ) : (
                <>
                  <a
                    href="/signup"
                    className="rounded-full bg-gradient-to-r from-[#e5c27b] to-[#ad792c] px-9 py-4 text-center font-bold text-black shadow-xl shadow-[#a87925]/20 transition hover:-translate-y-1 hover:brightness-110"
                  >
                    Create your free account →
                  </a>
                  <a
                    href="/login"
                    className="rounded-full border border-white/30 bg-black/25 px-9 py-4 text-center font-semibold text-white backdrop-blur-sm transition hover:border-[#d9b568] hover:bg-white/10"
                  >
                    Sign in to your account
                  </a>
                </>
              )}
            </div>

            <div className="mt-12 flex flex-wrap gap-x-8 gap-y-3 text-xs tracking-wide text-white/55 sm:text-sm">
              <span>✦ Employee management</span>
              <span>✦ Attendance tracking</span>
              <span>✦ Intelligent insights</span>
            </div>
          </div>
        </section>

        <section id="features" className="mx-auto grid max-w-7xl gap-4 px-6 pb-20 sm:grid-cols-3 sm:px-10 lg:px-16">
          {[
            {
              number: "01",
              title: "Attendance, simplified",
              description: "Make daily check-ins easier and keep workforce records organised.",
            },
            {
              number: "02",
              title: "Your team, organised",
              description: "Manage employee information and leave from one workspace.",
            },
            {
              number: "03",
              title: "Smarter decisions",
              description: "Explore attendance reports and get help from Holdy AI.",
            },
          ].map((feature) => (
            <article
              key={feature.number}
              className="rounded-2xl border border-white/10 bg-black/35 p-6 backdrop-blur-lg transition duration-300 hover:-translate-y-1 hover:border-[#c49a4b]/50 hover:bg-black/50"
            >
              <span className="text-xs font-bold tracking-[0.2em] text-[#d7b36a]">
                {feature.number}
              </span>
              <h2 className="mt-4 text-xl font-bold">{feature.title}</h2>
              <p className="mt-3 text-sm leading-7 text-white/60">
                {feature.description}
              </p>
            </article>
          ))}
        </section>

        <section id="about" className="border-t border-white/10 px-6 py-8 text-center">
          <p className="text-xs tracking-[0.2em] text-white/45">
            ATTENDANCE HOLDER · BUILT FOR WORKPLACES EVERYWHERE
          </p>
          <p className="mt-3 text-sm text-white/65">
            Founded by <span className="font-semibold text-[#e6bd70]">Aaditya Chaudhari</span> · Founder &amp; CEO
          </p>
          <p className="mt-3 text-xs text-white/35">
            © 2026 Attendance Holder. All rights reserved.
          </p>
        </section>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-5 backdrop-blur-md">
          <form
            onSubmit={createCompany}
            className="w-full max-w-md rounded-3xl border border-[#c49a4b]/40 bg-[#11100d] p-7 shadow-2xl shadow-black"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-bold tracking-[0.2em] text-[#d7b36a]">
                  WELCOME TO ATTENDANCE HOLDER
                </p>
                <h2 className="mt-3 text-2xl font-bold">Set up your company</h2>
                <p className="mt-2 text-sm text-white/55">
                  Your workspace is just one step away.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-2xl text-white/50 hover:text-white"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            {managerUsername && (
              <div className="mt-6 rounded-xl border border-[#c49a4b]/25 bg-[#c49a4b]/10 p-4">
                <p className="text-xs font-semibold tracking-wider text-[#d7b36a]">
                  YOUR MANAGER USERNAME
                </p>
                <p className="mt-1 text-lg font-bold">{managerUsername}</p>
              </div>
            )}

            <label htmlFor="companyName" className="mt-6 block text-sm font-semibold">
              Company name
            </label>
            <input
              id="companyName"
              autoFocus
              required
              maxLength={100}
              value={companyName}
              onChange={(event) => setCompanyName(event.target.value)}
              placeholder="e.g. Your Company"
              className="mt-2 w-full rounded-xl border border-white/15 bg-black/50 px-4 py-3 text-white outline-none placeholder:text-white/30 focus:border-[#d7b36a]"
            />

            {error && (
              <p role="alert" className="mt-4 rounded-lg bg-red-500/10 p-3 text-sm text-red-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={creating}
              className="mt-5 w-full rounded-full bg-gradient-to-r from-[#e5c27b] to-[#ad792c] px-5 py-3 font-bold text-black transition hover:brightness-110 disabled:opacity-50"
            >
              {creating ? "Creating workspace..." : "Create my workspace →"}
            </button>
          </form>
        </div>
      )}

      <style jsx global>{`
        .ah-video {
          animation: ah-video-reveal 1.8s ease-out both;
        }
        .ah-hero {
          animation: ah-hero-enter 1s ease-out both;
        }
        .ah-gold {
          background: linear-gradient(100deg, #fff0c7 0%, #d7ae5b 40%, #a87925 75%, #f4d99b 100%);
          background-clip: text;
          -webkit-background-clip: text;
          color: transparent;
        }
        .ah-glow {
          animation: ah-glow-drift 9s ease-in-out infinite alternate;
        }
        @keyframes ah-video-reveal {
          from { opacity: 0; transform: scale(1.04); }
          to { opacity: 1; transform: scale(1); }
        }
        @keyframes ah-hero-enter {
          from { opacity: 0; transform: translateY(24px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes ah-glow-drift {
          from { transform: translate3d(0, 0, 0); }
          to { transform: translate3d(35px, -25px, 0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .ah-video, .ah-hero, .ah-glow {
            animation: none !important;
          }
        }
      `}</style>
    </main>
  );
}
