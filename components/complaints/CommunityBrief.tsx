"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BadgeCheck, CalendarDays, CircleDashed, Clock3, MapPin, Mic2, ShieldCheck, UsersRound } from "lucide-react";
import type { WeeklyBriefData, WeeklyBriefProblem } from "@/lib/weeklyBrief";
import { complaintStore } from "@/lib/storage";
import { CATEGORY_LABELS } from "@/lib/map";
import { Card, StatusBadge } from "@/components/ui";
import { WeeklyBriefVoiceSummary } from "./WeeklyBriefVoiceSummary";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function ProblemRow({ problem, index }: { problem: WeeklyBriefProblem; index: number }) {
  return <Card as="article" className="brief-report">
    <span className="brief-report-number">{String(index + 1).padStart(2, "0")}</span>
    <div className="brief-report-main">
      <span className={`complaint-category complaint-category-${problem.category}`}>{CATEGORY_LABELS[problem.category]}</span>
      <h3><Link href={`/app/complaint/${encodeURIComponent(problem.complaintId)}`}>{problem.title}</Link></h3>
      <p><MapPin size={15} aria-hidden="true" />{problem.landmark}</p>
    </div>
    <div className="brief-report-meta">
      <StatusBadge status={problem.status} />
      <span><UsersRound size={14} aria-hidden="true" />{problem.reportCount} {problem.reportCount === 1 ? "report" : "reports"}</span>
      <span><CalendarDays size={14} aria-hidden="true" />{problem.daysOpen} {problem.daysOpen === 1 ? "day" : "days"} open</span>
    </div>
  </Card>;
}

export function CommunityBrief() {
  const [brief, setBrief] = useState<WeeklyBriefData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const refresh = useCallback(() => {
    try {
      setBrief(complaintStore.getWeeklyBriefData());
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    const unsubscribe = complaintStore.subscribe(refresh);
    return () => { window.clearTimeout(timer); unsubscribe(); };
  }, [refresh]);

  return <div className="community-brief">
    <header className="brief-header">
      <p className="page-kicker">Community brief · local data</p>
      <h1 className="page-title">A clearer picture,<br />together.</h1>
      <p className="page-lede">A current snapshot of the concerns neighbours have reported and their progress.</p>
    </header>

    {loadError ? <Card as="section" className="brief-empty" role="alert"><h2>Local reports are unavailable</h2><p>Complaint data could not be read from this browser. Your reports are not changed by this view.</p><button type="button" className="ui-button ui-button-secondary" onClick={refresh}>Try again</button></Card> : loading || !brief ? <p className="complaint-message" role="status">Loading the local brief…</p> : <>
      <WeeklyBriefVoiceSummary summary={brief.voiceSummary} />
      <section className="brief-stat-grid" aria-label="Neighbourhood report summary">
        <Card as="article" className="brief-stat"><span className="brief-stat-icon"><UsersRound size={19} aria-hidden="true" /></span><p>Neighbour reports</p><strong>{brief.statistics.totalNeighbourReports.toLocaleString()}</strong></Card>
        <Card as="article" className="brief-stat"><span className="brief-stat-icon"><CircleDashed size={19} aria-hidden="true" /></span><p>Open</p><strong>{brief.statistics.openComplaints.toLocaleString()}</strong></Card>
        <Card as="article" className="brief-stat"><span className="brief-stat-icon"><Clock3 size={19} aria-hidden="true" /></span><p>Awaiting verification</p><strong>{brief.statistics.awaitingVerification.toLocaleString()}</strong></Card>
        <Card as="article" className="brief-stat"><span className="brief-stat-icon"><BadgeCheck size={19} aria-hidden="true" /></span><p>Verified fixed</p><strong>{brief.statistics.verifiedFixed.toLocaleString()}</strong></Card>
      </section>

      <section className="brief-verification" aria-labelledby="brief-verification-heading">
        <div className="brief-section-header">
          <div><span className="page-kicker">Last seven days</span><h2 id="brief-verification-heading" className="section-heading">Verification activity</h2></div>
        </div>
        <div className="brief-verification-grid" aria-label="Verification statistics for the last seven days">
          <Card as="article" className="brief-stat"><span className="brief-stat-icon"><ShieldCheck size={19} aria-hidden="true" /></span><p>Rounds started</p><strong>{brief.statistics.verificationRoundsStartedLast7Days.toLocaleString()}</strong></Card>
          <Card as="article" className="brief-stat"><span className="brief-stat-icon"><Clock3 size={19} aria-hidden="true" /></span><p>Rounds completed</p><strong>{brief.statistics.verificationRoundsCompletedLast7Days.toLocaleString()}</strong></Card>
          <Card as="article" className="brief-stat"><span className="brief-stat-icon"><BadgeCheck size={19} aria-hidden="true" /></span><p>Passed</p><strong>{brief.statistics.verificationPassedLast7Days.toLocaleString()}</strong></Card>
          <Card as="article" className="brief-stat"><span className="brief-stat-icon"><CircleDashed size={19} aria-hidden="true" /></span><p>Failed</p><strong>{brief.statistics.verificationFailedLast7Days.toLocaleString()}</strong></Card>
          <Card as="article" className="brief-stat"><span className="brief-stat-icon"><Mic2 size={19} aria-hidden="true" /></span><p>Neighbour votes</p><strong>{brief.statistics.votesCastLast7Days.toLocaleString()}</strong></Card>
        </div>
      </section>

      <section className="brief-reports" aria-labelledby="brief-reports-heading">
        <div className="brief-section-header">
          <div><span className="page-kicker">Where neighbours have checked in</span><h2 id="brief-reports-heading" className="section-heading">Most reported concerns</h2></div>
          <Link href="/app" className="brief-all-link">All reports <ArrowUpRight size={16} aria-hidden="true" /></Link>
        </div>
        {brief.problems.length === 0 ? <Card as="div" className="brief-empty"><h3>No reports yet</h3><p>No reports yet. Be the first voice in your neighbourhood.</p><Link className="ui-button ui-button-primary" href="/app/report">Start a report</Link></Card> : <div className="brief-report-list">{brief.problems.map((problem, index) => <ProblemRow key={problem.complaintId} problem={problem} index={index} />)}</div>}
      </section>
      <p className="brief-footnote">Rolling seven-day summary · {formatDate(brief.period.startsAt)}–{formatDate(brief.period.endsAt)} · Based on reports stored on this device.</p>
    </>}
  </div>;
}
