import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { sendLeaveDecisionEmail, sendManagerAssignedLeaveEmail } from "@/lib/mailer";
import { CURRENT_PASSWORD_POLICY_VERSION } from "@/lib/password-policy";

async function verifyLeaveManager(request: Request) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Authentication required.");
  }

  const accessToken = authorization.slice(7).trim();

  if (!accessToken) {
    throw new Error("Authentication required.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabaseAdmin.auth.getUser(accessToken);

  if (authError || !user) {
    throw new Error("Your session is invalid or expired. Please log in again.");
  }

  const { data: manager, error: managerError } = await supabaseAdmin
    .from("manager_accounts")
    .select("password_policy_version")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (managerError || !manager) {
    throw new Error("Manager account not found.");
  }

  if (manager.password_policy_version !== CURRENT_PASSWORD_POLICY_VERSION) {
    throw new Error("PASSWORD_UPDATE_REQUIRED");
  }

  const { data: company, error: companyError } = await supabaseAdmin
    .from("companies")
    .select("id, name")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (companyError || !company) {
    throw new Error("No company was found for this manager.");
  }

  return { user, company };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const { company } = await verifyLeaveManager(request);

    const { data: requests, error } = await supabaseAdmin
      .from("leave_requests")
      .select(
        "id, employee_id, leave_type, start_date, end_date, actual_return_date, reason, status, manager_comment, decided_at, created_at"
      )
      .eq("company_id", company.id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    const employeeIds = [
      ...new Set((requests ?? []).map((item) => item.employee_id)),
    ];

    let employeeNames = new Map<string, string>();

    if (employeeIds.length > 0) {
      const { data: employees, error: employeeError } = await supabaseAdmin
        .from("employees")
        .select("id, name")
        .eq("company_id", company.id)
        .in("id", employeeIds);

      if (employeeError) throw employeeError;

      employeeNames = new Map(
        (employees ?? []).map((employee) => [employee.id, employee.name])
      );
    }

    const { data: leaveTypes, error: typeError } = await supabaseAdmin
      .from("leave_types")
      .select("code, label")
      .order("label");

    if (typeError) throw typeError;

    return NextResponse.json({
      success: true,
      requests: (requests ?? []).map((item) => ({
        ...item,
        employee_name: employeeNames.get(item.employee_id) ?? "Unknown employee",
      })),
      leaveTypes: leaveTypes ?? [],
    });
  } catch (error) {
    console.error("Manager leave lookup error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not load leave requests.",
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const { user, company } = await verifyLeaveManager(request);

    let body: {
      requestId?: string;
      action?: string;
      managerComment?: string;
    };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request." },
        { status: 400 }
      );
    }

    const requestId = body.requestId?.trim();
    const action = body.action;
    const managerComment = body.managerComment?.trim() ?? "";

    if (!requestId || !UUID_PATTERN.test(requestId)) {
      return NextResponse.json(
        { error: "A valid leave request ID is required." },
        { status: 400 }
      );
    }

    if (action !== "approve" && action !== "reject") {
      return NextResponse.json(
        { error: "Choose approve or reject." },
        { status: 400 }
      );
    }

    if (managerComment.length > 2000) {
      return NextResponse.json(
        { error: "Manager comments cannot exceed 2,000 characters." },
        { status: 400 }
      );
    }

    const { data: leaveRequest, error: requestError } = await supabaseAdmin
      .from("leave_requests")
      .select("id, employee_id, start_date, end_date, status")
      .eq("id", requestId)
      .eq("company_id", company.id)
      .maybeSingle();

    if (requestError) throw requestError;

    if (!leaveRequest) {
      return NextResponse.json(
        { error: "Leave request not found." },
        { status: 404 }
      );
    }

    if (leaveRequest.status !== "pending") {
      return NextResponse.json(
        { error: "This leave request has already been reviewed." },
        { status: 409 }
      );
    }

    if (action === "approve") {
      const { data: approvedLeaves, error: overlapError } =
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

      if (approvedLeaves && approvedLeaves.length > 0) {
        return NextResponse.json(
          {
            error:
              "This employee already has approved leave during these dates.",
          },
          { status: 409 }
        );
      }
    }

    const now = new Date().toISOString();

    const { data: updatedRequest, error: updateError } = await supabaseAdmin
      .from("leave_requests")
      .update({
        status: action === "approve" ? "approved" : "rejected",
        manager_comment: managerComment || null,
        decided_by: user.id,
        decided_at: now,
        updated_at: now,
      })
      .eq("id", leaveRequest.id)
      .eq("company_id", company.id)
      .eq("status", "pending")
      .select(
        "id, employee_id, leave_type, start_date, end_date, status, manager_comment, decided_at"
      )
      .maybeSingle();

    if (updateError?.code === "23P01") {
      return NextResponse.json(
        {
          error:
            "This employee already has pending or approved leave during these dates.",
        },
        { status: 409 }
      );
    }

    if (updateError) throw updateError;

    if (!updatedRequest) {
      return NextResponse.json(
        { error: "This request was already reviewed. Refresh the page." },
        { status: 409 }
      );
    }

    // Notify the employee only when the manager has enabled email notifications.
    try {
      const { data: notificationSettings, error: settingsError } =
        await supabaseAdmin
          .from("leave_notification_settings")
          .select("email_enabled")
          .eq("company_id", company.id)
          .maybeSingle();

      if (settingsError) throw settingsError;

      if (notificationSettings?.email_enabled === true) {
        const { data: employee, error: employeeError } = await supabaseAdmin
          .from("employees")
          .select("name, email")
          .eq("id", updatedRequest.employee_id)
          .eq("company_id", company.id)
          .maybeSingle();

        if (employeeError) throw employeeError;

        if (employee?.email) {
          const { data: leaveType, error: leaveTypeError } =
            await supabaseAdmin
              .from("leave_types")
              .select("label")
              .eq("code", updatedRequest.leave_type)
              .maybeSingle();

          if (leaveTypeError) throw leaveTypeError;

          await sendLeaveDecisionEmail({
            employeeEmail: employee.email,
            employeeName: employee.name,
            companyName: company.name,
            leaveType: leaveType?.label ?? updatedRequest.leave_type,
            startDate: updatedRequest.start_date,
            endDate: updatedRequest.end_date,
            status: updatedRequest.status as "approved" | "rejected",
            managerComment: updatedRequest.manager_comment,
          });
        }
      }
    } catch (emailError) {
      console.error("Leave decision notification email failed:", emailError);
    }

    return NextResponse.json({
      success: true,
      message:
        action === "approve"
          ? "Leave request approved."
          : "Leave request rejected.",
      request: updatedRequest,
    });
  } catch (error) {
    console.error("Manager leave decision error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not update leave request.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const { user, company } = await verifyLeaveManager(request);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
    }

    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const record = body as Record<string, unknown>;
    const { employeeId: rawEmployeeId, leaveType: rawLeaveType, startDate: rawStartDate, endDate: rawEndDate, reason: rawReason, sendEmail: rawSendEmail } = record;

    const isString = (val: unknown): val is string => typeof val === 'string';

    if (!isString(rawEmployeeId) || !isString(rawLeaveType) || !isString(rawStartDate) || !isString(rawEndDate) || !isString(rawReason) || typeof rawSendEmail !== 'boolean') {
      return NextResponse.json({ error: "Invalid field types." }, { status: 400 });
    }

    const employeeId = rawEmployeeId.trim();
    const leaveType = rawLeaveType.trim();
    const startDate = rawStartDate.trim();
    const endDate = rawEndDate.trim();
    const reason = rawReason.trim();
    const sendEmail = rawSendEmail;

    if (!employeeId || !leaveType || !startDate || !endDate || !reason) {
      return NextResponse.json(
        { error: "Please complete all fields." },
        { status: 400 }
      );
    }

    const { data: validLeaveType, error: typeError } = await supabaseAdmin
      .from("leave_types")
      .select("code")
      .eq("code", leaveType)
      .maybeSingle();

    if (typeError) throw typeError;
    if (!validLeaveType) {
      return NextResponse.json({ error: "Invalid leave type." }, { status: 400 });
    }

    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(startDate) || !dateRegex.test(endDate)) {
      return NextResponse.json(
        { error: "Invalid date format. Use YYYY-MM-DD." },
        { status: 400 }
      );
    }

    const start = new Date(startDate + "T00:00:00.000Z");
    const end = new Date(endDate + "T00:00:00.000Z");

    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      start.toISOString().slice(0, 10) !== startDate ||
      end.toISOString().slice(0, 10) !== endDate
    ) {
      return NextResponse.json(
        { error: "Invalid calendar date." },
        { status: 400 }
      );
    }

    if (end < start) {
      return NextResponse.json(
        { error: "End date cannot be before start date." },
        { status: 400 }
      );
    }

    // Verify employee belongs to the company and is active
    const { data: employee, error: employeeError } = await supabaseAdmin
      .from("employees")
      .select("id, name, email")
      .eq("id", employeeId)
      .eq("company_id", company.id)
      .eq("is_active", true)
      .maybeSingle();

    if (employeeError) throw employeeError;
    if (!employee) {
      return NextResponse.json(
        { error: "Active employee not found." },
        { status: 404 }
      );
    }

    // Check overlaps
    const { data: existingLeaves, error: overlapError } = await supabaseAdmin
      .from("leave_requests")
      .select("id, start_date, end_date, actual_return_date")
      .eq("company_id", company.id)
      .eq("employee_id", employeeId)
      .in("status", ["approved", "pending"]);

    if (overlapError) throw overlapError;

    const hasOverlap = (existingLeaves ?? []).some((existing) => {
      let effectiveEndDate = existing.end_date;
      if (existing.actual_return_date) {
        const date = new Date(existing.actual_return_date + "T00:00:00.000Z");
        date.setUTCDate(date.getUTCDate() - 1);
        effectiveEndDate = date.toISOString().slice(0, 10);
      }

      if (effectiveEndDate < existing.start_date) {
        return false;
      }

      return existing.start_date <= endDate && effectiveEndDate >= startDate;
    });

    if (hasOverlap) {
      return NextResponse.json(
        { error: "Employee already has leave during these dates." },
        { status: 409 }
      );
    }

    // Create leave
    const { error: insertError } = await supabaseAdmin
      .from("leave_requests")
      .insert({
        company_id: company.id,
        employee_id: employeeId,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        reason: reason,
        status: "approved",
        decided_by: user.id,
        decided_at: new Date().toISOString(),
      });

    if (insertError) throw insertError;

    // Send email
    if (sendEmail && employee.email) {
      try {
        const start = new Date(startDate);
        const end = new Date(endDate);
        const duration = Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1;
        
        await sendManagerAssignedLeaveEmail({
          employeeEmail: employee.email,
          employeeName: employee.name,
          companyName: company.name,
          startDate,
          endDate,
          duration,
          reason,
        });
      } catch (emailError) {
        console.error("Failed to send manager-assigned leave email:", emailError);
        return NextResponse.json({
          success: true,
          message: "Leave assigned, but email notification failed to send.",
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: "Leave assigned successfully.",
    });
  } catch (error) {
    console.error("Manager leave assignment error:", error);
    return NextResponse.json(
      { error: "Could not assign leave. Please try again." },
      { status: 500 }
    );
  }
}
