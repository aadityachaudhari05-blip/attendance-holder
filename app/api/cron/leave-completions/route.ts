import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { sendLeaveCompletionEmail } from "@/lib/mailer";

function getLocalDate(timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;

  if (!secret) {
    return NextResponse.json(
      { error: "Cron secret is not configured." },
      { status: 500 }
    );
  }

  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401 }
    );
  }

  try {
    const { data: leaves, error: leavesError } = await supabaseAdmin
      .from("leave_requests")
      .select(
        "id, company_id, employee_id, leave_type, start_date, end_date"
      )
      .eq("status", "approved")
      .is("completion_email_sent_at", null)
      .order("end_date", { ascending: true })
      .limit(500);

    if (leavesError) throw leavesError;

    if (!leaves?.length) {
      return NextResponse.json({
        success: true,
        message: "No unfinished leave completion emails were found.",
        sent: 0,
        skipped: 0,
        failed: 0,
      });
    }

    const companyIds = [...new Set(leaves.map((leave) => leave.company_id))];
    const employeeIds = [...new Set(leaves.map((leave) => leave.employee_id))];
    const leaveTypeCodes = [...new Set(leaves.map((leave) => leave.leave_type))];

    const [
      { data: companies, error: companiesError },
      { data: employees, error: employeesError },
      { data: settings, error: settingsError },
      { data: leaveTypes, error: typesError },
    ] = await Promise.all([
      supabaseAdmin
        .from("companies")
        .select("id, name, timezone")
        .in("id", companyIds),
      supabaseAdmin
        .from("employees")
        .select("id, company_id, name, email")
        .in("id", employeeIds),
      supabaseAdmin
        .from("leave_notification_settings")
        .select("company_id, email_enabled")
        .in("company_id", companyIds),
      supabaseAdmin
        .from("leave_types")
        .select("code, label")
        .in("code", leaveTypeCodes),
    ]);

    if (companiesError) throw companiesError;
    if (employeesError) throw employeesError;
    if (settingsError) throw settingsError;
    if (typesError) throw typesError;

    const companyMap = new Map(
      (companies ?? []).map((company) => [company.id, company])
    );
    const employeeMap = new Map(
      (employees ?? []).map((employee) => [employee.id, employee])
    );
    const settingsMap = new Map(
      (settings ?? []).map((setting) => [
        setting.company_id,
        setting.email_enabled,
      ])
    );
    const leaveTypeMap = new Map(
      (leaveTypes ?? []).map((type) => [type.code, type.label])
    );

    const staleBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();

    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const leave of leaves) {
      const company = companyMap.get(leave.company_id);
      const employee = employeeMap.get(leave.employee_id);

      if (
        !company ||
        !employee?.email ||
        settingsMap.get(leave.company_id) !== true
      ) {
        skipped++;
        continue;
      }

      const timezone = company.timezone || "Africa/Lagos";

      let localToday: string;

      try {
        localToday = getLocalDate(timezone);
      } catch {
        console.error(
          `Invalid timezone for company ${company.id}: ${timezone}`
        );
        skipped++;
        continue;
      }

      // The final leave date must have passed in the company's timezone.
      if (leave.end_date >= localToday) {
        skipped++;
        continue;
      }

      const claimedAt = new Date().toISOString();

      const { data: claimedLeave, error: claimError } = await supabaseAdmin
        .from("leave_requests")
        .update({ completion_email_claimed_at: claimedAt })
        .eq("id", leave.id)
        .is("completion_email_sent_at", null)
        .or(
          `completion_email_claimed_at.is.null,completion_email_claimed_at.lt.${staleBefore}`
        )
        .select("id")
        .maybeSingle();

      if (claimError) {
        console.error(`Could not claim leave ${leave.id}:`, claimError);
        failed++;
        continue;
      }

      if (!claimedLeave) {
        skipped++;
        continue;
      }

      try {
        await sendLeaveCompletionEmail({
          employeeEmail: employee.email,
          employeeName: employee.name,
          companyName: company.name,
          leaveType: leaveTypeMap.get(leave.leave_type) ?? leave.leave_type,
          startDate: leave.start_date,
          endDate: leave.end_date,
        });

        const { error: sentError } = await supabaseAdmin
          .from("leave_requests")
          .update({
            completion_email_sent_at: new Date().toISOString(),
            completion_email_claimed_at: null,
          })
          .eq("id", leave.id)
          .eq("completion_email_claimed_at", claimedAt)
          .is("completion_email_sent_at", null);

        if (sentError) {
          // Keep the claim in place temporarily to reduce duplicate sends.
          console.error(
            `Email sent but completion record update failed for ${leave.id}:`,
            sentError
          );
          failed++;
          continue;
        }

        sent++;
      } catch (emailError) {
        console.error(
          `Leave completion email failed for ${leave.id}:`,
          emailError
        );

        await supabaseAdmin
          .from("leave_requests")
          .update({ completion_email_claimed_at: null })
          .eq("id", leave.id)
          .eq("completion_email_claimed_at", claimedAt);

        failed++;
      }
    }

    return NextResponse.json({
      success: true,
      sent,
      skipped,
      failed,
    });
  } catch (error) {
    console.error("Leave completion cron failed:", error);

    return NextResponse.json(
      { error: "Could not process leave completion emails." },
      { status: 500 }
    );
  }
}
