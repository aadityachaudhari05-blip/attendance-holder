import { NextResponse } from "next/server";
import { verifyCompanyManager } from "@/lib/google/manager-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: Request) {
  try {
    const { company } = await verifyCompanyManager(request);
    const body = await request.json();

    if (!Array.isArray(body.names) || body.names.length === 0) {
      return NextResponse.json(
        { error: "Please provide at least one employee name." },
        { status: 400 }
      );
    }

    if (body.names.length > 100) {
      return NextResponse.json(
        { error: "You can add a maximum of 100 employees at once." },
        { status: 400 }
      );
    }

    const names: string[] = [];
    const seen = new Set<string>();

    for (const value of body.names) {
      if (typeof value !== "string") {
        return NextResponse.json(
          { error: "Every employee name must be text." },
          { status: 400 }
        );
      }

      const name = value.trim();

      if (!name || name.length > 100) {
        return NextResponse.json(
          { error: "Names must contain between 1 and 100 characters." },
          { status: 400 }
        );
      }

      const key = name.toLocaleLowerCase();

      if (!seen.has(key)) {
        seen.add(key);
        names.push(name);
      }
    }

    const { data: existingEmployees, error: lookupError } =
      await supabaseAdmin
        .from("employees")
        .select("name")
        .eq("company_id", company.id);

    if (lookupError) {
      throw lookupError;
    }

    const existingNames = new Set(
      (existingEmployees ?? []).map((employee) =>
        employee.name.trim().toLocaleLowerCase()
      )
    );

    const toInsert = names.filter(
      (name) => !existingNames.has(name.toLocaleLowerCase())
    );

    const skipped = names.filter(
      (name) => existingNames.has(name.toLocaleLowerCase())
    );

    if (toInsert.length === 0) {
      return NextResponse.json({
        success: true,
        added: [],
        skipped,
        message: "All these employees already exist.",
      });
    }

    const { data: addedEmployees, error: insertError } =
      await supabaseAdmin
        .from("employees")
        .insert(
          toInsert.map((name) => ({
            company_id: company.id,
            name,
          }))
        )
        .select("id, name");

    if (insertError) {
      throw insertError;
    }

    return NextResponse.json({
      success: true,
      added: addedEmployees ?? [],
      skipped,
      message: `${addedEmployees?.length ?? 0} employee(s) added successfully.`,
    });
  } catch (error) {
    console.error(
      "Holdy employee addition error:",
      error instanceof Error ? error.message : String(error)
    );

    const message =
      error instanceof Error ? error.message : "Unknown error";

    if (
      message.includes("Authentication") ||
      message.includes("session") ||
      message.includes("manager") ||
      message.includes("company")
    ) {
      return NextResponse.json({ error: message }, { status: 401 });
    }

    return NextResponse.json(
      { error: "Could not add employees. Please try again." },
      { status: 500 }
    );
  }
}
