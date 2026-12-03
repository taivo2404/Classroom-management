import Link from "next/link";
import { Button } from "@/components/ui/button";

export function Pagination({ page, hasNext, query = {} }: {
  page: number;
  hasNext: boolean;
  query?: Record<string, string>;
}) {
  if (page === 1 && !hasNext) return null;
  const href = (number: number) => "?" + new URLSearchParams({ ...query, page: String(number) }).toString();
  return (
    <nav aria-label="Phân trang" className="flex items-center gap-3">
      {page > 1 && <Button asChild variant="outline"><Link href={href(page - 1)}>Trang trước</Link></Button>}
      <span className="text-sm text-muted">Trang {page}</span>
      {hasNext && <Button asChild variant="outline"><Link href={href(page + 1)}>Trang sau</Link></Button>}
    </nav>
  );
}
