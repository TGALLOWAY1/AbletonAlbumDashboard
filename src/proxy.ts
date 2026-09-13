import { NextRequest, NextResponse } from "next/server";
// The local feature must not render the dashboard's database-dependent sidebar.
// This header controls presentation only; it is never used for authorization.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-finish-five-local-feature", "macromap");
  return NextResponse.next({ request: { headers } });
}
export const config = { matcher: ["/macromap/:path*"] };
