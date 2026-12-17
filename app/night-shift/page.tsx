"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts";

interface Employee {
  id: string;
  name: string;
  shift_type: "day" | "night";
  night_shift_start_time: string | null;
  night_shift_end_time: string | null;
  is_active: boolean;
}

interface AttendanceRecord {
  id: string;
  employee_id: string;
  attendance_date: string;
  arrival_time: string;
  status: string;
  shift_type: "day" | "night";
}

function companyDate(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function shiftDate(date: string, offset: number) {
  const result = new Date(`${date}T12:00:00Z`);
  result.setUTCDate(result.getUTCDate() + offset);
  return result.toISOString().slice(0, 10);
}

function lastSevenDates(timezone: string) {
  const today = companyDate(timezone);
  return Array.from({ length: 7 }, (_, index) =>
    shiftDate(today, index - 6)
  );
}

function timeOnly(value: string | null | undefined) {
  return value ? value.slice(0, 5) : "";
}

function formatArrival(value: string, timezone: string) {
  if (/^\d{2}:\d{2}/.test(value) && !value.includes("T")) {
    const [hourText, minute] = value.slice(0, 5).split(":");
    const hour = Number(hourText);
    return `${String(hour % 12 || 12).padStart(2, "0")}:${minute} ${hour >= 12 ? "PM" : "AM"}`;
  }
  return new Intl.DateTimeFormat("en", { hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(new Date(value));
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map((row) => row.map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function NightShiftDashboard() {
  const [companyId, setCompanyId] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [timezone, setTimezone] = useState("Africa/Lagos");
  const [companyStart, setCompanyStart] = useState("20:00");
  const [companyEnd, setCompanyEnd] = useState("05:00");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, { start: string; end: string }>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [dates, setDates] = useState<string[]>([]);
  const [localTime, setLocalTime] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const chartRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDates(lastSevenDates(timezone));
  }, [timezone]);

  useEffect(() => {
    const updateLocalTime = () => {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date());

      const hour = parts.find((part) => part.type === "hour")?.value ?? "00";
      const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
      setLocalTime(`${hour}:${minute}`);
    };

    updateLocalTime();
    const timer = window.setInterval(updateLocalTime, 30000);
    return () => window.clearInterval(timer);
  }, [timezone]);

  const loadData = useCallback(async (id: string, zone: string) => {
    const firstDate = lastSevenDates(zone)[0];

    const employeePromise = supabase.from("employees")
      .select("id, name, shift_type, night_shift_start_time, night_shift_end_time, is_active")
      .eq("company_id", id)
      .eq("is_active", true)
      .order("name", { ascending: true });

    const attendancePromise = (async () => {
      const allRecords: AttendanceRecord[] = [];
      const pageSize = 1000;
      let offset = 0;

      while (true) {
        const { data, error } = await supabase.from("attendance")
          .select("id, employee_id, attendance_date, arrival_time, status, shift_type")
          .eq("company_id", id)
          .eq("shift_type", "night")
          .gte("attendance_date", firstDate)
          .order("attendance_date", { ascending: false })
          .order("arrival_time", { ascending: false })
          .range(offset, offset + pageSize - 1);

        if (error) throw new Error(error.message);

        const batch = (data ?? []) as AttendanceRecord[];
        allRecords.push(...batch);

        if (batch.length < pageSize) break;
        offset += pageSize;
      }

      return allRecords;
    })();

    const [employeeResult, attendanceRows] = await Promise.all([
      employeePromise,
      attendancePromise,
    ]);

    if (employeeResult.error) throw new Error(employeeResult.error.message);

    setEmployees((employeeResult.data ?? []) as Employee[]);
    setRecords(attendanceRows);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) { window.location.replace("/login"); return; }
      const { data: companies, error: companyError } = await supabase
        .from("companies")
        .select("id, name, timezone, night_shift_start_time, night_shift_end_time")
        .eq("owner_id", user.id).order("created_at", { ascending: false }).limit(1);
      if (companyError) throw new Error(companyError.message);
      const company = companies?.[0];
      if (!company) throw new Error("You haven't registered a company yet.");
      const zone = company.timezone || "Africa/Lagos";
      if (!active) return;
      setCompanyId(company.id);
      setCompanyName(company.name);
      setTimezone(zone);
      setCompanyStart(timeOnly(company.night_shift_start_time) || "20:00");
      setCompanyEnd(timeOnly(company.night_shift_end_time) || "05:00");
      await loadData(company.id, zone);
      if (active) setLoading(false);
    }
    init().catch((err: unknown) => {
      if (active) { setError(err instanceof Error ? err.message : "Could not load Night Shift."); setLoading(false); }
    });
    return () => { active = false; };
  }, [loadData]);

  useEffect(() => {
    if (!companyId) return;
    const channel = supabase.channel(`night-shift-${companyId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "attendance", filter: `company_id=eq.${companyId}` }, () => { loadData(companyId, timezone).catch(console.error); })
      .on("postgres_changes", { event: "*", schema: "public", table: "employees", filter: `company_id=eq.${companyId}` }, () => { loadData(companyId, timezone).catch(console.error); })
      .subscribe();
    const timer = window.setInterval(() => { loadData(companyId, timezone).catch(console.error); }, 30000);
    return () => { window.clearInterval(timer); supabase.removeChannel(channel); };
  }, [companyId, timezone, loadData]);

  const nightEmployees = employees.filter((employee) => employee.shift_type === "night");
  const today = dates.length ? dates[dates.length - 1] : "";
  const yesterday = today ? shiftDate(today, -1) : "";

  // Each employee can have their own overnight schedule.
  // After midnight, their check-in still belongs to yesterday's shift date.
  const employeeShiftStates = nightEmployees.map((employee) => {
    const startTime = timeOnly(employee.night_shift_start_time) || companyStart;
    const endTime = timeOnly(employee.night_shift_end_time) || companyEnd;
    const overnight = startTime > endTime;

    if (overnight && localTime < endTime) {
      return {
        employee,
        shiftDate: yesterday,
        shiftStarted: true,
      };
    }

    return {
      employee,
      shiftDate: today,
      shiftStarted: localTime >= startTime,
    };
  });

  const currentShiftRecords = employeeShiftStates.flatMap(({ employee, shiftDate }) =>
    records.filter((record) =>
      record.employee_id === employee.id && record.attendance_date === shiftDate
    )
  );

  const presentCount = currentShiftRecords.filter(
    (record) => record.status.toLowerCase() === "present"
  ).length;

  const lateCount = currentShiftRecords.filter(
    (record) => record.status.toLowerCase() === "late"
  ).length;

  const absentCount = employeeShiftStates.filter(({ employee, shiftDate, shiftStarted }) => {
    if (!shiftStarted) return false;
    return !records.some((record) =>
      record.employee_id === employee.id && record.attendance_date === shiftDate
    );
  }).length;

  const chartData = dates.map((date) => {
    const dayRecords = records.filter((record) => record.attendance_date === date);
    const checkedInEmployeeIds = new Set(dayRecords.map((record) => record.employee_id));

    const absent = nightEmployees.filter((employee) => {
      const startTime = timeOnly(employee.night_shift_start_time) || companyStart;
      const endTime = timeOnly(employee.night_shift_end_time) || companyEnd;
      const overnight = startTime > endTime;

      // Yesterday's overnight shift remains in progress until its end time.
      const previousNightStillRunning =
        date === yesterday && overnight && localTime < endTime;

      const deadlinePassed = date < today
        ? !previousNightStillRunning
        : date === today && localTime >= startTime;

      return deadlinePassed && !checkedInEmployeeIds.has(employee.id);
    }).length;

    return {
      day: new Date(`${date}T12:00:00Z`).toLocaleDateString("en", { weekday: "short", timeZone: "UTC" }),
      Present: dayRecords.filter((record) => record.status.toLowerCase() === "present").length,
      Late: dayRecords.filter((record) => record.status.toLowerCase() === "late").length,
      Absent: absent,
    };
  });
  const employeeNames = new Map(employees.map((employee) => [employee.id, employee.name]));

  async function saveCompanySchedule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setMessage(""); setError("");
    const { error: updateError } = await supabase.from("companies").update({
      night_shift_start_time: companyStart, night_shift_end_time: companyEnd,
    }).eq("id", companyId);
    setSaving(false);
    if (updateError) { setError(updateError.message); return; }
    setMessage("Company Night Shift hours saved.");
  }

  async function moveEmployee(employee: Employee, shift: "day" | "night") {
    setMessage(""); setError("");
    const { error: updateError } = await supabase.from("employees").update({ shift_type: shift }).eq("id", employee.id).eq("company_id", companyId);
    if (updateError) { setError(updateError.message); return; }
    setEmployees((current) => current.map((item) => item.id === employee.id ? { ...item, shift_type: shift } : item));
    setMessage(`${employee.name} moved to ${shift === "night" ? "Night" : "Day"} Shift.`);
  }

  async function saveEmployeeSchedule(employee: Employee) {
    const draft = drafts[employee.id] ?? {
      start: timeOnly(employee.night_shift_start_time) || companyStart,
      end: timeOnly(employee.night_shift_end_time) || companyEnd,
    };
    if (!draft.start || !draft.end || draft.start === draft.end) { setError("Choose two different times for the employee's Night Shift."); return; }
    const { error: updateError } = await supabase.from("employees").update({
      night_shift_start_time: draft.start, night_shift_end_time: draft.end,
    }).eq("id", employee.id).eq("company_id", companyId);
    if (updateError) { setError(updateError.message); return; }
    setEmployees((current) => current.map((item) => item.id === employee.id ? { ...item, night_shift_start_time: draft.start, night_shift_end_time: draft.end } : item));
    setMessage(`Custom Night Shift hours saved for ${employee.name}.`);
  }

  async function resetEmployeeSchedule(employee: Employee) {
    const { error: updateError } = await supabase.from("employees").update({
      night_shift_start_time: null, night_shift_end_time: null,
    }).eq("id", employee.id).eq("company_id", companyId);
    if (updateError) { setError(updateError.message); return; }
    setEmployees((current) => current.map((item) => item.id === employee.id ? { ...item, night_shift_start_time: null, night_shift_end_time: null } : item));
    setDrafts((current) => { const next = { ...current }; delete next[employee.id]; return next; });
    setMessage(`${employee.name} now uses the company Night Shift hours.`);
  }

  async function exportAttendance(destination: "calc" | "excel" | "google") {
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
            `${syncResult.message}\n\nYour Google spreadsheet is ready:\n${syncResult.spreadsheetUrl}`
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

      const allRecords: AttendanceRecord[] = [];
      let offset = 0;
      const pageSize = 1000;

      while (true) {
        const { data, error } = await supabase
          .from("attendance")
          .select("id, employee_id, attendance_date, arrival_time, status, shift_type")
          .eq("company_id", companyId)
          .eq("shift_type", "night")
          .order("attendance_date", { ascending: false })
          .order("arrival_time", { ascending: true })
          .range(offset, offset + pageSize - 1);

        if (error) throw new Error(error.message);

        const batch = (data ?? []) as AttendanceRecord[];
        allRecords.push(...batch);

        if (batch.length < pageSize) break;
        offset += pageSize;
      }

      const { data: allEmployees, error: employeeError } = await supabase
        .from("employees")
        .select("id, name")
        .eq("company_id", companyId);

      if (employeeError) throw new Error(employeeError.message);

      const names = new Map(
        (allEmployees ?? []).map((employee) => [employee.id, employee.name])
      );

      const escapeCsv = (value: unknown) => {
        let result = String(value ?? "");

        if (/^[=+\-@\t\r]/.test(result)) {
          result = "'" + result;
        }

        return '"' + result.replace(/"/g, '""') + '"';
      };

      const rows = [
        ["Employee Name", "Attendance Date", "Arrival Time", "Status", "Shift"],
        ...allRecords.map((record) => [
          names.get(record.employee_id) ?? "Employee no longer registered",
          record.attendance_date,
          record.arrival_time,
          record.status,
          "Night",
        ]),
      ];

      const csv = "\uFEFF" + rows
        .map((row) => row.map(escapeCsv).join(","))
        .join("\r\n");

      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeCompanyName = companyName
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase();

      link.href = url;
      link.download = `holdy-${safeCompanyName || "company"}-night-shift-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      alert(
        `Night Shift attendance CSV downloaded (${allRecords.length} records). Open it with ${destination === "calc" ? "LibreOffice Calc" : "Microsoft Excel"}.`
      );

      setExportMenuOpen(false);
    } catch (err) {
      alert(
        "Could not export Night Shift attendance: " +
          (err instanceof Error ? err.message : "Unknown error")
      );
    } finally {
      setExporting(false);
    }
  }


  async function downloadPNG() {
    if (!chartRef.current) return;
    setExporting(true);

    try {
      const { toPng } = await import("html-to-image");
      const image = await toPng(chartRef.current, {
        pixelRatio: 2,
        backgroundColor: "#0f172a",
      });

      const link = document.createElement("a");
      link.download = "night-shift-attendance-chart.png";
      link.href = image;
      link.click();
    } catch (err) {
      console.error(err);
      alert("Could not download the Night Shift chart image.");
    } finally {
      setExporting(false);
    }
  }

  async function downloadPDF() {
    if (!chartRef.current) return;
    setExporting(true);

    try {
      const { toPng } = await import("html-to-image");
      const { jsPDF } = await import("jspdf");

      const image = await toPng(chartRef.current, {
        pixelRatio: 2,
        backgroundColor: "#0f172a",
      });

      const pdf = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      pdf.setFontSize(18);
      pdf.text(`${companyName} - Night Shift Attendance Report`, 14, 15);
      pdf.setFontSize(10);
      pdf.text("Night Shift attendance for the last 7 days", 14, 22);

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const properties = pdf.getImageProperties(image);

      const maxWidth = pageWidth - 28;
      const maxHeight = pageHeight - 38;
      const ratio = Math.min(
        maxWidth / properties.width,
        maxHeight / properties.height
      );

      const width = properties.width * ratio;
      const height = properties.height * ratio;

      pdf.addImage(image, "PNG", 14, 28, width, height);
      pdf.save("night-shift-attendance-chart.pdf");
    } catch (err) {
      console.error(err);
      alert("Could not create the Night Shift PDF report.");
    } finally {
      setExporting(false);
    }
  }

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-slate-950 text-white">Loading Night Shift Dashboard...</main>;
  if (error && !companyId) return <main className="min-h-screen bg-slate-950 p-8 text-white"><p className="text-rose-300">{error}</p><a className="mt-4 inline-block text-violet-300" href="/dashboard">← Return to Day Shift Dashboard</a></main>;

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-7xl">
        <nav className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-500/20 pb-5">
          <a href="/dashboard" className="text-lg font-black">Attendance <span className="text-violet-300">Holder</span></a>
          <div className="flex flex-wrap gap-2 text-sm">
            <a href="/dashboard" className="rounded-xl border border-slate-700 px-4 py-2 hover:bg-slate-800">← Day Shift Dashboard</a>
            <a href="/employees" className="rounded-xl border border-slate-700 px-4 py-2 hover:bg-slate-800">All Employees</a>
            <a href="/charts" className="rounded-xl border border-violet-400/40 px-4 py-2 text-violet-300 hover:bg-violet-400/10">All Charts</a>
          </div>
        </nav>

        <header className="mt-9 rounded-3xl border border-violet-400/30 bg-gradient-to-r from-violet-950/70 to-blue-950/50 p-6 sm:p-8">
          <p className="text-sm font-bold tracking-[0.2em] text-violet-300">HOLDY · NIGHT OPERATIONS</p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">🌙 Night Shift Dashboard</h1>
          <p className="mt-3 text-slate-300">{companyName} · {timezone} · {today}</p>
          <p className="mt-1 text-sm text-slate-400">A separate workspace for your Night Shift team. The universal company QR code remains the same.</p>
        </header>

        {message && <p role="status" className="mt-5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-300">{message}</p>}
        {error && <p role="alert" className="mt-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-300">{error}</p>}

        <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {[
            { label: "Night Shift employees", value: nightEmployees.length, color: "text-violet-300" },
            { label: "Checked in this shift", value: currentShiftRecords.length, color: "text-blue-300" },
            { label: "Present this shift", value: presentCount, color: "text-emerald-300" },
            { label: "Late this shift", value: lateCount, color: "text-amber-300" },
            { label: "Absent this shift", value: absentCount, color: "text-rose-300" },
          ].map((item) => <div key={item.label} className="rounded-2xl border border-violet-500/20 bg-slate-900 p-5"><p className="text-sm text-slate-400">{item.label}</p><p className={`mt-2 text-3xl font-black ${item.color}`}>{item.value}</p></div>)}
        </section>

        <section className="mt-7 grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
          <div className="rounded-2xl border border-violet-500/25 bg-slate-900 p-5 sm:p-6">
            <h2 className="text-xl font-bold">Company Night Shift hours</h2>
            <p className="mt-1 text-sm text-slate-400">Default hours inherited by Night Shift employees unless they have a custom schedule.</p>
            <form onSubmit={saveCompanySchedule} className="mt-5 grid grid-cols-2 gap-3">
              <label className="text-sm text-slate-300">Start time<input type="time" required value={companyStart} onChange={(event) => setCompanyStart(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white" /></label>
              <label className="text-sm text-slate-300">End time<input type="time" required value={companyEnd} onChange={(event) => setCompanyEnd(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white" /></label>
              <button disabled={saving} className="col-span-2 rounded-xl bg-violet-400 px-4 py-3 font-bold text-slate-950 hover:bg-violet-300 disabled:opacity-50">{saving ? "Saving..." : "Save Night Shift hours"}</button>
            </form>
            <p className="mt-3 text-xs text-slate-500">Overnight schedules such as 8:00 PM–5:00 AM are supported. Company timezone: {timezone}.</p>
          </div>

          <div className="rounded-2xl border border-violet-500/25 bg-slate-900 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">Night Shift attendance · 7 days</h2>
                <p className="mt-1 text-sm text-slate-400">Only records saved as Night Shift are included.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={downloadPNG} disabled={exporting} className="rounded-xl border border-violet-400/50 px-4 py-2 text-sm font-bold text-violet-300 hover:bg-violet-400/10 disabled:opacity-50">
                  {exporting ? "Preparing..." : "Download PNG"}
                </button>
                <button onClick={downloadPDF} disabled={exporting} className="rounded-xl border border-violet-400/50 px-4 py-2 text-sm font-bold text-violet-300 hover:bg-violet-400/10 disabled:opacity-50">
                  {exporting ? "Preparing..." : "Download PDF"}
                </button>
                <div className="relative">
                  <button
                    onClick={() => setExportMenuOpen((open) => !open)}
                    disabled={exporting || !companyId}
                    className="rounded-xl border border-violet-400/50 px-4 py-2 text-sm font-bold text-violet-300 hover:bg-violet-400/10 disabled:opacity-50"
                  >
                    {exporting ? "Preparing..." : "Update to Spreadsheet"}
                    <span className="ml-2">{exportMenuOpen ? "▲" : "▼"}</span>
                  </button>

                  {exportMenuOpen && (
                    <div className="absolute right-0 top-full z-30 mt-2 min-w-56 overflow-hidden rounded-xl border border-violet-500/30 bg-slate-950 p-1 shadow-xl">
                      <button
                        onClick={() => void exportAttendance("calc")}
                        disabled={exporting}
                        className="block w-full rounded-lg px-4 py-3 text-left text-sm font-semibold text-slate-200 hover:bg-violet-500/15 disabled:opacity-50"
                      >
                        LibreOffice Calc
                      </button>
                      <button
                        onClick={() => void exportAttendance("excel")}
                        disabled={exporting}
                        className="block w-full rounded-lg px-4 py-3 text-left text-sm font-semibold text-slate-200 hover:bg-violet-500/15 disabled:opacity-50"
                      >
                        Microsoft Excel
                      </button>
                      <button
                        onClick={() => void exportAttendance("google")}
                        disabled={exporting}
                        className="block w-full rounded-lg px-4 py-3 text-left text-sm font-semibold text-slate-200 hover:bg-violet-500/15 disabled:opacity-50"
                      >
                        Google Sheets
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div ref={chartRef} className="mt-5 h-64 rounded-xl bg-slate-900 p-2"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData}><CartesianGrid strokeDasharray="3 3" stroke="#334155"/><XAxis dataKey="day" stroke="#94a3b8"/><YAxis allowDecimals={false} stroke="#94a3b8"/><Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #6d28d9", borderRadius: 12 }}/><Legend/><Bar dataKey="Present" fill="#a78bfa" radius={[5,5,0,0]}/><Bar dataKey="Late" fill="#fbbf24" radius={[5,5,0,0]}/><Bar dataKey="Absent" fill="#fb7185" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div>
          </div>
        </section>

        <section className="mt-7 overflow-hidden rounded-2xl border border-violet-500/25 bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-5"><div><h2 className="text-xl font-bold">Night Shift employees</h2><p className="mt-1 text-sm text-slate-400">Manage this shift and its individual schedules.</p></div><a href="/employees" className="rounded-xl border border-violet-400/40 px-4 py-2 text-sm font-semibold text-violet-300 hover:bg-violet-400/10">Full employee management</a></div>
          {nightEmployees.length === 0 ? <div className="p-8 text-center"><p className="font-semibold">No employees assigned to Night Shift yet.</p><p className="mt-2 text-sm text-slate-400">Open Employees and move employees to Night Shift. They will appear here automatically.</p><a href="/employees" className="mt-4 inline-block rounded-xl bg-violet-400 px-4 py-2 font-bold text-slate-950">Manage employees</a></div> : <div className="divide-y divide-slate-800">{nightEmployees.map((employee) => { const draft = drafts[employee.id] ?? { start: timeOnly(employee.night_shift_start_time) || companyStart, end: timeOnly(employee.night_shift_end_time) || companyEnd }; const custom = Boolean(employee.night_shift_start_time && employee.night_shift_end_time); return <div key={employee.id} className="grid gap-4 p-5 lg:grid-cols-[1fr_auto] lg:items-center"><div><p className="font-bold">{employee.name}</p><p className="mt-1 text-xs text-slate-400">{custom ? "Custom schedule" : "Using company hours"} · {draft.start}–{draft.end}</p><div className="mt-3 flex flex-wrap items-end gap-2"><label className="text-xs text-slate-400">Start<input type="time" value={draft.start} onChange={(event) => setDrafts((current) => ({ ...current, [employee.id]: { ...draft, start: event.target.value } }))} className="mt-1 block rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-white"/></label><label className="text-xs text-slate-400">End<input type="time" value={draft.end} onChange={(event) => setDrafts((current) => ({ ...current, [employee.id]: { ...draft, end: event.target.value } }))} className="mt-1 block rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-sm text-white"/></label><button onClick={() => saveEmployeeSchedule(employee)} className="rounded-lg bg-violet-400 px-3 py-2 text-xs font-bold text-slate-950">Save custom hours</button><button onClick={() => resetEmployeeSchedule(employee)} className="rounded-lg border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-300">Use company hours</button></div></div><button onClick={() => moveEmployee(employee, "day")} className="rounded-xl border border-slate-600 px-4 py-3 text-sm font-semibold text-slate-300 hover:bg-slate-800">Move to Day Shift</button></div>; })}</div>}
        </section>

        <section className="mt-7 overflow-hidden rounded-2xl border border-violet-500/25 bg-slate-900">
          <div className="border-b border-slate-800 p-5"><h2 className="text-xl font-bold">Recent Night Shift attendance</h2><p className="mt-1 text-sm text-slate-400">Night Shift check-ins from the last 7 days.</p></div>
          {records.length === 0 ? <p className="p-8 text-center text-slate-400">No Night Shift attendance records yet.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-slate-800/70 text-slate-300"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Shift date</th><th className="px-5 py-3">Arrival</th><th className="px-5 py-3">Status</th></tr></thead><tbody>{records.map((record) => <tr key={record.id} className="border-t border-slate-800"><td className="px-5 py-3 font-medium">{employeeNames.get(record.employee_id) ?? "Unknown employee"}</td><td className="px-5 py-3 text-slate-300">{record.attendance_date}</td><td className="px-5 py-3 text-slate-300">{formatArrival(record.arrival_time, timezone)}</td><td className="px-5 py-3"><span className={`rounded-full px-3 py-1 text-xs font-bold ${record.status.toLowerCase() === "late" ? "bg-amber-400/10 text-amber-300" : "bg-emerald-400/10 text-emerald-300"}`}>{record.status}</span></td></tr>)}</tbody></table></div>}
        </section>
        <footer className="mt-8 text-center text-xs text-slate-500">Holdy · Night Shift workspace · Same universal company QR code</footer>
      </div>
    </main>
  );
}
