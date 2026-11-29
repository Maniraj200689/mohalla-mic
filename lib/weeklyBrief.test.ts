import { describe, expect, it } from "vitest";
import type { Complaint, ComplaintStoreDataV1, NewComplaintInput } from "@/types/complaint";
import { buildWeeklyBrief } from "./weeklyBrief";
import { createComplaintStore } from "./storage";
import type { ComplaintStorageAdapter } from "./storage";

const now = new Date("2026-06-15T12:00:00.000Z");
const recent = "2026-06-12T10:00:00.000Z";
function complaint(id: string, overrides: Partial<Complaint> = {}): Complaint {
  return {
    id,
    category: "garbage",
    title: `Fictional ${id} report`,
    description: "Isolated fictional brief fixture.",
    language: "en",
    location: { latitude: 12.97, longitude: 77.59, landmark: `Fictional ${id} corner` },
    status: "open",
    createdAt: "2026-06-01T10:00:00.000Z",
    updatedAt: recent,
    neighbourReportCount: 1,
    mergedComplaintIds: [],
    reopenCount: 0,
    verificationRounds: [],
    history: [{ id: `${id}-created`, complaintId: id, type: "created", occurredAt: recent, summary: "Fictional test complaint created." }],
    ...overrides,
  };
}

class MemoryStorage implements ComplaintStorageAdapter {
  value: string | null = null;
  getItem() { return this.value; }
  setItem(_key: string, value: string) { this.value = value; }
}

describe("weekly brief data", () => {
  it("returns an empty, factual snapshot without inventing reports or activity", () => {
    const brief = buildWeeklyBrief([], now);
    expect(brief.problems).toEqual([]);
    expect(brief.statistics).toEqual({
      totalNeighbourReports: 0,
      reportsLast7Days: 0,
      complaintsReportedLast7Days: 0,
      openComplaints: 0,
      awaitingVerification: 0,
      verifiedFixed: 0,
      verificationRoundsStartedLast7Days: 0,
      verificationRoundsCompletedLast7Days: 0,
      verificationPassedLast7Days: 0,
      verificationFailedLast7Days: 0,
      votesCastLast7Days: 0,
    });
    expect(brief.voiceSummary).toBe("No complaints are recorded in this neighbourhood yet.");
  });

  it("keeps the actual complaint store empty until residents add reports", () => {
    const storage = new MemoryStorage();
    const store = createComplaintStore(storage);
    const brief = store.getWeeklyBriefData();

    expect(store.getWeeklyBrief()).toEqual([]);
    expect(brief.problems).toEqual([]);
    expect(brief.statistics.totalNeighbourReports).toBe(0);
    expect(brief.statistics.reportsLast7Days).toBe(0);
    expect(brief.voiceSummary).toBe("No complaints are recorded in this neighbourhood yet.");
    expect(JSON.parse(storage.value ?? "{}").complaints).toEqual([]);
  });

  it("ranks five problems by neighbour report count and includes each requested detail", () => {
    const complaints = Array.from({ length: 6 }, (_, index) => complaint(`rank-${index + 1}`, {
      category: index === 0 ? "water" : "garbage",
      status: index === 0 ? "awaiting_verification" : index === 1 ? "verified_fixed" : "open",
      neighbourReportCount: index + 1,
      createdAt: `2026-06-${String(10 - index).padStart(2, "0")}T10:00:00.000Z`,
      location: { latitude: 12.97, longitude: 77.59, landmark: `Fictional landmark ${index + 1}` },
    }));
    const brief = buildWeeklyBrief(complaints, now);
    expect(brief.problems).toHaveLength(5);
    expect(brief.problems.map(({ complaintId }) => complaintId)).toEqual(["rank-6", "rank-5", "rank-4", "rank-3", "rank-2"]);
    expect(brief.problems[0]).toMatchObject({
      category: "garbage", landmark: "Fictional landmark 6", reportCount: 6,
      neighbourReportCount: 6, status: "open", daysOpen: 10,
    });
    expect(brief.statistics.totalNeighbourReports).toBe(21);
  });

  it("counts created and merged reports, verification outcomes, and votes within the rolling seven-day window", () => {
    const item = complaint("weekly-activity", {
      neighbourReportCount: 4,
      status: "awaiting_verification",
      history: [
        { id: "weekly-old", complaintId: "weekly-activity", type: "created", occurredAt: "2026-06-01T12:00:00.000Z", summary: "Old fictional report." },
        { id: "weekly-created", complaintId: "weekly-activity", type: "created", occurredAt: "2026-06-10T12:00:00.000Z", summary: "Recent fictional report." },
        { id: "weekly-merged", complaintId: "weekly-activity", type: "merged", occurredAt: "2026-06-11T12:00:00.000Z", summary: "Merged fictional report.", details: { reportCount: 2 } },
        { id: "weekly-future", complaintId: "weekly-activity", type: "created", occurredAt: "2026-06-16T12:00:00.000Z", summary: "Future fixture should not count." },
      ],
      verificationRounds: [
        {
          id: "weekly-pass", startedAt: "2026-06-10T12:00:00.000Z", completedAt: "2026-06-11T12:00:00.000Z", result: "passed",
          votes: [
            { voterId: "neighbour-1", value: "yes", castAt: "2026-06-10T12:00:00.000Z" },
            { voterId: "neighbour-2", value: "yes", castAt: "2026-06-11T12:00:00.000Z" },
            { voterId: "neighbour-3", value: "no", castAt: "2026-06-11T12:01:00.000Z" },
          ],
        },
        {
          id: "weekly-fail", startedAt: "2026-06-12T12:00:00.000Z", completedAt: "2026-06-13T12:00:00.000Z", result: "failed",
          votes: [{ voterId: "neighbour-4", value: "no", castAt: "2026-06-13T12:00:00.000Z" }],
        },
        { id: "weekly-pending", startedAt: "2026-06-14T12:00:00.000Z", result: "pending", votes: [] },
        { id: "weekly-old-round", startedAt: "2026-06-01T12:00:00.000Z", completedAt: "2026-06-02T12:00:00.000Z", result: "failed", votes: [] },
      ],
    });
    const brief = buildWeeklyBrief([item], now);
    expect(brief.statistics).toMatchObject({
      totalNeighbourReports: 4,
      reportsLast7Days: 3,
      complaintsReportedLast7Days: 1,
      openComplaints: 0,
      awaitingVerification: 1,
      verifiedFixed: 0,
      verificationRoundsStartedLast7Days: 3,
      verificationRoundsCompletedLast7Days: 2,
      verificationPassedLast7Days: 1,
      verificationFailedLast7Days: 1,
      votesCastLast7Days: 4,
    });
    expect(brief.voiceSummary).toBe("In the past 7 days, 3 neighbour reports were recorded. 2 verification rounds were completed: 1 passed and 1 failed. Current status: 0 open, 1 awaiting verification, and 0 verified fixed.");
  });

  it("honors the exact seven-day cutoff, skips invalid dates, and clamps future complaint age to zero", () => {
    const edge = complaint("edge", {
      createdAt: "not-a-date",
      history: [
        { id: "edge-at", complaintId: "edge", type: "created", occurredAt: "2026-06-08T12:00:00.000Z", summary: "Exactly at cutoff." },
        { id: "edge-now", complaintId: "edge", type: "merged", occurredAt: now.toISOString(), summary: "Exactly at period end." },
        { id: "edge-invalid", complaintId: "edge", type: "merged", occurredAt: "invalid", summary: "Invalid timestamp." },
      ],
      verificationRounds: [
        { id: "period-end-round", startedAt: now.toISOString(), completedAt: now.toISOString(), result: "failed", votes: [
          { voterId: "neighbour-1", value: "no", castAt: now.toISOString() },
        ] },
        { id: "future-round", startedAt: "2026-06-16T12:00:00.000Z", result: "pending", votes: [] },
      ],
    });
    const brief = buildWeeklyBrief([edge], now);
    expect(brief.statistics.reportsLast7Days).toBe(2);
    expect(brief.statistics.verificationRoundsStartedLast7Days).toBe(1);
    expect(brief.statistics.verificationRoundsCompletedLast7Days).toBe(1);
    expect(brief.statistics.verificationFailedLast7Days).toBe(1);
    expect(brief.statistics.votesCastLast7Days).toBe(1);
    expect(brief.problems[0].daysOpen).toBe(0);
  });

  it("stops days-open accumulation at the successful verification time for resolved complaints", () => {
    const fixed = complaint("fixed-age", {
      status: "verified_fixed",
      createdAt: "2026-06-01T12:00:00.000Z",
      verificationRounds: [
        { id: "fixed-failed", startedAt: "2026-06-02T12:00:00.000Z", completedAt: "2026-06-03T12:00:00.000Z", result: "failed", votes: [] },
        { id: "fixed-passed", startedAt: "2026-06-03T12:00:00.000Z", completedAt: "2026-06-04T10:00:00.000Z", result: "passed", votes: [] },
      ],
    });
    const stillOpen = complaint("still-open", { createdAt: fixed.createdAt });
    const awaiting = complaint("awaiting", { status: "awaiting_verification" });
    const brief = buildWeeklyBrief([fixed, stillOpen, awaiting], now);

    expect(brief.problems.find(({ complaintId }) => complaintId === "fixed-age")?.daysOpen).toBe(2);
    expect(brief.problems.find(({ complaintId }) => complaintId === "still-open")?.daysOpen).toBe(14);
    expect(brief.statistics).toMatchObject({ openComplaints: 1, awaitingVerification: 1, verifiedFixed: 1 });
  });

  it("keeps getWeeklyBrief backward compatible and excludes archived merged records", () => {
    const storage = new MemoryStorage();
    const currentTimestamp = new Date().toISOString();
    const canonical = complaint("canonical-weekly", {
      neighbourReportCount: 3,
      history: [{ id: "canonical-created", complaintId: "canonical-weekly", type: "created", occurredAt: currentTimestamp, summary: "Confirmed fictional report." }],
    });
    const archived = complaint("merged-weekly", { neighbourReportCount: 1 });
    const data: ComplaintStoreDataV1 = {
      version: 1,
      complaints: [canonical, archived],
      canonicalIdByMergedId: { "merged-weekly": "canonical-weekly" },
    };
    storage.value = JSON.stringify(data);

    const store = createComplaintStore(storage);
    const snapshot = store.getWeeklyBriefData();
    const problems = store.getWeeklyBrief();
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      complaintId: "canonical-weekly", category: "garbage", title: "Fictional canonical-weekly report",
      landmark: "Fictional canonical-weekly corner", reportCount: 3, neighbourReportCount: 3,
      status: "open", daysOpen: expect.any(Number),
    });
    expect(snapshot.problems).toEqual(problems);
    expect(snapshot.statistics).toMatchObject({ totalNeighbourReports: 3, reportsLast7Days: 1, openComplaints: 1 });
    expect(snapshot.voiceSummary).toContain("1 neighbour report was recorded");
    expect(storage.value).toBe(JSON.stringify(data));
  });

  it("persists merged report totals and weekly history through a store reload", () => {
    const storage = new MemoryStorage();
    const input: NewComplaintInput = {
      category: "garbage",
      title: "Fictional waste beside the bus stop",
      description: "A fictional storage integration test report.",
      language: "en",
      location: { latitude: 12.9716, longitude: 77.5946, landmark: "Fictional Cedar Bus Stop" },
      confirmed: true,
    };
    const firstStore = createComplaintStore(storage);
    const initial = firstStore.create(input);
    const merged = firstStore.create({ ...input, title: "Second fictional waste report" });

    const reloaded = createComplaintStore(storage);
    const brief = reloaded.getWeeklyBriefData();
    const mergedAlias = merged.mergedComplaintIds[0];
    expect(reloaded.getById(mergedAlias)?.id).toBe(initial.id);
    expect(brief.statistics.totalNeighbourReports).toBe(2);
    expect(brief.statistics.reportsLast7Days).toBe(2);
    expect(brief.statistics.complaintsReportedLast7Days).toBe(1);
    expect(brief.problems).toHaveLength(1);
    expect(brief.problems[0]).toMatchObject({ complaintId: initial.id, neighbourReportCount: 2, reportCount: 2 });
    expect(JSON.parse(storage.value ?? "{}").canonicalIdByMergedId[mergedAlias]).toBe(initial.id);
  });
});
