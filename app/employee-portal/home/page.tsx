"use client";

import { useCallback, useEffect, useState } from "react";

interface Employee {
  id: string;
  name: string;
  companyId: string;
}

interface LeaveType {
  code: string;
  label: string;
}

interface LeaveRequest {
  id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  manager_comment: string | null;
  decided_at: string | null;
  created_at: string;
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);

  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getToday() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function statusClasses(status: LeaveRequest["status"]) {
  if (status === "approved") {
    return "border-emerald-500/30 bg-emerald-500/10 text-emerald-300";
  }

  if (status === "rejected") {
    return "border-red-500/30 bg-red-500/10 text-red-300";
  }

  return "border-amber-500/30 bg-amber-500/10 text-amber-300";
}

export default function EmployeePortalHomePage() {
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [leaveType, setLeaveType] = useState("annual");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");

  const loadPortal = useCallback(async () => {
    setError("");

    try {
      const sessionResponse = await fetch("/api/employee-portal/session", {
        cache: "no-store",
      });

      if (sessionResponse.status === 401) {
        window.location.replace("/employee-portal");
        return;
      }

      const sessionResult = await sessionResponse.json();

      if (!sessionResponse.ok) {
        throw new Error(
          sessionResult.error || "Could not verify your employee session."
        );
      }

      setEmployee(sessionResult.employee);
      setCompanyName(sessionResult.company?.name ?? "");

      const leaveResponse = await fetch(
        "/api/employee-portal/leave-requests",
        { cache: "no-store" }
      );

      if (leaveResponse.status === 401) {
        window.location.replace("/employee-portal");
        return;
      }

      const leaveResult = await leaveResponse.json();

      if (!leaveResponse.ok) {
        throw new Error(
          leaveResult.error || "Could not load your leave requests."
        );
      }

      setRequests(leaveResult.requests ?? []);
      setLeaveTypes(leaveResult.leaveTypes ?? []);

      if (leaveResult.leaveTypes?.length) {
        setLeaveType((current: string) =>
          leaveResult.leaveTypes.some(
            (item: LeaveType) => item.code === current
          )
            ? current
            : leaveResult.leaveTypes[0].code
        );
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load your employee portal."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPortal();
  }, [loadPortal]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");

    if (!startDate || !endDate || !reason.trim()) {
      setError("Please complete all leave request fields.");
      return;
    }

    if (endDate < startDate) {
      setError("The end date cannot be before the start date.");
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/employee-portal/leave-requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          leaveType,
          startDate,
          endDate,
          reason: reason.trim(),
        }),
      });

      const result = await response.json();

      if (response.status === 401) {
        window.location.replace("/employee-portal");
        return;
      }

      if (!response.ok) {
        throw new Error(result.error || "Could not submit your request.");
      }

      setMessage("Your leave request has been submitted successfully.");
      setStartDate("");
      setEndDate("");
      setReason("");

      await loadPortal();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not submit your leave request."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);

    try {
      await fetch("/api/employee-portal/session", {
        method: "DELETE",
      });
    } finally {
      window.location.replace("/employee-portal");
    }
  }

  const pendingCount = requests.filter(
    (request) => request.status === "pending"
  ).length;

  const approvedCount = requests.filter(
    (request) => request.status === "approved"
  ).length;

  const rejectedCount = requests.filter(
    (request) => request.status === "rejected"
  ).length;

  function getLeaveLabel(code: string) {
    return leaveTypes.find((type) => type.code === code)?.label ?? code;
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <p className="text-sm text-slate-400">Loading your employee portal...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-400 text-lg font-black text-slate-950">
              A
            </div>
            <div>
              <p className="text-sm font-bold">Attendance Holder</p>
              <p className="text-xs text-slate-500">Employee Portal</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/"
              className="rounded-xl border border-emerald-500/40 px-4 py-2 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/10"
            >
              ← Back to Attendance Holder
            </a>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 transition hover:border-red-400 hover:text-red-300 disabled:opacity-50"
            >
              {signingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </header>

        <section className="mb-8 rounded-3xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-950 p-6 sm:p-8">
          <p className="text-sm font-semibold text-emerald-400">
            Welcome to your portal
          </p>

          <h1 className="mt-2 text-3xl font-black sm:text-4xl">
            Hello, {employee?.name ?? "Employee"}!
          </h1>

          <p className="mt-3 text-sm text-slate-400">
            {companyName
              ? `Your employee portal for ${companyName}.`
              : "Manage your leave requests in one place."}
          </p>
        </section>

        <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-amber-500/20 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Pending requests</p>
            <p className="mt-2 text-3xl font-black text-amber-300">
              {pendingCount}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/20 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Approved requests</p>
            <p className="mt-2 text-3xl font-black text-emerald-300">
              {approvedCount}
            </p>
          </div>

          <div className="rounded-2xl border border-red-500/20 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Rejected requests</p>
            <p className="mt-2 text-3xl font-black text-red-300">
              {rejectedCount}
            </p>
          </div>
        </section>

        <section className="mb-8 rounded-3xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
          <div className="mb-6">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Leave management
            </p>
            <h2 className="mt-2 text-2xl font-black">Request leave</h2>
            <p className="mt-2 text-sm text-slate-400">
              Submit your leave dates and explain why you need time off. Your
              manager will review your request.
            </p>
          </div>

          {leaveTypes.length === 0 ? (
            <p className="rounded-xl border border-slate-700 bg-slate-950 p-4 text-sm text-slate-400">
              No leave types are currently available. Please contact your
              manager.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label
                  htmlFor="leaveType"
                  className="block text-sm font-semibold"
                >
                  Leave type
                </label>
                <select
                  id="leaveType"
                  value={leaveType}
                  onChange={(event) => setLeaveType(event.target.value)}
                  required
                  className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-emerald-400"
                >
                  {leaveTypes.map((type) => (
                    <option key={type.code} value={type.code}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="startDate"
                    className="block text-sm font-semibold"
                  >
                    Start date
                  </label>
                  <input
                    id="startDate"
                    type="date"
                    min={getToday()}
                    value={startDate}
                    onChange={(event) => setStartDate(event.target.value)}
                    required
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-emerald-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor="endDate"
                    className="block text-sm font-semibold"
                  >
                    End date
                  </label>
                  <input
                    id="endDate"
                    type="date"
                    min={startDate || getToday()}
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                    required
                    className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="reason"
                  className="block text-sm font-semibold"
                >
                  Reason for leave
                </label>
                <textarea
                  id="reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  required
                  minLength={3}
                  maxLength={2000}
                  rows={4}
                  placeholder="Explain why you are requesting leave..."
                  className="mt-2 w-full resize-y rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none placeholder:text-slate-600 focus:border-emerald-400"
                />
                <p className="mt-1 text-right text-xs text-slate-500">
                  {reason.length}/2000
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-400 px-5 py-3 font-bold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {submitting ? "Submitting request..." : "Submit Leave Request"}
              </button>
            </form>
          )}

          {message && (
            <p
              role="status"
              className="mt-5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-300"
            >
              {message}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="mt-5 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300"
            >
              {error}
            </p>
          )}
        </section>

        <section className="rounded-3xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                Your records
              </p>
              <h2 className="mt-2 text-2xl font-black">Leave history</h2>
            </div>

            <button
              type="button"
              onClick={loadPortal}
              className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 transition hover:border-emerald-400 hover:text-emerald-300"
            >
              Refresh
            </button>
          </div>

          {requests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/50 p-8 text-center">
              <p className="font-semibold text-slate-300">
                No leave requests yet
              </p>
              <p className="mt-2 text-sm text-slate-500">
                Your submitted leave requests will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {requests.map((request) => (
                <article
                  key={request.id}
                  className="rounded-2xl border border-slate-800 bg-slate-950 p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold">
                        {getLeaveLabel(request.leave_type)}
                      </h3>
                      <p className="mt-1 text-sm text-slate-400">
                        {formatDate(request.start_date)} –{" "}
                        {formatDate(request.end_date)}
                      </p>
                    </div>

                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-bold capitalize ${statusClasses(request.status)}`}
                    >
                      {request.status}
                    </span>
                  </div>

                  <div className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Your reason
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                      {request.reason}
                    </p>
                  </div>

                  {request.manager_comment && (
                    <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900 p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-400">
                        Manager's comment
                      </p>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                        {request.manager_comment}
                      </p>
                    </div>
                  )}

                  <p className="mt-4 text-xs text-slate-600">
                    Submitted {formatDate(request.created_at.slice(0, 10))}
                    {request.decided_at
                      ? ` · Reviewed ${formatDate(request.decided_at.slice(0, 10))}`
                      : ""}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="py-8 text-center text-xs text-slate-600">
          Attendance Holder · Employee Portal
        </footer>
      </div>
    </main>
  );
}
