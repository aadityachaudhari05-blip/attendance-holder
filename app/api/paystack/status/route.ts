import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: Request) {
  try {
    const { normalizedEmail } = await verifyCompanyManager(request);

    const { data, error } = await supabaseAdmin
      .from("holdy_entitlements")
      .select("premium_expires_at")
      .eq("normalized_email", normalizedEmail)
      .maybeSingle();

    if (error) {
      throw new Error("Could not check Premium membership.");
    }

    const premiumExpiresAt = data?.premium_expires_at ?? null;

    return NextResponse.json({
      success: true,
      premiumExpiresAt,
      active:
        !!premiumExpiresAt &&
        new Date(premiumExpiresAt).getTime() > Date.now(),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not check membership.",
      },
      { status: 401 },
    );
  }
}
