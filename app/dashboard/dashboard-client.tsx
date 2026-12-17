"use client";


import PremiumSubscribeButton from "@/components/PremiumSubscribeButton";
import DayShiftOverview from "@/components/DayShiftOverview";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { rememberAccount } from "@/lib/account-history";
import { getAllCountries, getAllTimezones, getCountryForTimezone } from "countries-and-timezones";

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

const allCountries = Object.values(getAllCountries()).sort((a, b) =>
  a.name.localeCompare(b.name)
);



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

export default function DashboardPage() {
  const [companyId, setCompanyId] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [managerUsername, setManagerUsername] = useState("");
  const [managerAvatar, setManagerAvatar] = useState("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [onLeaveCount, setOnLeaveCount] = useState(0);
  const [companyTimezone, setCompanyTimezone] = useState("Africa/Lagos");
  const [selectedCountryId, setSelectedCountryId] = useState("NG");
  const [countrySearch, setCountrySearch] = useState("Nigeria");
  const [displayTimezone, setDisplayTimezone] = useState("Africa/Lagos");
  const [deadlineHour, setDeadlineHour] = useState("08");
  const [deadlineMinute, setDeadlineMinute] = useState("00");
  const [deadlinePeriod, setDeadlinePeriod] = useState("AM");

  const selectedCountry = allCountries.find(
    (country) => country.id === selectedCountryId
  );

  const filteredCountries = allCountries.filter((country) =>
    country.name.toLowerCase().includes(countrySearch.toLowerCase())
  );

  const countryTimezones = Object.values(
    getAllTimezones({ deprecated: true })
  ).filter((timezone) =>
    timezone.countries.includes(selectedCountryId as (typeof timezone.countries)[number])
  );

  const countrySpecificTimezones = countryTimezones.filter(
    (timezone) => timezone.countries.length === 1
  );

  const availableTimezones = (
    countrySpecificTimezones.length
      ? countrySpecificTimezones
      : countryTimezones
  ).map((timezone) => timezone.name).sort();

  if (!selectedCountryId && companyTimezone === "UTC") {
    availableTimezones.push("UTC");
  }
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsError, setSettingsError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    async function loadDashboard() {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        window.location.href = "/login";
        return;
      }

      const { data: manager, error: managerError } = await supabase
        .from("manager_accounts")
        .select("username, avatar_url")
        .eq("auth_user_id", user.id)
        .maybeSingle();

      if (managerError) {
        console.error("Could not load manager username:", managerError.message);
      } else {
        const username = manager?.username ?? "";
        setManagerUsername(username);
        setManagerAvatar(manager?.avatar_url ?? "");

        if (username) {
          rememberAccount(username);
        }
      }

      const { data: companies, error: companyError } = await supabase
        .from("companies")
        .select("id, name, arrival_deadline, timezone")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1);

      if (companyError) {
        setErrorMessage("Could not load your company: " + companyError.message);
        setLoading(false);
        return;
      }

      const company = companies?.[0];

      if (!company) {
        setErrorMessage("You haven't registered a company yet.");
        setLoading(false);
        return;
      }

      const timezone = company.timezone || "Africa/Lagos";
      const deadline = (company.arrival_deadline || "08:00:00").slice(0, 5);

      setCompanyId(company.id);
      setCompanyName(company.name);
      setCompanyTimezone(timezone);
      setDisplayTimezone(timezone);

      const savedCountry = getCountryForTimezone(timezone);
      setSelectedCountryId(savedCountry?.id ?? "");
      setCountrySearch(savedCountry?.name ?? "");

      const [savedHour, savedMinute] = deadline.split(":");
      const savedHourNumber = Number(savedHour);

      setDeadlineHour(String(savedHourNumber % 12 || 12).padStart(2, "0"));
      setDeadlineMinute(savedMinute);
      setDeadlinePeriod(savedHourNumber >= 12 ? "PM" : "AM");

      let today: string;
      try {
        today = getCompanyDate(timezone);
      } catch {
        setErrorMessage(
          "Your company's timezone is invalid. Please correct it in attendance settings."
        );
        setLoading(false);
        return;
      }

      const { data: employeeData, error: employeeError } = await supabase
        .from("employees")
        .select("id, name")
        .eq("company_id", company.id)
        .eq("is_active", true)
        .eq("shift_type", "day")
        .order("name", { ascending: true });

      if (employeeError) {
        setErrorMessage("Could not load employees: " + employeeError.message);
        setLoading(false);
        return;
      }

      const { data: attendanceData, error: attendanceError } = await supabase
        .from("attendance")
        .select("id, employee_id, attendance_date, arrival_time, status")
        .eq("company_id", company.id)
        .eq("attendance_date", today)
        .eq("shift_type", "day")
        .order("arrival_time", { ascending: true });

      if (attendanceError) {
        setErrorMessage(
          "Could not load today's attendance: " + attendanceError.message
        );
        setLoading(false);
        return;
      }

      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        window.location.replace("/login");
        return;
      }

      const leaveResponse = await fetch("/api/leave-management", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: "no-store",
      });

      const leaveResult = await leaveResponse.json();

      if (leaveResponse.status === 401) {
        window.location.replace("/login");
        return;
      }

      if (!leaveResponse.ok) {
        throw new Error(
          leaveResult.error || "Could not load approved leave."
        );
      }

      const approvedLeaveEmployeeIds = new Set<string>(
        (leaveResult.requests ?? [])
          .filter(
            (request: {
              employee_id: string;
              status: string;
              start_date: string;
              end_date: string;
            }) =>
              request.status === "approved" &&
              request.start_date <= today &&
              request.end_date >= today
          )
          .map((request: { employee_id: string }) => request.employee_id)
      );

      const activeEmployeeIds = new Set(
        (employeeData ?? []).map((employee) => employee.id)
      );

      const checkedInEmployeeIds = new Set(
        (attendanceData ?? [])
          .filter((record) => activeEmployeeIds.has(record.employee_id))
          .map((record) => record.employee_id)
      );

      const employeesOnLeave = (employeeData ?? []).filter(
        (employee) =>
          approvedLeaveEmployeeIds.has(employee.id) &&
          !checkedInEmployeeIds.has(employee.id)
      ).length;

      setEmployees(employeeData ?? []);
      setAttendance(
        (attendanceData ?? []).filter((record) =>
          activeEmployeeIds.has(record.employee_id)
        )
      );
      setOnLeaveCount(employeesOnLeave);
      setLoading(false);
    }

    loadDashboard();
  }, []);

  const presentIds = new Set(attendance.map((record) => record.employee_id));
  const presentCount = attendance.filter(
    (record) => record.status.toLowerCase() === "present"
  ).length;
  const lateCount = attendance.filter(
    (record) => record.status.toLowerCase() === "late"
  ).length;
  const absentCount = Math.max(
    0,
    employees.length - presentIds.size - onLeaveCount
  );

  async function saveAttendanceSettings(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!companyId || savingSettings) return;

    setSettingsMessage("");
    setSettingsError(false);

    const timezone = companyTimezone.trim();

    const hour12 = Number(deadlineHour);
    const minute = Number(deadlineMinute);

    if (
      !Number.isInteger(hour12) ||
      hour12 < 1 ||
      hour12 > 12 ||
      !Number.isInteger(minute) ||
      minute < 0 ||
      minute > 59 ||
      !["AM", "PM"].includes(deadlinePeriod)
    ) {
      setSettingsMessage("Please enter a valid arrival deadline.");
      setSettingsError(true);
      return;
    }

    const hour24 = (hour12 % 12) + (deadlinePeriod === "PM" ? 12 : 0);
    const arrivalDeadline =
      String(hour24).padStart(2, "0") +
      ":" +
      String(minute).padStart(2, "0");

    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: timezone });
    } catch {
      setSettingsMessage(
        "That timezone is not valid. Choose a suggested timezone or enter a valid IANA timezone, such as Africa/Lagos."
      );
      setSettingsError(true);
      return;
    }

    setSavingSettings(true);

    const { error } = await supabase
      .from("companies")
      .update({
        arrival_deadline: arrivalDeadline,
        timezone,
      })
      .eq("id", companyId);

    setSavingSettings(false);

    if (error) {
      setSettingsMessage("Could not save settings: " + error.message);
      setSettingsError(true);
      return;
    }

    setCompanyTimezone(timezone);
    setDisplayTimezone(timezone);

    const { data: refreshedAttendance, error: refreshError } = await supabase
      .from("attendance")
      .select("id, employee_id, attendance_date, arrival_time, status")
      .eq("company_id", companyId)
      .eq("attendance_date", getCompanyDate(timezone))
      .eq("shift_type", "day")
      .order("arrival_time", { ascending: true });

    if (refreshError) {
      setSettingsMessage(
        "Settings saved, but attendance could not be refreshed: " +
          refreshError.message
      );
      setSettingsError(true);
      return;
    }

    setAttendance(refreshedAttendance ?? []);
    setSettingsMessage("Attendance settings saved successfully.");
  }

  function formatTime(value: string) {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: displayTimezone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        Loading your dashboard...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-6xl">
        <nav className="flex flex-wrap items-center justify-between gap-4">
          <a href="/" className="text-lg font-black">
            Attendance <span className="text-emerald-400">Holder</span>
          </a>

          <div className="flex flex-wrap gap-3 text-sm">
            <a
              href="/night-shift"
              className="rounded-xl border border-violet-400/40 px-4 py-2 text-violet-300 hover:bg-violet-400/10"
            >
              🌙 Open Night Shift Dashboard
            </a>
            <a
              href="/employees"
              className="rounded-xl border border-slate-700 px-4 py-2 hover:bg-slate-800"
            >
              Employees
            </a>
            <a
              href="/leave-management"
              className="rounded-xl border border-amber-400/40 px-4 py-2 text-amber-300 hover:bg-amber-400/10"
            >
              Leave Management
            </a>
            <a
              href="/work-with-ai"
              className="rounded-xl border border-purple-400/40 px-4 py-2 text-purple-300 hover:bg-purple-400/10"
            >
              ✨ Work with AI
            </a>
            <PremiumSubscribeButton />
            <a
              href="/switch-account"
              className="rounded-xl border border-emerald-400/40 px-4 py-2 text-emerald-400 hover:bg-emerald-400/10"
            >
              Switch Account
            </a>
            <a
              href="/profile"
              className="rounded-xl border border-emerald-400/40 px-4 py-2 text-emerald-400 hover:bg-emerald-400/10"
            >
              Profile
            </a>
            <button
              onClick={async () => {
                await supabase.auth.signOut();
                window.location.href = "/login";
              }}
              className="rounded-xl border border-slate-700 px-4 py-2 hover:bg-slate-800"
            >
              Sign out
            </button>
          </div>
        </nav>

        <header className="mt-10">
          <p className="text-sm font-semibold text-emerald-400">
            MANAGER DASHBOARD
          </p>
          <h1 className="mt-2 text-3xl font-black sm:text-4xl">
            {companyName || "Your company"}
          </h1>
          <p className="mt-3 text-slate-400">
            Today's attendance overview ·{" "}
            {getCompanyDate(displayTimezone)}
          </p>
        </header>

        <section className="mt-6 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-5">
          <div className="mb-4 flex items-center gap-4">
            {managerAvatar ? (
              <img
                src={managerAvatar}
                alt="Manager profile"
                className="h-16 w-16 rounded-full border-2 border-emerald-400 object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-400/20 text-2xl font-bold text-emerald-300">
                {(managerUsername[0] || "M").toUpperCase()}
              </div>
            )}
            <div>
              <h2 className="text-lg font-bold">Manager Account</h2>
              <a href="/profile" className="mt-1 inline-block text-sm text-emerald-400 hover:underline">
                Edit profile →
              </a>
            </div>
          </div>
          <p className="mt-2 text-sm text-slate-300">Your login username</p>
          <p className="mt-1 text-xl font-black text-emerald-300">
            {managerUsername || "Loading username..."}
          </p>
          <p className="mt-2 text-xs text-slate-400">
            Keep this username safe. You will need it to sign in.
          </p>
        </section>

        {errorMessage ? (
          <section className="mt-8 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-6">
            <p className="text-amber-200">{errorMessage}</p>
            <a
              href="/"
              className="mt-4 inline-block font-semibold text-emerald-400 hover:underline"
            >
              Go to company setup →
            </a>
          </section>
        ) : (
          <>
            <section className="mt-8 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
              <div className="mb-5">
                <h2 className="text-xl font-bold">Attendance settings</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Set the daily arrival deadline and the timezone used by your
                  company. Check-ins after the deadline are marked Late.
                </p>
              </div>

              <form
                onSubmit={saveAttendanceSettings}
                className="grid gap-4 sm:grid-cols-2"
              >
                <div>
                  <span className="mb-2 block text-sm font-semibold text-slate-200">
                    Daily arrival deadline
                  </span>

                  <div className="grid grid-cols-3 gap-2">
                    <label>
                      <span className="mb-1 block text-xs text-slate-400">Hour</span>
                      <select
                        value={deadlineHour}
                        onChange={(event) => setDeadlineHour(event.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white outline-none focus:border-emerald-400"
                      >
                        {Array.from({ length: 12 }, (_, index) => {
                          const hour = String(index + 1).padStart(2, "0");
                          return <option key={hour} value={hour}>{hour}</option>;
                        })}
                      </select>
                    </label>

                    <label>
                      <span className="mb-1 block text-xs text-slate-400">Minute</span>
                      <select
                        value={deadlineMinute}
                        onChange={(event) => setDeadlineMinute(event.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white outline-none focus:border-emerald-400"
                      >
                        {Array.from({ length: 60 }, (_, index) => {
                          const minute = String(index).padStart(2, "0");
                          return <option key={minute} value={minute}>{minute}</option>;
                        })}
                      </select>
                    </label>

                    <label>
                      <span className="mb-1 block text-xs text-slate-400">AM / PM</span>
                      <select
                        value={deadlinePeriod}
                        onChange={(event) => setDeadlinePeriod(event.target.value)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white outline-none focus:border-emerald-400"
                      >
                        <option value="AM">AM</option>
                        <option value="PM">PM</option>
                      </select>
                    </label>
                  </div>

                  <span className="mt-2 block text-xs text-slate-500">
                    Arrivals after this time will be marked Late.
                  </span>
                </div>

                <div className="block">
                  <span className="mb-2 block text-sm font-semibold text-slate-200">
                    Search for your company's country
                  </span>

                  <input
                    type="search"
                    value={countrySearch}
                    onChange={(event) => setCountrySearch(event.target.value)}
                    placeholder="Type a country name, e.g. Nigeria or India"
                    className="mb-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-emerald-400"
                  />

                  <select
                    value={selectedCountryId}
                    onChange={(event) => {
                      const countryId = event.target.value;
                      const country = allCountries.find(
                        (item) => item.id === countryId
                      );

                      setSelectedCountryId(countryId);
                      setCountrySearch(country?.name ?? "");

                      if (country?.timezones.length) {
                        setCompanyTimezone(country.timezones[0]);
                      }
                    }}
                    required
                    className="mb-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-emerald-400"
                  >
                    <option value="">Select a country</option>
                    {filteredCountries.map((country) => (
                      <option key={country.id} value={country.id}>
                        {country.name}
                      </option>
                    ))}
                  </select>

                  <label className="block">
                    <span className="mb-2 block text-sm font-semibold text-slate-200">
                      Company timezone
                    </span>
                    <select
                      value={companyTimezone}
                      onChange={(event) => setCompanyTimezone(event.target.value)}
                      required
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none focus:border-emerald-400"
                    >
                      {availableTimezones.map((timezone) => (
                        <option key={timezone} value={timezone}>
                          {timezone}
                        </option>
                      ))}
                    </select>
                  </label>

                  <span className="mt-2 block text-xs text-slate-500">
                    Search for a country, select it, then choose the timezone where your company operates.
                  </span>
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="rounded-xl bg-emerald-400 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {savingSettings ? "Saving..." : "Save attendance settings"}
                  </button>

                  {settingsMessage && (
                    <p
                      role="status"
                      className={`mt-3 text-sm ${
                        settingsError ? "text-rose-300" : "text-emerald-300"
                      }`}
                    >
                      {settingsMessage}
                    </p>
                  )}
                </div>
              </form>
            </section>

            <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <StatCard label="Total employees" value={employees.length} />
              <StatCard
                label="Present"
                value={presentCount}
                color="text-emerald-400"
              />
              <StatCard
                label="Late"
                value={lateCount}
                color="text-amber-400"
              />
              <StatCard
                label="On Leave"
                value={onLeaveCount}
                color="text-sky-400"
              />
              <StatCard
                label="Absent"
                value={absentCount}
                color="text-rose-400"
              />
            </section>

                        {companyId && (
              <DayShiftOverview
                companyId={companyId}
                companyName={companyName}
                timezone={displayTimezone}
                employees={employees}
              />
            )}


            <section className="mt-8 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 p-5 sm:p-6">
                <div>
                  <h2 className="text-xl font-bold">Today's check-ins</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Attendance recorded for {getCompanyDate(displayTimezone)}
                  </p>
                </div>
                <a
                  href="/employees"
                  className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-emerald-300"
                >
                  Manage employees
                </a>
              </div>

              {attendance.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-lg font-semibold">No check-ins yet</p>
                  <p className="mt-2 text-sm text-slate-400">
                    Today's attendance will appear here when employees check
                    in.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-sm">
                    <thead className="bg-slate-800/70 text-slate-300">
                      <tr>
                        <th className="px-5 py-4 font-semibold">Employee</th>
                        <th className="px-5 py-4 font-semibold">Arrival</th>
                        <th className="px-5 py-4 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attendance.map((record) => {
                        const employee = employees.find(
                          (item) => item.id === record.employee_id
                        );

                        return (
                          <tr
                            key={record.id}
                            className="border-t border-slate-800"
                          >
                            <td className="px-5 py-4 font-medium">
                              {employee?.name ?? "Unknown employee"}
                            </td>
                            <td className="px-5 py-4 text-slate-300">
                              {formatTime(record.arrival_time)}
                            </td>
                            <td className="px-5 py-4">
                              <span
                                className={`rounded-full px-3 py-1 text-xs font-bold ${
                                  record.status.toLowerCase() === "late"
                                    ? "bg-amber-400/10 text-amber-300"
                                    : "bg-emerald-400/10 text-emerald-300"
                                }`}
                              >
                                {record.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>


            <p className="mt-6 text-center text-xs text-slate-500">
              Attendance data is loaded from your Supabase database. Refresh
              the page to retrieve the latest records.
            </p>
          </>
        )}
      </div>
    </main>
  );
}

function StatCard({
  label,
  value,
  color = "text-white",
}: {
  label: string;
  value: number;
  color?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <p className="text-sm text-slate-400">{label}</p>
      <p className={`mt-3 text-4xl font-black ${color}`}>{value}</p>
    </div>
  );
}
