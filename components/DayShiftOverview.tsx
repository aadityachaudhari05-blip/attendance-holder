"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

interface Employee {
  id: string;
  name: string;
}

interface AttendanceRecord {
  id: string;
  employee_id: string;
  attendance_date: string;
  arrival_time: string;
  status: string;
  shift_type: string;
}

interface Props {
  companyId: string;
  companyName: string;
  timezone: string;
  employees: Employee[];
}

interface DailyData {
  date: string;
  day: string;
  Present: number;
  Late: number;
  Absent: number;
}

type ChartType = "bar" | "pie" | "line";

const PIE_COLORS = ["#34d399", "#fbbf24", "#f87171"];

function getCompanyDate(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${value("year")}-${value("month")}-${value("day")}`;
}

function getRecentDates(timezone: string, count: number) {
  const today = getCompanyDate(timezone);
  const date = new Date(`${today}T12:00:00Z`);

  return Array.from({ length: count }, (_, index) => {
    const day = new Date(date);
    day.setUTCDate(date.getUTCDate() - (count - 1 - index));
    return day.toISOString().slice(0, 10);
  });
}

export default function DayShiftOverview({
  companyId,
  companyName,
  timezone,
  employees,
}: Props) {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [chartType, setChartType] = useState<ChartType>("bar");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [lastUpdated, setLastUpdated] = useState("");
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const chartRef = useRef<HTMLDivElement>(null);

  const dates = useMemo(() => getRecentDates(timezone, 30), [timezone]);
  const chartDates = useMemo(() => dates.slice(-7), [dates]);

  const refreshAttendance = useCallback(async () => {
    if (!companyId) return;

    const allRecords: AttendanceRecord[] = [];
    let offset = 0;
    const pageSize = 1000;

    while (true) {
      const { data, error } = await supabase
        .from("attendance")
        .select("id, employee_id, attendance_date, arrival_time, status, shift_type")
        .eq("company_id", companyId)
        .eq("shift_type", "day")
        .gte("attendance_date", dates[0])
        .lte("attendance_date", dates[29])
        .order("attendance_date", { ascending: false })
        .order("arrival_time", { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error) {
        console.error("Could not load Day Shift attendance:", error.message);
        return;
      }

      const batch = (data ?? []) as AttendanceRecord[];
      allRecords.push(...batch);

      if (batch.length < pageSize) break;
      offset += pageSize;
    }

    setRecords(allRecords);
    setLastUpdated(
      new Intl.DateTimeFormat("en", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: timezone,
      }).format(new Date())
    );
  }, [companyId, dates, timezone]);

  useEffect(() => {
    if (!companyId) return;

    let active = true;

    async function update() {
      if (!active) return;
      await refreshAttendance();
      if (active) setLoading(false);
    }

    update();

    const channel = supabase
      .channel(`day-shift-overview-${companyId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "attendance",
          filter: `company_id=eq.${companyId}`,
        },
        () => {
          update();
        }
      )
      .subscribe();

    const interval = window.setInterval(update, 30000);

    return () => {
      active = false;
      window.clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [companyId, refreshAttendance]);

  const dailyData: DailyData[] = chartDates.map((date) => {
    const dayRecords = records.filter(
      (record) => record.attendance_date === date
    );

    const attendedIds = new Set(
      dayRecords.map((record) => record.employee_id)
    );

    const present = dayRecords.filter(
      (record) => record.status.toLowerCase() === "present"
    ).length;

    const late = dayRecords.filter(
      (record) => record.status.toLowerCase() === "late"
    ).length;

    const absent = employees.filter(
      (employee) => !attendedIds.has(employee.id)
    ).length;

    return {
      date,
      day: new Date(`${date}T12:00:00Z`).toLocaleDateString("en", {
        weekday: "short",
        timeZone: "UTC",
      }),
      Present: present,
      Late: late,
      Absent: absent,
    };
  });

  const totals = dailyData.reduce(
    (result, item) => ({
      Present: result.Present + item.Present,
      Late: result.Late + item.Late,
      Absent: result.Absent + item.Absent,
    }),
    { Present: 0, Late: 0, Absent: 0 }
  );

  const pieData = [
    { name: "Present", value: totals.Present },
    { name: "Late", value: totals.Late },
    { name: "Absent", value: totals.Absent },
  ];

  const employeeNames = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee.name])),
    [employees]
  );

  const filteredEmployees = employees.filter((employee) =>
    employee.name.toLowerCase().includes(employeeSearch.trim().toLowerCase())
  );

  function formatTime(value: string) {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  }

  async function downloadPNG() {
    if (!chartRef.current) return;

    setExporting(true);
    setMessage("");

    try {
      const { toPng } = await import("html-to-image");
      const image = await toPng(chartRef.current, {
        pixelRatio: 2,
        backgroundColor: "#0f172a",
      });

      const link = document.createElement("a");
      link.download = "attendance-holder-day-shift-chart.png";
      link.href = image;
      link.click();
    } catch (error) {
      console.error(error);
      setMessage("Could not download the chart image.");
      setMessageError(true);
    } finally {
      setExporting(false);
    }
  }

  async function downloadPDF() {
    if (!chartRef.current) return;

    setExporting(true);
    setMessage("");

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
      pdf.text(`${companyName} - Day Shift Attendance`, 14, 15);
      pdf.setFontSize(10);
      pdf.text("Attendance for the last 7 days", 14, 22);

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const properties = pdf.getImageProperties(image);

      const maxWidth = pageWidth - 28;
      const maxHeight = pageHeight - 38;
      const ratio = Math.min(
        maxWidth / properties.width,
        maxHeight / properties.height
      );

      pdf.addImage(
        image,
        "PNG",
        14,
        28,
        properties.width * ratio,
        properties.height * ratio
      );

      pdf.save("attendance-holder-day-shift-report.pdf");
    } catch (error) {
      console.error(error);
      setMessage("Could not create the PDF report.");
      setMessageError(true);
    } finally {
      setExporting(false);
    }
  }

  async function downloadCSV() {
    if (!companyId || exporting) return;

    setExporting(true);
    setMessage("");

    try {
      const allRecords: AttendanceRecord[] = [];
      let offset = 0;
      const pageSize = 1000;

      while (true) {
        const { data, error } = await supabase
          .from("attendance")
          .select("id, employee_id, attendance_date, arrival_time, status, shift_type")
          .eq("company_id", companyId)
          .eq("shift_type", "day")
          .order("attendance_date", { ascending: false })
          .order("arrival_time", { ascending: true })
          .range(offset, offset + pageSize - 1);

        if (error) throw new Error(error.message);

        const batch = (data ?? []) as AttendanceRecord[];
        allRecords.push(...batch);

        if (batch.length < pageSize) break;
        offset += pageSize;
      }

      const escapeCsv = (value: unknown) => {
        let text = String(value ?? "");
        if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
        return '"' + text.replace(/"/g, '""') + '"';
      };

      const rows = [
        ["Employee Name", "Attendance Date", "Arrival Time", "Status"],
        ...allRecords.map((record) => [
          employeeNames.get(record.employee_id) ?? "Employee no longer registered",
          record.attendance_date,
          record.arrival_time,
          record.status,
        ]),
      ];

      const csv =
        "\uFEFF" +
        rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n");

      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      const safeCompanyName = companyName
        .replace(/[^a-z0-9]+/gi, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase();

      link.href = url;
      link.download = `attendance-holder-${safeCompanyName || "company"}-day-shift-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setMessage(`Day Shift CSV downloaded (${allRecords.length} records).`);
      setMessageError(false);
    } catch (error) {
      setMessage(
        "Could not export attendance: " +
          (error instanceof Error ? error.message : "Unknown error")
      );
      setMessageError(true);
    } finally {
      setExporting(false);
    }
  }

  async function syncGoogleSheets() {
    if (!companyId || exporting) return;

    setExporting(true);
    setMessage("");

    try {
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
        setMessage(
          `${syncResult.message} Google spreadsheet: ${syncResult.spreadsheetUrl}`
        );
        setMessageError(false);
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
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Google Sheets sync failed."
      );
      setMessageError(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mt-8 space-y-8">
      <section className="rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-5">
        <p className="text-sm font-semibold uppercase tracking-widest text-emerald-300">
          ☀️ Day Shift Workspace
        </p>
        <h2 className="mt-2 text-2xl font-black">Day Shift overview</h2>
        <p className="mt-1 text-sm text-slate-300">
          Employee register, attendance analytics and records for your Day Shift team.
        </p>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold">Day Shift attendance charts</h2>
            <p className="mt-1 text-sm text-slate-400">
              Last 7 days · Automatically refreshes every 30 seconds.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {([
              ["bar", "Bar chart"],
              ["pie", "Pie chart"],
              ["line", "Line chart"],
            ] as [ChartType, string][]).map(([type, label]) => (
              <button
                key={type}
                onClick={() => setChartType(type)}
                className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                  chartType === type
                    ? "border-emerald-400 bg-emerald-400 text-slate-950"
                    : "border-slate-700 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            { label: "Present · 7 days", value: totals.Present, color: "text-emerald-400" },
            { label: "Late · 7 days", value: totals.Late, color: "text-amber-400" },
            { label: "Absent · 7 days", value: totals.Absent, color: "text-rose-400" },
          ].map((item) => (
            <div key={item.label} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
              <p className="text-sm text-slate-400">{item.label}</p>
              <p className={`mt-2 text-3xl font-black ${item.color}`}>{item.value}</p>
            </div>
          ))}
        </div>

        <div
          ref={chartRef}
          className="mt-6 min-h-[390px] rounded-xl bg-slate-900 p-3 sm:p-5"
        >
          <h3 className="mb-5 text-center text-lg font-bold">
            {chartType === "bar"
              ? "Daily Attendance Comparison"
              : chartType === "pie"
                ? "7-Day Attendance Distribution"
                : "7-Day Attendance Trend"}
          </h3>

          <ResponsiveContainer width="100%" height={340}>
            {chartType === "bar" ? (
              <BarChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                <XAxis dataKey="day" stroke="#94a3b8" />
                <YAxis allowDecimals={false} stroke="#94a3b8" />
                <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 12 }} />
                <Legend />
                <Bar dataKey="Present" fill="#34d399" radius={[5, 5, 0, 0]} />
                <Bar dataKey="Late" fill="#fbbf24" radius={[5, 5, 0, 0]} />
                <Bar dataKey="Absent" fill="#f87171" radius={[5, 5, 0, 0]} />
              </BarChart>
            ) : chartType === "line" ? (
              <LineChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                <XAxis dataKey="day" stroke="#94a3b8" />
                <YAxis allowDecimals={false} stroke="#94a3b8" />
                <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 12 }} />
                <Legend />
                <Line type="monotone" dataKey="Present" stroke="#34d399" strokeWidth={3} />
                <Line type="monotone" dataKey="Late" stroke="#fbbf24" strokeWidth={3} />
                <Line type="monotone" dataKey="Absent" stroke="#f87171" strokeWidth={3} />
              </LineChart>
            ) : (
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={115}
                  label={({ name, value }) => `${name}: ${value}`}
                >
                  {pieData.map((entry, index) => (
                    <Cell key={entry.name} fill={PIE_COLORS[index]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 12 }} />
                <Legend />
              </PieChart>
            )}
          </ResponsiveContainer>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            {lastUpdated ? `Last updated: ${lastUpdated}` : loading ? "Loading attendance..." : "No attendance data yet"}
          </p>
          <div className="flex flex-wrap gap-2">
            <button onClick={downloadPNG} disabled={exporting} className="rounded-xl border border-emerald-400/50 px-4 py-3 text-sm font-bold text-emerald-300 hover:bg-emerald-400/10 disabled:opacity-50">
              Download PNG
            </button>
            <button onClick={downloadPDF} disabled={exporting} className="rounded-xl bg-emerald-400 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-50">
              Download PDF
            </button>
            <div className="relative">
              <button
                onClick={() => setExportMenuOpen((open) => !open)}
                disabled={exporting}
                className="rounded-xl bg-emerald-400 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
              >
                {exporting ? "Preparing..." : "Export Attendance"}
                <span className="ml-2">{exportMenuOpen ? "▲" : "▼"}</span>
              </button>

              {exportMenuOpen && (
                <div className="absolute right-0 top-full z-30 mt-2 min-w-56 overflow-hidden rounded-xl border border-emerald-400/30 bg-slate-950 p-1 shadow-xl">
                  <button
                    onClick={() => {
                      setExportMenuOpen(false);
                      void downloadCSV();
                    }}
                    disabled={exporting}
                    className="block w-full rounded-lg px-4 py-3 text-left text-sm font-semibold text-slate-200 hover:bg-emerald-400/10 disabled:opacity-50"
                  >
                    Download Day Shift CSV
                  </button>
                  <button
                    onClick={() => {
                      setExportMenuOpen(false);
                      void syncGoogleSheets();
                    }}
                    disabled={exporting}
                    className="block w-full rounded-lg px-4 py-3 text-left text-sm font-semibold text-slate-200 hover:bg-emerald-400/10 disabled:opacity-50"
                  >
                    Google Sheets
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-5 sm:p-7">
          <div>
            <h2 className="text-xl font-bold">Day Shift attendance records</h2>
            <p className="mt-1 text-sm text-slate-400">
              Attendance history for the last 30 days.
            </p>
          </div>

        </div>

        {message && (
          <div role="status" className={`border-b border-slate-800 px-5 py-3 text-sm ${messageError ? "text-rose-300" : "text-emerald-300"}`}>
            {message}
          </div>
        )}

        {records.length === 0 ? (
          <div className="p-10 text-center text-slate-400">
            {loading ? "Loading attendance records..." : "No Day Shift attendance records in the last 30 days."}
          </div>
        ) : (
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="sticky top-0 bg-slate-800 text-slate-300">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Arrival</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.id} className="border-t border-slate-800">
                    <td className="px-4 py-3 text-slate-300">{record.attendance_date}</td>
                    <td className="px-4 py-3 font-medium">
                      {employeeNames.get(record.employee_id) ?? "Employee no longer registered"}
                    </td>
                    <td className="px-4 py-3 text-slate-300">{formatTime(record.arrival_time)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                        record.status.toLowerCase() === "late"
                          ? "bg-amber-400/10 text-amber-300"
                          : "bg-emerald-400/10 text-emerald-300"
                      }`}>
                        {record.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="border-t border-slate-800 px-5 py-3 text-xs text-slate-500">
          Showing {records.length} Day Shift records from the last 30 days.
        </p>
      </section>
    </div>
  );
}
