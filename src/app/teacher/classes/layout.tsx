import type { ReactNode } from "react";

export default function Layout({ children }: { children: ReactNode }) {
  return <main className="mx-auto w-full max-w-4xl flex-1 px-4 pb-8 pt-5">{children}</main>;
}
