import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const hostname = request.nextUrl.hostname;

  if (hostname === "attendance-holder.vercel.app") {
    const url = request.nextUrl.clone();

    url.protocol = "https:";
    url.hostname = "attendanceholder.com";
    url.port = "";

    return NextResponse.redirect(url, 308);
  }

  return NextResponse.next();
}
