"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, MapPin, Users } from "lucide-react";
import type { Complaint, ComplaintHistoryEntry, NeighbourId, NeighbourVote } from "@/types/complaint";
import { complaintStore } from "@/lib/storage";
import { CATEGORY_LABELS } from "@/lib/map";
import { Card, ProgressRing, StatusBadge } from "@/components/ui";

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
  const [selectedNeighbour, setSelectedNeighbour] = useState<NeighbourId>("neighbour-1");
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");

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
  const complaintId = complaint.id;
  const activeRound = complaint.verificationRounds.at(-1);
  const votes = activeRound?.result === "pending" ? activeRound.votes : [];
  const selectedNeighbourHasVoted = votes.some((vote) => vote.voterId === selectedNeighbour);
  const merges = history.filter((entry) => entry.type === "merged");
  const failedRounds = history.filter((entry) => entry.type === "verification_failed");

  function claimFixed() {
    try {
      const updated = complaintStore.claimFixed(complaintId);
      setActionMessage("Fix claimed. Simulated neighbours can now vote.");
      setActionError("");
      setSelectedNeighbour("neighbour-1");
      setComplaint(updated);
    } catch (claimError) {
      setActionError(claimError instanceof Error ? claimError.message : "Could not start verification.");
      setActionMessage("");
    }
  }

  function castVote(value: NeighbourVote["value"]) {
    try {
      const result = complaintStore.castVote(complaintId, selectedNeighbour, value);
      if (!result.added) {
        setActionMessage("This simulated neighbour has already voted in this round.");
      } else {
        setActionMessage(`Vote recorded for Neighbour ${selectedNeighbour.slice(-1)}.`);
      }
      setActionError("");
      setComplaint(result.complaint);
    } catch (voteError) {
      setActionError(voteError instanceof Error ? voteError.message : "Could not record this vote.");
      setActionMessage("");
    }
  }

  return <article className="complaint-detail">
    <Link className="complaint-back-link" href="/app"><ArrowLeft size={17} aria-hidden="true" />All neighbourhood reports</Link>
    {id !== complaint.id && <p className="complaint-canonical-note" role="status">This report was merged into the canonical concern below. <Link href={`/app/complaint/${encodeURIComponent(complaint.id)}`}>Open the combined report</Link></p>}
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
    <section className="complaint-verification" aria-labelledby="verification-heading">
      <span className="page-kicker">Community follow-up</span>
      <h2 id="verification-heading" className="section-heading">Neighbour verification</h2>
      {complaint.status === "open" ? <Card as="div" className="complaint-verification-panel">
        {complaint.reopenCount > 0 && <p className="complaint-reopened-note" role="status">This concern was reopened after verification did not confirm the fix ({complaint.reopenCount} {complaint.reopenCount === 1 ? "time" : "times"}).</p>}
        <p>Has the reported issue been fixed? A resident can claim a fix, then three simulated neighbours vote.</p>
        <button type="button" className="ui-button ui-button-primary" onClick={claimFixed}>Claim fixed</button>
      </Card> : complaint.status === "awaiting_verification" ? <Card as="div" className="complaint-verification-panel">
        <div className="verification-progress-row">
          <div><h3>Is this issue fixed?</h3><p>{votes.length} of 3 simulated neighbours have voted.</p></div>
          <ProgressRing value={votes.length} max={3} label="Neighbour verification progress" />
        </div>
        <p className="simulated-neighbours-label">Simulated neighbours · demonstration votes, not verified resident identities.</p>
        <label htmlFor="verification-neighbour">Choose a simulated neighbour</label>
        <select id="verification-neighbour" value={selectedNeighbour} onChange={(event) => setSelectedNeighbour(event.target.value as NeighbourId)}>
          {(["neighbour-1", "neighbour-2", "neighbour-3", "neighbour-4", "neighbour-5"] as const).map((neighbourId) => {
            const alreadyVoted = votes.some((vote) => vote.voterId === neighbourId);
            return <option key={neighbourId} value={neighbourId} disabled={alreadyVoted}>Neighbour {neighbourId.slice(-1)} — simulated{alreadyVoted ? " (already voted)" : ""}</option>;
          })}
        </select>
        {selectedNeighbourHasVoted && <p className="quiet-note">This simulated neighbour has already voted in the current round.</p>}
        <div className="verification-vote-actions">
          <button type="button" className="ui-button ui-button-primary" disabled={selectedNeighbourHasVoted} onClick={() => castVote("yes")}>Yes, fixed</button>
          <button type="button" className="ui-button ui-button-secondary" disabled={selectedNeighbourHasVoted} onClick={() => castVote("no")}>No, still an issue</button>
        </div>
      </Card> : <Card as="div" className="complaint-verification-panel"><p>This complaint is marked as verified fixed by neighbour votes.</p></Card>}
      {actionMessage && <p className="complaint-action-message" role="status">{actionMessage}</p>}
      {actionError && <p className="complaint-action-error" role="alert">{actionError}</p>}
      {failedRounds.length > 0 && <div className="complaint-reopen-history" aria-labelledby="reopen-history-heading">
        <h3 id="reopen-history-heading">Reopen history</h3>
        <ol>{failedRounds.map((entry) => <li key={entry.id}><time dateTime={entry.occurredAt}>{formatDate(entry.occurredAt)}</time><span>{entry.summary}</span></li>)}</ol>
      </div>}
    </section>
    {merges.length > 0 && <section className="complaint-merge-history" aria-labelledby="merge-history-heading">
      <span className="page-kicker">Combined reports</span>
      <h2 id="merge-history-heading" className="section-heading">Merge history</h2>
      <ol>{merges.map((entry) => <li key={entry.id}>
        <Card as="article" className="complaint-merge-history-entry">
          <time dateTime={entry.occurredAt}>{formatDate(entry.occurredAt)}</time>
          <h3>{entry.incomingReport?.title ?? "A similar report"} was combined with this concern</h3>
          <p><strong>Why merged:</strong> {String(entry.details?.reason ?? "The reports matched the category, nearby location, and landmark.")}</p>
          {entry.incomingReport && <p className="quiet-note">{entry.incomingReport.location.landmark} · {entry.incomingReport.description}</p>}
        </Card>
      </li>)}</ol>
    </section>}
    <section className="complaint-history" aria-labelledby="complaint-history-heading">
      <span className="page-kicker">What has happened</span>
      <h2 id="complaint-history-heading" className="section-heading">Report history</h2>
      {history.length === 0 ? <Card as="div" className="complaint-empty">No history has been recorded for this report.</Card> : <ol className="complaint-timeline">{history.map((entry) => <li key={entry.id}>
        <span className="complaint-timeline-marker" aria-hidden="true" />
        <Card as="article" className="complaint-history-entry"><time dateTime={entry.occurredAt}>{formatDate(entry.occurredAt)}</time><h3>{entry.summary}</h3>{entry.details && <dl>{Object.entries(entry.details).filter(([key, value]) => key !== "incomingComplaintId" && value !== null && typeof value !== "object").map(([key, value]) => <div key={key}><dt>{key.replaceAll("_", " ")}</dt><dd>{String(value)}</dd></div>)}</dl>}</Card>
      </li>)}</ol>}
    </section>
  </article>;
}
