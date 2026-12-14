import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { CURRENT_PASSWORD_POLICY_VERSION } from "@/lib/password-policy";

const BUCKET = "manager-avatars";
const MAX_SIZE = 5 * 1024 * 1024;

const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

async function authenticate(request: NextRequest) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return { error: "Authentication required.", status: 401 };
  }

  const token = authorization.slice(7).trim();

  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(token);

  if (error || !user) {
    return { error: "Your session is invalid or expired.", status: 401 };
  }

  const { data: manager, error: managerError } = await supabaseAdmin
    .from("manager_accounts")
    .select("avatar_url, password_policy_version")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  if (managerError || !manager) {
    return { error: "Manager profile not found.", status: 404 };
  }

  if (manager.password_policy_version !== CURRENT_PASSWORD_POLICY_VERSION) {
    return {
      error: "Please update your password to continue.",
      status: 403,
    };
  }

  return { user, manager };
}

function getOwnedObjectPath(url: string | null, userId: string) {
  if (!url) return null;

  try {
    const parsed = new URL(url);
    const marker = `/storage/v1/object/public/${BUCKET}/`;

    if (!parsed.pathname.includes(marker)) return null;

    const path = decodeURIComponent(
      parsed.pathname.split(marker)[1] || ""
    );

    return path.startsWith(`${userId}/`) ? path : null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticate(request);

    if ("error" in auth) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const formData = await request.formData();
    const file = formData.get("avatar");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select a profile picture." },
        { status: 400 }
      );
    }

    const extension = ALLOWED_TYPES[file.type];

    if (!extension) {
      return NextResponse.json(
        { error: "Only JPG, PNG and WebP images are allowed." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "Your image must be smaller than 5 MB." },
        { status: 400 }
      );
    }

    const oldPath = getOwnedObjectPath(
      auth.manager.avatar_url,
      auth.user.id
    );

    const newPath = `${auth.user.id}/${randomUUID()}.${extension}`;

    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(newPath, file, {
        contentType: file.type,
        upsert: false,
        cacheControl: "3600",
      });

    if (uploadError) {
      console.error("Avatar upload error:", uploadError.message);

      return NextResponse.json(
        { error: "Unable to upload your profile picture." },
        { status: 500 }
      );
    }

    const { data: publicUrlData } = supabaseAdmin.storage
      .from(BUCKET)
      .getPublicUrl(newPath);

    const avatarUrl = publicUrlData.publicUrl;

    const { error: updateError } = await supabaseAdmin
      .from("manager_accounts")
      .update({ avatar_url: avatarUrl })
      .eq("auth_user_id", auth.user.id);

    if (updateError) {
      await supabaseAdmin.storage.from(BUCKET).remove([newPath]);

      console.error("Avatar database update error:", updateError.message);

      return NextResponse.json(
        { error: "Unable to save your profile picture." },
        { status: 500 }
      );
    }

    if (oldPath && oldPath !== newPath) {
      const { error: deleteError } = await supabaseAdmin.storage
        .from(BUCKET)
        .remove([oldPath]);

      if (deleteError) {
        console.error("Old avatar cleanup error:", deleteError.message);
      }
    }

    return NextResponse.json({
      success: true,
      avatar_url: avatarUrl,
      message: "Profile picture updated successfully.",
    });
  } catch (error) {
    console.error("Avatar upload error:", error);

    return NextResponse.json(
      { error: "Unable to upload your profile picture." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await authenticate(request);

    if ("error" in auth) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const oldPath = getOwnedObjectPath(
      auth.manager.avatar_url,
      auth.user.id
    );

    const { error: updateError } = await supabaseAdmin
      .from("manager_accounts")
      .update({ avatar_url: null })
      .eq("auth_user_id", auth.user.id);

    if (updateError) {
      return NextResponse.json(
        { error: "Unable to remove your profile picture." },
        { status: 500 }
      );
    }

    if (oldPath) {
      const { error: deleteError } = await supabaseAdmin.storage
        .from(BUCKET)
        .remove([oldPath]);

      if (deleteError) {
        console.error("Avatar deletion error:", deleteError.message);
      }
    }

    return NextResponse.json({
      success: true,
      avatar_url: null,
      message: "Profile picture removed successfully.",
    });
  } catch (error) {
    console.error("Avatar removal error:", error);

    return NextResponse.json(
      { error: "Unable to remove your profile picture." },
      { status: 500 }
    );
  }
}
