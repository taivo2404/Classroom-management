"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { reportWatch } from "@/actions/learning";

const subscribe = () => () => {};
const client = () => true;
const server = () => false;

export function TrackedVideo({ lesson, asset, duration, resumeAt }: {
  lesson: string; asset: string; duration: number | null; resumeAt: number;
}) {
  const ready = useSyncExternalStore(subscribe, client, server);
  const position = useRef(resumeAt);
  const segment = useRef<{ start: number; last: number } | null>(null);
  const failed = useRef<{ start: number; end: number }[]>([]);
  const [warning, setWarning] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  function restorePosition(video: HTMLVideoElement) {
    const saved = position.current;
    position.current = 0;
    if (saved > 0 && saved < video.duration) video.currentTime = saved;
  }

  function report() {
    if (!segment.current) return;
    const start = Math.ceil(segment.current.start);
    const end = Math.min(Math.floor(segment.current.last), duration ?? Infinity);
    segment.current = { start: end, last: segment.current.last };
    if (end <= start) return;
    const queue = [...failed.current.splice(0), { start, end }];
    for (const range of queue) {
      void reportWatch({ lesson, asset, ...range }).then((saved) => {
        if (!saved && failed.current.length < 30) failed.current.push(range);
        if (!saved) setWarning(true);
      }).catch(() => {
        if (failed.current.length < 30) failed.current.push(range);
        setWarning(true);
      });
    }
  }

  return <div className="grid gap-2">
    <video controls={ready} preload={resumeAt > 0 ? "metadata" : "none"}
      src={"/student/media/" + lesson + "/" + asset} className="w-full rounded-lg bg-black"
      ref={(video) => { if (video && video.readyState >= 1) restorePosition(video); }}
      onLoadedMetadata={({ currentTarget: video }) => restorePosition(video)}
      onPlay={(event) => { segment.current = { start: event.currentTarget.currentTime, last: event.currentTarget.currentTime }; }}
      onSeeking={() => { report(); segment.current = null; }}
      onSeeked={(event) => { segment.current = { start: event.currentTarget.currentTime, last: event.currentTarget.currentTime }; }}
      onTimeUpdate={(event) => {
        if (!segment.current || event.currentTarget.seeking) return;
        const time = event.currentTarget.currentTime;
        if (time < segment.current.last || time - segment.current.last > 3) {
          report();
          segment.current = { start: time, last: time };
          return;
        }
        segment.current.last = time;
        if (time - segment.current.start >= 10) report();
      }}
      onPause={report}
      onEnded={(event) => {
        if (segment.current) {
          const time = event.currentTarget.currentTime;
          const nearest = Math.round(time);
          segment.current.last = nearest - time < 0.05 ? nearest : time;
        }
        report();
      }}
      onError={() => setUnavailable(true)} />
    {unavailable && <p role="alert" className="text-sm text-muted">Không mở được video. Hãy tải lại trang hoặc liên hệ giáo viên.</p>}
    {warning && <p role="status" className="text-sm text-muted">Một số đoạn xem chưa được lưu. Hệ thống sẽ thử lại khi bạn tiếp tục xem.</p>}
  </div>;
}
