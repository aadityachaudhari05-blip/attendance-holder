import type { Session } from "@supabase/supabase-js";

const STORAGE_KEY = "attendance-holder-account-history";
const SESSIONS_KEY = "attendance-holder-account-sessions";

type SavedSession = Pick<Session, "access_token" | "refresh_token">;

function accountKey(username: string) {
  return username.trim().toLowerCase();
}

function getSavedSessions(): Record<string, SavedSession> {
  if (typeof window === "undefined") return {};

  try {
    const saved = localStorage.getItem(SESSIONS_KEY);
    const parsed: unknown = saved ? JSON.parse(saved) : {};

    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, SavedSession>
      : {};
  } catch {
    return {};
  }
}

export function getAccountHistory(): string[] {
  if (typeof window === "undefined") return [];

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const accounts: unknown = saved ? JSON.parse(saved) : [];

    if (!Array.isArray(accounts)) return [];

    return accounts.filter(
      (account): account is string => typeof account === "string"
    );
  } catch {
    return [];
  }
}

export function rememberAccount(username: string) {
  if (typeof window === "undefined") return;

  const normalized = username.trim();
  if (!normalized) return;

  const accounts = getAccountHistory().filter(
    (account) => account.toLowerCase() !== normalized.toLowerCase()
  );

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify([normalized, ...accounts])
  );
}

export function saveAccountSession(username: string, session: Session) {
  if (typeof window === "undefined" || !username.trim()) return;

  const sessions = getSavedSessions();
  sessions[accountKey(username)] = {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  };

  localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
}

export function getAccountSession(username: string): SavedSession | null {
  const session = getSavedSessions()[accountKey(username)];

  if (
    !session ||
    typeof session.access_token !== "string" ||
    typeof session.refresh_token !== "string"
  ) {
    return null;
  }

  return session;
}

export function removeAccountSession(username: string) {
  if (typeof window === "undefined") return;

  const sessions = getSavedSessions();
  delete sessions[accountKey(username)];

  localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
}

export function removeAccount(username: string) {
  if (typeof window === "undefined") return;

  const accounts = getAccountHistory().filter(
    (account) => account.toLowerCase() !== username.toLowerCase()
  );

  localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
  removeAccountSession(username);
}
