import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/dashboard",
        "/charts",
        "/employees",
        "/profile",
        "/leave-management",
        "/login",
        "/signup",
        "/reset-password",
        "/update-password",
        "/switch-account",
        "/employee-portal",
        "/work-with-ai",
        "/holdy-premium",
        "/attendance/",
        "/check-in",
      ],
    },
    sitemap: "https://attendanceholder.us.ci/sitemap.xml",
  };
}
