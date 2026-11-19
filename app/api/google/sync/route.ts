import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { syncCompanyAttendanceToGoogleSheets } from "@/lib/google/sync-attendance";

export async function POST(request: Request) {
  try {
    const { company } = await verifyCompanyManager(request);

    const result = await syncCompanyAttendanceToGoogleSheets(company);

    return NextResponse.json({
      success: true,
      message: `${result.recordCount} attendance records updated.`,
      spreadsheetUrl: result.spreadsheetUrl,
      recordCount: result.recordCount,
    });
  } catch (error) {
    console.error("Google Sheets sync error:", error);

    const message =
      error instanceof Error
        ? error.message
        : "Could not update Google Sheets.";

    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}
