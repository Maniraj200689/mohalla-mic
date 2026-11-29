import type {
  Complaint,
  ComplaintCategory,
  ComplaintHistoryEntry,
  ComplaintLanguage,
  ComplaintLocation,
  ComplaintStatus,
  ComplaintStore,
  ComplaintStoreDataV1,
  NewComplaintInput,
  NeighbourId,
  VerificationRound,
  WeeklyBriefItem,
  VoteResult,
} from "@/types/complaint";
import {
  distanceBetweenLocationsMetres,
  findSimilarActiveComplaints,
  recordComplaintMerge,
} from "@/lib/complaintMerging";
import { persistComplaintData, replaceComplaintInStoreData } from "@/lib/complaintPersistence";
import { castNeighbourVote, claimComplaintFixed } from "@/lib/neighbourVerification";
import { buildWeeklyBrief, type WeeklyBriefData } from "@/lib/weeklyBrief";

const STORAGE_KEY = "mohalla-mic:complaints:v1";
const CATEGORIES = new Set<ComplaintCategory>(["garbage", "water", "streetlight"]);
const LANGUAGES = new Set<ComplaintLanguage>(["en", "hi", "kn"]);
const STATUSES = new Set<ComplaintStatus>(["open", "awaiting_verification", "verified_fixed"]);
const NEIGHBOURS = new Set<NeighbourId>([
  "neighbour-1",
  "neighbour-2",
  "neighbour-3",
  "neighbour-4",
  "neighbour-5",
]);

export type ComplaintStoreWithWeeklyBriefData = ComplaintStore & {
  /** Full weekly snapshot for brief UI and voice playback. */
  getWeeklyBriefData(): WeeklyBriefData;
};

export interface ComplaintStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class ComplaintStorageError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ComplaintStorageError";
  }
}

export class InvalidComplaintInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidComplaintInputError";
  }
}

export class UnsupportedStoreOperationError extends Error {
  constructor(operation: string) {
    super(`${operation} is not available in this phase.`);
    this.name = "UnsupportedStoreOperationError";
  }
}

function browserStorage(): ComplaintStorageAdapter {
  if (typeof window === "undefined") {
    throw new ComplaintStorageError("Complaint storage is available in the browser only.");
  }

  try {
    return window.localStorage;
  } catch (error) {
    throw new ComplaintStorageError("Browser storage is unavailable.", { cause: error });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isLocation(value: unknown): value is ComplaintLocation {
  return isRecord(value)
    && isFiniteNumber(value.latitude)
    && value.latitude >= -90
    && value.latitude <= 90
    && isFiniteNumber(value.longitude)
    && value.longitude >= -180
    && value.longitude <= 180
    && isString(value.landmark)
    && value.landmark.trim().length > 0
    && (value.locality === undefined || isString(value.locality));
}

function isVerificationRound(value: unknown): value is VerificationRound {
  if (!isRecord(value) || !isString(value.id) || !isString(value.startedAt)) return false;
  if (value.completedAt !== undefined && !isString(value.completedAt)) return false;
  if (!Array.isArray(value.votes) || !["pending", "passed", "failed"].includes(String(value.result))) return false;
  return value.votes.every((vote) => isRecord(vote)
    && NEIGHBOURS.has(vote.voterId as NeighbourId)
    && (vote.value === "yes" || vote.value === "no")
    && isString(vote.castAt));
}

function isHistoryEntry(value: unknown): value is ComplaintHistoryEntry {
  return isRecord(value)
    && isString(value.id)
    && isString(value.complaintId)
    && isString(value.type)
    && isString(value.occurredAt)
    && isString(value.summary);
}

function isComplaint(value: unknown): value is Complaint {
  if (!isRecord(value)) return false;
  return isString(value.id)
    && CATEGORIES.has(value.category as ComplaintCategory)
    && isString(value.title)
    && isString(value.description)
    && LANGUAGES.has(value.language as ComplaintLanguage)
    && isLocation(value.location)
    && STATUSES.has(value.status as ComplaintStatus)
    && isString(value.createdAt)
    && isString(value.updatedAt)
    && Number.isInteger(value.neighbourReportCount)
    && Number(value.neighbourReportCount) >= 1
    && Array.isArray(value.mergedComplaintIds)
    && value.mergedComplaintIds.every(isString)
    && Number.isInteger(value.reopenCount)
    && Number(value.reopenCount) >= 0
    && Array.isArray(value.verificationRounds)
    && value.verificationRounds.every(isVerificationRound)
    && Array.isArray(value.history)
    && value.history.every(isHistoryEntry);
}

function isStoreData(value: unknown): value is ComplaintStoreDataV1 {
  return isRecord(value)
    && value.version === 1
    && Array.isArray(value.complaints)
    && value.complaints.every(isComplaint)
    && isRecord(value.canonicalIdByMergedId)
    && Object.entries(value.canonicalIdByMergedId).every(([mergedId, canonicalId]) =>
      mergedId.length > 0 && isString(canonicalId));
}

function emptyStoreData(): ComplaintStoreDataV1 {
  return { version: 1, complaints: [], canonicalIdByMergedId: {} };
}

function isLegacySeedComplaint(complaint: Complaint): boolean {
  return /^demo-(?:0[1-9]|1[0-8])$/.test(complaint.id)
    && complaint.description.includes("Fictional demo report for testing only.")
    && complaint.location.locality?.includes("Fictional Demo Street, Bengaluru") === true
    && complaint.neighbourReportCount === 1
    && complaint.mergedComplaintIds.length === 0
    && complaint.history.every((entry) => entry.summary.startsWith("Fictional demo"));
}

function hasUnsanitizedText(value: string): boolean {
  const containsLongDigitSequence = /\p{N}{4,}/u.test(value);
  const containsHonorificName = /(?:^|[^\p{L}])(?:mr|mrs|ms|miss|dr|prof|shri|smt|श्री|श्रीमती|सुश्री|डॉ|ಶ್ರೀ|ಶ್ರೀಮತಿ|ಡಾ)\.?\s+[\p{Lu}][\p{L}'’-]+/iu.test(value);
  return containsLongDigitSequence || containsHonorificName;
}

function validateInput(input: NewComplaintInput): void {
  if (!isRecord(input) || input.confirmed !== true) {
    throw new InvalidComplaintInputError("A report must be explicitly confirmed before saving.");
  }
  const allowedKeys = new Set(["category", "title", "description", "language", "location", "confirmed"]);
  if (Object.keys(input).some((key) => !allowedKeys.has(key))) {
    throw new InvalidComplaintInputError("Only confirmed complaint fields can be saved.");
  }
  if (!CATEGORIES.has(input.category) || !LANGUAGES.has(input.language)) {
    throw new InvalidComplaintInputError("The report category or language is invalid.");
  }
  if (!isString(input.title) || input.title.trim().length === 0
    || !isString(input.description) || input.description.trim().length === 0) {
    throw new InvalidComplaintInputError("A report title and description are required.");
  }
  if (!isLocation(input.location)) {
    throw new InvalidComplaintInputError("A valid, resolved location is required.");
  }
  const textFields = [input.title, input.description, input.location.landmark, input.location.locality ?? ""];
  if (textFields.some(hasUnsanitizedText)) {
    throw new InvalidComplaintInputError("The report contains personal details that must be sanitized before saving.");
  }
}

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `complaint-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function createComplaintStore(adapter?: ComplaintStorageAdapter): ComplaintStoreWithWeeklyBriefData {
  const listeners = new Set<() => void>();
  let listeningToStorage = false;

  const getAdapter = () => adapter ?? browserStorage();

  const notify = () => {
    listeners.forEach((listener) => {
      try {
        listener();
      } catch {
        // Subscriber failures must not turn a successful storage write into a reported save failure.
      }
    });
  };

  const write = (data: ComplaintStoreDataV1) => {
    try {
      persistComplaintData(getAdapter(), STORAGE_KEY, data);
    } catch (error) {
      if (error instanceof ComplaintStorageError) throw error;
      throw new ComplaintStorageError("The complaint could not be saved to browser storage.", { cause: error });
    }
    notify();
  };

  const read = (): ComplaintStoreDataV1 => {
    let raw: string | null;
    try {
      raw = getAdapter().getItem(STORAGE_KEY);
    } catch (error) {
      if (error instanceof ComplaintStorageError) throw error;
      throw new ComplaintStorageError("Complaint storage could not be read.", { cause: error });
    }

    if (raw === null) {
      const empty = emptyStoreData();
      write(empty);
      return empty;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (error) {
      throw new ComplaintStorageError("Stored complaint data is invalid and was left untouched.", { cause: error });
    }
    if (!isStoreData(parsed)) {
      throw new ComplaintStorageError("Stored complaint data is invalid and was left untouched.");
    }

    const legacySeedIds = new Set(parsed.complaints.filter(isLegacySeedComplaint).map((complaint) => complaint.id));
    if (legacySeedIds.size === 0) return parsed;

    const migrated: ComplaintStoreDataV1 = {
      ...parsed,
      complaints: parsed.complaints.filter((complaint) => !legacySeedIds.has(complaint.id)),
      canonicalIdByMergedId: Object.fromEntries(Object.entries(parsed.canonicalIdByMergedId)
        .filter(([mergedId, canonicalId]) => !legacySeedIds.has(mergedId) && !legacySeedIds.has(canonicalId))),
    };
    write(migrated);
    return migrated;
  };

  const resolveId = (data: ComplaintStoreDataV1, id: string): string =>
    data.canonicalIdByMergedId[id] ?? id;

  const unsupported = (operation: string): never => {
    throw new UnsupportedStoreOperationError(operation);
  };

  const store: ComplaintStoreWithWeeklyBriefData = {
    list() {
      const data = read();
      const mergedIds = new Set(Object.keys(data.canonicalIdByMergedId));
      return data.complaints.filter((complaint) => !mergedIds.has(complaint.id));
    },

    getById(id) {
      const data = read();
      const canonicalId = resolveId(data, id);
      return data.complaints.find((complaint) => complaint.id === canonicalId);
    },

    create(input) {
      validateInput(input);
      const id = createId();
      const now = new Date().toISOString();
      const complaint: Complaint = {
        id,
        category: input.category,
        title: input.title.trim(),
        description: input.description.trim(),
        language: input.language,
        location: {
          latitude: input.location.latitude,
          longitude: input.location.longitude,
          landmark: input.location.landmark.trim(),
          ...(input.location.locality?.trim() ? { locality: input.location.locality.trim() } : {}),
        },
        status: "open",
        createdAt: now,
        updatedAt: now,
        neighbourReportCount: 1,
        mergedComplaintIds: [],
        reopenCount: 0,
        verificationRounds: [],
        history: [{
          id: `${id}-created`,
          complaintId: id,
          type: "created",
          occurredAt: now,
          summary: "Confirmed complaint created.",
        }],
      };
      const data = read();
      const mergedIds = new Set(Object.keys(data.canonicalIdByMergedId));
      const matches = findSimilarActiveComplaints(
        data.complaints.filter((candidate) => !mergedIds.has(candidate.id)),
        input,
      ).sort((left, right) =>
        distanceBetweenLocationsMetres(left.complaint.location, input.location)
        - distanceBetweenLocationsMetres(right.complaint.location, input.location));
      const match = matches[0];
      if (match) {
        const updated = recordComplaintMerge(data, match.complaint, complaint, match.reason, now);
        write(updated);
        return updated.complaints.find((candidate) => candidate.id === match.complaint.id)!;
      }
      write({ ...data, complaints: [...data.complaints, complaint] });
      return complaint;
    },

    findDuplicate(input) {
      const data = read();
      const mergedIds = new Set(Object.keys(data.canonicalIdByMergedId));
      const matches = findSimilarActiveComplaints(
        data.complaints.filter((candidate) => !mergedIds.has(candidate.id)),
        input,
      ).sort((left, right) =>
        distanceBetweenLocationsMetres(left.complaint.location, input.location)
        - distanceBetweenLocationsMetres(right.complaint.location, input.location));
      return matches[0]?.complaint;
    },

    claimFixed(complaintId) {
      const data = read();
      const canonicalId = resolveId(data, complaintId);
      const current = data.complaints.find((complaint) => complaint.id === canonicalId);
      if (!current) throw new Error(`Complaint ${complaintId} was not found.`);
      const updated = claimComplaintFixed(current);
      write(replaceComplaintInStoreData(data, updated));
      return updated;
    },

    castVote(complaintId, voterId, value): VoteResult {
      if (!NEIGHBOURS.has(voterId) || (value !== "yes" && value !== "no")) {
        throw new InvalidComplaintInputError("A valid simulated neighbour and Yes/No vote are required.");
      }
      const data = read();
      const canonicalId = resolveId(data, complaintId);
      const current = data.complaints.find((complaint) => complaint.id === canonicalId);
      if (!current) throw new Error(`Complaint ${complaintId} was not found.`);
      const result = castNeighbourVote(current, voterId, value);
      if (!result.added) return result;
      write(replaceComplaintInStoreData(data, result.complaint));
      return result;
    },

    getHistory(id) {
      const data = read();
      const canonicalId = resolveId(data, id);
      return data.complaints.find((complaint) => complaint.id === canonicalId)?.history ?? [];
    },

    getWeeklyBrief(): WeeklyBriefItem[] {
      return store.getWeeklyBriefData().problems;
    },

    getWeeklyBriefData() {
      const data = read();
      const mergedIds = new Set(Object.keys(data.canonicalIdByMergedId));
      const canonicalComplaints = data.complaints.filter((complaint) => !mergedIds.has(complaint.id));
      return buildWeeklyBrief(canonicalComplaints);
    },

    resetDemoData() {
      unsupported("Demo data reset");
    },

    subscribe(listener) {
      listeners.add(listener);
      if (!listeningToStorage && typeof window !== "undefined" && !adapter) {
        window.addEventListener("storage", handleStorageEvent);
        listeningToStorage = true;
      }
      return () => {
        listeners.delete(listener);
        if (listeningToStorage && listeners.size === 0 && typeof window !== "undefined") {
          window.removeEventListener("storage", handleStorageEvent);
          listeningToStorage = false;
        }
      };
    },
  };

  function handleStorageEvent(event: StorageEvent) {
    if (event.key === STORAGE_KEY || event.key === null) notify();
  }

  return store;
}

export const complaintStore = createComplaintStore();
