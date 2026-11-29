import "server-only";

import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const EMPLOYEE_SESSION_COOKIE = "holdy_employee_session";

export function hashEmployeeToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function verifyEmployeeSession(token: string) {
  if (!token || token.length < 32 || token.length > 200) {
    return null;
  }

  const tokenHash = hashEmployeeToken(token);
  const now = new Date().toISOString();

  const { data: session, error: sessionError } = await supabaseAdmin
    .from("employee_portal_sessions")
    .select("id, employee_id")
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .gt("expires_at", now)
    .maybeSingle();

  if (sessionError) {
    throw new Error("Could not verify employee session.");
  }

  if (!session) {
    return null;
  }

  const { data: employee, error: employeeError } = await supabaseAdmin
    .from("employees")
    .select("id, name, company_id, is_active")
    .eq("id", session.employee_id)
    .maybeSingle();

  if (employeeError) {
    throw new Error("Could not verify employee account.");
  }

  if (!employee || !employee.is_active) {
    return null;
  }

  const { data: credential, error: credentialError } = await supabaseAdmin
    .from("employee_portal_credentials")
    .select("employee_id")
    .eq("employee_id", employee.id)
    .is("revoked_at", null)
    .maybeSingle();

  if (credentialError) {
    throw new Error("Could not verify employee access.");
  }

  if (!credential) {
    return null;
  }

  return {
    sessionId: session.id,
    employee: {
      id: employee.id,
      name: employee.name,
      companyId: employee.company_id,
    },
  };
}
