import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { handleFormPost } from "@/server/form-post";

export function POST(request: NextRequest) {
  return handleFormPost(request, async () => {
    await (await createClient()).auth.signOut();
    return { redirectTo: "/login" };
  }, () => "/");
}
