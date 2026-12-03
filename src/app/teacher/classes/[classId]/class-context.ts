import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { idSchema } from "@/lib/validation/classes";
import { getClass } from "@/server/classes";
import { requireTeacherWorkspace } from "@/server/session";

export const getClassContext = cache(async (classId: string) => {
  const { id: workspace } = await requireTeacherWorkspace();
  if (!idSchema.safeParse(classId).success) notFound();
  const client = await createClient();
  const classroom = await getClass(client, workspace, classId);
  if (!classroom) notFound();
  return { client, classroom, workspace };
});
