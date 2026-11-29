"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AudioLines, FilePlus2, House } from "lucide-react";
import { Suspense, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { PreferenceControls } from "./preference-controls";

const navItems = [
  { href: "/", label: "Home", icon: AudioLines },
  { href: "/app", label: "Overview", icon: House },
  { href: "/app/report", label: "Report", icon: FilePlus2 },
  { href: "/brief", label: "Community brief", icon: AudioLines },
];

function AppShellContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  return <div className="app-shell">
    <a className="sr-only" href="#main-content">Skip to main content</a>
    <header className="app-header">
      <Link className="brand" href="/" aria-label="Mohalla Mic home"><span className="brand-mark"><i /><i /><i /><i /></span><span>Mohalla Mic</span></Link>
      <PreferenceControls />
    </header>
    <nav className="app-nav" aria-label="Main navigation">
      {navItems.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className="nav-link" aria-current={pathname === href || (href !== "/" && pathname.startsWith(href)) ? "page" : undefined}><Icon size={17} aria-hidden="true" /><span>{label}</span></Link>)}
    </nav>
    <main id="main-content" className="app-main"><motion.div key={pathname} className="app-route-content" initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduceMotion ? 0 : 0.28, ease: "easeOut" }}>{children}</motion.div></main>
  </div>;
}

export function AppShell({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="app-shell"><main className="app-main" role="status">Loading workspace…</main></div>}><AppShellContent>{children}</AppShellContent></Suspense>;
}
