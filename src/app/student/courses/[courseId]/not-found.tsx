import Link from "next/link";

export default function NotFound() {
  return <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-4 px-4 py-8">
    <h1 className="text-2xl font-semibold">Nội dung không còn khả dụng</h1>
    <p className="text-muted">Quyền học có thể đã hết hạn hoặc nội dung đã được cập nhật.</p>
    <Link href="/student" className="text-primary hover:underline">Về trang học sinh</Link>
  </main>;
}
