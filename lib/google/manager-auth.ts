import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { CURRENT_PASSWORD_POLICY_VERSION } from "@/lib/password-policy";

export async function verifyCompanyManager(request: Request) {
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

  // Resolve the real, verified email shared by all usernames.
  const { data: managerAccount, error: managerError } = await supabaseAdmin
    .from("manager_accounts")
    .select("auth_user_id, normalized_email, email_verified_at, password_policy_version")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (managerError || !managerAccount) {
    throw new Error("Your manager account could not be found.");
  }

  if (managerAccount.password_policy_version !== CURRENT_PASSWORD_POLICY_VERSION) {
    throw new Error("PASSWORD_UPDATE_REQUIRED");
  }

  if (!managerAccount.email_verified_at || !managerAccount.normalized_email) {
    throw new Error("Please verify your email address before using Holdy AI.");
  }

  const normalizedEmail = managerAccount.normalized_email.trim().toLowerCase();

  if (!normalizedEmail) {
    throw new Error("A verified email address is required.");
  }

  const { data: company, error: companyError } = await supabaseAdmin
    .from("companies")
    .select("id, name, owner_id")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (companyError || !company) {
    throw new Error("No company was found for this manager.");
  }

  return {
    user,
    company,
    managerAccount,
    normalizedEmail,
  };
}
