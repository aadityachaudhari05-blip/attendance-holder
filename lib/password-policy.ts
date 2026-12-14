export const CURRENT_PASSWORD_POLICY_VERSION = "2026-12-v1";

export function validateManagerPassword(password: string): string | null {
  if (password.length < 6) {
    return "Your password must be at least 6 characters long.";
  }

  if (/\s/.test(password)) {
    return "Your password must not contain spaces.";
  }

  if (!/[^a-zA-Z0-9]/.test(password)) {
    return "Your password must contain at least one special character.";
  }

  return null;
}
