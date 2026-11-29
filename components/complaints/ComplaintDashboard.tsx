"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, CalendarDays, MapPin, Map as MapIcon, Rows3 } from "lucide-react";
import type { Complaint, ComplaintHistoryEntry } from "@/types/complaint";
import { complaintStore } from "@/lib/storage";
import { FICTIONAL_DEMO_COMPLAINTS } from "@/lib/demoComplaints";
import { CATEGORY_LABELS } from "@/lib/map";
import { ComplaintMap } from "@/components/map";
import { Card, StatusBadge } from "@/components/ui";

function daysOpen(createdAt: string): number {
  const started = Date.parse(createdAt);
  if (!Number.isFinite(started)) return 0;
  return Math.max(0, Math.floor((Date.now() - started) / 86_400_000));
}

function ComplaintCard({ complaint, demoMode, recentlyMerged }: { complaint: Complaint; demoMode: boolean; recentlyMerged: boolean }) {
  const days = daysOpen(complaint.createdAt);
  const latestMerge = complaint.history.filter((entry) => entry.type === "merged").at(-1);
  const mergeReason = latestMerge?.details?.reason;
  return (
    <Card as="article" className={`complaint-card${recentlyMerged ? " complaint-card-merged" : ""}`}>
      <div className="complaint-card-top">
        <span className={`complaint-category complaint-category-${complaint.category}`}>{CATEGORY_LABELS[complaint.category]}</span>
        <StatusBadge status={complaint.status} />
      </div>
      <h3>{demoMode ? complaint.title : <Link href={`/app/complaint/${encodeURIComponent(complaint.id)}`}>{complaint.title}</Link>}</h3>
      <p className="complaint-landmark"><MapPin size={16} aria-hidden="true" />{complaint.location.landmark}</p>
      {complaint.location.locality && <p className="complaint-locality">{complaint.location.locality}</p>}
      <div className="complaint-card-meta">
        <span>{complaint.neighbourReportCount} {complaint.neighbourReportCount === 1 ? "neighbour report" : "neighbour reports"}</span>
        <span><CalendarDays size={15} aria-hidden="true" />{days} {days === 1 ? "day" : "days"} open</span>
      </div>
      {latestMerge && <p className="complaint-merge-note"><strong>{complaint.neighbourReportCount} reports combined.</strong>{mergeReason && <> Why merged: {String(mergeReason)}</>}</p>}
      {demoMode
        ? <span className="complaint-detail-link">Fictional demo · read only</span>
        : <Link className="complaint-detail-link" href={`/app/complaint/${encodeURIComponent(complaint.id)}`} aria-label={`View details: ${complaint.title}`}>
            View details <ArrowUpRight size={16} aria-hidden="true" />
          </Link>}
    </Card>
  );
}

export function ComplaintDashboard() {
  const router = useRouter();
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [view, setView] = useState<"list" | "map">("list");
  const [demoMode, setDemoMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [recentlyMergedIds, setRecentlyMergedIds] = useState<string[]>([]);
  const previousCounts = useRef<Map<string, number> | null>(null);
  const mergeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = useCallback(() => {
    try {
      const next = complaintStore.list();
      const previous = previousCounts.current;
      if (previous) {
        const mergedNow = next.filter((complaint) => (previous.get(complaint.id) ?? 0) < complaint.neighbourReportCount
          && complaint.history.some((entry: ComplaintHistoryEntry) => entry.type === "merged"));
        if (mergedNow.length) {
          setRecentlyMergedIds(mergedNow.map((complaint) => complaint.id));
          if (mergeTimer.current) clearTimeout(mergeTimer.current);
          mergeTimer.current = setTimeout(() => setRecentlyMergedIds([]), 1100);
        }
      }
      previousCounts.current = new Map(next.map((complaint) => [complaint.id, complaint.neighbourReportCount]));
      setComplaints(next);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const displayedComplaints: Complaint[] = demoMode ? [...FICTIONAL_DEMO_COMPLAINTS] : complaints;

  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    const unsubscribe = complaintStore.subscribe(refresh);
    return () => { window.clearTimeout(timer); unsubscribe(); if (mergeTimer.current) clearTimeout(mergeTimer.current); };
  }, [refresh]);

  return (
    <section className="complaint-section" aria-labelledby="complaints-heading">
      <div className="complaint-section-heading">
        <div>
          <span className="page-kicker">Shared neighbourhood view</span>
          <h2 id="complaints-heading" className="section-heading">Recent concerns</h2>
          <p className="quiet-note">Reports and locations neighbours have shared from this device.</p>
        </div>
        <div className="complaint-view-toggle" role="group" aria-label="Complaint view">
          <button type="button" className="ui-button ui-button-secondary demo-mode-toggle" aria-pressed={demoMode} onClick={() => setDemoMode((enabled) => !enabled)}>
            {demoMode ? "Exit demo mode" : "Fictional demo mode"}
          </button>
          <button type="button" className="ui-button ui-button-secondary" aria-pressed={view === "list"} onClick={() => setView("list")}><Rows3 size={17} aria-hidden="true" />List</button>
          <button type="button" className="ui-button ui-button-secondary" aria-pressed={view === "map"} onClick={() => setView("map")}><MapIcon size={17} aria-hidden="true" />Map</button>
        </div>
      </div>
      {demoMode && <p className="demo-mode-notice" role="status">Fictional demo dataset · 18 sample reports. This view is read only and is never saved with your neighbourhood reports.</p>}
      {loading ? <p className="complaint-message" role="status">Loading neighbourhood reports…</p> : error ? (
        <Card as="div" className="complaint-empty" role="alert"><h3>Reports are unavailable</h3><p>Complaint data could not be read from this browser. Check storage settings and try again.</p><button type="button" className="ui-button ui-button-secondary" onClick={refresh}>Try again</button></Card>
      ) : view === "map" ? (
        <ComplaintMap complaints={displayedComplaints} onComplaintSelect={demoMode ? undefined : (complaint) => router.push(`/app/complaint/${encodeURIComponent(complaint.id)}`)} />
      ) : displayedComplaints.length === 0 ? (
        <Card as="div" className="complaint-empty"><h3>No reports yet</h3><p>No reports yet. Be the first voice in your neighbourhood.</p><Link className="ui-button ui-button-primary" href="/app/report">Start a report <ArrowUpRight size={17} aria-hidden="true" /></Link></Card>
      ) : (
        <div className="complaint-list" aria-live="polite">{displayedComplaints.map((complaint) => <ComplaintCard key={complaint.id} complaint={complaint} demoMode={demoMode} recentlyMerged={!demoMode && recentlyMergedIds.includes(complaint.id)} />)}</div>
      )}
    </section>
  );
}
