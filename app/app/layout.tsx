import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="app-shell"><main className="app-main" role="status">Loading workspace…</main></div>}><AppShell>{children}</AppShell></Suspense>;
}
