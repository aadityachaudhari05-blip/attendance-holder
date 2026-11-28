"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Profile = {
  full_name: string;
  username: string;
  avatar_url: string | null;
};

export default function ProfilePage() {
  const router = useRouter();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [username, setUsername] = useState("");
  const [availability, setAvailability] = useState<
    "checking" | "available" | "taken" | "invalid" | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const getToken = useCallback(async () => {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError || !session?.access_token) {
      router.replace("/login");
      return null;
    }

    return session.access_token;
  }, [router]);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const token = await getToken();
        if (!token || !active) return;

        const response = await fetch("/api/profile", {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Unable to load your profile.");
        }

        if (active) {
          setProfile(result.profile);
          setUsername(result.profile.username);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Unable to load your profile."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadProfile();

    return () => {
      active = false;
    };
  }, [getToken]);

  useEffect(() => {
    if (!profile || !username.trim()) {
      setAvailability(null);
      return;
    }

    const value = username.trim();

    if (
      value.length < 6 ||
      value.length > 40 ||
      !/[a-zA-Z]/.test(value) ||
      !/[0-9].*[0-9]/.test(value) ||
      /\s/.test(value)
    ) {
      setAvailability("invalid");
      return;
    }

    let active = true;
    setAvailability("checking");

    const timer = setTimeout(async () => {
      try {
        const token = await getToken();
        if (!token || !active) return;

        const response = await fetch(
          `/api/profile/username-availability?username=${encodeURIComponent(value)}`,
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
          }
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Username check failed.");
        }

        if (active) {
          setAvailability(result.available ? "available" : "taken");
        }
      } catch {
        if (active) setAvailability(null);
      }
    }, 500);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [username, profile, getToken]);

  async function saveUsername(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setError("");

    if (availability !== "available") {
      setError("Please choose a valid, available username.");
      return;
    }

    setSaving(true);

    try {
      const token = await getToken();
      if (!token) return;

      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ username: username.trim() }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to update username.");
      }

      setUsername(result.username);
      setProfile((current) =>
        current ? { ...current, username: result.username } : current
      );
      setMessage(result.message || "Username updated successfully.");

      window.dispatchEvent(new Event("profile-updated"));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update username."
      );
    } finally {
      setSaving(false);
    }
  }

  async function uploadAvatar(file: File | undefined) {
    if (!file) return;

    setMessage("");
    setError("");

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      setError("Only JPG, PNG and WebP images are allowed.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("Your image must be smaller than 5 MB.");
      return;
    }

    setUploading(true);

    try {
      const token = await getToken();
      if (!token) return;

      const formData = new FormData();
      formData.append("avatar", file);

      const response = await fetch("/api/profile/avatar", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to upload picture.");
      }

      setProfile((current) =>
        current ? { ...current, avatar_url: result.avatar_url } : current
      );
      setMessage(result.message || "Profile picture updated.");
      window.dispatchEvent(new Event("profile-updated"));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to upload picture."
      );
    } finally {
      setUploading(false);
    }
  }

  async function removeAvatar() {
    if (!profile?.avatar_url) return;

    setMessage("");
    setError("");
    setRemoving(true);

    try {
      const token = await getToken();
      if (!token) return;

      const response = await fetch("/api/profile/avatar", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to remove picture.");
      }

      setProfile((current) =>
        current ? { ...current, avatar_url: null } : current
      );
      setMessage(result.message || "Profile picture removed.");
      window.dispatchEvent(new Event("profile-updated"));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to remove picture."
      );
    } finally {
      setRemoving(false);
    }
  }

  const usernameChanged = username.trim() !== profile?.username;

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-10 text-white">
      <div className="mx-auto max-w-2xl">
        <button
          onClick={() => router.push("/dashboard")}
          className="mb-7 text-sm font-semibold text-emerald-400 hover:text-emerald-300"
        >
          ← Back to Dashboard
        </button>

        <div className="rounded-3xl border border-slate-800 bg-slate-900 p-6 shadow-2xl sm:p-9">
          <div className="mb-8">
            <p className="text-sm font-bold uppercase tracking-widest text-emerald-400">
              Attendance Holder
            </p>
            <h1 className="mt-2 text-3xl font-black">Manager Profile</h1>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              Manage your personal picture and username.
            </p>
          </div>

          {loading ? (
            <p className="py-12 text-center text-slate-400">
              Loading your profile...
            </p>
          ) : !profile ? (
            <p className="rounded-xl bg-red-950/40 p-4 text-sm text-red-300">
              {error || "Your profile could not be loaded."}
            </p>
          ) : (
            <>
              <section className="border-b border-slate-800 pb-8">
                <h2 className="mb-4 text-lg font-bold">Profile picture</h2>

                <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                  <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-emerald-400 bg-slate-800 text-3xl font-black text-emerald-400">
                    {profile.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt="Manager profile"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      profile.full_name.charAt(0).toUpperCase()
                    )}
                  </div>

                  <div>
                    <p className="font-bold">{profile.full_name}</p>
                    <p className="mt-1 text-sm text-slate-400">
                      JPG, PNG or WebP. Maximum size: 5 MB.
                    </p>

                    <div className="mt-4 flex flex-wrap gap-3">
                      <label className="cursor-pointer rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300">
                        {uploading ? "Uploading..." : "Upload / Change"}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          disabled={uploading || removing}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            void uploadAvatar(file);
                            event.target.value = "";
                          }}
                        />
                      </label>

                      {profile.avatar_url && (
                        <button
                          type="button"
                          onClick={removeAvatar}
                          disabled={uploading || removing}
                          className="rounded-xl border border-red-500/50 px-4 py-2.5 text-sm font-bold text-red-300 hover:bg-red-500/10 disabled:opacity-50"
                        >
                          {removing ? "Removing..." : "Remove picture"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </section>

              <section className="pt-8">
                <h2 className="text-lg font-bold">Username</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Your username is used to identify and sign in to your manager
                  account.
                </p>

                <form onSubmit={saveUsername} className="mt-5">
                  <label
                    htmlFor="username"
                    className="mb-2 block text-sm font-semibold text-slate-300"
                  >
                    Your username
                  </label>

                  <input
                    id="username"
                    type="text"
                    value={username}
                    onChange={(event) => {
                      setUsername(event.target.value);
                      setMessage("");
                      setError("");
                    }}
                    minLength={6}
                    maxLength={40}
                    autoComplete="username"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-emerald-400"
                  />

                  <p className="mt-2 text-xs text-slate-500">
                    6–40 characters, at least one letter and two numbers. No
                    spaces. Usernames must be unique.
                  </p>

                  <div className="mt-3 min-h-5 text-sm" aria-live="polite">
                    {availability === "checking" && (
                      <span className="text-slate-400">
                        Checking username...
                      </span>
                    )}
                    {availability === "available" && (
                      <span className="text-emerald-400">
                        ✓ Username is available.
                      </span>
                    )}
                    {availability === "taken" && (
                      <span className="text-red-400">
                        That username is already taken.
                      </span>
                    )}
                    {availability === "invalid" && (
                      <span className="text-amber-400">
                        Enter a valid username to check availability.
                      </span>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={
                      saving ||
                      !usernameChanged ||
                      availability !== "available"
                    }
                    className="mt-4 rounded-xl bg-emerald-400 px-6 py-3 font-bold text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {saving ? "Saving..." : "Save username"}
                  </button>
                </form>
              </section>

              {(message || error) && (
                <div
                  role="status"
                  className={`mt-6 rounded-xl border p-4 text-sm ${
                    error
                      ? "border-red-500/30 bg-red-950/40 text-red-300"
                      : "border-emerald-500/30 bg-emerald-950/40 text-emerald-300"
                  }`}
                >
                  {error || message}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}
