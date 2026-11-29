import { describe, expect, it } from "vitest";
import type { Complaint } from "@/types/complaint";
import { castNeighbourVote, claimComplaintFixed } from "./neighbourVerification";

const at = "2026-05-04T08:00:00.000Z";
function fixture(): Complaint {
  return {
    id: "fiction-verification", category: "water", title: "Fictional leaking pipe",
    description: "Isolated fictional verification test.", language: "en",
    location: { latitude: 12.97, longitude: 77.59, landmark: "Fictional Oak Corner" },
    status: "open", createdAt: at, updatedAt: at, neighbourReportCount: 1,
    mergedComplaintIds: [], reopenCount: 0, verificationRounds: [],
    history: [{ id: "fiction-created", complaintId: "fiction-verification", type: "created", occurredAt: at, summary: "Fictional test record." }],
  };
}

describe("neighbour verification utilities", () => {
  it("claims fixed and waits for three distinct neighbours before a strict Yes majority closes", () => {
    let complaint = claimComplaintFixed(fixture(), at, "fiction-round-1");
    expect(complaint.status).toBe("awaiting_verification");
    const duplicate = castNeighbourVote(complaint, "neighbour-1", "yes", at);
    expect(duplicate.added).toBe(true);
    const repeated = castNeighbourVote(duplicate.complaint, "neighbour-1", "no", at);
    expect(repeated.added).toBe(false);
    expect(repeated.round.votes).toHaveLength(1);
    complaint = castNeighbourVote(repeated.complaint, "neighbour-2", "yes", at).complaint;
    expect(complaint.status).toBe("awaiting_verification");
    const result = castNeighbourVote(complaint, "neighbour-3", "yes", at);
    expect(result.complaint.status).toBe("verified_fixed");
    expect(result.round).toMatchObject({ result: "passed", votes: [{ value: "yes" }, { value: "yes" }, { value: "yes" }] });
    expect(result.complaint.history.map((entry) => entry.type)).toContain("verification_passed");
    expect(() => castNeighbourVote(result.complaint, "neighbour-4", "yes", at)).toThrow(/active verification round/);
  });

  it("fails on no majority, reopens, increments once, and keeps completed round history", () => {
    let complaint = claimComplaintFixed(fixture(), at, "fiction-round-fail");
    complaint = castNeighbourVote(complaint, "neighbour-1", "yes", at).complaint;
    complaint = castNeighbourVote(complaint, "neighbour-2", "no", at).complaint;
    const final = castNeighbourVote(complaint, "neighbour-3", "no", at).complaint;
    expect(final.status).toBe("open");
    expect(final.reopenCount).toBe(1);
    expect(final.verificationRounds[0]).toMatchObject({ result: "failed", votes: [{ value: "yes" }, { value: "no" }, { value: "no" }] });
    expect(final.history.map((entry) => entry.type)).toContain("verification_failed");
    expect(() => castNeighbourVote(final, "neighbour-4", "yes", at)).toThrow(/active verification round/);
    const nextRound = claimComplaintFixed(final, at, "fiction-round-2");
    expect(nextRound.reopenCount).toBe(1);
    expect(nextRound.verificationRounds).toHaveLength(2);
  });

  it("allows exactly half Yes only when that is not a strict majority, so a two to one split passes", () => {
    let complaint = claimComplaintFixed(fixture(), at, "fiction-round-majority");
    complaint = castNeighbourVote(complaint, "neighbour-1", "yes", at).complaint;
    complaint = castNeighbourVote(complaint, "neighbour-2", "no", at).complaint;
    const outcome = castNeighbourVote(complaint, "neighbour-3", "yes", at);
    expect(outcome.complaint.status).toBe("verified_fixed");
  });
});
