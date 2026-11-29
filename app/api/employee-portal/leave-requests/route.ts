import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { sendLeaveRequestNotification } from "@/lib/mailer";
import {
  EMPLOYEE_SESSION_COOKIE,
  verifyEmployeeSession,
} from "@/lib/employee-portal-auth";

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

async function getEmployee() {
  const cookieStore = await cookies();
  const token = cookieStore.get(EMPLOYEE_SESSION_COOKIE)?.value;

  if (!token) return null;

  return verifyEmployeeSession(token);
}

export async function GET() {
  try {
    const session = await getEmployee();

    if (!session) {
      return NextResponse.json(
        { error: "Please sign in to continue." },
        { status: 401 }
      );
    }

    const { data: requests, error } = await supabaseAdmin
      .from("leave_requests")
      .select(
        "id, leave_type, start_date, end_date, reason, status, manager_comment, decided_at, created_at"
      )
      .eq("employee_id", session.employee.id)
      .eq("company_id", session.employee.companyId)
      .order("created_at", { ascending: false });

    if (error) throw error;

    const { data: leaveTypes, error: typesError } = await supabaseAdmin
      .from("leave_types")
      .select("code, label")
      .eq("is_active", true)
      .order("label");

    if (typesError) throw typesError;

    return NextResponse.json({
      success: true,
      requests: requests ?? [],
      leaveTypes: leaveTypes ?? [],
    });
  } catch (error) {
    console.error("Employee leave lookup error:", error);

    return NextResponse.json(
      { error: "Could not load your leave requests." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const session = await getEmployee();

    if (!session) {
      return NextResponse.json(
        { error: "Please sign in to continue." },
        { status: 401 }
      );
    }

    let body: {
      leaveType?: string;
      startDate?: string;
      endDate?: string;
      reason?: string;
    };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request." },
        { status: 400 }
      );
    }

    const leaveType = body.leaveType?.trim();
    const startDate = body.startDate?.trim();
    const endDate = body.endDate?.trim();
    const reason = body.reason?.trim();

    if (!leaveType || !startDate || !endDate || !reason) {
      return NextResponse.json(
        { error: "Please complete all leave request fields." },
        { status: 400 }
      );
    }

    if (!validDate(startDate) || !validDate(endDate)) {
      return NextResponse.json(
        { error: "Please enter valid leave dates." },
        { status: 400 }
      );
    }

    if (endDate < startDate) {
      return NextResponse.json(
        { error: "The end date cannot be before the start date." },
        { status: 400 }
      );
    }

    if (reason.length < 3 || reason.length > 2000) {
      return NextResponse.json(
        { error: "Your reason must contain 3 to 2,000 characters." },
        { status: 400 }
      );
    }

    const { data: type, error: typeError } = await supabaseAdmin
      .from("leave_types")
      .select("code, label")
      .eq("code", leaveType)
      .eq("is_active", true)
      .maybeSingle();

    if (typeError) throw typeError;

    if (!type) {
      return NextResponse.json(
        { error: "Please select a valid leave type." },
        { status: 400 }
      );
    }

    const { data: existingRequests, error: existingError } =
      await supabaseAdmin
        .from("leave_requests")
        .select("id, start_date, end_date")
        .eq("employee_id", session.employee.id)
        .eq("company_id", session.employee.companyId)
        .in("status", ["pending", "approved"]);

    if (existingError) throw existingError;

    const overlapping = (existingRequests ?? []).some(
      (existing) =>
        startDate <= existing.end_date &&
        endDate >= existing.start_date
    );

    if (overlapping) {
      return NextResponse.json(
        {
          error:
            "These dates overlap with an existing pending or approved leave request.",
        },
        { status: 409 }
      );
    }

    const { data: leaveRequest, error: insertError } = await supabaseAdmin
      .from("leave_requests")
      .insert({
        company_id: session.employee.companyId,
        employee_id: session.employee.id,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        reason,
        status: "pending",
      })
      .select(
        "id, leave_type, start_date, end_date, reason, status, created_at"
      )
      .single();

    if (insertError?.code === "23P01") {
      return NextResponse.json(
        {
          error:
            "These dates overlap with an existing pending or approved leave request.",
        },
        { status: 409 }
      );
    }

    if (insertError) throw insertError;

    // Email the manager if leave email notifications are enabled.
    try {
      const { data: notificationSettings, error: settingsError } =
        await supabaseAdmin
          .from("leave_notification_settings")
          .select("email_enabled")
          .eq("company_id", session.employee.companyId)
          .maybeSingle();

      if (settingsError) throw settingsError;

      if (notificationSettings?.email_enabled) {
        const { data: company, error: companyError } =
          await supabaseAdmin
            .from("companies")
            .select("id, name, owner_id")
            .eq("id", session.employee.companyId)
            .maybeSingle();

        if (companyError) throw companyError;

        if (company?.owner_id) {
          const { data: manager, error: managerError } =
            await supabaseAdmin
              .from("manager_accounts")
              .select("contact_email")
              .eq("auth_user_id", company.owner_id)
              .maybeSingle();

          if (managerError) throw managerError;

          if (manager?.contact_email) {
            await sendLeaveRequestNotification({
              managerEmail: manager.contact_email,
              employeeName: session.employee.name,
              companyName: company.name,
              leaveType: type.label,
              startDate,
              endDate,
              reason,
            });
          }
        }
      }
    } catch (emailError) {
      console.error("Leave request notification email failed:", emailError);
    }

    return NextResponse.json({
      success: true,
      message: "Your leave request has been submitted.",
      request: leaveRequest,
    });
  } catch (error) {
    console.error("Employee leave submission error:", error);

    return NextResponse.json(
      { error: "Could not submit your leave request. Please try again." },
      { status: 500 }
    );
  }
}
