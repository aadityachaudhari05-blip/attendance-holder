"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

interface LeaveRequest {
  id: string;
  employee_id: string;
  employee_name: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  manager_comment: string | null;
  decided_at: string | null;
  created_at: string;
}

interface LeaveType {
  code: string;
  label: string;
}

type FilterType = "pending" | "approved" | "rejected" | "all";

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

export default function LeaveManagementPage() {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [companyName, setCompanyName] = useState("");
  const [filter, setFilter] = useState<FilterType>("pending");
  const [comments, setComments] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [todayValue, setTodayValue] = useState("");
  const [emailNotifications, setEmailNotifications] = useState(false);
  const [savingNotification, setSavingNotification] = useState(false);

  useEffect(() => {
    setTodayValue(getToday());
  }, []);

  const loadRequests = useCallback(async (showLoader = true) => {
    if (showLoader) setLoading(true);

    setError("");

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        window.location.replace("/login");
        return;
      }

      const response = await fetch("/api/leave-management", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: "no-store",
      });

      const result = await response.json();

      if (response.status === 401) {
        window.location.replace("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(result.error || "Could not load leave requests.");
      }

      setRequests(result.requests ?? []);
      setLeaveTypes(result.leaveTypes ?? []);
      setCompanyName(result.companyName ?? "");

      const settingsResponse = await fetch(
        "/api/leave-notification-settings",
        {
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          cache: "no-store",
        }
      );

      const settingsResult = await settingsResponse.json();

      if (!settingsResponse.ok) {
        throw new Error(
          settingsResult.error || "Could not load notification settings."
        );
      }

      setEmailNotifications(settingsResult.emailEnabled ?? false);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load leave requests."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  async function handleDecision(
    request: LeaveRequest,
    action: "approve" | "reject"
  ) {
    const comment = comments[request.id] ?? "";

    if (
      action === "reject" &&
      !window.confirm(
        `Are you sure you want to reject ${request.employee_name}'s leave request?`
      )
    ) {
      return;
    }

    setProcessingId(request.id);
    setError("");
    setMessage("");

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        window.location.replace("/login");
        return;
      }

      const response = await fetch("/api/leave-management", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          requestId: request.id,
          action,
          managerComment: comment,
        }),
      });

      const result = await response.json();

      if (response.status === 401) {
        window.location.replace("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(result.error || "Could not update this request.");
      }

      setMessage(result.message || "Leave request updated.");
      setComments((current) => {
        const updated = { ...current };
        delete updated[request.id];
        return updated;
      });

      await loadRequests(false);
    } catch (decisionError) {
      setError(
        decisionError instanceof Error
          ? decisionError.message
          : "Could not update this leave request."
      );
    } finally {
      setProcessingId("");
    }
  }

  async function updateEmailNotifications(enabled: boolean) {
    setSavingNotification(true);
    setError("");
    setMessage("");

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        window.location.replace("/login");
        return;
      }

      const response = await fetch("/api/leave-notification-settings", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ emailEnabled: enabled }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not save notification settings.");
      }

      setEmailNotifications(result.emailEnabled);
      setMessage(result.message || "Notification settings updated.");
    } catch (settingError) {
      setError(
        settingError instanceof Error
          ? settingError.message
          : "Could not save notification settings."
      );
    } finally {
      setSavingNotification(false);
    }
  }

  function refresh() {
    setRefreshing(true);
    loadRequests(false);
  }

  function getLeaveLabel(code: string) {
    return leaveTypes.find((type) => type.code === code)?.label ?? code;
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

  const today = todayValue;

  const currentAndUpcoming = requests.filter(
    (request) =>
      request.status === "approved" && request.end_date >= today
  );

  const filteredRequests =
    filter === "all"
      ? requests
      : requests.filter((request) => request.status === filter);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <p className="text-sm text-slate-400">
          Loading leave management...
        </p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <a
              href="/dashboard"
              className="text-sm font-semibold text-emerald-400 hover:text-emerald-300"
            >
              ← Back to Dashboard
            </a>

            <h1 className="mt-4 text-3xl font-black sm:text-4xl">
              Leave <span className="text-emerald-400">Management</span>
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              Review employee leave requests and manage approved leave.
              {companyName ? ` · ${companyName}` : ""}
            </p>
          </div>

          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-300 transition hover:border-emerald-400 hover:text-emerald-300 disabled:opacity-50"
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </header>

        <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setFilter("pending")}
            className={`rounded-2xl border p-5 text-left transition ${
              filter === "pending"
                ? "border-amber-400 bg-amber-400/10"
                : "border-slate-800 bg-slate-900 hover:border-amber-400/50"
            }`}
          >
            <p className="text-sm text-slate-400">Awaiting review</p>
            <p className="mt-2 text-3xl font-black text-amber-300">
              {pendingCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter("approved")}
            className={`rounded-2xl border p-5 text-left transition ${
              filter === "approved"
                ? "border-emerald-400 bg-emerald-400/10"
                : "border-slate-800 bg-slate-900 hover:border-emerald-400/50"
            }`}
          >
            <p className="text-sm text-slate-400">Approved</p>
            <p className="mt-2 text-3xl font-black text-emerald-300">
              {approvedCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter("rejected")}
            className={`rounded-2xl border p-5 text-left transition ${
              filter === "rejected"
                ? "border-red-400 bg-red-400/10"
                : "border-slate-800 bg-slate-900 hover:border-red-400/50"
            }`}
          >
            <p className="text-sm text-slate-400">Rejected</p>
            <p className="mt-2 text-3xl font-black text-red-300">
              {rejectedCount}
            </p>
          </button>
        </section>

        <section className="mb-8 flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Notifications
            </p>
            <h2 className="mt-2 text-lg font-bold">
              Leave email notifications
            </h2>
            <p className="mt-1 max-w-xl text-sm text-slate-400">
              Receive an email whenever an employee submits a leave request.
              Employees will also receive emails when their requests are approved or rejected.
            </p>
            <p className={`mt-2 text-xs font-semibold ${
              emailNotifications ? "text-emerald-400" : "text-slate-500"
            }`}>
              {emailNotifications ? "Email notifications are ON" : "Email notifications are OFF"}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={emailNotifications}
            aria-label="Toggle leave email notifications"
            disabled={savingNotification}
            onClick={() => updateEmailNotifications(!emailNotifications)}
            className={`relative h-8 w-14 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
              emailNotifications ? "bg-emerald-400" : "bg-slate-700"
            }`}
          >
            <span
              className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${
                emailNotifications ? "left-7" : "left-1"
              }`}
            />
          </button>
        </section>

        {currentAndUpcoming.length > 0 && (
          <section className="mb-8 rounded-3xl border border-emerald-500/20 bg-slate-900 p-6 sm:p-8">
            <div className="mb-5">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                Workforce planning
              </p>
              <h2 className="mt-2 text-xl font-black">
                Current and upcoming leave
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {currentAndUpcoming.map((request) => {
                const isCurrent =
                  request.start_date <= today && request.end_date >= today;

                return (
                  <div
                    key={request.id}
                    className="rounded-xl border border-slate-800 bg-slate-950 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold">{request.employee_name}</p>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                          isCurrent
                            ? "bg-emerald-500/10 text-emerald-300"
                            : "bg-blue-500/10 text-blue-300"
                        }`}
                      >
                        {isCurrent ? "On Leave Now" : "Upcoming"}
                      </span>
                    </div>

                    <p className="mt-2 text-sm text-slate-400">
                      {getLeaveLabel(request.leave_type)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDate(request.start_date)} –{" "}
                      {formatDate(request.end_date)}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="rounded-3xl border border-slate-800 bg-slate-900 p-6 sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                Requests
              </p>
              <h2 className="mt-2 text-2xl font-black">
                Employee leave requests
              </h2>
            </div>

            <select
              aria-label="Filter leave requests"
              value={filter}
              onChange={(event) =>
                setFilter(event.target.value as FilterType)
              }
              className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white outline-none focus:border-emerald-400"
            >
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="all">All requests</option>
            </select>
          </div>

          {message && (
            <p
              role="status"
              className="mb-5 rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-300"
            >
              {message}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="mb-5 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300"
            >
              {error}
            </p>
          )}

          {filteredRequests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/50 p-10 text-center">
              <p className="font-semibold text-slate-300">
                No {filter === "all" ? "" : filter} leave requests
              </p>
              <p className="mt-2 text-sm text-slate-500">
                Requests submitted by your employees will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {filteredRequests.map((request) => (
                <article
                  key={request.id}
                  className="rounded-2xl border border-slate-800 bg-slate-950 p-5 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold">
                        {request.employee_name}
                      </h3>
                      <p className="mt-1 text-sm text-emerald-400">
                        {getLeaveLabel(request.leave_type)}
                      </p>
                    </div>

                    <span
                      className={`rounded-full border px-3 py-1 text-xs font-bold capitalize ${statusClasses(request.status)}`}
                    >
                      {request.status}
                    </span>
                  </div>

                  <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Start date
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-200">
                        {formatDate(request.start_date)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        End date
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-200">
                        {formatDate(request.end_date)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Employee's reason
                    </p>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                      {request.reason}
                    </p>
                  </div>

                  {request.status === "pending" ? (
                    <div className="mt-5 border-t border-slate-800 pt-5">
                      <label
                        htmlFor={`comment-${request.id}`}
                        className="block text-sm font-semibold text-slate-300"
                      >
                        Manager comment (optional)
                      </label>

                      <textarea
                        id={`comment-${request.id}`}
                        rows={3}
                        maxLength={2000}
                        value={comments[request.id] ?? ""}
                        onChange={(event) =>
                          setComments((current) => ({
                            ...current,
                            [request.id]: event.target.value,
                          }))
                        }
                        placeholder="Add a message for the employee..."
                        className="mt-2 w-full resize-y rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-emerald-400"
                      />

                      <div className="mt-4 flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            handleDecision(request, "approve")
                          }
                          disabled={processingId === request.id}
                          className="rounded-xl bg-emerald-400 px-5 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
                        >
                          {processingId === request.id
                            ? "Processing..."
                            : "Approve Leave"}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            handleDecision(request, "reject")
                          }
                          disabled={processingId === request.id}
                          className="rounded-xl border border-red-500/40 px-5 py-2.5 text-sm font-bold text-red-300 transition hover:bg-red-500/10 disabled:opacity-50"
                        >
                          Reject Request
                        </button>
                      </div>
                    </div>
                  ) : (
                    request.manager_comment && (
                      <div className="mt-5 rounded-xl border border-slate-800 bg-slate-900 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-400">
                          Manager's comment
                        </p>
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-300">
                          {request.manager_comment}
                        </p>
                      </div>
                    )
                  )}

                  <p className="mt-5 text-xs text-slate-600">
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
          Attendance Holder · Leave Management
        </footer>
      </div>
    </main>
  );
}
