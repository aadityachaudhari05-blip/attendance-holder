import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import AccountSessionRecorder from "@/components/account-session-recorder";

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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">\n        <AccountSessionRecorder />\n        {children}\n      </body>
    </html>
  );
}
