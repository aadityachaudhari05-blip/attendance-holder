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
  actual_return_date: string | null;
  reason: string;
  status: "pending" | "approved" | "rejected";
  manager_comment: string | null;
  decided_at: string | null;
  created_at: string;
}

interface Employee {
  id: string;
  name: string;
  email: string | null;
}

interface LeaveType {
  code: string;
  label: string;
}

// Removed FilterType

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
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [companyName, setCompanyName] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [todayValue, setTodayValue] = useState("");
  const [emailNotifications, setEmailNotifications] = useState(false);
  const [savingNotification, setSavingNotification] = useState(false);

  const [assignmentEmployeeId, setAssignmentEmployeeId] = useState("");
  const [assignmentLeaveType, setAssignmentLeaveType] = useState("");
  const [assignmentStartDate, setAssignmentStartDate] = useState("");
  const [assignmentEndDate, setAssignmentEndDate] = useState("");
  const [assignmentReason, setAssignmentReason] = useState("");
  const [assignmentEmailEnabled, setAssignmentEmailEnabled] = useState(false);
  const [loadingEmployees, setLoadingEmployees] = useState(true);
  const [employeeFetchError, setEmployeeFetchError] = useState("");

  useEffect(() => {
    setTodayValue(getToday());
  }, []);

  useEffect(() => {
    async function fetchCompanyAndEmployees() {
      setLoadingEmployees(true);
      setEmployeeFetchError("");
      try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) throw new Error("Not authenticated");

        const { data: company, error: companyError } = await supabase
          .from("companies")
          .select("id")
          .eq("owner_id", user.id)
          .maybeSingle();

        if (companyError) throw companyError;
        if (!company) throw new Error("No company found for this manager.");

        const { data, error: employeeError } = await supabase
          .from("employees")
          .select("id, name, email")
          .eq("company_id", company.id)
          .eq("is_active", true);
        
        if (employeeError) throw employeeError;
        setEmployees(data || []);
      } catch (err) {
        console.error("Fetch error:", err);
        setEmployeeFetchError("Failed to load employees.");
      } finally {
        setLoadingEmployees(false);
      }
    }
    fetchCompanyAndEmployees();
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

  async function handleAssignLeave() {
    setError("");
    setMessage("");

    if (!assignmentEmployeeId || !assignmentLeaveType || !assignmentStartDate || !assignmentEndDate || !assignmentReason.trim()) {
      setError("Please complete all leave assignment fields.");
      return;
    }

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        window.location.replace("/login");
        return;
      }

      const response = await fetch("/api/leave-management", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          employeeId: assignmentEmployeeId,
          leaveType: assignmentLeaveType,
          startDate: assignmentStartDate,
          endDate: assignmentEndDate,
          reason: assignmentReason.trim(),
          sendEmail: assignmentEmailEnabled,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not assign leave.");
      }

      setMessage(result.message || "Leave assigned successfully.");
      
      // Reset form
      setAssignmentEmployeeId("");
      setAssignmentLeaveType("");
      setAssignmentStartDate("");
      setAssignmentEndDate("");
      setAssignmentReason("");
      setAssignmentEmailEnabled(false);

      await loadRequests();
    } catch (assignError) {
      setError(
        assignError instanceof Error
          ? assignError.message
          : "Could not assign leave."
      );
    }
  }

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

// handleDecision removed

  async function handleEndEarly(requestId: string) {
    if (!window.confirm("Are you sure this employee has returned from leave?")) {
      return;
    }

    setProcessingId(requestId);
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

      const response = await fetch("/api/leave-management/end-early", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ requestId }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not end leave early.");
      }

      setMessage(result.message || "Leave ended successfully.");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not end leave early."
      );
    } finally {
      await loadRequests();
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

  const approvedCount = requests.filter(
    (request) => request.status === "approved"
  ).length;

  const today = todayValue;

  const currentlyOnLeave = requests.filter(
    (request) =>
      request.status === "approved" &&
      request.start_date <= today &&
      (request.actual_return_date
        ? request.actual_return_date > today
        : request.end_date >= today)
  );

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

        <section className="mb-8 rounded-3xl border border-emerald-500/20 bg-slate-900 p-6 sm:p-8">
          <h2 className="text-xl font-bold">Assign new leave</h2>
          <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-200">
              Employee
              <select
                value={assignmentEmployeeId}
                disabled={loadingEmployees || !!employeeFetchError}
                onChange={(e) => {
                  setAssignmentEmployeeId(e.target.value);
                  const emp = employees.find(emp => emp.id === e.target.value);
                  setAssignmentEmailEnabled(!!emp?.email);
                }}
                className="mt-2 block w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white disabled:opacity-50"
              >
                {loadingEmployees ? (
                  <option value="">Loading employees...</option>
                ) : employeeFetchError ? (
                  <option value="">{employeeFetchError}</option>
                ) : (
                  <>
                    {employees.length === 0 ? (
                      <option value="">No active employees available.</option>
                    ) : (
                      <>
                        <option value="">Select an employee</option>
                        {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                      </>
                    )}
                  </>
                )}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-200">
              Leave Type
              <select
                value={assignmentLeaveType}
                onChange={(e) => setAssignmentLeaveType(e.target.value)}
                className="mt-2 block w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white"
              >
                <option value="">Select a leave type</option>
                {leaveTypes.map(t => <option key={t.code} value={t.code}>{t.label}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-200">
              Start Date
              <input type="date" value={assignmentStartDate} onChange={e => setAssignmentStartDate(e.target.value)} className="mt-2 block w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white" />
            </label>
            <label className="text-sm font-semibold text-slate-200">
              End Date
              <input type="date" value={assignmentEndDate} onChange={e => setAssignmentEndDate(e.target.value)} className="mt-2 block w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white" />
            </label>
          </div>
          <label className="mt-6 block text-sm font-semibold text-slate-200">
            Reason
            <textarea value={assignmentReason} onChange={e => setAssignmentReason(e.target.value)} className="mt-2 block w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white" />
          </label>
          <div className="mt-6 flex items-center justify-between gap-4 rounded-xl border border-slate-700 bg-slate-950 p-4">
            <div>
              <p className="text-sm font-semibold">Email notification</p>
              <p className="text-xs text-slate-400">
                {employees.find(e => e.id === assignmentEmployeeId)?.email 
                  ? "Notify the employee of this assigned leave."
                  : "Employee has no email address."}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={assignmentEmailEnabled}
              disabled={!employees.find(e => e.id === assignmentEmployeeId)?.email}
              onClick={() => setAssignmentEmailEnabled(!assignmentEmailEnabled)}
              className={`relative h-8 w-14 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
                assignmentEmailEnabled ? "bg-emerald-400" : "bg-slate-700"
              }`}
            >
              <span
                className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${
                  assignmentEmailEnabled ? "left-7" : "left-1"
                }`}
              />
            </button>
          </div>
          <button type="button" onClick={handleAssignLeave} className="mt-6 w-full rounded-xl bg-emerald-400 px-6 py-3 font-bold text-slate-950 hover:bg-emerald-300">
            Submit Assignment
          </button>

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

        <section className="mb-8 rounded-3xl border border-emerald-500/20 bg-slate-900 p-6 sm:p-8">
          <div className="mb-5">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
              Workforce planning
            </p>
            <h2 className="mt-2 text-xl font-black">
              Employees Currently on Leave
            </h2>
          </div>

          {currentlyOnLeave.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/50 p-10 text-center">
              <p className="font-semibold text-slate-300">
                No employees are currently on leave.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {currentlyOnLeave.map((request) => (
                <div
                  key={request.id}
                  className="rounded-xl border border-slate-800 bg-slate-950 p-4"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-bold">{request.employee_name}</p>
                    <button
                      onClick={() => handleEndEarly(request.id)}
                      disabled={processingId === request.id}
                      className="rounded-lg border border-slate-700 px-2 py-1 text-xs font-semibold text-emerald-400 hover:border-emerald-400 hover:bg-emerald-400/10 disabled:opacity-50"
                    >
                      {processingId === request.id ? "..." : "Early Leave"}
                    </button>
                  </div>
                  <p className="mt-1 text-sm text-slate-400">
                    {getLeaveLabel(request.leave_type)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatDate(request.start_date)} –{" "}
                    {formatDate(request.end_date)}
                  </p>
                </div>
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
