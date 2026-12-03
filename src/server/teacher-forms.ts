import "server-only";
import type { FormResult } from "@/actions/form-state";
import { addMemberAction, classStatusAction, createStudentAction, deleteClassAction, memberStatusAction } from "./teacher-classes-forms";
import { saveBankAction, saveOfferingAction, teacherOrderAction } from "./teacher-commerce-forms";
import {
  deleteCourseContentAction, publishAction, retireMediaAction, saveCourseAction, saveOutlineAction,
  updateDurationAction, uploadMediaAction,
} from "./teacher-courses-forms";
import { assignCourseAction, createInviteAction, decideInviteAction } from "./teacher-participation-forms";
import { assignFromCourseAction, manualAccessAction } from "./teacher-reports-forms";
import { markAttendanceAction, saveSessionAction } from "./teacher-schedule-forms";

type Operation = (workspace: string, fields: URLSearchParams, form: FormData) => Promise<FormResult>;

function field(fields: URLSearchParams, key: string) {
  return fields.get(key) ?? "";
}

export const teacherForms = {
  "class-status": (workspace, fields, form) => classStatusAction(workspace, field(fields, "class"), form),
  "delete-class": (workspace, fields, form) => deleteClassAction(workspace, field(fields, "class"), form),
  "create-student": (workspace, fields, form) => createStudentAction(workspace, field(fields, "class"), form),
  "add-member": (workspace, fields, form) => addMemberAction(workspace, field(fields, "class"), form),
  "member-status": (workspace, fields, form) =>
    memberStatusAction(workspace, field(fields, "class"), field(fields, "member"), field(fields, "current"), form),
  "assign-course": (workspace, fields, form) =>
    assignCourseAction(workspace, field(fields, "class"), fields.get("remove") === "true", form),
  "create-invite": (_workspace, fields, form) => createInviteAction(field(fields, "class"), form),
  "decide-invite": (_workspace, fields, form) =>
    decideInviteAction(field(fields, "class"), field(fields, "target"), field(fields, "command"), form),
  "save-session": (workspace, fields, form) =>
    saveSessionAction(workspace, field(fields, "class"), fields.get("session"), form),
  "mark-attendance": (workspace, fields, form) =>
    markAttendanceAction(workspace, field(fields, "class"), field(fields, "session"), field(fields, "student"), form),
  "save-course": (workspace, fields, form) => saveCourseAction(workspace, fields.get("course"), form),
  "save-outline": (workspace, fields, form) => saveOutlineAction(workspace, field(fields, "course"), {
    kind: fields.get("kind"), id: fields.get("target"), section: fields.get("section") ?? undefined,
  }, form),
  "publish": (workspace, fields, form) =>
    publishAction(workspace, field(fields, "course"), fields.get("lesson"), field(fields, "current"), form),
  "delete-content": (workspace, fields, form) =>
    deleteCourseContentAction(workspace, field(fields, "course"), fields.get("lesson"), form),
  "upload-media": (workspace, fields, form) =>
    uploadMediaAction(workspace, field(fields, "course"), field(fields, "lesson"), form),
  "retire-media": (workspace, fields) => retireMediaAction(workspace, field(fields, "course"), field(fields, "lesson"), field(fields, "asset")),
  "video-duration": (workspace, fields, form) =>
    updateDurationAction(workspace, field(fields, "course"), field(fields, "lesson"), field(fields, "asset"), form),
  "assign-from-course": (workspace, fields, form) =>
    assignFromCourseAction(workspace, field(fields, "course"), fields.get("remove") === "true", form),
  "manual-access": (workspace, fields, form) =>
    manualAccessAction(workspace, field(fields, "course"), fields.get("revoke") === "true", form),
  "save-bank": (workspace, fields, form) => saveBankAction(workspace, field(fields, "course"), form),
  "save-offering": (workspace, fields, form) =>
    saveOfferingAction(workspace, field(fields, "course"), fields.get("offering"), form),
  "order": (workspace, fields, form) => teacherOrderAction(workspace, field(fields, "order"), field(fields, "command"), form),
} satisfies Record<string, Operation>;

export type TeacherFormOperation = keyof typeof teacherForms;
