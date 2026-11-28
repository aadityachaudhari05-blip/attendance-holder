import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { requireHoldyAccess } from "@/lib/ai/require-holdy-access";

type AttendanceRecord = {
  employee_id: string;
  attendance_date: string;
  arrival_time: string;
  status: string;
};

function csvCell(value: unknown): string {
  let text = String(value ?? "");

  // Prevent spreadsheet formula injection.
  if (/^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export async function POST(request: Request) {
  try {
    const { company, normalizedEmail } = await verifyCompanyManager(request);

    let format: string;
    let sessionId: unknown;

    try {
      const body = await request.json();
      format = body?.format;
      sessionId = body?.sessionId;
    } catch {
      return NextResponse.json(
        { error: "Please select an export format." },
        { status: 400 }
      );
    }

    const access = await requireHoldyAccess(normalizedEmail, sessionId);

    if (!access.allowed) {
      return NextResponse.json(
        {
          error: access.error,
          entitlement: access.entitlement,
        },
        { status: access.statusCode },
      );
    }

    if (format !== "xlsx" && format !== "csv") {
      return NextResponse.json(
        { error: "Unsupported export format. Choose xlsx or csv." },
        { status: 400 }
      );
    }

    const { data: employees, error: employeesError } = await supabaseAdmin
      .from("employees")
      .select("id, name")
      .eq("company_id", company.id);

    if (employeesError) {
      throw new Error("Could not load company employees.");
    }

    const employeeNames = new Map(
      (employees || []).map((employee) => [employee.id, employee.name])
    );

    const attendanceRecords: AttendanceRecord[] = [];
    const pageSize = 1000;
    let offset = 0;

    while (true) {
      const { data: batch, error: attendanceError } = await supabaseAdmin
        .from("attendance")
        .select("employee_id, attendance_date, arrival_time, status")
        .eq("company_id", company.id)
        .order("attendance_date", { ascending: false })
        .range(offset, offset + pageSize - 1);

      if (attendanceError) {
        throw new Error("Could not load attendance records.");
      }

      if (!batch || batch.length === 0) {
        break;
      }

      attendanceRecords.push(...batch);

      if (batch.length < pageSize) {
        break;
      }

      offset += pageSize;
    }

    const rows = attendanceRecords.map((record) => [
      employeeNames.get(record.employee_id) || "Unknown employee",
      record.attendance_date,
      record.arrival_time,
      record.status,
    ]);

    const headers = [
      "Employee Name",
      "Attendance Date",
      "Arrival Time",
      "Status",
    ];

    const safeCompanyName =
      company.name.replace(/[^a-z0-9-_]/gi, "_").slice(0, 50) ||
      "Attendance";

    const filename = `${safeCompanyName}_attendance`;

    if (format === "csv") {
      const csv = [
        headers.map(csvCell).join(","),
        ...rows.map((row) => row.map(csvCell).join(",")),
      ].join("\r\n");

      return new Response("\uFEFF" + csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}.csv"`,
          "Cache-Control": "no-store",
          "X-Attendance-Record-Count": String(rows.length),
        },
      });
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Attendance Holder";
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet("Attendance");

    worksheet.columns = [
      { header: headers[0], key: "employee", width: 28 },
      { header: headers[1], key: "date", width: 18 },
      { header: headers[2], key: "time", width: 18 },
      { header: headers[3], key: "status", width: 16 },
    ];

    for (const row of rows) {
      worksheet.addRow({
        employee: row[0],
        date: row[1],
        time: row[2],
        status: row[3],
      });
    }

    worksheet.getRow(1).font = { bold: true };
    worksheet.views = [{ state: "frozen", ySplit: 1 }];
    worksheet.autoFilter = {
      from: "A1",
      to: "D1",
    };

    const buffer = await workbook.xlsx.writeBuffer();

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}.xlsx"`,
        "Cache-Control": "no-store",
        "X-Attendance-Record-Count": String(rows.length),
      },
    });
  } catch (error) {
    console.error("Attendance export error:", error);

    const message =
      error instanceof Error
        ? error.message
        : "Could not export attendance.";

    const status = message.includes("Authentication")
      || message.includes("session is invalid")
      ? 401
      : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
