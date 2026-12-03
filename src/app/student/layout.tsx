import type { ReactNode } from "react";
import { WorkspaceHeader } from "@/components/navigation/workspace-header";

export default function StudentLayout({ children }: { children: ReactNode }) {
  return <><WorkspaceHeader role="student" />{children}</>;
}
