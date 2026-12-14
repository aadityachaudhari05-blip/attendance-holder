import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import AccountSessionRecorder from "@/components/account-session-recorder";
import ManagerPasswordPolicyGate from "@/components/manager-password-policy-gate";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://attendance-holder.vercel.app"),
  title: "Attendance Holder | Smart Employee Attendance Management",
  description:
    "Attendance Holder (Holdy) helps businesses manage employee attendance, staff records, leave requests, and workforce operations online.",
  applicationName: "Attendance Holder",
  keywords: [
    "Attendance Holder",
    "Holdy",
    "employee attendance management",
    "staff attendance tracking",
    "employee leave management",
    "workforce management",
  ],
  verification: {
    google: "zF22dXRv4I5DAvTKsqPu635qZsEiHkPSAu8lcIIh5V8",
  },
};

const organizationStructuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://attendance-holder.vercel.app/#organization",
      "name": "Attendance Holder",
      "alternateName": "Holdy",
      "url": "https://attendance-holder.vercel.app/",
      "logo": "https://attendance-holder.vercel.app/attendance-holder-logo.png",
      "description": "Attendance Holder (Holdy) helps businesses manage employee attendance, staff records, leave requests, and workforce operations online.",
      "founder": {
        "@id": "https://attendance-holder.vercel.app/about#founder"
      }
    },
    {
      "@type": "Person",
      "@id": "https://attendance-holder.vercel.app/about#founder",
      "name": "Aaditya Chaudhari",
      "jobTitle": "Founder & CEO",
      "worksFor": {
        "@id": "https://attendance-holder.vercel.app/#organization"
      }
    }
  ]
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationStructuredData).replace(/</g, "\\u003c"),
          }}
        />
        <AccountSessionRecorder />
        <Suspense
          fallback={
            <main className="min-h-screen flex items-center justify-center bg-slate-50">
              Securing your account...
            </main>
          }
        >
          <ManagerPasswordPolicyGate>
            {children}
          </ManagerPasswordPolicyGate>
        </Suspense>
      </body>
    </html>
  );
}
