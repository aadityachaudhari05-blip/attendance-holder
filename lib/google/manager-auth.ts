import "server-only";
import { supabaseAdmin } from "@/lib/supabase-admin";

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
