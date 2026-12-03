import type { NextRequest } from "next/server";
import { codespaceActionOrigin } from "@/lib/server-action-origin";
import { updateSession } from "@/lib/supabase/proxy";
import { getCodespaceUrl } from "../tools/codespace-url.mjs";

export async function proxy(request: NextRequest) {
  return updateSession(request, codespaceActionOrigin(request, getCodespaceUrl()));
}

export const config = {
  // Bỏ qua tệp tĩnh và ảnh
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
