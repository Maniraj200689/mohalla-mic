import type { Complaint, ComplaintCategory, ComplaintStatus } from "@/types/complaint";

const WEEK_IN_MILLISECONDS = 7 * 24 * 60 * 60 * 1000;

export interface WeeklyBriefProblem {
  complaintId: string;
  category: ComplaintCategory;
  title: string;
  landmark: string;
  reportCount: number;
  neighbourReportCount: number;
  status: ComplaintStatus;
  daysOpen: number;
}

export interface WeeklyBriefStatistics {
  totalNeighbourReports: number;
  reportsLast7Days: number;
  complaintsReportedLast7Days: number;
  openComplaints: number;
  awaitingVerification: number;
  verifiedFixed: number;
  verificationRoundsStartedLast7Days: number;
  verificationRoundsCompletedLast7Days: number;
  verificationPassedLast7Days: number;
  verificationFailedLast7Days: number;
  votesCastLast7Days: number;
}

export interface WeeklyBriefData {
  period: { startsAt: string; endsAt: string };
  problems: WeeklyBriefProblem[];
  statistics: WeeklyBriefStatistics;
  voiceSummary: string;
}

function isWithinPastWeek(value: string | undefined, start: number, end: number): boolean {
  if (!value) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && timestamp >= start && timestamp <= end;
}

function daysOpen(complaint: Complaint, now: number): number {
  let end = now;
  if (complaint.status === "verified_fixed") {
    const latestPassedRound = [...complaint.verificationRounds].reverse()
      .find((round) => round.result === "passed"
        && round.completedAt !== undefined
        && Number.isFinite(Date.parse(round.completedAt)));
    if (latestPassedRound?.completedAt) end = Math.min(now, Date.parse(latestPassedRound.completedAt));
  }
  const timestamp = Date.parse(complaint.createdAt);
  return Number.isFinite(timestamp) ? Math.max(0, Math.floor((end - timestamp) / 86_400_000)) : 0;
}

function countRecentReportHistory(complaint: Complaint, start: number, end: number): number {
  return complaint.history.reduce((count, entry) => {
    if ((entry.type !== "created" && entry.type !== "merged") || !isWithinPastWeek(entry.occurredAt, start, end)) return count;
    const recordedReports = entry.details?.reportCount;
    return count + (typeof recordedReports === "number" && Number.isFinite(recordedReports) && recordedReports > 0
      ? Math.floor(recordedReports)
      : 1);
  }, 0);
}

function createVoiceSummary(stats: WeeklyBriefStatistics, complaintCount: number): string {
  if (complaintCount === 0) return "No complaints are recorded in this neighbourhood yet.";

  const reportSentence = stats.reportsLast7Days > 0
    ? `In the past 7 days, ${stats.reportsLast7Days} neighbour ${stats.reportsLast7Days === 1 ? "report was" : "reports were"} recorded.`
    : "No new neighbour reports were recorded in the past 7 days.";
  const roundsSentence = stats.verificationRoundsCompletedLast7Days > 0
    ? `${stats.verificationRoundsCompletedLast7Days} verification ${stats.verificationRoundsCompletedLast7Days === 1 ? "round was" : "rounds were"} completed: ${stats.verificationPassedLast7Days} passed and ${stats.verificationFailedLast7Days} failed.`
    : stats.verificationRoundsStartedLast7Days > 0
      ? `${stats.verificationRoundsStartedLast7Days} verification ${stats.verificationRoundsStartedLast7Days === 1 ? "round was" : "rounds were"} started; none completed in that period.`
      : "No verification rounds were completed in the past 7 days.";
  return `${reportSentence} ${roundsSentence} Current status: ${stats.openComplaints} open, ${stats.awaitingVerification} awaiting verification, and ${stats.verifiedFixed} verified fixed.`;
}

/** Builds a factual rolling seven-day snapshot from canonical stored complaints. */
export function buildWeeklyBrief(complaints: Complaint[], now = new Date()): WeeklyBriefData {
  const end = now.getTime();
  const start = end - WEEK_IN_MILLISECONDS;
  const problems = complaints
    .map((complaint): WeeklyBriefProblem => ({
      complaintId: complaint.id,
      category: complaint.category,
      title: complaint.title,
      landmark: complaint.location.landmark,
      reportCount: complaint.neighbourReportCount,
      neighbourReportCount: complaint.neighbourReportCount,
      status: complaint.status,
      daysOpen: daysOpen(complaint, end),
    }))
    .sort((left, right) => right.neighbourReportCount - left.neighbourReportCount
      || left.complaintId.localeCompare(right.complaintId))
    .slice(0, 5);

  const reportsLast7Days = complaints.reduce((sum, complaint) => sum + countRecentReportHistory(complaint, start, end), 0);
  const allRounds = complaints.flatMap((complaint) => complaint.verificationRounds);
  const startedRounds = allRounds.filter((round) => isWithinPastWeek(round.startedAt, start, end));
  const completedRounds = allRounds.filter((round) => round.result !== "pending"
    && isWithinPastWeek(round.completedAt, start, end));
  const statistics: WeeklyBriefStatistics = {
    totalNeighbourReports: complaints.reduce((sum, complaint) => sum + complaint.neighbourReportCount, 0),
    reportsLast7Days,
    complaintsReportedLast7Days: complaints.filter((complaint) => countRecentReportHistory(complaint, start, end) > 0).length,
    openComplaints: complaints.filter((complaint) => complaint.status === "open").length,
    awaitingVerification: complaints.filter((complaint) => complaint.status === "awaiting_verification").length,
    verifiedFixed: complaints.filter((complaint) => complaint.status === "verified_fixed").length,
    verificationRoundsStartedLast7Days: startedRounds.length,
    verificationRoundsCompletedLast7Days: completedRounds.length,
    verificationPassedLast7Days: completedRounds.filter((round) => round.result === "passed").length,
    verificationFailedLast7Days: completedRounds.filter((round) => round.result === "failed").length,
    votesCastLast7Days: allRounds.reduce((sum, round) => sum
      + round.votes.filter((vote) => isWithinPastWeek(vote.castAt, start, end)).length, 0),
  };

  return {
    period: { startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() },
    problems,
    statistics,
    voiceSummary: createVoiceSummary(statistics, complaints.length),
  };
}

/** Backward-compatible item list consumed by the existing ComplaintStore contract. */
export function getTopWeeklyBriefItems(complaints: Complaint[], now = new Date()): WeeklyBriefProblem[] {
  return buildWeeklyBrief(complaints, now).problems;
}
