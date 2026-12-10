import "server-only";

import { supabaseAdmin } from "@/lib/supabase-admin";
import { syncCompanyAttendanceToGoogleSheets } from "@/lib/google/sync-attendance";
import { sendLeaveDecisionEmail } from "@/lib/mailer";

type Company = {
  id: string;
  name: string;
  timezone?: string | null;
  owner_id?: string | null;
};

type ToolArguments = Record<string, unknown>;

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

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function getToday(company: Company) {
  return getCompanyDate(company.timezone || "Africa/Lagos");
}

function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export const attendanceToolDeclarations = [
  {
    name: "get_today_attendance",
    description:
      "Get today's employee attendance records in batches of 100. Use page to retrieve additional batches.",
    parameters: {
      type: "object",
      properties: {
        page: {
          type: "integer",
          description: "Page number starting at 1. Each page contains up to 100 records.",
        },
      },
    },
  },
  {
    name: "get_attendance_summary",
    description:
      "Get the number of Present, Late, and Absent employees for a date. If no date is supplied, use today.",
    parameters: {
      type: "object",
      properties: {
        date: {
          type: "string",
          description: "Date in YYYY-MM-DD format. Optional.",
        },
      },
    },
  },
  {
    name: "get_attendance_trends",
    description:
      "Analyse daily attendance trends over a date range. Returns daily Present, Late, Absent, total check-ins and attendance percentages. Defaults to the last 7 days when no dates are provided. Maximum range is 366 days.",
    parameters: {
      type: "object",
      properties: {
        start_date: {
          type: ["string", "null"],
          description: "Start date in YYYY-MM-DD format, or null to use the default.",
        },
        end_date: {
          type: ["string", "null"],
          description: "End date in YYYY-MM-DD format, or null to use the default.",
        },
      },
    },
  },
  {
    name: "get_weekly_attendance_details",
    description:
      "Get a daily employee-by-employee attendance report showing actual names under Present, Late, and Absent for the last 7 days, including today. This tool takes no arguments.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "get_attendance_by_date",
    description:
      "Get recorded employee attendance for a specific date in batches of 100. Use page to retrieve additional batches.",
    parameters: {
      type: "object",
      properties: {
        date: {
          type: "string",
          description: "Date in YYYY-MM-DD format.",
        },
        page: {
          type: "integer",
          description: "Page number starting at 1. Each page contains up to 100 records.",
        },
      },
      required: ["date"],
    },
  },
  {
    name: "get_absent_employees",
    description:
      "Identify employees with no attendance record for a date. Supports optional department filtering and pages of 100 employees.",
    parameters: {
      type: "object",
      properties: {
        date: {
          type: "string",
          description: "Date in YYYY-MM-DD format. Optional; defaults to today.",
        },
        department: {
          type: "string",
          description: "Optional department name to filter absent employees.",
        },
        page: {
          type: "integer",
          description: "Page number starting at 1. Each page contains up to 100 employees.",
        },
      },
    },
  },
  {
    name: "get_employee_attendance",
    description:
      "Find an employee in the manager's company and retrieve their latest attendance history.",
    parameters: {
      type: "object",
      properties: {
        employee_name: {
          type: "string",
          description: "The employee's name.",
        },
      },
      required: ["employee_name"],
    },
  },
  {
    name: "list_employees",
    description:
      "List all active employees registered in the authenticated manager's company. Returns names and departments in pages of 100. Use this for requests asking for all registered employees, the employee register, or the employee count.",
    parameters: {
      type: "object",
      properties: {
        page: {
          type: "integer",
          description: "Page number starting at 1. Each page contains up to 100 employees.",
        },
        department: {
          type: "string",
          description: "Optional department name to filter employees.",
        },
      },
    },
  },
  {
    name: "add_employees",
    description:
      "Prepare an employee-addition proposal when the authenticated manager asks to add employees, including phrases such as 'add this employee', 'please add', or 'prepare to add'. This tool only prepares a pending proposal; the manager must explicitly confirm it before any employee is added. Skip employees who already exist.",
    parameters: {
      type: "object",
      properties: {
        names: {
          type: "array",
          items: { type: "string" },
          description: "An array of employee full names to add.",
        },
      },
      required: ["names"],
    },
  },
  {
    name: "remove_employees",
    description:
      "Archive one or more active employees from the authenticated manager's company ONLY when the manager explicitly asks to remove them. This preserves their historical attendance records.",
    parameters: {
      type: "object",
      properties: {
        names: {
          type: "array",
          items: { type: "string" },
          description: "The exact full names of the active employees to archive.",
        },
      },
      required: ["names"],
    },
  },
  {
    name: "sync_google_sheets",
    description:
      "Synchronise the authenticated company's latest employees and attendance records to its connected Google Sheets spreadsheet. Use when the manager explicitly asks to update, sync, or export attendance to Google Sheets.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "list_leave_requests",
    description:
      "Read leave requests belonging to the authenticated manager's company. Filter by status, employee name, or date range. Use this before deciding a request.",
    parameters: {
      type: "object",
      properties: {
        status: {
          type: "string",
          enum: ["pending", "approved", "rejected"],
          description: "Optional leave request status filter.",
        },
        employee_name: {
          type: "string",
          description: "Optional employee name to filter by.",
        },
        start_date: {
          type: "string",
          description: "Optional earliest leave start date, YYYY-MM-DD.",
        },
        end_date: {
          type: "string",
          description: "Optional latest leave end date, YYYY-MM-DD.",
        },
      },
    },
  },
  {
    name: "get_leave_notification_settings",
    description:
      "Check whether employee leave decision email notifications are enabled for the authenticated manager's company.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "decide_leave_request",
    description:
      "Prepare approval or rejection of one specific pending leave request. This action requires manager confirmation. Use the request ID returned by list_leave_requests. Never guess a request ID.",
    parameters: {
      type: "object",
      properties: {
        request_id: {
          type: "string",
          description: "Exact UUID of the leave request.",
        },
        decision: {
          type: "string",
          enum: ["approve", "reject"],
          description: "Whether to approve or reject the request.",
        },
        manager_comment: {
          type: "string",
          description: "Optional manager comment, maximum 2000 characters.",
        },
      },
      required: ["request_id", "decision"],
    },
  },
  {
    name: "update_leave_notification_settings",
    description:
      "Prepare to enable or disable employee leave decision email notifications for the authenticated manager's company. Requires manager confirmation.",
    parameters: {
      type: "object",
      properties: {
        email_enabled: {
          type: "boolean",
          description: "True to enable leave emails; false to disable them.",
        },
      },
      required: ["email_enabled"],
    },
  },
  {
    name: "request_attendance_export",
    description:
      "Request an attendance spreadsheet export ONLY when the manager explicitly asks to export or download attendance. Use xlsx for Microsoft Excel and csv for LibreOffice Calc.",
    parameters: {
      type: "object",
      properties: {
        format: {
          type: "string",
          description: "Export format: xlsx or csv.",
          enum: ["xlsx", "csv"],
        },
      },
      required: ["format"],
    },
  },
];

const PAGE_SIZE = 1000;
const MAX_AI_ATTENDANCE_RECORDS = 100;

async function getAllCompanyEmployees(company: Company) {
  const employees = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabaseAdmin
      .from("employees")
      .select("id, name, department")
      .eq("company_id", company.id)
      .eq("is_active", true)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw new Error("Could not read company employees.");
    }

    employees.push(...(data ?? []));

    if (!data || data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return employees;
}

async function getAttendancePageForDate(
  company: Company,
  date: string,
  page: number,
) {
  const safePage = Math.min(Math.max(1, page), 10000);
  const start = (safePage - 1) * MAX_AI_ATTENDANCE_RECORDS;
  const end = start + MAX_AI_ATTENDANCE_RECORDS - 1;

  const { data, count, error } = await supabaseAdmin
    .from("attendance")
    .select("id, employee_id, attendance_date, arrival_time, status", {
      count: "exact",
    })
    .eq("company_id", company.id)
    .eq("attendance_date", date)
    .order("arrival_time", { ascending: true })
    .order("id", { ascending: true })
    .range(start, end);

  if (error) {
    throw new Error("Could not read attendance page.");
  }

  const employeeIds = [
    ...new Set((data ?? []).map((record) => record.employee_id)),
  ];

  let employees: { id: string; name: string; department: string | null }[] = [];

  if (employeeIds.length > 0) {
    const result = await supabaseAdmin
      .from("employees")
      .select("id, name, department")
      .eq("company_id", company.id)
      .in("id", employeeIds);

    if (result.error) {
      throw new Error("Could not read employee details.");
    }

    employees = result.data ?? [];
  }

  const employeeMap = new Map(
    employees.map((employee) => [employee.id, employee]),
  );

  const attendance = (data ?? []).map((record) => ({
    employee_id: record.employee_id,
    employee_name:
      employeeMap.get(record.employee_id)?.name ?? "Unknown employee",
    department:
      employeeMap.get(record.employee_id)?.department ?? null,
    date: record.attendance_date,
    arrival_time: record.arrival_time,
    status: record.status,
  }));

  return {
    attendance,
    total: count ?? 0,
    page: safePage,
    total_pages: Math.ceil((count ?? 0) / MAX_AI_ATTENDANCE_RECORDS),
  };
}

async function getWeeklyAttendanceDetails(
  company: Company,
  startDate: string,
  endDate: string,
) {
  const activeEmployees = await getAllCompanyEmployees(company);

  const records: {
    employee_id: string;
    attendance_date: string;
    arrival_time: string | null;
    status: string;
  }[] = [];

  let offset = 0;

  while (true) {
    const { data, error } = await supabaseAdmin
      .from("attendance")
      .select("employee_id, attendance_date, arrival_time, status")
      .eq("company_id", company.id)
      .gte("attendance_date", startDate)
      .lte("attendance_date", endDate)
      .order("attendance_date", { ascending: true })
      .order("arrival_time", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw new Error("Could not read weekly attendance records.");
    }

    records.push(...(data ?? []));

    if (!data || data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  const employeeIds = [...new Set(records.map((record) => record.employee_id))];
  const employeeMap = new Map(
    activeEmployees.map((employee) => [
      employee.id,
      { name: employee.name, department: employee.department },
    ]),
  );

  for (let i = 0; i < employeeIds.length; i += 500) {
    const batch = employeeIds.slice(i, i + 500);
    const { data, error } = await supabaseAdmin
      .from("employees")
      .select("id, name, department")
      .eq("company_id", company.id)
      .in("id", batch);

    if (error) {
      throw new Error("Could not read employee names for weekly attendance.");
    }

    for (const employee of data ?? []) {
      employeeMap.set(employee.id, {
        name: employee.name,
        department: employee.department,
      });
    }
  }

  const recordsByDate = new Map<string, typeof records>();

  for (const record of records) {
    const dayRecords = recordsByDate.get(record.attendance_date) ?? [];
    dayRecords.push(record);
    recordsByDate.set(record.attendance_date, dayRecords);
  }

  const days = [];
  let date = startDate;

  while (date <= endDate) {
    const dayRecords = recordsByDate.get(date) ?? [];
    const recordedEmployeeIds = new Set<string>();

    const presentEmployees = [];
    const lateEmployees = [];
    const otherStatusEmployees = [];

    for (const record of dayRecords) {
      if (recordedEmployeeIds.has(record.employee_id)) continue;
      recordedEmployeeIds.add(record.employee_id);

      const employee = employeeMap.get(record.employee_id);
      const details = {
        employee_id: record.employee_id,
        name: employee?.name ?? "Unknown employee",
        department: employee?.department ?? null,
        arrival_time: record.arrival_time,
      };

      if (record.status === "Present") {
        presentEmployees.push(details);
      } else if (record.status === "Late") {
        lateEmployees.push(details);
      } else {
        otherStatusEmployees.push({
          ...details,
          status: record.status,
        });
      }
    }

    const absentEmployees = activeEmployees
      .filter((employee) => !recordedEmployeeIds.has(employee.id))
      .map((employee) => ({
        employee_id: employee.id,
        name: employee.name,
        department: employee.department,
      }));

    days.push({
      date,
      present_count: presentEmployees.length,
      late_count: lateEmployees.length,
      absent_count: absentEmployees.length,
      present_employees: presentEmployees,
      late_employees: lateEmployees,
      absent_employees: absentEmployees,
      other_status_employees: otherStatusEmployees,
    });

    date = shiftDate(date, 1);
  }

  return {
    company: company.name,
    start_date: startDate,
    end_date: endDate,
    total_active_employees: activeEmployees.length,
    days,
  };
}

export async function executeAttendanceTool(
  name: string,
  args: ToolArguments,
  company: Company,
) {
  const today = getToday(company);

  if (name === "get_weekly_attendance_details") {
    const startDate = shiftDate(today, -6);
    return getWeeklyAttendanceDetails(company, startDate, today);
  }

  if (name === "get_today_attendance") {
    const page = Number.isInteger(args.page) && (args.page as number) > 0
      ? (args.page as number)
      : 1;
    const result = await getAttendancePageForDate(company, today, page);

    return {
      company: company.name,
      date: today,
      total_checked_in: result.total,
      page: result.page,
      page_size: MAX_AI_ATTENDANCE_RECORDS,
      returned_records: result.attendance.length,
      total_pages: result.total_pages,
      has_more_records: result.page < result.total_pages,
      attendance: result.attendance,
    };
  }

  if (name === "list_employees") {
    const page =
      Number.isInteger(args.page) && (args.page as number) > 0
        ? (args.page as number)
        : 1;

    const department =
      typeof args.department === "string" ? args.department.trim() : "";

    const pageSize = 100;
    const start = (page - 1) * pageSize;
    const end = start + pageSize - 1;

    let query = supabaseAdmin
      .from("employees")
      .select("id, name, department", { count: "exact" })
      .eq("company_id", company.id)
      .eq("is_active", true);

    if (department) {
      query = query.eq("department", department);
    }

    const { data, error, count } = await query
      .order("created_at", { ascending: true })
      .range(start, end);

    if (error) {
      console.error("Holdy employee register query failed:", error);
      throw new Error("Could not retrieve the employee register.");
    }

    const total = count ?? 0;

    return {
      company: company.name,
      department: department || null,
      total_active_employees: total,
      page,
      page_size: pageSize,
      total_pages: Math.ceil(total / pageSize),
      has_more_records: page * pageSize < total,
      employees: (data ?? []).map((employee) => ({
        name: employee.name,
        department: employee.department,
      })),
    };
  }

  if (name === "get_attendance_trends") {
    const hasStart = args.start_date != null;
    const hasEnd = args.end_date != null;

    if (hasStart !== hasEnd) {
      return {
        error: "Please provide both start_date and end_date, or leave both empty for the last 7 days.",
      };
    }

    const startDate = hasStart
      ? args.start_date
      : shiftDate(today, -6);

    const endDate = hasEnd
      ? args.end_date
      : today;

    if (!isValidDate(startDate) || !isValidDate(endDate)) {
      return {
        error: "Please provide valid dates in YYYY-MM-DD format.",
      };
    }

    const days =
      (Date.parse(`${endDate}T00:00:00.000Z`) -
        Date.parse(`${startDate}T00:00:00.000Z`)) /
      86400000 + 1;

    if (days < 1 || days > 366) {
      return {
        error: "The date range must be between 1 and 366 days.",
      };
    }

    const { data, error } = await supabaseAdmin.rpc(
      "holdy_get_attendance_trends",
      {
        p_company_id: company.id,
        p_start_date: startDate,
        p_end_date: endDate,
      },
    );

    if (error) {
      console.error("Holdy attendance trends RPC failed:", error);
      throw new Error("Could not calculate attendance trends.");
    }

    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      !Array.isArray((data as Record<string, unknown>).days)
    ) {
      throw new Error("Attendance trends returned invalid data.");
    }

    const report = data as {
      total_active_employees: number;
      start_date: string;
      end_date: string;
      days: Array<{
        date: string;
        present: number;
        late: number;
        absent: number;
        total_checked_in: number;
        attendance_percentage: number;
      }>;
    };

    if (
      !Number.isInteger(report.total_active_employees) ||
      report.total_active_employees < 0 ||
      report.days.length !== days
    ) {
      throw new Error("Attendance trends returned invalid statistics.");
    }

    return {
      company: company.name,
      total_active_employees: report.total_active_employees,
      start_date: report.start_date,
      end_date: report.end_date,
      days: report.days,
    };
  }

  if (name === "get_attendance_summary") {
    const date = args.date === undefined ? today : args.date;

    if (!isValidDate(date)) {
      return { error: "Please provide a valid date in YYYY-MM-DD format." };
    }

    const { data, error } = await supabaseAdmin.rpc(
      "holdy_get_attendance_summary",
      {
        p_company_id: company.id,
        p_date: date,
      },
    );

    if (error) {
      console.error("Holdy attendance summary RPC failed:", error);
      throw new Error("Could not calculate the attendance summary.");
    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("The attendance summary returned invalid data.");
    }

    const summary = data as Record<string, unknown>;
    const fields = [
      "total_employees",
      "present",
      "late",
      "absent",
      "total_checked_in",
    ];

    for (const field of fields) {
      const value = summary[field];

      if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 0
      ) {
        throw new Error("The attendance summary returned invalid counts.");
      }
    }

    return {
      company: company.name,
      date,
      total_employees: summary.total_employees,
      present: summary.present,
      late: summary.late,
      absent: summary.absent,
      total_checked_in: summary.total_checked_in,
    };
  }

  if (name === "get_attendance_by_date") {
    const date = args.date;

    if (!isValidDate(date)) {
      return { error: "Please provide a valid date in YYYY-MM-DD format." };
    }

    const page = Number.isInteger(args.page) && (args.page as number) > 0
      ? (args.page as number)
      : 1;
    const result = await getAttendancePageForDate(company, date, page);

    return {
      company: company.name,
      date,
      total_checked_in: result.total,
      page: result.page,
      page_size: MAX_AI_ATTENDANCE_RECORDS,
      returned_records: result.attendance.length,
      total_pages: result.total_pages,
      has_more_records: result.page < result.total_pages,
      attendance: result.attendance,
    };
  }

  if (name === "get_absent_employees") {
    const date = args.date === undefined ? today : args.date;

    if (!isValidDate(date)) {
      return { error: "Please provide a valid date in YYYY-MM-DD format." };
    }

    if (
      args.department !== undefined &&
      (typeof args.department !== "string" ||
        !args.department.trim() ||
        args.department.length > 100)
    ) {
      return { error: "Please provide a valid department name." };
    }

    const requestedPage =
      Number.isInteger(args.page) && (args.page as number) > 0
        ? (args.page as number)
        : 1;

    const page = Math.min(requestedPage, 10000);
    const department = typeof args.department === "string"
      ? args.department.trim()
      : null;

    const { data, error } = await supabaseAdmin.rpc(
      "holdy_get_absent_employees",
      {
        p_company_id: company.id,
        p_date: date,
        p_department: department,
        p_page: page,
        p_page_size: MAX_AI_ATTENDANCE_RECORDS,
      },
    );

    if (error) {
      console.error("Holdy absent employees RPC failed:", error);
      throw new Error("Could not retrieve absent employees.");
    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw new Error("The absent employees function returned invalid data.");
    }

    const report = data as Record<string, unknown>;
    const numericFields = [
      "total_employees_checked",
      "total_absent",
      "page",
      "page_size",
      "returned_records",
      "total_pages",
    ];

    for (const field of numericFields) {
      const value = report[field];

      if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 0
      ) {
        throw new Error("The absent employees function returned invalid counts.");
      }
    }

    if (
      typeof report.has_more_records !== "boolean" ||
      !Array.isArray(report.absent_employees)
    ) {
      throw new Error("The absent employees function returned invalid results.");
    }

    return {
      company: company.name,
      date,
      department: department,
      total_employees_checked: report.total_employees_checked,
      total_absent: report.total_absent,
      page: report.page,
      page_size: report.page_size,
      returned_records: report.returned_records,
      total_pages: report.total_pages,
      has_more_records: report.has_more_records,
      absent_employees: report.absent_employees,
    };
  }

  if (name === "get_employee_attendance") {
    const employeeName = args.employee_name;

    if (
      typeof employeeName !== "string" ||
      !employeeName.trim() ||
      employeeName.length > 100
    ) {
      return { error: "Please provide a valid employee name." };
    }

    const { data, error: searchError } = await supabaseAdmin.rpc(
      "holdy_find_employees_by_name",
      {
        p_company_id: company.id,
        p_employee_name: employeeName.trim(),
      },
    );

    if (searchError) {
      console.error("Holdy employee search RPC failed:", searchError);
      throw new Error("Could not search for the employee.");
    }

    if (!Array.isArray(data)) {
      throw new Error("Employee search returned invalid data.");
    }

    const matches = data as Array<{
      id: string;
      name: string;
      department: string | null;
    }>;

    if (matches.length === 0) {
      return {
        error: `No employee named "${employeeName}" was found in this company.`,
      };
    }

    if (matches.length > 1) {
      return {
        error: "More than one employee has that name. Please clarify which one.",
        matching_employees: matches.map((employee) => employee.name),
      };
    }

    const employee = matches[0];

    const { data: records, error } = await supabaseAdmin
      .from("attendance")
      .select("attendance_date, arrival_time, status")
      .eq("company_id", company.id)
      .eq("employee_id", employee.id)
      .order("attendance_date", { ascending: false })
      .order("arrival_time", { ascending: false })
      .limit(100);

    if (error) {
      throw new Error("Could not read employee attendance history.");
    }

    return {
      company: company.name,
      employee: employee.name,
      department: employee.department,
      records_found: records?.length ?? 0,
      attendance_history: records ?? [],
    };
  }

  if (name === "add_employees") {
    if (
      !Array.isArray(args.names) ||
      args.names.length === 0 ||
      args.names.length > 100
    ) {
      return { error: "Please provide between 1 and 100 employee names." };
    }

    const names: string[] = [];
    const seen = new Set<string>();

    for (const value of args.names) {
      if (typeof value !== "string") {
        return { error: "Every employee name must be text." };
      }

      const employeeName = value.trim();

      if (!employeeName || employeeName.length > 100) {
        return {
          error: "Each name must contain between 1 and 100 characters.",
        };
      }

      const key = employeeName.toLocaleLowerCase();

      if (!seen.has(key)) {
        seen.add(key);
        names.push(employeeName);
      }
    }

    const { data: existingNamesData, error: duplicateSearchError } =
      await supabaseAdmin.rpc("holdy_find_existing_employee_names", {
        p_company_id: company.id,
        p_names: names,
      });

    if (duplicateSearchError) {
      console.error("Holdy duplicate employee search failed:", duplicateSearchError);
      throw new Error("Could not check for existing employees.");
    }

    if (
      !Array.isArray(existingNamesData) ||
      !existingNamesData.every((value) => typeof value === "string")
    ) {
      throw new Error("Employee duplicate search returned invalid data.");
    }

    const existingNames = new Set(
      existingNamesData.map((employeeName) =>
        employeeName.trim().toLocaleLowerCase()
      )
    );

    const toInsert = names.filter(
      (employeeName) =>
        !existingNames.has(employeeName.toLocaleLowerCase())
    );

    const skipped = names.filter(
      (employeeName) =>
        existingNames.has(employeeName.toLocaleLowerCase())
    );

    if (toInsert.length === 0) {
      return {
        success: true,
        added: [],
        skipped,
        message: "All these employees already exist.",
      };
    }

    const { data: addedEmployees, error: insertError } =
      await supabaseAdmin
        .from("employees")
        .insert(
          toInsert.map((employeeName) => ({
            company_id: company.id,
            name: employeeName,
          }))
        )
        .select("id, name");

    if (insertError) {
      console.error(
        "Holdy employee insert database error:",
        JSON.stringify(insertError, Object.getOwnPropertyNames(insertError))
      );
      throw new Error("Could not add the requested employees.");
    }

    return {
      success: true,
      added: addedEmployees ?? [],
      skipped,
      message: `${addedEmployees?.length ?? 0} employee(s) added successfully.`,
    };
  }

  if (name === "remove_employees") {
    if (
      !Array.isArray(args.names) ||
      args.names.length === 0 ||
      args.names.length > 100
    ) {
      return { error: "Please provide between 1 and 100 employee names." };
    }

    const requestedNames: string[] = [];
    const seen = new Set<string>();

    for (const value of args.names) {
      if (typeof value !== "string") {
        return { error: "Every employee name must be text." };
      }

      const employeeName = value.trim();

      if (!employeeName || employeeName.length > 100) {
        return {
          error: "Each name must contain between 1 and 100 characters.",
        };
      }

      const key = employeeName.toLocaleLowerCase();

      if (!seen.has(key)) {
        seen.add(key);
        requestedNames.push(employeeName);
      }
    }

    const requestedKeys = new Set(
      requestedNames.map((employeeName) => employeeName.toLocaleLowerCase())
    );

    const matchedEmployees: { id: string; name: string }[] = [];
    let offset = 0;

    // Search every active employee in stable batches.
    while (true) {
      const { data: employeePage, error: lookupError } =
        await supabaseAdmin
          .from("employees")
          .select("id, name")
          .eq("company_id", company.id)
          .eq("is_active", true)
          .order("id", { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1);

      if (lookupError) {
        console.error("Holdy employee archive lookup failed:", lookupError);
        throw new Error("Could not find the requested active employees.");
      }

      const page = employeePage ?? [];

      matchedEmployees.push(
        ...page.filter((employee) =>
          requestedKeys.has(employee.name.trim().toLocaleLowerCase())
        )
      );

      if (page.length < PAGE_SIZE) {
        break;
      }

      offset += PAGE_SIZE;
    }

    const matchedKeys = new Set(
      matchedEmployees.map((employee) => employee.name.trim().toLocaleLowerCase())
    );

    const notFound = requestedNames.filter(
      (employeeName) => !matchedKeys.has(employeeName.toLocaleLowerCase())
    );

    if (matchedEmployees.length === 0) {
      return {
        success: true,
        archived: [],
        not_found: notFound,
        message: "No matching active employees were found. Nothing was changed.",
      };
    }

    const employeeIds = matchedEmployees.map((employee) => employee.id);

    const { data: archivedEmployees, error: archiveError } =
      await supabaseAdmin
        .from("employees")
        .update({ is_active: false })
        .eq("company_id", company.id)
        .eq("is_active", true)
        .in("id", employeeIds)
        .select("id, name");

    if (archiveError) {
      console.error("Holdy employee archive failed:", archiveError);
      throw new Error("Could not archive the requested employees.");
    }

    const archivedCount = archivedEmployees?.length ?? 0;
    const notFoundMessage = notFound.length
      ? ` Not found or already archived: ${notFound.join(", ")}.`
      : "";

    return {
      success: true,
      archived: archivedEmployees ?? [],
      not_found: notFound,
      message: `${archivedCount} employee(s) archived successfully. Their attendance history was preserved.${notFoundMessage}`,
    };
  }

  if (name === "list_leave_requests") {
    const status = args.status;
    const employeeFilter =
      typeof args.employee_name === "string"
        ? args.employee_name.trim().toLocaleLowerCase()
        : "";

    if (
      status !== undefined &&
      status !== "pending" &&
      status !== "approved" &&
      status !== "rejected"
    ) {
      return { error: "Invalid leave request status filter." };
    }

    if (
      args.start_date !== undefined &&
      !isValidDate(args.start_date)
    ) {
      return { error: "The start date must use YYYY-MM-DD format." };
    }

    if (
      args.end_date !== undefined &&
      !isValidDate(args.end_date)
    ) {
      return { error: "The end date must use YYYY-MM-DD format." };
    }

    if (
      typeof args.start_date === "string" &&
      typeof args.end_date === "string" &&
      args.start_date > args.end_date
    ) {
      return { error: "The start date cannot be after the end date." };
    }

    let query = supabaseAdmin
      .from("leave_requests")
      .select(
        "id, employee_id, leave_type, start_date, end_date, reason, status, manager_comment, decided_at, created_at"
      )
      .eq("company_id", company.id)
      .order("created_at", { ascending: false })
      .limit(500);

    if (status) query = query.eq("status", status);
    if (typeof args.start_date === "string") {
      query = query.gte("start_date", args.start_date);
    }
    if (typeof args.end_date === "string") {
      query = query.lte("end_date", args.end_date);
    }

    const { data: requests, error } = await query;
    if (error) throw error;

    const employeeIds = [
      ...new Set((requests ?? []).map((item) => item.employee_id)),
    ];

    const { data: employees, error: employeeError } =
      employeeIds.length > 0
        ? await supabaseAdmin
            .from("employees")
            .select("id, name")
            .eq("company_id", company.id)
            .in("id", employeeIds)
        : { data: [], error: null };

    if (employeeError) throw employeeError;

    const employeeNames = new Map(
      (employees ?? []).map((employee) => [employee.id, employee.name])
    );

    const { data: leaveTypes, error: typeError } = await supabaseAdmin
      .from("leave_types")
      .select("code, label");

    if (typeError) throw typeError;

    const typeNames = new Map(
      (leaveTypes ?? []).map((item) => [item.code, item.label])
    );

    const results = (requests ?? [])
      .map((item) => ({
        ...item,
        employee_name: employeeNames.get(item.employee_id) ?? "Unknown employee",
        leave_type_label: typeNames.get(item.leave_type) ?? item.leave_type,
      }))
      .filter((item) =>
        !employeeFilter ||
        item.employee_name.toLocaleLowerCase().includes(employeeFilter)
      )
      .slice(0, 100);

    return {
      success: true,
      company: company.name,
      returned: results.length,
      maximum_returned: 100,
      requests: results,
      note: "Use the exact request ID when preparing a decision.",
    };
  }

  if (name === "get_leave_notification_settings") {
    const { data, error } = await supabaseAdmin
      .from("leave_notification_settings")
      .select("email_enabled")
      .eq("company_id", company.id)
      .maybeSingle();

    if (error) throw error;

    return {
      success: true,
      email_enabled: data?.email_enabled ?? false,
      message: data?.email_enabled
        ? "Leave email notifications are enabled."
        : "Leave email notifications are disabled.",
    };
  }

  if (name === "decide_leave_request") {
    const requestId =
      typeof args.request_id === "string" ? args.request_id.trim() : "";

    const decision = args.decision;
    const managerComment =
      typeof args.manager_comment === "string"
        ? args.manager_comment.trim()
        : "";

    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(requestId)) {
      return { error: "A valid leave request ID is required." };
    }

    if (decision !== "approve" && decision !== "reject") {
      return { error: "Choose approve or reject." };
    }

    if (managerComment.length > 2000) {
      return { error: "Manager comments cannot exceed 2,000 characters." };
    }

    const { data: leaveRequest, error: requestError } =
      await supabaseAdmin
        .from("leave_requests")
        .select("id, employee_id, start_date, end_date, status")
        .eq("id", requestId)
        .eq("company_id", company.id)
        .maybeSingle();

    if (requestError) throw requestError;

    if (!leaveRequest) {
      return { error: "Leave request not found in this company." };
    }

    if (leaveRequest.status !== "pending") {
      return { error: "This leave request has already been reviewed." };
    }

    if (decision === "approve") {
      const { data: overlaps, error: overlapError } =
        await supabaseAdmin
          .from("leave_requests")
          .select("id")
          .eq("company_id", company.id)
          .eq("employee_id", leaveRequest.employee_id)
          .eq("status", "approved")
          .neq("id", leaveRequest.id)
          .lte("start_date", leaveRequest.end_date)
          .gte("end_date", leaveRequest.start_date)
          .limit(1);

      if (overlapError) throw overlapError;

      if (overlaps && overlaps.length > 0) {
        return {
          error: "This employee already has approved leave during these dates.",
        };
      }
    }

    const now = new Date().toISOString();

    const updateValues: Record<string, unknown> = {
      status: decision === "approve" ? "approved" : "rejected",
      manager_comment: managerComment || null,
      decided_at: now,
      updated_at: now,
    };

    if (company.owner_id) {
      updateValues.decided_by = company.owner_id;
    }

    const { data: updated, error: updateError } =
      await supabaseAdmin
        .from("leave_requests")
        .update(updateValues)
        .eq("id", requestId)
        .eq("company_id", company.id)
        .eq("status", "pending")
        .select(
          "id, employee_id, leave_type, start_date, end_date, status, manager_comment, decided_at"
        )
        .maybeSingle();

    if (updateError?.code === "23P01") {
      return {
        error: "This employee already has conflicting leave during these dates.",
      };
    }

    if (updateError) throw updateError;

    if (!updated) {
      return {
        error: "This request was already reviewed. Refresh the leave requests.",
      };
    }

    let emailNotification = "not sent";

    try {
      const { data: settings, error: settingsError } =
        await supabaseAdmin
          .from("leave_notification_settings")
          .select("email_enabled")
          .eq("company_id", company.id)
          .maybeSingle();

      if (settingsError) throw settingsError;

      if (settings?.email_enabled === true) {
        const { data: employee, error: employeeError } =
          await supabaseAdmin
            .from("employees")
            .select("name, email")
            .eq("id", updated.employee_id)
            .eq("company_id", company.id)
            .maybeSingle();

        if (employeeError) throw employeeError;

        if (employee?.email) {
          const { data: leaveType, error: typeError } =
            await supabaseAdmin
              .from("leave_types")
              .select("label")
              .eq("code", updated.leave_type)
              .maybeSingle();

          if (typeError) throw typeError;

          await sendLeaveDecisionEmail({
            employeeEmail: employee.email,
            employeeName: employee.name,
            companyName: company.name,
            leaveType: leaveType?.label ?? updated.leave_type,
            startDate: updated.start_date,
            endDate: updated.end_date,
            status: updated.status as "approved" | "rejected",
            managerComment: updated.manager_comment,
          });

          emailNotification = "sent";
        } else {
          emailNotification = "not sent: employee has no email address";
        }
      } else {
        emailNotification = "not sent: notifications are disabled";
      }
    } catch (emailError) {
      console.error("Holdy leave decision email failed:", emailError);
      emailNotification = "failed; the leave decision was saved";
    }

    return {
      success: true,
      request: updated,
      email_notification: emailNotification,
      message:
        decision === "approve"
          ? "Leave request approved."
          : "Leave request rejected.",
    };
  }

  if (name === "update_leave_notification_settings") {
    if (typeof args.email_enabled !== "boolean") {
      return { error: "A valid true or false notification setting is required." };
    }

    const { error } = await supabaseAdmin
      .from("leave_notification_settings")
      .upsert(
        {
          company_id: company.id,
          email_enabled: args.email_enabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "company_id" }
      );

    if (error) throw error;

    return {
      success: true,
      email_enabled: args.email_enabled,
      message: args.email_enabled
        ? "Leave email notifications enabled."
        : "Leave email notifications disabled.",
    };
  }

  if (name === "sync_google_sheets") {
    return await syncCompanyAttendanceToGoogleSheets(company);
  }

  if (name === "request_attendance_export") {
    if (args.format !== "xlsx" && args.format !== "csv") {
      return { error: "Please choose Excel or LibreOffice Calc." };
    }

    return {
      action: "export_attendance",
      format: args.format,
    };
  }

  return { error: `Unknown attendance tool: ${name}` };
}
