import { describe, expect, it } from "vitest";
import { createComplaintStore } from "./storage";
import type { ComplaintStorageAdapter } from "./storage";
import { getComplaintMapCenter, isValidCoordinates } from "./map";
import { FICTIONAL_DEMO_COMPLAINTS } from "./demoComplaints";

class MemoryStorage implements ComplaintStorageAdapter {
  value: string | null = null;
  getItem() { return this.value; }
  setItem(_key: string, value: string) { this.value = value; }
}

describe("complaint map data contract", () => {
  it("starts with no map complaints and validates picker coordinates", () => {
    const complaints = createComplaintStore(new MemoryStorage()).list();
    expect(complaints).toEqual([]);
    expect(getComplaintMapCenter(complaints)).toEqual({ latitude: 12.9716, longitude: 77.5946 });
    expect(isValidCoordinates({ latitude: 12.97, longitude: 77.59 })).toBe(true);
    expect(isValidCoordinates({ latitude: 91, longitude: 77.59 })).toBe(false);
    expect(isValidCoordinates({ latitude: 12, longitude: Number.NaN })).toBe(false);
  });

  it("keeps the original 18 fictional reports isolated from a new user's store", () => {
    const storage = new MemoryStorage();
    const complaints = createComplaintStore(storage).list();

    expect(FICTIONAL_DEMO_COMPLAINTS).toHaveLength(18);
    expect(FICTIONAL_DEMO_COMPLAINTS.every((complaint) => complaint.id.startsWith("demo-")
      && complaint.location.locality?.startsWith("Fictional Demo Street"))).toBe(true);
    expect(FICTIONAL_DEMO_COMPLAINTS.filter((complaint) => complaint.reopenCount > 0).map(({ id }) => id))
      .toEqual(["demo-17", "demo-18"]);
    expect(complaints).toEqual([]);
    expect(JSON.parse(storage.value ?? "{}").complaints).toEqual([]);
  });
});
