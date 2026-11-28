"use client";

import PremiumSubscribeButton from "@/components/PremiumSubscribeButton";

import { useCallback, useEffect, useRef, useState } from "react";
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

function getLastSevenDates(timezone: string) {
  const today = getCompanyDate(timezone);
  const date = new Date(`${today}T12:00:00Z`);

  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(date);
    day.setUTCDate(date.getUTCDate() - (6 - index));

    return day.toISOString().slice(0, 10);
  });
}

export default function ChartsPage() {
  const [companyId, setCompanyId] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [timezone, setTimezone] = useState("Africa/Lagos");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [chartType, setChartType] = useState<ChartType>("bar");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");
  const [exporting, setExporting] = useState(false);
  const [dates, setDates] = useState<string[]>([]);
  const chartRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDates(getLastSevenDates(timezone));
  }, [timezone]);

  const refreshAttendance = useCallback(async () => {
    if (!companyId) return;

    const dates = getLastSevenDates(timezone);
    const { data, error: attendanceError } = await supabase
      .from("attendance")
      .select("id, employee_id, attendance_date, arrival_time, status")
      .eq("company_id", companyId)
      .gte("attendance_date", dates[0])
      .lte("attendance_date", dates[6])
      .order("attendance_date", { ascending: true })
      .order("arrival_time", { ascending: true });

    if (attendanceError) {
      console.error("Could not refresh chart attendance:", attendanceError.message);
      return;
    }

    setRecords(data ?? []);
    setLastUpdated(
      new Intl.DateTimeFormat("en", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: timezone,
      }).format(new Date())
    );
  }, [companyId, timezone]);

  useEffect(() => {
    async function loadCompany() {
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
        .select("id, name, timezone")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1);

      if (companyError) {
        setError("Could not load your company: " + companyError.message);
        setLoading(false);
        return;
      }

      const company = companies?.[0];

      if (!company) {
        setError("You haven't registered a company yet.");
        setLoading(false);
        return;
      }

      const companyTimezone = company.timezone || "Africa/Lagos";

      const { data: employeeData, error: employeeError } = await supabase
        .from("employees")
        .select("id, name")
        .eq("company_id", company.id)
        .order("name", { ascending: true });

      if (employeeError) {
        setError("Could not load employees: " + employeeError.message);
        setLoading(false);
        return;
      }

      setCompanyName(company.name);
      setTimezone(companyTimezone);
      setEmployees(employeeData ?? []);
      setCompanyId(company.id);
    }

    loadCompany();
  }, []);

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
      .channel(`chart-attendance-${companyId}`)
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

  const dailyData: DailyData[] = dates.map((date) => {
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

    const day = new Date(`${date}T12:00:00Z`).toLocaleDateString("en", {
      weekday: "short",
      timeZone: "UTC",
    });

    return {
      date,
      day,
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
      link.download = `attendance-${chartType}-chart.png`;
      link.href = image;
      link.click();
    } catch (err) {
      console.error(err);
      alert("Could not download the chart image.");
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
      pdf.text(`${companyName} - Attendance Report`, 14, 15);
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

      const width = properties.width * ratio;
      const height = properties.height * ratio;

      pdf.addImage(image, "PNG", 14, 28, width, height);
      pdf.save(`attendance-${chartType}-chart.pdf`);
    } catch (err) {
      console.error(err);
      alert("Could not create the PDF report.");
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        Loading attendance charts...
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-5 text-center text-white">
        <div>
          <p className="text-red-400">{error}</p>
          <a href="/dashboard" className="mt-5 inline-block text-emerald-400 hover:underline">
            Return to Dashboard
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
      <nav className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <a href="/dashboard" className="text-lg font-black">
          Attendance <span className="text-emerald-400">Holder</span>
        </a>

        <div className="flex flex-wrap gap-3 text-sm">
          <a href="/dashboard" className="rounded-xl border border-slate-700 px-4 py-2 hover:bg-slate-800">
            Dashboard
          </a>
          <a href="/employees" className="rounded-xl border border-slate-700 px-4 py-2 hover:bg-slate-800">
            Employees
          </a>
          <a href="/work-with-ai" className="rounded-xl border border-purple-400/40 px-4 py-2 text-purple-300 hover:bg-purple-400/10">
            ✨ Work with AI
          </a>
          <PremiumSubscribeButton />
        </div>
      </nav>

      <header className="mt-10">
        <p className="text-sm font-semibold uppercase tracking-widest text-emerald-400">
          Attendance analytics
        </p>
        <h1 className="mt-2 text-3xl font-black sm:text-4xl">Attendance Charts</h1>
        <p className="mt-2 text-slate-400">
          {companyName} · Last 7 days · Company timezone: {timezone}
        </p>
      </header>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        {[
          { label: "Present", value: totals.Present, color: "text-emerald-400" },
          { label: "Late", value: totals.Late, color: "text-amber-400" },
          { label: "Absent", value: totals.Absent, color: "text-red-400" },
        ].map((item) => (
          <div key={item.label} className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <p className="text-sm text-slate-400">{item.label} · 7 days</p>
            <p className={`mt-2 text-3xl font-black ${item.color}`}>{item.value}</p>
          </div>
        ))}
      </section>

      <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold">Choose your chart</h2>
            <p className="mt-1 text-sm text-slate-400">
              Compare daily attendance or view the overall distribution.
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
                className={`rounded-xl border px-4 py-2 text-sm font-semibold ${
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

        <div
          ref={chartRef}
          className="mt-7 min-h-[390px] rounded-xl bg-slate-900 p-3 sm:p-5"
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
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    border: "1px solid #334155",
                    borderRadius: 12,
                  }}
                />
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
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    border: "1px solid #334155",
                    borderRadius: 12,
                  }}
                />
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
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    border: "1px solid #334155",
                    borderRadius: 12,
                  }}
                />
                <Legend />
              </PieChart>
            )}
          </ResponsiveContainer>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-slate-500">
            {lastUpdated ? `Last updated: ${lastUpdated}` : "Waiting for attendance data"}
            {" · "}Automatically refreshes every 30 seconds.
          </p>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={downloadPNG}
              disabled={exporting}
              className="rounded-xl border border-emerald-400/50 px-4 py-3 text-sm font-bold text-emerald-300 hover:bg-emerald-400/10 disabled:opacity-50"
            >
              Download PNG
            </button>
            <button
              onClick={downloadPDF}
              disabled={exporting}
              className="rounded-xl bg-emerald-400 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
            >
              Download PDF
            </button>
          </div>
        </div>
      </section>

      <footer className="mt-8 text-center text-xs text-slate-500">
        Attendance Holder · Your company's attendance data
      </footer>
    </main>
  );
}
