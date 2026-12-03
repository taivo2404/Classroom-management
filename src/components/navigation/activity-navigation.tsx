import { NavigationLinks, type NavigationItem } from "./navigation-links";

export function ActivityNavigation({ label, items }: { label: string; items: NavigationItem[] }) {
  return <div className="sticky top-24 z-20 -mx-4 mb-5 border-b border-border bg-background px-4 py-2 md:top-16">
    <NavigationLinks label={label} items={items} className="rounded-xl border border-border bg-card" />
  </div>;
}
