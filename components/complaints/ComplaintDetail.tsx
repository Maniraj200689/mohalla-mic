"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, MapPin, Users } from "lucide-react";
import type { Complaint, ComplaintHistoryEntry } from "@/types/complaint";
import { complaintStore } from "@/lib/storage";
import { CATEGORY_LABELS } from "@/lib/map";
import { Card, StatusBadge } from "@/components/ui";

export function ComplaintDetailRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ComplaintDetail id={id} />;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(date);
}

export function ComplaintDetail({ id }: { id: string }) {
  const [complaint, setComplaint] = useState<Complaint>();
  const [history, setHistory] = useState<ComplaintHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [loadedAt, setLoadedAt] = useState(0);

  const refresh = useCallback(() => {
    setLoadedAt(Date.now());
    try {
      const current = complaintStore.getById(id);
      setComplaint(current);
      setHistory(current ? complaintStore.getHistory(id).slice().sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt)) : []);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    const unsubscribe = complaintStore.subscribe(refresh);
    return () => { window.clearTimeout(timer); unsubscribe(); };
  }, [refresh]);

  if (loading) return <p className="complaint-message" role="status">Loading report…</p>;
  if (error) return <Card as="section" className="complaint-empty" role="alert"><h1>Report unavailable</h1><p>This browser could not load the report. Check storage settings and try again.</p><button type="button" className="ui-button ui-button-secondary" onClick={refresh}>Try again</button></Card>;
  if (!complaint) return <Card as="section" className="complaint-empty"><span className="page-kicker">Report not found</span><h1>This concern is no longer available.</h1><p>It may have been removed or the address may be incorrect.</p><Link className="ui-button ui-button-primary" href="/app">Back to neighbourhood reports</Link></Card>;

  const days = Math.max(0, Math.floor((loadedAt - Date.parse(complaint.createdAt)) / 86_400_000));
  return <article className="complaint-detail">
    <Link className="complaint-back-link" href="/app"><ArrowLeft size={17} aria-hidden="true" />All neighbourhood reports</Link>
    <header className="complaint-detail-header">
      <span className={`complaint-category complaint-category-${complaint.category}`}>{CATEGORY_LABELS[complaint.category]}</span>
      <h1 className="page-title">{complaint.title}</h1>
      <StatusBadge status={complaint.status} />
    </header>
    <Card as="section" className="complaint-detail-card" aria-labelledby="report-details-heading">
      <h2 id="report-details-heading" className="section-heading">Report details</h2>
      <p className="complaint-detail-location"><MapPin size={18} aria-hidden="true" /><span><strong>{complaint.location.landmark}</strong>{complaint.location.locality && <small>{complaint.location.locality}</small>}</span></p>
      <p className="complaint-description">{complaint.description}</p>
      <div className="complaint-detail-meta"><span><Users size={16} aria-hidden="true" />{complaint.neighbourReportCount} {complaint.neighbourReportCount === 1 ? "neighbour report" : "neighbour reports"}</span><span><CalendarDays size={16} aria-hidden="true" />{days} {days === 1 ? "day" : "days"} open</span></div>
    </Card>
    <section className="complaint-history" aria-labelledby="complaint-history-heading">
      <span className="page-kicker">What has happened</span>
      <h2 id="complaint-history-heading" className="section-heading">Report history</h2>
      {history.length === 0 ? <Card as="div" className="complaint-empty">No history has been recorded for this report.</Card> : <ol className="complaint-timeline">{history.map((entry) => <li key={entry.id}>
        <span className="complaint-timeline-marker" aria-hidden="true" />
        <Card as="article" className="complaint-history-entry"><time dateTime={entry.occurredAt}>{formatDate(entry.occurredAt)}</time><h3>{entry.summary}</h3>{entry.details && <dl>{Object.entries(entry.details).filter(([, value]) => value !== null && typeof value !== "object").map(([key, value]) => <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{String(value)}</dd></div>)}</dl>}</Card>
      </li>)}</ol>}
    </section>
  </article>;
}
