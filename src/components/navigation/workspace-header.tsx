import { Suspense } from "react";
import { SignOutButton } from "@/components/sign-out-button";
import type { AccountType } from "@/lib/routing";
import { NavigationLinks, type NavigationItem } from "./navigation-links";

const sections: Record<AccountType, NavigationItem[]> = {
  teacher: [
    { href: "/teacher", label: "Tổng quan", segment: null },
    { href: "/teacher/classes", label: "Lớp học", segment: "classes" },
    { href: "/teacher/courses", label: "Khóa học", segment: "courses" },
    { href: "/teacher/orders", label: "Đơn và thanh toán", segment: "orders" },
    { href: "/teacher/audit", label: "Nhật ký thao tác", segment: "audit" },
  ],
  student: [
    { href: "/student", label: "Lớp và khóa của tôi", segment: null, related: ["classes", "courses"] },
    { href: "/student/catalog", label: "Khám phá khóa học", segment: "catalog" },
    { href: "/student/orders", label: "Đơn của tôi", segment: "orders" },
  ],
};

export function WorkspaceHeader({ role }: { role: AccountType }) {
  return <header className="sticky top-0 z-30 h-24 shrink-0 border-b border-border bg-card md:h-16">
    <div className="mx-auto grid h-full w-full max-w-5xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-1 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-5">
      <div className="col-start-1 row-start-1 flex items-baseline gap-2 whitespace-nowrap">
        <span className="font-bold tracking-tight text-primary">ClassHub</span>
        <span className="text-xs text-muted">{role === "teacher" ? "Giáo viên" : "Học sinh"}</span>
      </div>
      <Suspense>
        <NavigationLinks label={role === "teacher" ? "Điều hướng giáo viên" : "Điều hướng học sinh"}
          items={sections[role]} className="col-span-2 col-start-1 row-start-2 -mx-1 md:col-span-1 md:col-start-2 md:row-start-1" />
      </Suspense>
      <div className="col-start-2 row-start-1 justify-self-end md:col-start-3"><SignOutButton /></div>
    </div>
  </header>;
}
