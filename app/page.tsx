import HomeClient from "./home-client";

// The homepage performs authentication checks before showing manager actions.
export const instant = false;

export default function HomePage() {
  return <HomeClient />;
}
