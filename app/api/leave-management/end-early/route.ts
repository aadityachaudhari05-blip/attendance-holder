import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { CURRENT_PASSWORD_POLICY_VERSION } from "@/lib/password-policy";

// NOTE: This function is duplicated here because it is not exported from 
// /app/api/leave-management/route.ts, and I am restricted from modifying that file.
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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
    try {
        const { company } = await verifyLeaveManager(request);
        
        let body: { requestId?: string };
        try {
            body = await request.json();
        } catch {
            return NextResponse.json({ error: "Invalid request." }, { status: 400 });
        }
        
        const requestId = body.requestId?.trim();
        
        if (!requestId || !UUID_PATTERN.test(requestId)) {
            return NextResponse.json({ error: "A valid leave request ID is required." }, { status: 400 });
        }
        
        // Fetch request with current company authorization
        const { data: leaveRequest, error: requestError } = await supabaseAdmin
            .from("leave_requests")
            .select("id, status, start_date, end_date, actual_return_date")
            .eq("id", requestId)
            .eq("company_id", company.id)
            .maybeSingle();
            
        if (requestError) throw requestError;
        if (!leaveRequest) {
            return NextResponse.json({ error: "Leave request not found." }, { status: 404 });
        }
        
        // Business logic validations
        if (leaveRequest.status !== "approved") {
            return NextResponse.json({ error: "Only approved leave can be ended early." }, { status: 400 });
        }
        
        if (leaveRequest.actual_return_date) {
            return NextResponse.json({ error: "This leave has already been ended early." }, { status: 409 });
        }
        
        // Use the same date convention (ISO string slice for YYYY-MM-DD)
        const today = new Date().toISOString().slice(0, 10);
        
        if (leaveRequest.start_date > today || leaveRequest.end_date < today) {
             return NextResponse.json({ error: "This leave is not currently active." }, { status: 400 });
        }
        
        // Update request - ensure company_id is included for security
        // AND ensure actual_return_date is still null to prevent race conditions
        const { data: updatedRow, error: updateError } = await supabaseAdmin
            .from("leave_requests")
            .update({ actual_return_date: today })
            .eq("id", requestId)
            .eq("company_id", company.id)
            .is("actual_return_date", null)
            .select("id")
            .maybeSingle();
            
        if (updateError) throw updateError;
        if (!updatedRow) {
            return NextResponse.json({ error: "Could not end leave. It may have already been ended." }, { status: 409 });
        }
        
        return NextResponse.json({ success: true, message: "Leave ended successfully." });
    } catch (error) {
        console.error("End leave early error:", error);
        return NextResponse.json({ error: error instanceof Error ? error.message : "Could not end leave." }, { status: 500 });
    }
}

