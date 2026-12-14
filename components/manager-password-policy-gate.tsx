"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";

const MANAGER_ROUTES = [
  "/",
  "/dashboard",
  "/employees",
  "/charts",
  "/leave-management",
  "/profile",
  "/work-with-ai",
  "/holdy-premium",
  "/night-shift",
  "/switch-account",
];

function isManagerRoute(pathname: string) {
  return MANAGER_ROUTES.some(
    (route) =>
      pathname === route ||
      (route !== "/" && pathname.startsWith(`${route}/`))
  );
}

export default function ManagerPasswordPolicyGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [checkedPath, setCheckedPath] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function checkPasswordPolicy() {
      setError("");

      if (!isManagerRoute(pathname)) {
        setCheckedPath(pathname);
        return;
      }

      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
          throw new Error("Unable to verify your login session.");
        }

        if (!session) {
          if (!cancelled) setCheckedPath(pathname);
          return;
        }

        const response = await fetch("/api/password-policy/status", {
          method: "GET",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
          cache: "no-store",
        });

        if (response.status === 401) {
          if (!cancelled) setCheckedPath(pathname);
          return;
        }

        if (!response.ok) {
          throw new Error("Unable to verify your password-update status.");
        }

        const result = await response.json();

        if (cancelled) return;

        if (result.required === true) {
          window.location.replace("/update-password?required=1");
          return;
        }

        if (result.required !== false) {
          throw new Error("The password-status response was invalid.");
        }

        setCheckedPath(pathname);
      } catch (err) {
        if (cancelled) return;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to verify your account."
        );
        setCheckedPath(pathname);
      }
    }

    checkPasswordPolicy();

    return () => {
      cancelled = true;
    };
  }, [pathname, retry]);

  const checking = isManagerRoute(pathname) && checkedPath !== pathname;

  if (checking) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 px-6">
        <div className="text-center">
          <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-slate-800" />
          <p className="text-sm text-slate-600">
            Securing your account...
          </p>
        </div>
      </main>
    );
  }

  if (error && isManagerRoute(pathname)) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-slate-50 px-6">
        <div className="w-full max-w-md rounded-2xl bg-white p-7 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">
            Account verification required
          </h1>
          <p className="mt-3 text-sm text-slate-600">{error}</p>
          <button
            type="button"
            onClick={() => {
              setCheckedPath(null);
              setError("");
              setRetry((value) => value + 1);
            }}
            className="mt-6 rounded-xl bg-slate-900 px-5 py-3 text-sm font-medium text-white"
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}
