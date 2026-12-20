import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/server/db";
import { exchangeCode } from "@/server/integrations/google";

export async function GET(req: NextRequest) {
  const back = (status: string) => {
    const res = NextResponse.redirect(new URL(`/import?tab=google&google=${encodeURIComponent(status)}`, req.url));
    res.cookies.delete({ name: "google_oauth_state", path: "/api/google" });
    return res;
  };
  const params = req.nextUrl.searchParams;
  const state = params.get("state");
  if (!state || state !== req.cookies.get("google_oauth_state")?.value) return back("state-mismatch");
  if (params.get("error")) return back(params.get("error")!);
  const code = params.get("code");
  if (!code) return back("no-code");
  try {
    await exchangeCode(getDb(), code);
    return back("connected");
  } catch (e) {
    return back(e instanceof Error ? e.message : "error");
  }
}
