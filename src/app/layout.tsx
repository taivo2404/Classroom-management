import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "ClassHub", template: "%s · ClassHub" },
  description: "Quản lý lớp học, học liệu và học sinh cho giáo viên.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className="h-full antialiased">
      {/* Một số tiện ích trình duyệt thêm thuộc tính vào body trước khi React tải. */}
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
