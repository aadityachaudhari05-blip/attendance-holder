import DashboardClient from "./dashboard-client";

// The dashboard loads authenticated manager and company data.
export const instant = false;

export default function DashboardPage() {
  return <DashboardClient />;
}
