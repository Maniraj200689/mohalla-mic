import { describe, expect, it } from "vitest";
import { createComplaintStore } from "./storage";
import type { ComplaintStorageAdapter } from "./storage";
import { getComplaintMapCenter, isValidCoordinates } from "./map";

class MemoryStorage implements ComplaintStorageAdapter {
  value: string | null = null;
  getItem() { return this.value; }
  setItem(_key: string, value: string) { this.value = value; }
}

function distanceInMeters(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const latitudeMeters = (a.latitude - b.latitude) * 111_000;
  const longitudeMeters = (a.longitude - b.longitude) * 111_000 * Math.cos(a.latitude * Math.PI / 180);
  return Math.hypot(latitudeMeters, longitudeMeters);
}

describe("complaint map data contract", () => {
  it("seeds 18 fictional Demo Street complaints with four nearby same-category pairs", () => {
    const complaints = createComplaintStore(new MemoryStorage()).list();
    expect(complaints).toHaveLength(18);
    expect(complaints.every((complaint) =>
      complaint.location.locality?.includes("Fictional Demo Street, Bengaluru")
      && complaint.location.landmark.startsWith("Demo location:")
      && complaint.description.includes("Fictional demo report"),
    )).toBe(true);

    for (const [firstId, secondId] of [[1, 2], [3, 4], [5, 6], [7, 8]]) {
      const first = complaints[firstId - 1];
      const second = complaints[secondId - 1];
      expect(second.category).toBe(first.category);
      expect(second.location.landmark).toBe(first.location.landmark);
      expect(distanceInMeters(first.location, second.location)).toBeLessThan(200);
    }
  });

  it("keeps two fictional reopen histories visible in the complaint contract", () => {
    const complaints = createComplaintStore(new MemoryStorage()).list();
    const reopened = complaints.filter((complaint) => complaint.reopenCount === 1);
    expect(reopened.map((complaint) => complaint.id)).toEqual(["demo-17", "demo-18"]);
    expect(reopened.every((complaint) =>
      complaint.status === "open"
      && complaint.verificationRounds.some((round) => round.result === "failed")
      && complaint.history.some((entry) => entry.type === "verification_failed"),
    )).toBe(true);
  });

  it("uses the demo center for empty maps and validates picker coordinates", () => {
    expect(getComplaintMapCenter([])).toEqual({ latitude: 12.9716, longitude: 77.5946 });
    expect(isValidCoordinates({ latitude: 12.97, longitude: 77.59 })).toBe(true);
    expect(isValidCoordinates({ latitude: 91, longitude: 77.59 })).toBe(false);
    expect(isValidCoordinates({ latitude: 12, longitude: Number.NaN })).toBe(false);
  });
});
