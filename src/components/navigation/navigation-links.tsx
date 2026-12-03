"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export type NavigationItem = {
  href: string;
  label: string;
  segment: string | null;
  related?: string[];
};

export function NavigationLinks({ label, items, className }: {
  label: string;
  items: NavigationItem[];
  className?: string;
}) {
  const segment = useSelectedLayoutSegment();
  const active = items.find((item) => item.segment === segment || (segment && item.related?.includes(segment)));
  const nav = useRef<HTMLElement>(null);
  const currentLink = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const container = nav.current;
    const link = currentLink.current;
    if (!container || !link) return;
    const visible = container.getBoundingClientRect();
    const current = link.getBoundingClientRect();
    if (current.right > visible.right) container.scrollLeft += current.right - visible.right + 4;
    if (current.left < visible.left) container.scrollLeft += current.left - visible.left - 4;
  }, [active?.href]);

  return (
    <nav ref={nav} aria-label={label}
      className={cn("flex min-w-0 items-center gap-1 overflow-x-auto p-1 [scrollbar-width:thin]", className)}>
      {items.map((item) => {
        const selected = active === item;
        return <Link key={item.href} href={item.href} ref={selected ? currentLink : undefined}
          aria-current={selected ? "location" : undefined}
          className={cn(
            "flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
            selected ? "bg-primary text-primary-foreground" : "text-muted hover:bg-accent hover:text-foreground",
          )}>
          {item.label}
        </Link>;
      })}
    </nav>
  );
}
