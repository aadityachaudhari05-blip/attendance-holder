import { Suspense } from "react";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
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
  metadataBase: new URL("https://attendanceholder.com"),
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
      "@id": "https://attendanceholder.com/#organization",
      "name": "Attendance Holder",
      "alternateName": "Holdy",
      "url": "https://attendanceholder.com/",
      "logo": "https://attendanceholder.com/attendance-holder-logo.png",
      "description": "Attendance Holder (Holdy) helps businesses manage employee attendance, staff records, leave requests, and workforce operations online.",
      "founder": {
        "@id": "https://attendanceholder.com/about#founder"
      }
    },
    {
      "@type": "Person",
      "@id": "https://attendanceholder.com/about#founder",
      "name": "Aaditya Chaudhari",
      "jobTitle": "Founder & CEO",
      "worksFor": {
        "@id": "https://attendanceholder.com/#organization"
      }
    }
  ]
};

export default function RootLayout({ children }: any) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <meta name="google-adsense-account" content="ca-pub-2825926639451001" />
      </head>
      <body className="min-h-full flex flex-col">
        <Script
          id="adsense-script"
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2825926639451001"
          crossOrigin="anonymous"
          strategy="beforeInteractive"
          data-ad-client="ca-pub-2825926639451001"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationStructuredData).replace(/</g, "\u003c"),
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
