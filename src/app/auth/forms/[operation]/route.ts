import type { NextRequest } from "next/server";
import { authenticateAccount, confirmSignup, registerAccount, resendSignupEmail } from "@/server/auth";
import { handleFormPost } from "@/server/form-post";

const handlers = new Map([
  ["signup", registerAccount],
  ["login", authenticateAccount],
  ["confirm", confirmSignup],
  ["resend", resendSignupEmail],
]);

export async function POST(request: NextRequest, { params }: RouteContext<"/auth/forms/[operation]">) {
  const { operation } = await params;
  const handle = handlers.get(operation);
  if (!handle) return new Response(null, { status: 404 });

  return handleFormPost(request, handle, (form) => operation === "confirm" || operation === "resend"
    ? `/check-email?email=${encodeURIComponent(String(form.get("email") ?? ""))}`
    : `/${operation}`);
}
