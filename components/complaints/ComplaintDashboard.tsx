"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, CalendarDays, MapPin, Map as MapIcon, Rows3 } from "lucide-react";
import type { Complaint } from "@/types/complaint";
import { complaintStore } from "@/lib/storage";
import { CATEGORY_LABELS } from "@/lib/map";
import { ComplaintMap } from "@/components/map";
import { Card, StatusBadge } from "@/components/ui";

function daysOpen(createdAt: string): number {
  const started = Date.parse(createdAt);
  if (!Number.isFinite(started)) return 0;
  return Math.max(0, Math.floor((Date.now() - started) / 86_400_000));
}

function ComplaintCard({ complaint }: { complaint: Complaint }) {
  const days = daysOpen(complaint.createdAt);
  return (
    <Card as="article" className="complaint-card">
      <div className="complaint-card-top">
        <span className={`complaint-category complaint-category-${complaint.category}`}>{CATEGORY_LABELS[complaint.category]}</span>
        <StatusBadge status={complaint.status} />
      </div>
      <h3><Link href={`/app/complaint/${encodeURIComponent(complaint.id)}`}>{complaint.title}</Link></h3>
      <p className="complaint-landmark"><MapPin size={16} aria-hidden="true" />{complaint.location.landmark}</p>
      {complaint.location.locality && <p className="complaint-locality">{complaint.location.locality}</p>}
      <div className="complaint-card-meta">
        <span>{complaint.neighbourReportCount} {complaint.neighbourReportCount === 1 ? "neighbour report" : "neighbour reports"}</span>
        <span><CalendarDays size={15} aria-hidden="true" />{days} {days === 1 ? "day" : "days"} open</span>
      </div>
      <Link className="complaint-detail-link" href={`/app/complaint/${encodeURIComponent(complaint.id)}`} aria-label={`View details: ${complaint.title}`}>
        View details <ArrowUpRight size={16} aria-hidden="true" />
      </Link>
    </Card>
  );
}

export function ComplaintDashboard() {
  const router = useRouter();
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [view, setView] = useState<"list" | "map">("list");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const refresh = useCallback(() => {
    try {
      setComplaints(complaintStore.list());
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    const unsubscribe = complaintStore.subscribe(refresh);
    return () => { window.clearTimeout(timer); unsubscribe(); };
  }, [refresh]);

  return (
    <section className="complaint-section" aria-labelledby="complaints-heading">
      <div className="complaint-section-heading">
        <div>
          <span className="page-kicker">Shared neighbourhood view</span>
          <h2 id="complaints-heading" className="section-heading">Recent concerns</h2>
          <p className="quiet-note">Reports and locations in the fictional Demo Street dataset.</p>
        </div>
        <div className="complaint-view-toggle" role="group" aria-label="Complaint view">
          <button type="button" className="ui-button ui-button-secondary" aria-pressed={view === "list"} onClick={() => setView("list")}><Rows3 size={17} aria-hidden="true" />List</button>
          <button type="button" className="ui-button ui-button-secondary" aria-pressed={view === "map"} onClick={() => setView("map")}><MapIcon size={17} aria-hidden="true" />Map</button>
        </div>
      </div>
      {loading ? <p className="complaint-message" role="status">Loading neighbourhood reports…</p> : error ? (
        <Card as="div" className="complaint-empty" role="alert"><h3>Reports are unavailable</h3><p>Complaint data could not be read from this browser. Check storage settings and try again.</p><button type="button" className="ui-button ui-button-secondary" onClick={refresh}>Try again</button></Card>
      ) : view === "map" ? (
        <ComplaintMap complaints={complaints} onComplaintSelect={(complaint) => router.push(`/app/complaint/${encodeURIComponent(complaint.id)}`)} />
      ) : complaints.length === 0 ? (
        <Card as="div" className="complaint-empty"><h3>No reports yet</h3><p>When a neighbour confirms a report, it will appear here.</p><Link className="ui-button ui-button-primary" href="/app/report">Start a report <ArrowUpRight size={17} aria-hidden="true" /></Link></Card>
      ) : (
        <div className="complaint-list" aria-live="polite">{complaints.map((complaint) => <ComplaintCard key={complaint.id} complaint={complaint} />)}</div>
      )}
    </section>
  );
}
