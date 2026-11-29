import type {
  Complaint,
  ComplaintHistoryEntry,
  NeighbourId,
  NeighbourVote,
  VerificationRound,
} from "@/types/complaint";

export const REQUIRED_VERIFICATION_VOTES = 3;

let generatedId = 0;
function makeId(prefix: string): string {
  generatedId += 1;
  return `${prefix}-${Date.now()}-${generatedId}`;
}

function historyEntry(
  complaintId: string,
  type: ComplaintHistoryEntry["type"],
  occurredAt: string,
  summary: string,
  details?: ComplaintHistoryEntry["details"],
): ComplaintHistoryEntry {
  return { id: makeId(type), complaintId, type, occurredAt, summary, ...(details ? { details } : {}) };
}

export function claimComplaintFixed(
  complaint: Complaint,
  startedAt = new Date().toISOString(),
  roundId = makeId(`${complaint.id}-verification`),
): Complaint {
  if (complaint.status === "verified_fixed") throw new Error("A verified complaint cannot be claimed fixed again.");
  const currentRound = complaint.verificationRounds.at(-1);
  if (complaint.status === "awaiting_verification" && currentRound?.result === "pending") {
    throw new Error("This complaint already has an active verification round.");
  }
  const round: VerificationRound = { id: roundId, startedAt, votes: [], result: "pending" };
  return {
    ...complaint,
    status: "awaiting_verification",
    updatedAt: startedAt,
    verificationRounds: [...complaint.verificationRounds, round],
    history: [...complaint.history, historyEntry(complaint.id, "fix_claimed", startedAt, "A neighbour claimed this complaint is fixed.", { roundId })],
  };
}

export interface VoteTransition {
  complaint: Complaint;
  round: VerificationRound;
  added: boolean;
}

export function castNeighbourVote(
  complaint: Complaint,
  voterId: NeighbourId,
  value: NeighbourVote["value"],
  castAt = new Date().toISOString(),
): VoteTransition {
  const roundIndex = complaint.verificationRounds.length - 1;
  const current = complaint.verificationRounds[roundIndex];
  if (complaint.status !== "awaiting_verification" || !current || current.result !== "pending") {
    throw new Error("There is no active verification round for this complaint.");
  }
  if (current.votes.some((vote) => vote.voterId === voterId)) {
    return { complaint, round: current, added: false };
  }
  if (current.votes.length >= REQUIRED_VERIFICATION_VOTES) {
    throw new Error("This verification round already has the required votes.");
  }

  const votes: NeighbourVote[] = [...current.votes, { voterId, value, castAt }];
  const completed = votes.length >= REQUIRED_VERIFICATION_VOTES;
  const yesCount = votes.filter((vote) => vote.value === "yes").length;
  const passed = completed && yesCount > votes.length / 2;
  const result = completed ? (passed ? "passed" : "failed") : "pending";
  const round: VerificationRound = {
    ...current,
    votes,
    result,
    ...(completed ? { completedAt: castAt } : {}),
  };
  const status = completed ? (passed ? "verified_fixed" : "open") : "awaiting_verification";
  const entries = [historyEntry(complaint.id, "vote_cast", castAt, `A simulated neighbour voted ${value.toUpperCase()}.`, { roundId: current.id, voterId, value })];
  if (completed) {
    entries.push(historyEntry(
      complaint.id,
      passed ? "verification_passed" : "verification_failed",
      castAt,
      passed
        ? `Neighbour verification passed: ${yesCount} of ${votes.length} votes were Yes; complaint closed.`
        : `Neighbour verification failed: ${yesCount} of ${votes.length} votes were Yes; complaint reopened.`,
      { roundId: current.id, yesVotes: yesCount, noVotes: votes.length - yesCount },
    ));
  }
  const updated: Complaint = {
    ...complaint,
    status,
    updatedAt: castAt,
    reopenCount: complaint.reopenCount + (completed && !passed ? 1 : 0),
    verificationRounds: complaint.verificationRounds.map((candidate, index) => index === roundIndex ? round : candidate),
    history: [...complaint.history, ...entries],
  };
  return { complaint: updated, round, added: true };
}
