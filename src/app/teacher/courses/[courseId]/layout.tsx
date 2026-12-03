import { Suspense, type ReactNode } from "react";
import { ActivityNavigation } from "@/components/navigation/activity-navigation";

type Params = Promise<{ courseId: string }>;

export default function CourseActivityLayout({ children, params }: { children: ReactNode; params: Params }) {
  return <><Suspense><CourseNavigation params={params} /></Suspense>{children}</>;
}

async function CourseNavigation({ params }: { params: Params }) {
  const { courseId } = await params;
  const base = "/teacher/courses/" + courseId;
  return <ActivityNavigation label="Hoạt động của khóa học" items={[
    { href: base, label: "Nội dung khóa học", segment: null, related: ["lessons"] },
    { href: base + "/preview", label: "Xem trước khóa học", segment: "preview" },
    { href: base + "/access", label: "Lớp và học viên", segment: "access" },
    { href: base + "/sales", label: "Gói mở bán", segment: "sales" },
  ]} />;
}
