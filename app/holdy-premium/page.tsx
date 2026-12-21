import HoldyPremiumClient from "./holdy-premium-client";

// The subscription page loads authenticated account and payment information.
export const instant = false;

export default function HoldyPremiumPage() {
  return <HoldyPremiumClient />;
}
