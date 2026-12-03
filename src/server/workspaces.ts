import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { CreateWorkspaceInput } from "@/lib/validation/workspace";

export type WorkspaceClient = Pick<SupabaseClient<Database>, "from">;

export type CreateWorkspaceErrorCode =
  | "SLUG_TAKEN"
  | "ALREADY_HAS_WORKSPACE"
  | "NOT_TEACHER"
  | "UNKNOWN";

export type CreateWorkspaceResult =
  | { ok: true; workspace: { id: string; name: string; slug: string } }
  | { ok: false; code: CreateWorkspaceErrorCode; message: string };

type PgError = { code?: string; message?: string; details?: string };

export const WORKSPACE_ERROR_MESSAGES: Record<CreateWorkspaceErrorCode, string> = {
  SLUG_TAKEN: "Địa chỉ này đã có người dùng. Hãy chọn địa chỉ khác.",
  ALREADY_HAS_WORKSPACE: "Bạn đã có workspace rồi.",
  NOT_TEACHER: "Chỉ tài khoản giáo viên mới tạo được workspace.",
  UNKNOWN: "Không tạo được workspace. Vui lòng thử lại.",
};

/** Ánh xạ lỗi Postgres/PostgREST sang mã nghiệp vụ. Tên ràng buộc lấy từ migration 1 và 4. */
export function classifyWorkspaceError(error: PgError): CreateWorkspaceErrorCode {
  const text = `${error.message ?? ""} ${error.details ?? ""}`;
  if (error.code === "23505") {
    if (text.includes("workspaces_slug_key")) return "SLUG_TAKEN";
    if (text.includes("workspaces_owner_user_id_key")) return "ALREADY_HAS_WORKSPACE";
    return "UNKNOWN";
  }
  if (error.code === "P0001" && text.includes("OWNER_MUST_BE_TEACHER")) return "NOT_TEACHER";
  if (error.code === "42501") return "NOT_TEACHER"; // RLS ws_insert từ chối
  return "UNKNOWN";
}

/**
 * Tạo workspace cho giáo viên. Quyền thật do DB quyết định (RLS + trigger, D-06);
 * hàm này chỉ chuyển lỗi sang thông báo thân thiện.
 */
export async function createWorkspace(
  client: WorkspaceClient,
  userId: string,
  input: CreateWorkspaceInput,
): Promise<CreateWorkspaceResult> {
  const { data, error } = await client
    .from("workspaces")
    .insert({ owner_user_id: userId, name: input.name, slug: input.slug })
    .select("id, name, slug")
    .single();

  if (error || !data) {
    const code = classifyWorkspaceError(error ?? {});
    return { ok: false, code, message: WORKSPACE_ERROR_MESSAGES[code] };
  }
  return { ok: true, workspace: data };
}
