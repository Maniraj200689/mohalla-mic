import type { Complaint, ComplaintCategory, ComplaintHistoryEntry, NeighbourVote } from "@/types/complaint";

/**
 * Fictional, read-only sample reports for an explicitly enabled hackathon demo.
 * This module is intentionally separate from complaintStore and is never loaded
 * into localStorage or the normal neighbourhood view.
 */
const DEMO_ROWS: Array<[ComplaintCategory, string, string, number, number]> = [
  ["garbage", "Overflowing bins beside the stop", "Street Bus Stop", 12.9716, 77.5946],
  ["garbage", "Litter beside the bins", "Street Bus Stop", 12.97169, 77.59468],
  ["water", "Pipe leaking at the corner", "Banyan Corner", 12.97205, 77.595],
  ["water", "Water pooling from a leak", "Banyan Corner", 12.97214, 77.59508],
  ["streetlight", "Lamp is out near the bakery", "Rose Bakery Junction", 12.9725, 77.59425],
  ["streetlight", "Dark stretch by the lamp", "Rose Bakery Junction", 12.97259, 77.59433],
  ["garbage", "Missed collection at the curb", "Community Hall Gate", 12.9709, 77.5951],
  ["garbage", "Waste left after collection", "Community Hall Gate", 12.97099, 77.59518],
  ["water", "Drain overflows after rain", "Mango Tree Lane", 12.9731, 77.5939],
  ["streetlight", "Light flickers near the crossing", "Blue Gate Crossing", 12.9734, 77.5954],
  ["garbage", "Public bin lid is broken", "Flower Stall Corner", 12.9707, 77.5938],
  ["water", "Tap leaks beside the walkway", "Demo Park Entrance", 12.9712, 77.596],
  ["streetlight", "Lane entrance is unlit", "Paper Shop Bend", 12.974, 77.5947],
  ["garbage", "Packaging scattered by the wall", "Painted Wall Turn", 12.9702, 77.5943],
  ["water", "Standing water near the steps", "Community Garden Steps", 12.9729, 77.5961],
  ["streetlight", "Dark patch near the speed bump", "Yellow House Bend", 12.9699, 77.5957],
  ["garbage", "Collection point remains untidy", "Demo Street East End", 12.9737, 77.5929],
  ["water", "Recurring leak beside the footpath", "Demo Street West End", 12.9698, 77.5935],
];

function makeDemoComplaint(index: number, row: (typeof DEMO_ROWS)[number]): Complaint {
  const [category, title, landmark, latitude, longitude] = row;
  const id = `demo-${String(index + 1).padStart(2, "0")}`;
  const createdAt = `2025-01-${String(index + 1).padStart(2, "0")}T08:00:00.000Z`;
  const reopened = index >= 16;
  const fixStartedAt = `2025-02-${String(index + 1).padStart(2, "0")}T08:00:00.000Z`;
  const completedAt = `2025-02-${String(index + 1).padStart(2, "0")}T09:00:00.000Z`;
  const votes: NeighbourVote[] = reopened
    ? [
        { voterId: "neighbour-1", value: "yes", castAt: fixStartedAt },
        { voterId: "neighbour-2", value: "no", castAt: fixStartedAt },
        { voterId: "neighbour-3", value: "no", castAt: completedAt },
      ]
    : [];
  const history: ComplaintHistoryEntry[] = [
    { id: `${id}-created`, complaintId: id, type: "created", occurredAt: createdAt, summary: "Fictional demo complaint created." },
  ];
  if (reopened) {
    history.push({
      id: `${id}-verification-failed`, complaintId: id, type: "verification_failed",
      occurredAt: completedAt,
      summary: "Fictional demo verification failed; complaint reopened.",
    });
  }

  return {
    id,
    category,
    title,
    description: `${title}. Fictional sample report for demonstrations only.`,
    language: "en",
    location: {
      latitude,
      longitude,
      landmark: `Demo location: ${landmark}`,
      locality: "Fictional Demo Street, Bengaluru — not a real user location",
    },
    status: "open",
    createdAt,
    updatedAt: reopened ? completedAt : createdAt,
    neighbourReportCount: 1,
    mergedComplaintIds: [],
    reopenCount: reopened ? 1 : 0,
    verificationRounds: reopened
      ? [{
          id: `${id}-round-1`,
          startedAt: fixStartedAt,
          completedAt,
          votes,
          result: "failed",
        }]
      : [],
    history,
  };
}

export const FICTIONAL_DEMO_COMPLAINTS: readonly Complaint[] = DEMO_ROWS.map((row, index) => makeDemoComplaint(index, row));
