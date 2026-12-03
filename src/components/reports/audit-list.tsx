import { classDate } from "@/lib/class-display";

type Entry = { id: string; action: string; actor_role: string; entity_type: string; reason: string | null; created_at: string };
export function AuditList({ rows }: { rows: Entry[] }) {
  if (!rows.length) return <p className="text-muted">Chưa có nhật ký trong phạm vi này.</p>;
  return <ul className="grid gap-2">{rows.map((row) => <li key={row.id} className="rounded-lg border border-border p-3">
    <p className="break-words"><strong>{row.action}</strong> · {row.actor_role} · {row.entity_type}</p>
    {row.reason && <p className="break-words">{row.reason}</p>}
    <p className="text-sm text-muted">{classDate.format(new Date(row.created_at))}</p>
  </li>)}</ul>;
}
