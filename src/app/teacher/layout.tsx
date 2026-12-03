import type { ReactNode } from "react";
import { WorkspaceHeader } from "@/components/navigation/workspace-header";

export default function TeacherLayout({ children }: { children: ReactNode }) {
  return <><WorkspaceHeader role="teacher" />{children}</>;
}
