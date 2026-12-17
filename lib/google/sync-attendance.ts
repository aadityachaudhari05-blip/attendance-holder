import "server-only";

import { google } from "googleapis";
import { getGoogleOAuthClient } from "@/lib/google/oauth";
import { decryptGoogleToken } from "@/lib/google/token-encryption";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Company = {
  id: string;
  name: string;
};

type AttendanceRecord = {
  employee_id: string;
  attendance_date: string;
  arrival_time: string;
  status: string;
  shift_type: "day" | "night";
};

export async function syncCompanyAttendanceToGoogleSheets(
  company: Company
) {
  const { data: connection, error: connectionError } =
    await supabaseAdmin
      .from("company_google_sheets")
      .select(
        "spreadsheet_id, refresh_token_encrypted, refresh_token_iv, refresh_token_tag"
      )
      .eq("company_id", company.id)
      .maybeSingle();

  if (connectionError) {
    throw new Error("Could not retrieve Google Sheets connection.");
  }

  if (!connection) {
    throw new Error("Connect your Google account first.");
  }

  const refreshToken = decryptGoogleToken(
    connection.refresh_token_encrypted,
    connection.refresh_token_iv,
    connection.refresh_token_tag
  );

  const oauthClient = getGoogleOAuthClient();
  oauthClient.setCredentials({ refresh_token: refreshToken });

  const sheets = google.sheets({
    version: "v4",
    auth: oauthClient,
  });

  const { data: employees, error: employeesError } =
    await supabaseAdmin
      .from("employees")
      .select("id, name")
      .eq("company_id", company.id);

  if (employeesError) {
    throw new Error("Could not load company employees.");
  }

  const employeeNames = new Map(
    (employees ?? []).map((employee) => [
      employee.id,
      employee.name,
    ])
  );

  const attendanceRecords: AttendanceRecord[] = [];

  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const { data: batch, error: attendanceError } =
      await supabaseAdmin
        .from("attendance")
        .select(
          "employee_id, attendance_date, arrival_time, status, shift_type"
        )
        .eq("company_id", company.id)
        .order("attendance_date", { ascending: false })
        .range(offset, offset + pageSize - 1);

    if (attendanceError) {
      throw new Error("Could not load attendance records.");
    }

    if (!batch || batch.length === 0) break;

    attendanceRecords.push(...(batch as AttendanceRecord[]));

    if (batch.length < pageSize) break;

    offset += pageSize;
  }

  const headers = [
    "Employee Name",
    "Attendance Date",
    "Arrival Time",
    "Status",
  ];

  function makeValues(records: AttendanceRecord[]) {
    return [
      headers,
      ...records.map((record) => [
        employeeNames.get(record.employee_id) || "Unknown employee",
        record.attendance_date,
        record.arrival_time,
        record.status,
      ]),
    ];
  }

  const dayRecords = attendanceRecords.filter(
    (record) => record.shift_type === "day"
  );

  const nightRecords = attendanceRecords.filter(
    (record) => record.shift_type === "night"
  );

  const spreadsheetId = connection.spreadsheet_id;

  // Find existing tabs so we never create duplicate sheet names.
  const spreadsheet = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: "sheets.properties",
  });

  const existingTitles = new Set(
    (spreadsheet.data.sheets ?? [])
      .map((sheet) => sheet.properties?.title)
      .filter((title): title is string => Boolean(title))
  );

  const requiredTabs = ["Attendance", "Day Shift", "Night Shift"];

  const missingTabs = requiredTabs.filter(
    (title) => !existingTitles.has(title)
  );

  // Create only tabs that do not already exist.
  if (missingTabs.length > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: missingTabs.map((title) => ({
          addSheet: {
            properties: { title },
          },
        })),
      },
    });
  }

  // Keep the original combined Attendance tab and add separate shift tabs.
  const tabUpdates = [
    {
      range: "Attendance!A1",
      clearRange: "Attendance!A:D",
      values: makeValues(attendanceRecords),
    },
    {
      range: "'Day Shift'!A1",
      clearRange: "'Day Shift'!A:D",
      values: makeValues(dayRecords),
    },
    {
      range: "'Night Shift'!A1",
      clearRange: "'Night Shift'!A:D",
      values: makeValues(nightRecords),
    },
  ];

  for (const tab of tabUpdates) {
    await sheets.spreadsheets.values.clear({
      spreadsheetId,
      range: tab.clearRange,
    });

    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: tab.range,
      valueInputOption: "RAW",
      requestBody: { values: tab.values },
    });
  }

  const { error: updateError } = await supabaseAdmin
    .from("company_google_sheets")
    .update({ updated_at: new Date().toISOString() })
    .eq("company_id", company.id);

  if (updateError) {
    throw new Error(
      "The spreadsheet was updated, but its sync timestamp could not be saved."
    );
  }

  return {
    success: true,
    company: company.name,
    recordCount: attendanceRecords.length,
    dayShiftRecordCount: dayRecords.length,
    nightShiftRecordCount: nightRecords.length,
    employeeCount: employees?.length ?? 0,
    spreadsheetUrl:
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}
