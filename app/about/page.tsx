import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "About Attendance Holder | Founder Aaditya Chaudhari",
  description:
    "Meet Aaditya Chaudhari, Founder and CEO of Attendance Holder (Holdy), an online employee attendance and workforce management platform.",
  alternates: {
    canonical: "https://attendance-holder.vercel.app/about",
  },
};

export default function AboutPage() {
  return (
    <main className="min-h-screen bg-slate-950 px-5 py-16 text-white sm:px-8">
      <div className="mx-auto max-w-3xl">
        <a
          href="/"
          className="text-sm font-semibold text-emerald-400 transition hover:text-emerald-300"
        >
          ← Back to Attendance Holder
        </a>

        <header className="mt-12">
          <p className="text-sm font-bold uppercase tracking-widest text-emerald-400">
            About us
          </p>
          <h1 className="mt-4 text-4xl font-black sm:text-5xl">
            About Attendance Holder
          </h1>
          <p className="mt-6 text-lg leading-8 text-slate-300">
            Attendance Holder, also known as Holdy, is an online workforce
            management platform designed to help businesses manage employee
            attendance, staff records, leave requests, and everyday workforce
            operations.
          </p>
        </header>

        <section className="mt-14 rounded-3xl border border-slate-800 bg-slate-900 p-7 sm:p-9">
          <p className="text-sm font-bold uppercase tracking-widest text-emerald-400">
            Founder &amp; CEO
          </p>
          <h2
            id="founder"
            className="mt-4 text-3xl font-black"
          >
            Aaditya Chaudhari
          </h2>
          <p className="mt-5 leading-8 text-slate-300">
            Aaditya Chaudhari is the Founder and CEO of Attendance Holder
            (Holdy), the platform behind the product&apos;s development and
            vision.
          </p>
        </section>

        <section className="mt-10">
          <h2 className="text-2xl font-bold">Our platform</h2>
          <p className="mt-4 leading-8 text-slate-400">
            Attendance Holder brings attendance tracking, employee
            information, leave management, and workforce tools together in
            one online platform. Its goal is to make everyday workforce
            administration more organized and accessible.
          </p>
        </section>

        <footer className="mt-16 border-t border-slate-800 pt-6 text-sm text-slate-500">
          © 2026 Attendance Holder. All rights reserved.
        </footer>
      </div>
    </main>
  );
}
