import { describe, expect, it } from "vitest";
import type { Complaint, ComplaintStoreDataV1, NewComplaintInput } from "@/types/complaint";
import {
  findSimilarActiveComplaints,
  mergeComplaintReport,
  persistComplaintData,
  recordComplaintMerge,
} from "./complaintMerging";
import { replaceComplaintInStoreData } from "./complaintPersistence";
import { claimComplaintFixed } from "./neighbourVerification";
import { castNeighbourVote } from "./neighbourVerification";

const at = "2026-04-03T10:00:00.000Z";
function fixture(id: string, overrides: Partial<Complaint> = {}): Complaint {
  return {
    id,
    category: "garbage",
    title: "Overflow near the bus stop",
    description: "Fictional test report about litter.",
    language: "en",
    location: { latitude: 12.9716, longitude: 77.5946, landmark: "Cedar Bus Stop", locality: "Fictional Test Block" },
    status: "open",
    createdAt: at,
    updatedAt: at,
    neighbourReportCount: 1,
    mergedComplaintIds: [],
    reopenCount: 0,
    verificationRounds: [],
    history: [{ id: `${id}-created`, complaintId: id, type: "created", occurredAt: at, summary: "Fictional test complaint." }],
    ...overrides,
  };
}
const report: NewComplaintInput = {
  category: "garbage", title: "Litter at Cedar stop", description: "Another fictional test report.",
  language: "en", location: { latitude: 12.972, longitude: 77.5946, landmark: "the CEDAR bus-stop", locality: "Fictional Test Block" }, confirmed: true,
};

describe("complaint merging utilities", () => {
  it("matches same category, <=200m and normalized landmark overlap", () => {
    expect(findSimilarActiveComplaints([fixture("fiction-a")], report)).toHaveLength(1);
    expect(findSimilarActiveComplaints([fixture("fiction-far", { location: { ...fixture("x").location, latitude: 12.974 } })], report)).toHaveLength(0);
    expect(findSimilarActiveComplaints([fixture("fiction-landmark", { location: { ...fixture("x").location, landmark: "Pine Library" } })], report)).toHaveLength(0);
    expect(findSimilarActiveComplaints([fixture("fiction-category", { category: "water" })], report)).toHaveLength(0);
    expect(findSimilarActiveComplaints([fixture("fiction-closed", { status: "verified_fixed" })], report)).toHaveLength(0);
  });

  it("merges reports, preserves incoming report history and explains the reason", () => {
    const canonical = fixture("fiction-canonical");
    const incoming = fixture("fiction-incoming", {
      title: "Litter at Cedar stop", description: "Distinct fictional incoming report.",
      location: { ...report.location },
    });
    const reason = "Same category, 45 metres apart, with matching Cedar Bus Stop landmark.";
    const merged = mergeComplaintReport(canonical, incoming, reason, at);
    expect(merged.neighbourReportCount).toBe(2);
    expect(merged.mergedComplaintIds).toContain("fiction-incoming");
    expect(merged.history).toHaveLength(canonical.history.length + 1);
    expect(merged.history.at(-1)).toMatchObject({
      type: "merged", summary: expect.stringContaining(reason),
      details: { incomingComplaintId: "fiction-incoming", reason },
      incomingReport: { title: incoming.title, description: incoming.description },
    });
  });

  it("resolves merged IDs and persists versioned data through the supplied adapter", () => {
    const canonical = fixture("fiction-main");
    const incoming = fixture("fiction-duplicate");
    const data: ComplaintStoreDataV1 = { version: 1, complaints: [canonical, incoming], canonicalIdByMergedId: {} };
    const updated = recordComplaintMerge(data, canonical, incoming, "Matching fictional location and category.", at);
    expect(updated.canonicalIdByMergedId["fiction-duplicate"]).toBe("fiction-main");
    const storage = { key: "", value: "", setItem(key: string, value: string) { this.key = key; this.value = value; } };
    persistComplaintData(storage, "fictional-test-key", updated);
    expect(storage.key).toBe("fictional-test-key");
    expect(JSON.parse(storage.value)).toEqual(updated);
  });

  it("persists verification rounds and votes in the same versioned complaint collection", () => {
    const complaint = fixture("fiction-persist-vote");
    let data: ComplaintStoreDataV1 = { version: 1, complaints: [complaint], canonicalIdByMergedId: {} };
    let updated = claimComplaintFixed(complaint, at, "fiction-persist-round");
    updated = castNeighbourVote(updated, "neighbour-1", "no", at).complaint;
    data = replaceComplaintInStoreData(data, updated);
    let persisted = "";
    persistComplaintData({ setItem: (_key, value) => { persisted = value; } }, "fictional-test-key", data);
    expect(JSON.parse(persisted).complaints[0]).toMatchObject({
      status: "awaiting_verification",
      verificationRounds: [{ id: "fiction-persist-round", votes: [{ voterId: "neighbour-1", value: "no" }] }],
    });
  });
});
