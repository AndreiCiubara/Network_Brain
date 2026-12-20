import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { authUrl, googleConfig } from "@/server/integrations/google";

/** Starts Google OAuth. The random state is checked in the callback to block forged requests. */
export function GET(req: Request) {
  if (!googleConfig()) return NextResponse.redirect(new URL("/import?tab=google&google=unconfigured", req.url));
  const state = randomUUID();
  const res = NextResponse.redirect(authUrl(state));
  res.cookies.set("google_oauth_state", state, { httpOnly: true, sameSite: "lax", path: "/api/google", maxAge: 600 });
  return res;
}
