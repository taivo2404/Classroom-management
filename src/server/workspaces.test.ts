import { describe, expect, it, vi } from "vitest";
import {
  classifyWorkspaceError,
  createWorkspace,
  WORKSPACE_ERROR_MESSAGES,
  type WorkspaceClient,
} from "./workspaces";

/** Client giả đủ dùng cho chuỗi from().insert().select().single() */
function fakeClient(result: { data: unknown; error: unknown }) {
  const single = vi.fn().mockResolvedValue(result);
  const select = vi.fn().mockReturnValue({ single });
  const insert = vi.fn().mockReturnValue({ select });
  const from = vi.fn().mockReturnValue({ insert });
  return { client: { from } as unknown as WorkspaceClient, from, insert, select };
}

const input = { name: "Toán cô Lan", slug: "toan-co-lan" };

describe("classifyWorkspaceError", () => {
  it("nhận ra trùng slug", () => {
    expect(
      classifyWorkspaceError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "workspaces_slug_key"',
      }),
    ).toBe("SLUG_TAKEN");
  });
  it("nhận ra giáo viên đã có workspace", () => {
    expect(
      classifyWorkspaceError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "workspaces_owner_user_id_key"',
      }),
    ).toBe("ALREADY_HAS_WORKSPACE");
  });
  it("nhận ra tài khoản không phải giáo viên (trigger hoặc RLS)", () => {
    expect(classifyWorkspaceError({ code: "P0001", message: "OWNER_MUST_BE_TEACHER" })).toBe("NOT_TEACHER");
    expect(classifyWorkspaceError({ code: "42501", message: "new row violates row-level security policy" })).toBe(
      "NOT_TEACHER",
    );
  });
  it("lỗi khác là UNKNOWN, kể cả unique violation lạ", () => {
    expect(classifyWorkspaceError({ code: "23505", message: "unique constraint other_key" })).toBe("UNKNOWN");
    expect(classifyWorkspaceError({ code: "XX000" })).toBe("UNKNOWN");
    expect(classifyWorkspaceError({})).toBe("UNKNOWN");
  });
});

describe("createWorkspace", () => {
  it("chèn đúng ba cột và trả workspace", async () => {
    const ws = { id: "w1", name: input.name, slug: input.slug };
    const { client, from, insert } = fakeClient({ data: ws, error: null });
    const r = await createWorkspace(client, "user-1", input);
    expect(r).toEqual({ ok: true, workspace: ws });
    expect(from).toHaveBeenCalledWith("workspaces");
    expect(insert).toHaveBeenCalledWith({ owner_user_id: "user-1", name: input.name, slug: input.slug });
  });
  it("chuyển lỗi trùng slug thành thông báo thân thiện", async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: "23505", message: 'violates unique constraint "workspaces_slug_key"' },
    });
    const r = await createWorkspace(client, "user-1", input);
    expect(r).toEqual({ ok: false, code: "SLUG_TAKEN", message: WORKSPACE_ERROR_MESSAGES.SLUG_TAKEN });
  });
  it("học sinh bị trigger chặn thì báo NOT_TEACHER", async () => {
    const { client } = fakeClient({ data: null, error: { code: "P0001", message: "OWNER_MUST_BE_TEACHER" } });
    const r = await createWorkspace(client, "user-1", input);
    expect(r).toMatchObject({ ok: false, code: "NOT_TEACHER" });
  });
  it("không có data và không có error vẫn là thất bại", async () => {
    const { client } = fakeClient({ data: null, error: null });
    const r = await createWorkspace(client, "user-1", input);
    expect(r).toMatchObject({ ok: false, code: "UNKNOWN" });
  });
});
