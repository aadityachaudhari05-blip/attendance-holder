"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { QRCodeCanvas } from "qrcode.react";
import { supabase } from "@/lib/supabase";

interface Employee {
  id: string;
  name: string;
  email: string | null;
  shift_type: "day" | "night";
  night_shift_start_time: string | null;
  night_shift_end_time: string | null;
}

export default function EmployeesPage() {
  const [googleNotice, setGoogleNotice] = useState("");
  const [googleNoticeError, setGoogleNoticeError] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [companyCode, setCompanyCode] = useState("");
  const [companyNightStart, setCompanyNightStart] = useState("20:00");
  const [companyNightEnd, setCompanyNightEnd] = useState("05:00");
  const [savingCompanySchedule, setSavingCompanySchedule] = useState(false);
  const [savingShiftId, setSavingShiftId] = useState("");
  const [employeeName, setEmployeeName] = useState("");
  const [employeeEmail, setEmployeeEmail] = useState("");
  const [editingEmployeeId, setEditingEmployeeId] = useState("");
  const [editingEmployeeName, setEditingEmployeeName] = useState("");
  const [editingEmployeeEmail, setEditingEmployeeEmail] = useState("");
  const [savingEmployeeEdit, setSavingEmployeeEdit] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [activeEmployeeIds, setActiveEmployeeIds] = useState<string[]>([]);
  const [accessLoadingId, setAccessLoadingId] = useState("");
  const [generatedAccessCode, setGeneratedAccessCode] = useState<{
    employeeName: string;
    accessCode: string;
  } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [siteOrigin, setSiteOrigin] = useState("");
  const [adding, setAdding] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get("google") === "connected") {
      setGoogleNotice("Google Sheets connected successfully!");
      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.get("google_error")) {
      setGoogleNotice("Google connection failed. Please try again.");
      setGoogleNoticeError(true);
      window.history.replaceState({}, "", window.location.pathname);
    }

    const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim();

    setSiteOrigin(
      configuredOrigin
        ? configuredOrigin.replace(/\/+$/, "")
        : window.location.origin
    );
  }, []);

  useEffect(() => {
    async function loadCompanyAndEmployees() {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        window.location.href = "/login";
        return;
      }

      const { data: companies, error: companyError } = await supabase
        .from("companies")
        .select("id, name, company_code, night_shift_start_time, night_shift_end_time")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1);

      if (companyError) {
        console.error("Could not load company:", companyError.message);
        setLoaded(true);
        return;
      }

      const company = companies?.[0];

      if (!company) {
        setCompanyName("");
        setCompanyId("");
        setCompanyCode("");
        setEmployees([]);
        setLoaded(true);
        return;
      }

      setCompanyName(company.name);
      setCompanyId(company.id);
      setCompanyCode(company.company_code);
      setCompanyNightStart((company.night_shift_start_time || "20:00").slice(0, 5));
      setCompanyNightEnd((company.night_shift_end_time || "05:00").slice(0, 5));

      const { data: employeeData, error: employeeError } = await supabase
        .from("employees")
        .select("id, name, email, shift_type, night_shift_start_time, night_shift_end_time")
        .eq("company_id", company.id)
        .eq("is_active", true)
        .order("created_at", { ascending: true });

      if (employeeError) {
        console.error("Could not load employees:", employeeError.message);
      } else {
        setEmployees(employeeData ?? []);
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.access_token) {
        try {
          const accessResponse = await fetch("/api/employee-access", {
            headers: {
              Authorization: `Bearer ${session.access_token}`,
            },
          });

          const accessResult = await accessResponse.json();

          if (accessResponse.ok) {
            setActiveEmployeeIds(accessResult.activeEmployeeIds ?? []);
          } else {
            console.error(
              "Could not load employee portal access:",
              accessResult.error
            );
          }
        } catch (error) {
          console.error("Could not load employee portal access:", error);
        }
      }

      setLoaded(true);
    }

    loadCompanyAndEmployees();
  }, []);

  async function addEmployee(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = employeeName.trim();
    const email = employeeEmail.trim().toLowerCase();

    if (!name || !companyId || adding) return;

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      alert("Please enter a valid email address or leave the email field blank.");
      return;
    }

    setAdding(true);

    try {
      const { data, error } = await supabase
        .from("employees")
        .insert({
          company_id: companyId,
          name,
          email: email || null,
        })
        .select("id, name, email, shift_type, night_shift_start_time, night_shift_end_time")
        .single();

      if (error) {
        alert("Could not add employee: " + error.message);
        return;
      }

      setEmployees((current) => [...current, data]);
      setEmployeeName("");
      setEmployeeEmail("");
    } finally {
      setAdding(false);
    }
  }


  function startEditingEmployee(employee: Employee) {
    setEditingEmployeeId(employee.id);
    setEditingEmployeeName(employee.name);
    setEditingEmployeeEmail(employee.email || "");
  }

  function cancelEditingEmployee() {
    setEditingEmployeeId("");
    setEditingEmployeeName("");
    setEditingEmployeeEmail("");
  }

  async function saveEmployeeDetails(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const name = editingEmployeeName.trim();
    const email = editingEmployeeEmail.trim().toLowerCase();

    if (!editingEmployeeId || !companyId || !name || savingEmployeeEdit) return;

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      alert("Please enter a valid email address or leave the email field blank.");
      return;
    }

    setSavingEmployeeEdit(true);

    try {
      const { data, error } = await supabase
        .from("employees")
        .update({
          name,
          email: email || null,
        })
        .eq("id", editingEmployeeId)
        .eq("company_id", companyId)
        .eq("is_active", true)
        .select("id, name, email")
        .single();

      if (error) throw error;

      setEmployees((current) =>
        current.map((employee) =>
          employee.id === editingEmployeeId
            ? { ...employee, name: data.name, email: data.email }
            : employee
        )
      );

      cancelEditingEmployee();
      alert("Employee details updated successfully.");
    } catch (error) {
      alert(
        "Could not update employee details: " +
          (error instanceof Error ? error.message : "Unknown error")
      );
    } finally {
      setSavingEmployeeEdit(false);
    }
  }

  async function saveCompanyNightSchedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!companyId || savingCompanySchedule) return;

    if (companyNightStart === companyNightEnd) {
      alert("Night Shift start and end times must be different.");
      return;
    }

    setSavingCompanySchedule(true);

    try {
      const { error } = await supabase
        .from("companies")
        .update({
          night_shift_start_time: companyNightStart,
          night_shift_end_time: companyNightEnd,
        })
        .eq("id", companyId);

      if (error) throw error;

      alert("Company Night Shift schedule saved.");
    } catch (error) {
      alert("Could not save the company schedule: " +
        (error instanceof Error ? error.message : "Unknown error"));
    } finally {
      setSavingCompanySchedule(false);
    }
  }

  async function changeEmployeeShift(
    employee: Employee,
    shiftType: "day" | "night"
  ) {
    if (savingShiftId || employee.shift_type === shiftType) return;

    setSavingShiftId(employee.id);

    try {
      const { error } = await supabase
        .from("employees")
        .update({ shift_type: shiftType })
        .eq("id", employee.id)
        .eq("company_id", companyId);

      if (error) throw error;

      setEmployees((current) =>
        current.map((item) =>
          item.id === employee.id ? { ...item, shift_type: shiftType } : item
        )
      );
    } catch (error) {
      alert("Could not change employee shift: " +
        (error instanceof Error ? error.message : "Unknown error"));
    } finally {
      setSavingShiftId("");
    }
  }

  function updateEmployeeScheduleDraft(
    employeeId: string,
    field: "night_shift_start_time" | "night_shift_end_time",
    value: string
  ) {
    setEmployees((current) =>
      current.map((item) =>
        item.id === employeeId ? { ...item, [field]: value } : item
      )
    );
  }

  async function saveEmployeeNightSchedule(employee: Employee) {
    if (savingShiftId) return;

    const start = employee.night_shift_start_time || companyNightStart;
    const end = employee.night_shift_end_time || companyNightEnd;

    if (!start || !end || start === end) {
      alert("Choose different Night Shift start and end times.");
      return;
    }

    setSavingShiftId(employee.id);

    try {
      const { error } = await supabase
        .from("employees")
        .update({
          night_shift_start_time: start,
          night_shift_end_time: end,
        })
        .eq("id", employee.id)
        .eq("company_id", companyId);

      if (error) throw error;

      setEmployees((current) =>
        current.map((item) =>
          item.id === employee.id
            ? { ...item, night_shift_start_time: start, night_shift_end_time: end }
            : item
        )
      );

      alert("Individual Night Shift schedule saved.");
    } catch (error) {
      alert("Could not save the employee schedule: " +
        (error instanceof Error ? error.message : "Unknown error"));
    } finally {
      setSavingShiftId("");
    }
  }

  async function resetEmployeeNightSchedule(employee: Employee) {
    if (savingShiftId) return;

    setSavingShiftId(employee.id);

    try {
      const { error } = await supabase
        .from("employees")
        .update({
          night_shift_start_time: null,
          night_shift_end_time: null,
        })
        .eq("id", employee.id)
        .eq("company_id", companyId);

      if (error) throw error;

      setEmployees((current) =>
        current.map((item) =>
          item.id === employee.id
            ? { ...item, night_shift_start_time: null, night_shift_end_time: null }
            : item
        )
      );
    } catch (error) {
      alert("Could not reset the employee schedule: " +
        (error instanceof Error ? error.message : "Unknown error"));
    } finally {
      setSavingShiftId("");
    }
  }

  async function manageEmployeeAccess(
    employee: Employee,
    action: "generate" | "revoke"
  ) {
    if (accessLoadingId) return;

    if (
      action === "revoke" &&
      !window.confirm(
        `Revoke employee portal access for ${employee.name}? They will be signed out immediately.`
      )
    ) {
      return;
    }

    setAccessLoadingId(employee.id);

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        throw new Error("Please log in again.");
      }

      const response = await fetch("/api/employee-access", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          employeeId: employee.id,
          action,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Could not update employee access.");
      }

      if (action === "generate") {
        if (!result.accessCode) {
          throw new Error("The server did not return an access code.");
        }

        setActiveEmployeeIds((current) =>
          current.includes(employee.id) ? current : [...current, employee.id]
        );

        setGeneratedAccessCode({
          employeeName: employee.name,
          accessCode: result.accessCode,
        });
      } else {
        setActiveEmployeeIds((current) =>
          current.filter((id) => id !== employee.id)
        );
        alert(result.message || "Employee portal access revoked.");
      }
    } catch (error) {
      alert(
        error instanceof Error
          ? error.message
          : "Could not update employee access."
      );
    } finally {
      setAccessLoadingId("");
    }
  }

  async function copyGeneratedAccessCode() {
    if (!generatedAccessCode) return;

    try {
      await navigator.clipboard.writeText(
        generatedAccessCode.accessCode
      );
      alert("Access code copied. Share it securely with the employee.");
    } catch {
      alert("Copy failed. Please select and copy the code manually.");
    }
  }

  async function removeEmployee(id: string) {
    const confirmed = window.confirm(
      "Remove this employee from the active list? Their attendance history will be preserved."
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("employees")
      .update({ is_active: false })
      .eq("id", id)
      .eq("company_id", companyId)
      .eq("is_active", true);

    if (error) {
      alert("Could not remove employee: " + error.message);
      return;
    }

    setEmployees((current) =>
      current.filter((employee) => employee.id !== id)
    );
  }

  async function exportAttendance(
    destination: "calc" | "excel" | "google",
    shiftType?: "day" | "night"
  ) {
    if (!companyId || exporting) return;

    setExporting(true);

    try {
      if (destination === "google") {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError || !session?.access_token) {
          throw new Error("Please log in again.");
        }

        const syncResponse = await fetch("/api/google/sync", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        });

        const syncResult = await syncResponse.json();

        if (syncResponse.ok) {
          alert(
            `${syncResult.message}\\n\\nYour Google spreadsheet is ready:\\n${syncResult.spreadsheetUrl}`
          );
          setExportMenuOpen(false);
          return;
        }

        if (
          syncResponse.status === 400 &&
          syncResult.error === "Connect your Google account first."
        ) {
          const connectResponse = await fetch("/api/google/connect", {
            headers: {
              Authorization: `Bearer ${session.access_token}`,
            },
          });

          const connectResult = await connectResponse.json();

          if (!connectResponse.ok || !connectResult.authorizationUrl) {
            throw new Error(
              connectResult.error || "Could not start Google connection."
            );
          }

          window.location.href = connectResult.authorizationUrl;
          return;
        }

        throw new Error(syncResult.error || "Google Sheets update failed.");
      }

      const allRecords: {
        employee_id: string;
        attendance_date: string;
        arrival_time: string;
        status: string;
        shift_type: "day" | "night";
      }[] = [];

      let offset = 0;
      const pageSize = 1000;

      while (true) {
        const { data, error } = await supabase
          .from("attendance")
          .select("employee_id, attendance_date, arrival_time, status, shift_type")
          .eq("company_id", companyId)
          .order("attendance_date", { ascending: false })
          .order("arrival_time", { ascending: true })
          .range(offset, offset + pageSize - 1);

        if (error) {
          throw new Error(error.message);
        }

        const batch = data ?? [];
        allRecords.push(...batch);

        if (batch.length < pageSize) break;
        offset += pageSize;
      }

      const employeeNames = new Map(
        employees.map((employee) => [employee.id, employee.name])
      );

      const escapeCsv = (value: unknown) => {
        let text = String(value ?? "");

        if (/^[=+\-@\t\r]/.test(text)) {
          text = "'" + text;
        }

        return '"' + text.replace(/"/g, '""') + '"';
      };

      const exportedRecords = shiftType
        ? allRecords.filter((record) => record.shift_type === shiftType)
        : allRecords;

      const rows = [
        ["Employee Name", "Attendance Date", "Arrival Time", "Status"],
        ...exportedRecords.map((record) => [
          employeeNames.get(record.employee_id) ?? "Employee no longer registered",
          record.attendance_date,
          record.arrival_time,
          record.status,
        ]),
      ];

      const csv = "\uFEFF" + rows
        .map((row) => row.map(escapeCsv).join(","))
        .join("\r\n");

      const blob = new Blob([csv], {
        type: "text/csv;charset=utf-8;",
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeCompanyName = companyName
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase();

      link.href = url;
      const shiftFileName = shiftType ? `-${shiftType}-shift` : "";
      link.download = `attendance-holder-${safeCompanyName || "company"}${shiftFileName}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      alert(
        `${shiftType ? (shiftType === "night" ? "Night Shift" : "Day Shift") : "All"} attendance CSV downloaded (${exportedRecords.length} records). Open it with ${destination === "calc" ? "LibreOffice Calc" : "Microsoft Excel"}.`
      );

      setExportMenuOpen(false);
    } catch (error) {
      alert(
        "Could not export attendance: " +
          (error instanceof Error ? error.message : "Unknown error")
      );
    } finally {
      setExporting(false);
    }
  }

  const filteredEmployees = employees.filter((employee) =>
    employee.name.toLowerCase().includes(employeeSearch.trim().toLowerCase())
  );

  if (!loaded) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        Loading Attendance Holder...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-10 text-white sm:px-10">
      <div className="mx-auto max-w-4xl">
        <a
          href="/"
          className="text-sm font-medium text-emerald-400 hover:underline"
        >
          ← Attendance Holder
        </a>

        <header className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="inline-block rounded-full bg-emerald-400/10 px-4 py-2 text-sm text-emerald-300">
                Company setup
              </div>

              <h1 className="mt-5 text-4xl font-black sm:text-5xl">
                Employee register
              </h1>
            </div>

            <a
              href="/leave-management"
              className="rounded-xl border border-emerald-400 px-5 py-3 font-bold text-emerald-300 hover:bg-emerald-400/10"
            >
              Leave Management
            </a>
          </div>

          <p className="mt-4 text-slate-400">
            Company:{" "}
            <span className="font-semibold text-white">
              {companyName || "No company selected"}
            </span>
          </p>
        </header>

        {googleNotice && (
          <div
            role="status"
            className={`mt-6 rounded-xl border p-4 text-sm ${
              googleNoticeError
                ? "border-red-500/30 bg-red-500/10 text-red-300"
                : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            {googleNotice}
          </div>
        )}

        {companyName && companyId && siteOrigin && (
          <section className="mt-8 rounded-3xl border border-slate-800 bg-slate-900 p-6 text-center">
            <h2 className="text-2xl font-bold">
              Universal Company Check-in QR Code
            </h2>

            <p className="mt-2 text-sm text-slate-400">
              Share this same QR code with all your registered employees.
            </p>

            <div className="mt-6 inline-flex flex-col items-center rounded-xl bg-white p-5 text-slate-950">
              <QRCodeCanvas
                value="https://attendanceholder.com/check-in"
                size={240}
                level="H"
                title="Universal Attendance Holder check-in QR code"
              />

              <p className="mt-4 text-lg font-bold">{companyName}</p>

              <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Your Company Code
              </p>

              <p className="mt-1 text-2xl font-black tracking-widest text-slate-950">
                {companyCode}
              </p>

              <p className="mt-2 text-sm text-slate-600">
                Scan to check in
              </p>
            </div>

            <div>
              <button
                type="button"
                onClick={() => window.print()}
                className="mt-5 rounded-xl bg-emerald-400 px-5 py-3 font-bold text-slate-950 hover:bg-emerald-300 print:hidden"
              >
                Print Company QR Code
              </button>
            </div>

            <div className="mt-4">
              <a
                href="/check-in"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block rounded-xl border border-emerald-400 px-5 py-3 font-bold text-emerald-300 hover:bg-emerald-400/10"
              >
                Test Check-in Page
              </a>
            </div>

            <div className="mt-10 rounded-2xl border border-emerald-500/30 bg-slate-950/60 p-5 sm:p-7 text-left">
              <div className="mb-6 text-center">
                <h3 className="text-2xl font-bold text-emerald-300">
                  How It Works
                </h3>
                <p className="mt-2 text-sm text-slate-400">
                  Follow these four simple steps to record your attendance.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                <article className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-3">
                  <h4 className="mb-3 font-bold text-white">
                    <span className="mr-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400 text-slate-950">1</span>
                    Scan the QR Code
                  </h4>
                  <Image
                    src="/images/check-in-steps/01-scan-qr.png"
                    alt="Employee scanning the company QR code with a phone"
                    width={640}
                    height={480}
                    className="h-52 w-full rounded-xl object-contain bg-white"
                  />
                  <p className="mt-3 text-center text-sm text-slate-400">
                    Use your phone camera to scan the company QR code.
                  </p>
                </article>

                <article className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-3">
                  <h4 className="mb-3 font-bold text-white">
                    <span className="mr-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400 text-slate-950">2</span>
                    Fill in Your Details
                  </h4>
                  <Image
                    src="/images/check-in-steps/02-enter-details.png"
                    alt="Employee entering company name, company code and personal name"
                    width={640}
                    height={480}
                    className="h-52 w-full rounded-xl object-contain bg-white"
                  />
                  <p className="mt-3 text-center text-sm text-slate-400">
                    Enter your company name, company code and your name.
                  </p>
                </article>

                <article className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-3">
                  <h4 className="mb-3 font-bold text-white">
                    <span className="mr-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400 text-slate-950">3</span>
                    Tap Present
                  </h4>
                  <Image
                    src="/images/check-in-steps/03-tap-present.png"
                    alt="Employee tapping the Present button to submit attendance"
                    width={640}
                    height={480}
                    className="h-52 w-full rounded-xl object-contain bg-white"
                  />
                  <p className="mt-3 text-center text-sm text-slate-400">
                    Tap the Present button to submit your check-in.
                  </p>
                </article>

                <article className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-3">
                  <h4 className="mb-3 font-bold text-white">
                    <span className="mr-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400 text-slate-950">4</span>
                    Attendance Recorded
                  </h4>
                  <Image
                    src="/images/check-in-steps/04-attendance-recorded.png"
                    alt="Employee attendance appearing in Today's Check-Ins"
                    width={640}
                    height={480}
                    className="h-52 w-full rounded-xl object-contain bg-white"
                  />
                  <p className="mt-3 text-center text-sm text-slate-400">
                    Your attendance will appear in Today's Check-Ins.
                  </p>
                </article>
              </div>
            </div>
          </section>
        )}

        {!companyName ? (
          <div className="mt-8 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6">
            <p className="font-semibold text-amber-200">
              No company has been registered for this account.
            </p>

            <a
              href="/"
              className="mt-4 inline-block text-emerald-400 hover:underline"
            >
              Return to company setup →
            </a>
          </div>
        ) : (
          <>

            <form
              onSubmit={saveCompanyNightSchedule}
              className="mt-8 rounded-3xl border border-indigo-400/30 bg-indigo-950/30 p-6 sm:p-8"
            >
              <div className="flex items-center gap-3">
                <span className="text-2xl">🌙</span>
                <div>
                  <h2 className="text-xl font-bold text-indigo-200">
                    Company Night Shift Schedule
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Default hours inherited by Night Shift employees unless you set individual hours.
                  </p>
                </div>
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-semibold text-slate-200">
                  Night Shift starts
                  <input
                    type="time"
                    value={companyNightStart}
                    onChange={(event) => setCompanyNightStart(event.target.value)}
                    required
                    className="mt-2 block w-full rounded-xl border border-indigo-400/30 bg-slate-950 px-4 py-3 text-white"
                  />
                </label>
                <label className="text-sm font-semibold text-slate-200">
                  Night Shift ends
                  <input
                    type="time"
                    value={companyNightEnd}
                    onChange={(event) => setCompanyNightEnd(event.target.value)}
                    required
                    className="mt-2 block w-full rounded-xl border border-indigo-400/30 bg-slate-950 px-4 py-3 text-white"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={savingCompanySchedule}
                className="mt-5 rounded-xl bg-indigo-300 px-5 py-3 font-bold text-slate-950 hover:bg-indigo-200 disabled:opacity-60"
              >
                {savingCompanySchedule ? "Saving..." : "Save Company Night Shift Hours"}
              </button>
            </form>

            <form
              onSubmit={addEmployee}
              className="mt-8 rounded-3xl border border-slate-800 bg-slate-900 p-6 sm:p-8"
            >
              <h2 className="text-xl font-bold">Add a new employee</h2>

              <p className="mt-2 text-sm text-slate-400">
                Enter the employee's full registered name and email address.
                The email will be used for leave notifications.
              </p>

              <label
                htmlFor="employeeName"
                className="mt-6 block text-sm font-semibold"
              >
                Employee full name
              </label>

              <input
                id="employeeName"
                value={employeeName}
                onChange={(event) => setEmployeeName(event.target.value)}
                placeholder="e.g. Sunish Kumar"
                maxLength={100}
                required
                className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none placeholder:text-slate-600 focus:border-emerald-400"
              />

              <label
                htmlFor="employeeEmail"
                className="mt-5 block text-sm font-semibold"
              >
                Employee email address
              </label>

              <input
                id="employeeEmail"
                type="email"
                value={employeeEmail}
                onChange={(event) => setEmployeeEmail(event.target.value)}
                placeholder="e.g. employee@example.com"
                maxLength={254}
                className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none placeholder:text-slate-600 focus:border-emerald-400"
              />

              <p className="mt-2 text-xs text-slate-500">
                Optional — leave blank if the employee does not have an email address.
              </p>

              <button
                type="submit"
                disabled={adding}
                className="mt-5 w-full rounded-xl bg-emerald-400 px-6 py-3 font-bold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-60 sm:w-auto"
              >
                {adding ? "Adding..." : "+ Add employee"}
              </button>
            </form>

            <section className="mt-10">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-2xl font-bold">
                  Registered employees
                </h2>

                <span className="rounded-full bg-slate-800 px-3 py-2 text-sm">
                  {employees.length} total
                </span>
              </div>

              {employees.length > 0 && (
                <input
                  type="search"
                  value={employeeSearch}
                  onChange={(event) => setEmployeeSearch(event.target.value)}
                  placeholder="Search employees by name..."
                  aria-label="Search employees by name"
                  className="mt-5 w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-white outline-none placeholder:text-slate-500 focus:border-emerald-400"
                />
              )}

              <div className="relative mt-3">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((open) => !open)}
                  disabled={exporting || !companyId}
                  className="w-full rounded-xl border border-emerald-400 bg-emerald-400/10 px-4 py-3 text-left font-bold text-emerald-300 hover:bg-emerald-400/20 disabled:opacity-60"
                >
                  {exporting ? "Preparing attendance..." : "Update to Spreadsheet"}
                  <span className="float-right">{exportMenuOpen ? "▲" : "▼"}</span>
                </button>

                {exportMenuOpen && (
                  <div className="mt-2 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-xl">
                    <button
                      type="button"
                      onClick={() => exportAttendance("calc")}
                      disabled={exporting}
                      className="block w-full px-4 py-3 text-left hover:bg-slate-800 disabled:opacity-60"
                    >
                      LibreOffice Calc
                    </button>
                    <button
                      type="button"
                      onClick={() => exportAttendance("calc", "day")}
                      disabled={exporting}
                      className="block w-full border-t border-slate-800 px-4 py-3 text-left hover:bg-slate-800 disabled:opacity-60"
                    >
                      ☀️ Download Day Shift CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => exportAttendance("calc", "night")}
                      disabled={exporting}
                      className="block w-full border-t border-slate-800 px-4 py-3 text-left hover:bg-slate-800 disabled:opacity-60"
                    >
                      🌙 Download Night Shift CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => exportAttendance("excel")}
                      disabled={exporting}
                      className="block w-full border-t border-slate-800 px-4 py-3 text-left hover:bg-slate-800 disabled:opacity-60"
                    >
                      Microsoft Excel — All Attendance
                    </button>
                    <button
                      type="button"
                      onClick={() => exportAttendance("google")}
                      disabled={exporting}
                      className="block w-full border-t border-slate-800 px-4 py-3 text-left hover:bg-slate-800 disabled:opacity-60"
                    >
                      Google Sheets
                    </button>
                  </div>
                )}
              </div>

              {employees.length === 0 ? (
                <div className="mt-5 rounded-2xl border border-dashed border-slate-700 p-10 text-center">
                  <div className="text-4xl">👥</div>

                  <p className="mt-4 font-semibold">
                    Your employee register is empty
                  </p>

                  <p className="mt-2 text-sm text-slate-400">
                    Add your first employee using the form above.
                  </p>
                </div>
              ) : filteredEmployees.length === 0 ? (
                <div className="mt-5 rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center">
                  <p className="font-semibold">No employees found</p>
                  <p className="mt-2 text-sm text-slate-400">
                    Try searching with a different name.
                  </p>
                </div>
              ) : (
                <div className="mt-5 space-y-3">
                  {filteredEmployees.map((employee, index) => (
                    <div
                      key={employee.id}
                      className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex min-w-0 items-center gap-4">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-400/10 font-bold text-emerald-400">
                            {index + 1}
                          </div>

                          <div className="min-w-0">
                            <p className="break-words font-semibold">
                              {employee.name}
                            </p>

                            <p className="mt-1 break-all text-sm text-slate-400">
                              {employee.email || "Email not added"}
                            </p>

                            <p className="mt-1 text-xs text-slate-500">
                              ID: {employee.id.slice(0, 8)}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => startEditingEmployee(employee)}
                            className="rounded-lg border border-emerald-400/30 px-3 py-2 text-sm text-emerald-300 hover:bg-emerald-400/10"
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            onClick={() => removeEmployee(employee.id)}
                            className="rounded-lg border border-red-500/30 px-3 py-2 text-sm text-red-300 hover:bg-red-500/10"
                          >
                            Remove
                          </button>
                        </div>
                      </div>


                      {editingEmployeeId === employee.id && (
                        <form
                          onSubmit={saveEmployeeDetails}
                          className="mt-4 rounded-xl border border-emerald-400/30 bg-slate-950/70 p-4"
                        >
                          <h3 className="font-bold text-emerald-300">
                            Edit employee details
                          </h3>

                          <label className="mt-3 block text-sm font-semibold">
                            Employee full name
                            <input
                              value={editingEmployeeName}
                              onChange={(event) => setEditingEmployeeName(event.target.value)}
                              maxLength={100}
                              required
                              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                            />
                          </label>

                          <label className="mt-3 block text-sm font-semibold">
                            Employee email address (optional)
                            <input
                              type="email"
                              value={editingEmployeeEmail}
                              onChange={(event) => setEditingEmployeeEmail(event.target.value)}
                              maxLength={254}
                              placeholder="Leave blank if unavailable"
                              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                            />
                          </label>

                          <div className="mt-4 flex flex-wrap gap-2">
                            <button
                              type="submit"
                              disabled={savingEmployeeEdit}
                              className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-60"
                            >
                              {savingEmployeeEdit ? "Saving..." : "Save changes"}
                            </button>

                            <button
                              type="button"
                              onClick={cancelEditingEmployee}
                              disabled={savingEmployeeEdit}
                              className="rounded-lg border border-slate-600 px-4 py-2 text-sm text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}

                      <div className="mt-4 rounded-xl border border-slate-700 bg-slate-950/70 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold">Employee Shift</p>
                            <p className={`mt-1 text-xs font-semibold ${
                              employee.shift_type === "night"
                                ? "text-indigo-300"
                                : "text-emerald-300"
                            }`}>
                              {employee.shift_type === "night" ? "🌙 Night Shift" : "☀️ Day Shift"}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              changeEmployeeShift(
                                employee,
                                employee.shift_type === "night" ? "day" : "night"
                              )
                            }
                            disabled={savingShiftId === employee.id}
                            className="rounded-lg border border-slate-600 px-3 py-2 text-xs font-bold hover:bg-slate-800 disabled:opacity-50"
                          >
                            {savingShiftId === employee.id
                              ? "Saving..."
                              : employee.shift_type === "night"
                                ? "Move to Day Shift"
                                : "Move to Night Shift"}
                          </button>
                        </div>

                        {employee.shift_type === "night" && (
                          <div className="mt-4 border-t border-slate-800 pt-4">
                            <p className="text-sm font-semibold text-indigo-200">
                              Night Shift hours
                            </p>
                            <p className="mt-1 text-xs text-slate-400">
                              {employee.night_shift_start_time && employee.night_shift_end_time
                                ? "Individual schedule override"
                                : "Using the company's common schedule"}
                            </p>

                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <label className="text-xs font-semibold text-slate-300">
                                Starts
                                <input
                                  type="time"
                                  value={(employee.night_shift_start_time || companyNightStart).slice(0, 5)}
                                  onChange={(event) =>
                                    updateEmployeeScheduleDraft(
                                      employee.id,
                                      "night_shift_start_time",
                                      event.target.value
                                    )
                                  }
                                  className="mt-2 block w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                                />
                              </label>
                              <label className="text-xs font-semibold text-slate-300">
                                Ends
                                <input
                                  type="time"
                                  value={(employee.night_shift_end_time || companyNightEnd).slice(0, 5)}
                                  onChange={(event) =>
                                    updateEmployeeScheduleDraft(
                                      employee.id,
                                      "night_shift_end_time",
                                      event.target.value
                                    )
                                  }
                                  className="mt-2 block w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-white"
                                />
                              </label>
                            </div>

                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => saveEmployeeNightSchedule(employee)}
                                disabled={savingShiftId === employee.id}
                                className="rounded-lg bg-indigo-300 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-indigo-200 disabled:opacity-50"
                              >
                                Save Individual Hours
                              </button>
                              <button
                                type="button"
                                onClick={() => resetEmployeeNightSchedule(employee)}
                                disabled={savingShiftId === employee.id ||
                                  (!employee.night_shift_start_time && !employee.night_shift_end_time)}
                                className="rounded-lg border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                              >
                                Use Company Hours
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-4">
                        {activeEmployeeIds.includes(employee.id) ? (
                          <>
                            <span className="mr-auto text-xs font-semibold text-emerald-300">
                              ✓ Portal access active
                            </span>

                            <button
                              type="button"
                              onClick={() =>
                                manageEmployeeAccess(employee, "generate")
                              }
                              disabled={accessLoadingId === employee.id}
                              className="rounded-lg border border-emerald-400/40 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-400/10 disabled:opacity-50"
                            >
                              {accessLoadingId === employee.id
                                ? "Please wait..."
                                : "Regenerate Code"}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                manageEmployeeAccess(employee, "revoke")
                              }
                              disabled={accessLoadingId === employee.id}
                              className="rounded-lg border border-red-500/30 px-3 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                            >
                              Revoke Access
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="mr-auto text-xs text-slate-400">
                              Portal access not set up
                            </span>

                            <button
                              type="button"
                              onClick={() =>
                                manageEmployeeAccess(employee, "generate")
                              }
                              disabled={accessLoadingId === employee.id}
                              className="rounded-lg bg-emerald-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
                            >
                              {accessLoadingId === employee.id
                                ? "Generating..."
                                : "Set Up Portal Access"}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="mt-10 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <h3 className="font-bold">
                How employee check-in works
              </h3>

              <p className="mt-2 text-sm leading-6 text-slate-400">
                Every employee uses the same company QR code. They scan it
                using their phone, enter the company name, company code, and
                their registered full name, then tap PRESENT. Their attendance
                is recorded in your company account.
              </p>
            </div>
          </>
        )}

        {generatedAccessCode && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-5"
            role="dialog"
            aria-modal="true"
            aria-labelledby="employee-access-title"
          >
            <div className="w-full max-w-lg rounded-3xl border border-emerald-500/30 bg-slate-900 p-6 shadow-2xl sm:p-8">
              <div className="text-3xl">🔐</div>

              <h2
                id="employee-access-title"
                className="mt-4 text-2xl font-black"
              >
                Employee access code
              </h2>

              <p className="mt-3 text-sm leading-6 text-slate-400">
                This code belongs to{" "}
                <strong className="text-white">
                  {generatedAccessCode.employeeName}
                </strong>
                . Share it privately with this employee. It will only be
                displayed once.
              </p>

              <div className="mt-6 break-all rounded-xl border border-slate-700 bg-slate-950 p-4 text-center font-mono text-sm text-emerald-300">
                {generatedAccessCode.accessCode}
              </div>

              <button
                type="button"
                onClick={copyGeneratedAccessCode}
                className="mt-4 w-full rounded-xl bg-emerald-400 px-5 py-3 font-bold text-slate-950 hover:bg-emerald-300"
              >
                Copy Access Code
              </button>

              <a
                href="/employee-portal"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 block rounded-xl border border-slate-700 px-5 py-3 text-center font-semibold text-white hover:bg-slate-800"
              >
                Open Employee Portal
              </a>

              <button
                type="button"
                onClick={() => setGeneratedAccessCode(null)}
                className="mt-4 w-full py-2 text-sm text-slate-400 hover:text-white"
              >
                I've saved the code — close
              </button>

              <p className="mt-2 text-center text-xs text-amber-300">
                Closing this window means you cannot view this code again.
                Regenerate it if it is lost.
              </p>
            </div>
          </div>
        )}

        <footer className="mt-12 border-t border-slate-800 pt-6 text-xs leading-5 text-slate-500">
          Attendance Holder. Company and employee information is stored in
          your connected database.
        </footer>
      </div>
    </main>
  );
}
