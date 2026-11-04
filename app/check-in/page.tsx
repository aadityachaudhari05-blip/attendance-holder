"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

type CheckInResponse = {
  success: boolean;
  message: string;
};

export default function CheckInPage() {
  const [companyName, setCompanyName] = useState("");
  const [companyCode, setCompanyCode] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  async function handleCheckIn(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setMessage("");
    setSuccess(false);

    const enteredCompany = companyName.trim();
    const enteredCode = companyCode.trim().toUpperCase();
    const enteredEmployee = employeeName.trim();

    if (!enteredCompany || !enteredCode || !enteredEmployee) {
      setMessage("Please fill in all three fields.");
      return;
    }

    if (!/^[A-Z0-9]{8}$/.test(enteredCode)) {
      setMessage("Company code must contain exactly 8 letters or numbers.");
      return;
    }

    setSubmitting(true);

    try {
      const { data, error } = await supabase.rpc(
        "record_attendance_by_code",
        {
          p_company_name: enteredCompany,
          p_company_code: enteredCode,
          p_employee_name: enteredEmployee,
        }
      );

      if (error) {
        console.error("Attendance check-in error:", error);
        setMessage("Check-in failed. Please try again or contact your manager.");
        return;
      }

      const result = data as CheckInResponse;

      setMessage(
        result?.message || "Unable to complete check-in."
      );

      if (result?.success) {
        setSuccess(true);
        setEmployeeName("");
      }
    } catch (error) {
      console.error("Check-in error:", error);
      setMessage("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-100 p-6">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-lg">
        <h1 className="mb-2 text-3xl font-bold text-gray-900">
          Attendance Holder
        </h1>

        <p className="mb-6 text-gray-600">
          Enter your company details and your name to mark attendance.
        </p>

        <form onSubmit={handleCheckIn} className="space-y-4">
          <div>
            <label
              htmlFor="companyName"
              className="mb-2 block font-medium text-gray-700"
            >
              Company name
            </label>

            <input
              id="companyName"
              type="text"
              value={companyName}
              onChange={(event) => setCompanyName(event.target.value)}
              placeholder="Enter your company name"
              autoComplete="organization"
              required
              maxLength={200}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="companyCode"
              className="mb-2 block font-medium text-gray-700"
            >
              Company code
            </label>

            <input
              id="companyCode"
              type="text"
              value={companyCode}
              onChange={(event) =>
                setCompanyCode(event.target.value.toUpperCase().slice(0, 8))
              }
              placeholder="Enter 8-character code"
              autoComplete="off"
              required
              maxLength={8}
              minLength={8}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 uppercase tracking-widest text-gray-900 outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="employeeName"
              className="mb-2 block font-medium text-gray-700"
            >
              Your full name
            </label>

            <input
              id="employeeName"
              type="text"
              value={employeeName}
              onChange={(event) => setEmployeeName(event.target.value)}
              placeholder="Enter your registered full name"
              autoComplete="name"
              required
              maxLength={100}
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-gray-900 outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-emerald-600 px-4 py-3 font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "PROCESSING..." : "PRESENT"}
          </button>
        </form>

        {message && (
          <p
            role="status"
            className={`mt-5 rounded-lg p-3 ${
              success
                ? "bg-emerald-100 text-emerald-800"
                : "bg-gray-100 text-gray-800"
            }`}
          >
            {message}
          </p>
        )}

        <p className="mt-6 text-sm text-gray-500">
          Make sure your company name, company code, and employee name match
          the details registered by your manager.
        </p>
      </section>
    </main>
  );
}