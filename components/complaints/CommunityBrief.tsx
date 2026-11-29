"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BadgeCheck, CircleDashed, Clock3, MapPin, UsersRound } from "lucide-react";
import type { Complaint } from "@/types/complaint";
import { complaintStore } from "@/lib/storage";
import { CATEGORY_LABELS } from "@/lib/map";
import { Card, StatusBadge } from "@/components/ui";

export function CommunityBrief() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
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

  const totalReports = complaints.reduce((total, complaint) => total + complaint.neighbourReportCount, 0);
  const verified = complaints.filter((complaint) => complaint.status === "verified_fixed").length;
  const awaiting = complaints.filter((complaint) => complaint.status === "awaiting_verification").length;
  const open = complaints.filter((complaint) => complaint.status === "open").length;
  const leadingReports = useMemo(() => complaints.slice().sort((a, b) =>
    b.neighbourReportCount - a.neighbourReportCount || Date.parse(b.createdAt) - Date.parse(a.createdAt),
  ).slice(0, 5), [complaints]);

  return <div className="community-brief">
    <header className="brief-header">
      <p className="page-kicker">Community brief · local data</p>
      <h1 className="page-title">A clearer picture,<br />together.</h1>
      <p className="page-lede">A current snapshot of the concerns neighbours have reported and their progress.</p>
    </header>

    {error ? <Card as="section" className="brief-empty" role="alert"><h2>Local reports are unavailable</h2><p>Complaint data could not be read from this browser. Your reports are not changed by this view.</p><button type="button" className="ui-button ui-button-secondary" onClick={refresh}>Try again</button></Card> : <>
      <section className="brief-stat-grid" aria-label="Neighbourhood report summary" aria-busy={loading}>
        <Card as="article" className="brief-stat"><span className="brief-stat-icon"><UsersRound size={19} aria-hidden="true" /></span><p>Neighbour reports</p><strong>{loading ? "—" : totalReports.toLocaleString()}</strong></Card>
        <Card as="article" className="brief-stat"><span className="brief-stat-icon"><CircleDashed size={19} aria-hidden="true" /></span><p>Open</p><strong>{loading ? "—" : open.toLocaleString()}</strong></Card>
        <Card as="article" className="brief-stat"><span className="brief-stat-icon"><Clock3 size={19} aria-hidden="true" /></span><p>Awaiting verification</p><strong>{loading ? "—" : awaiting.toLocaleString()}</strong></Card>
        <Card as="article" className="brief-stat"><span className="brief-stat-icon"><BadgeCheck size={19} aria-hidden="true" /></span><p>Verified fixed</p><strong>{loading ? "—" : verified.toLocaleString()}</strong></Card>
      </section>

      <section className="brief-reports" aria-labelledby="brief-reports-heading" aria-busy={loading}>
        <div className="brief-section-header"><div><span className="page-kicker">Where neighbours have checked in</span><h2 id="brief-reports-heading" className="section-heading">Most reported concerns</h2></div><Link href="/app" className="brief-all-link">All reports <ArrowUpRight size={16} aria-hidden="true" /></Link></div>
        {loading ? <p className="complaint-message" role="status">Loading the local brief…</p> : leadingReports.length === 0 ? <Card as="div" className="brief-empty"><h3>No reports yet</h3><p>No reports yet. Be the first voice in your neighbourhood.</p><Link className="ui-button ui-button-primary" href="/app/report">Start a report</Link></Card> : <div className="brief-report-list">{leadingReports.map((complaint, index) => <Card as="article" className="brief-report" key={complaint.id}>
          <span className="brief-report-number">{String(index + 1).padStart(2, "0")}</span>
          <div className="brief-report-main"><span className={`complaint-category complaint-category-${complaint.category}`}>{CATEGORY_LABELS[complaint.category]}</span><h3><Link href={`/app/complaint/${encodeURIComponent(complaint.id)}`}>{complaint.title}</Link></h3><p><MapPin size={15} aria-hidden="true" />{complaint.location.landmark}</p></div>
          <div className="brief-report-meta"><StatusBadge status={complaint.status} /><span>{complaint.neighbourReportCount} {complaint.neighbourReportCount === 1 ? "report" : "reports"}</span></div>
        </Card>)}</div>}
      </section>
      <p className="brief-footnote">Figures are calculated from complaint data stored on this device. This page is read-only.</p>
    </>}
  </div>;
}
