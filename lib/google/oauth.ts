import "server-only";
import { google } from "googleapis";

export function getGoogleOAuthClient() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth credentials are missing.");
  }

  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL ||
    "https://attendance-holder.vercel.app"
  ).replace(/\/$/, "");

  const redirectUri = `${siteUrl}/api/google/callback`;

  return new google.auth.OAuth2(
    clientId,
    clientSecret,
    redirectUri
  );
}

export const GOOGLE_SHEETS_SCOPE =
  "https://www.googleapis.com/auth/spreadsheets";
