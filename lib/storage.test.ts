import { describe, expect, it } from "vitest";
import type { ComplaintStorageAdapter } from "./storage";
import {
  ComplaintStorageError,
  InvalidComplaintInputError,
  UnsupportedStoreOperationError,
  createComplaintStore,
} from "./storage";
import type { NewComplaintInput } from "@/types/complaint";

class MemoryStorage implements ComplaintStorageAdapter {
  value: string | null = null;
  failRead = false;
  failWrite = false;

  getItem() {
    if (this.failRead) throw new Error("read blocked");
    return this.value;
  }

  setItem(_key: string, value: string) {
    if (this.failWrite) throw new Error("quota exceeded");
    this.value = value;
  }
}

const confirmedInput: NewComplaintInput = {
  category: "streetlight",
  title: "Lamp out near the park",
  description: "The streetlight near the park is not working.",
  language: "en",
  location: {
    latitude: 12.9716,
    longitude: 77.5946,
    landmark: "Demo location: Park entrance",
    locality: "Fictional demo area",
  },
  confirmed: true,
};

describe("complaint storage", () => {
  it("starts with an empty neighbourhood and reloads created reports", () => {
    const storage = new MemoryStorage();
    const firstStore = createComplaintStore(storage);
    expect(firstStore.list()).toEqual([]);

    const saved = firstStore.create(confirmedInput);
    const reloaded = createComplaintStore(storage);

    expect(reloaded.getById(saved.id)).toEqual(saved);
    expect(reloaded.list()).toEqual([saved]);
    expect(storage.value).not.toContain('"audio"');
    expect(storage.value).not.toContain('"rawTranscript"');
  });

  it("migrates known fictional seed rows while preserving confirmed reports", () => {
    const storage = new MemoryStorage();
    const realStore = createComplaintStore(storage);
    const saved = realStore.create(confirmedInput);
    const legacySeed = {
      ...saved,
      id: "demo-01",
      title: "Old seeded report",
      description: "Old seeded report. Fictional demo report for testing only.",
      location: {
        ...saved.location,
        landmark: "Demo location: Old bus stop",
        locality: "Fictional Demo Street, Bengaluru — not a real user location",
      },
      createdAt: "2025-01-01T08:00:00.000Z",
      updatedAt: "2025-01-01T08:00:00.000Z",
      history: [{
        id: "demo-01-created",
        complaintId: "demo-01",
        type: "created",
        occurredAt: "2025-01-01T08:00:00.000Z",
        summary: "Fictional demo complaint created.",
      }],
    };
    const legacyData = JSON.parse(storage.value ?? "null");
    legacyData.complaints.unshift(legacySeed);
    legacyData.canonicalIdByMergedId["demo-01"] = saved.id;
    storage.value = JSON.stringify(legacyData);

    const store = createComplaintStore(storage);

    expect(store.list()).toEqual([saved]);
    expect(store.getById(saved.id)).toEqual(saved);
    expect(JSON.parse(storage.value ?? "null").canonicalIdByMergedId).toEqual({});
  });

  it("leaves invalid stored data untouched rather than replacing possible user data", () => {
    const storage = new MemoryStorage();
    storage.value = "{not-json";

    expect(() => createComplaintStore(storage).list()).toThrow(ComplaintStorageError);
    expect(storage.value).toBe("{not-json");
  });

  it("requires explicit confirmation, valid fields, sanitized text, and resolved coordinates", () => {
    const store = createComplaintStore(new MemoryStorage());

    expect(() => store.create({ ...confirmedInput, confirmed: false } as unknown as NewComplaintInput))
      .toThrow(InvalidComplaintInputError);
    expect(() => store.create({ ...confirmedInput, category: "other" } as unknown as NewComplaintInput))
      .toThrow(InvalidComplaintInputError);
    expect(() => store.create({ ...confirmedInput, description: "Call me at 12345678." }))
      .toThrow(InvalidComplaintInputError);
    expect(() => store.create({ ...confirmedInput, description: "Dr Example reported a leak." }))
      .toThrow(InvalidComplaintInputError);
    expect(() => store.create({
      ...confirmedInput,
      rawTranscript: "Unredacted words",
      audio: "fictional-audio-payload",
    } as NewComplaintInput))
      .toThrow(InvalidComplaintInputError);
    expect(() => store.create({ ...confirmedInput, location: { ...confirmedInput.location, latitude: 91 } }))
      .toThrow(InvalidComplaintInputError);
  });

  it("does not claim success or notify listeners when storage fails", () => {
    const storage = new MemoryStorage();
    const store = createComplaintStore(storage);
    store.list();
    let notifications = 0;
    store.subscribe(() => notifications += 1);
    storage.failWrite = true;

    expect(() => store.create(confirmedInput)).toThrow(ComplaintStorageError);
    expect(notifications).toBe(0);
  });

  it("does not report a failed save when a subscriber throws after persistence", () => {
    const storage = new MemoryStorage();
    const store = createComplaintStore(storage);
    store.subscribe(() => { throw new Error("subscriber failed"); });

    expect(() => store.create(confirmedInput)).not.toThrow();
    expect(JSON.parse(storage.value ?? "null").complaints).toHaveLength(1);
  });

  it("does not let the disabled demo reset remove user reports", () => {
    const store = createComplaintStore(new MemoryStorage());
    const saved = store.create(confirmedInput);

    expect(() => store.resetDemoData()).toThrow(UnsupportedStoreOperationError);
    expect(store.list()).toEqual([saved]);
  });

  it("reports storage read failures instead of silently starting a new collection", () => {
    const storage = new MemoryStorage();
    storage.failRead = true;

    expect(() => createComplaintStore(storage).list()).toThrow(ComplaintStorageError);
  });

  it("automatically merges matching confirmed reports and resolves the new ID after reload", () => {
    const storage = new MemoryStorage();
    const store = createComplaintStore(storage);
    const unrelated = store.create({ ...confirmedInput, category: "water", title: "Leak at the library" });
    const canonical = store.create(confirmedInput);
    const possibleDuplicate = {
      ...confirmedInput,
      title: "Another report about the park light",
      description: "A separate fictional resident report.",
      location: {
        ...confirmedInput.location,
        latitude: confirmedInput.location.latitude + 0.0004,
        landmark: "THE park-entrance",
      },
    };

    expect(store.findDuplicate(possibleDuplicate)?.id).toBe(canonical.id);
    const returnedCanonical = store.create(possibleDuplicate);
    const mergedId = returnedCanonical.mergedComplaintIds[0];
    const merged = store.getById(mergedId);

    expect(returnedCanonical.id).toBe(canonical.id);
    expect(merged).toEqual(returnedCanonical);
    expect(merged?.neighbourReportCount).toBe(2);
    expect(merged?.history.at(-1)).toMatchObject({
      type: "merged",
      summary: expect.stringContaining("Same streetlight category"),
      details: { incomingComplaintId: mergedId, reason: expect.stringContaining("200 metre limit") },
      incomingReport: { title: "Another report about the park light" },
    });
    expect(store.list().map(({ id }) => id)).toEqual([unrelated.id, canonical.id]);
    expect(createComplaintStore(storage).getById(mergedId)?.id).toBe(canonical.id);
  });

  it("does not merge closed complaints, other categories, distant reports, or unrelated landmarks", () => {
    const storage = new MemoryStorage();
    const store = createComplaintStore(storage);
    const original = store.create(confirmedInput);

    expect(store.findDuplicate({ ...confirmedInput, category: "water" })).toBeUndefined();
    expect(store.findDuplicate({
      ...confirmedInput,
      location: { ...confirmedInput.location, latitude: confirmedInput.location.latitude + 0.003 },
    })).toBeUndefined();
    expect(store.findDuplicate({
      ...confirmedInput,
      location: { ...confirmedInput.location, landmark: "Unrelated fictional crossing" },
    })).toBeUndefined();
    store.claimFixed(original.id);
    for (const [voterId, value] of [["neighbour-1", "yes"], ["neighbour-2", "yes"], ["neighbour-3", "yes"]] as const) {
      store.castVote(original.id, voterId, value);
    }
    expect(store.findDuplicate(confirmedInput)).toBeUndefined();
  });

  it("persists fix claims and distinct votes, ignores repeated voters, and closes on a strict Yes majority", () => {
    const storage = new MemoryStorage();
    const complaint = createComplaintStore(storage).create(confirmedInput);
    const claimed = createComplaintStore(storage).claimFixed(complaint.id);
    expect(claimed.status).toBe("awaiting_verification");

    let store = createComplaintStore(storage);
    expect(store.castVote(complaint.id, "neighbour-1", "yes").added).toBe(true);
    expect(store.castVote(complaint.id, "neighbour-1", "no").added).toBe(false);
    expect(store.getById(complaint.id)?.verificationRounds[0].votes).toHaveLength(1);
    store.castVote(complaint.id, "neighbour-2", "no");
    const passed = store.castVote(complaint.id, "neighbour-3", "yes");

    expect(passed.round.result).toBe("passed");
    expect(passed.complaint.status).toBe("verified_fixed");
    store = createComplaintStore(storage);
    expect(store.getById(complaint.id)).toEqual(passed.complaint);
    expect(store.getHistory(complaint.id).map((entry) => entry.type)).toContain("verification_passed");
    expect(() => store.castVote(complaint.id, "neighbour-4", "yes")).toThrow(/active verification round/);
  });

  it("reopens on a failed round, increments reopenCount once, and preserves rounds across retry", () => {
    const storage = new MemoryStorage();
    let store = createComplaintStore(storage);
    const complaint = store.create(confirmedInput);
    store.claimFixed(complaint.id);
    store.castVote(complaint.id, "neighbour-1", "no");
    store.castVote(complaint.id, "neighbour-2", "yes");
    const failed = store.castVote(complaint.id, "neighbour-3", "no").complaint;

    expect(failed.status).toBe("open");
    expect(failed.reopenCount).toBe(1);
    store = createComplaintStore(storage);
    expect(store.getById(complaint.id)?.verificationRounds[0].result).toBe("failed");
    store.claimFixed(complaint.id);
    store.castVote(complaint.id, "neighbour-1", "yes");
    store.castVote(complaint.id, "neighbour-2", "yes");
    const passed = store.castVote(complaint.id, "neighbour-3", "no").complaint;

    expect(passed.status).toBe("verified_fixed");
    expect(passed.reopenCount).toBe(1);
    expect(passed.verificationRounds.map(({ result }) => result)).toEqual(["failed", "passed"]);
    expect(passed.history.filter(({ type }) => type === "verification_failed")).toHaveLength(1);
  });

  it("accepts actions through a merged ID and retains the canonical complaint history", () => {
    const storage = new MemoryStorage();
    const store = createComplaintStore(storage);
    const original = store.create(confirmedInput);
    const merged = store.create({ ...confirmedInput, title: "Second park light report" });
    const alias = merged.mergedComplaintIds[0];

    expect(store.getHistory(alias).some(({ type }) => type === "merged")).toBe(true);
    expect(store.claimFixed(alias).id).toBe(original.id);
    expect(store.castVote(alias, "neighbour-1", "yes").complaint.id).toBe(original.id);
  });

  it("does not persist or notify after a duplicate vote", () => {
    const storage = new MemoryStorage();
    const store = createComplaintStore(storage);
    const complaint = store.create(confirmedInput);
    store.claimFixed(complaint.id);
    store.castVote(complaint.id, "neighbour-1", "yes");
    let notifications = 0;
    store.subscribe(() => notifications += 1);
    const before = storage.value;

    expect(store.castVote(complaint.id, "neighbour-1", "no").added).toBe(false);
    expect(storage.value).toBe(before);
    expect(notifications).toBe(0);
  });
});
