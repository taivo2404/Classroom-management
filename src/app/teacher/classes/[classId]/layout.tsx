import { Suspense, type ReactNode } from "react";
import { ActivityNavigation } from "@/components/navigation/activity-navigation";
import type { NavigationItem } from "@/components/navigation/navigation-links";
import { getClassContext } from "./class-context";

type Params = Promise<{ classId: string }>;

export default function ClassActivityLayout({ children, params }: { children: ReactNode; params: Params }) {
  return <><Suspense><ClassNavigation params={params} /></Suspense>{children}</>;
}

async function ClassNavigation({ params }: { params: Params }) {
  const { classId } = await params;
  const { classroom } = await getClassContext(classId);
  const base = "/teacher/classes/" + classId;
  const items: NavigationItem[] = [
    { href: base, label: "Tổng quan lớp", segment: null },
    { href: base + "/students", label: "Quản lý học sinh", segment: "students" },
    { href: base + "/access", label: "Học liệu và mã mời", segment: "access" },
    { href: base + "/schedule", label: "Lịch học và điểm danh", segment: "schedule" },
    { href: base + "/report", label: "Báo cáo lớp", segment: "report" },
  ];
  if (classroom.status === "active") items.push({ href: base + "/import", label: "Nhập Excel", segment: "import" });
  return <ActivityNavigation label="Hoạt động của lớp" items={items} />;
}
