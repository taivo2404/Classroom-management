import type { AwaitedLessonMedia } from "@/server/lesson-media";

export function LessonContent({ assets }: { assets: AwaitedLessonMedia }) {
  const ready = assets.filter((asset) => asset.status === "ready");
  if (!ready.length) return <p className="text-sm text-muted">Chưa có học liệu sẵn sàng.</p>;

  return <ul className="grid gap-4">
    {ready.map((asset, index) => {
      const url = "/teacher/courses/media/" + asset.id;
      return <li key={asset.id}>
        {asset.kind === "video" ? <video controls preload="none" aria-label={"Video " + (index + 1)}
          src={url} className="max-h-[70vh] w-full rounded-lg bg-black" />
          : <a href={url} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
            {asset.kind === "pdf" ? "Mở tài liệu PDF" : "Mở học liệu"} {index + 1}
          </a>}
      </li>;
    })}
  </ul>;
}
