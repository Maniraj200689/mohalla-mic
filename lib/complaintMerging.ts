import type {
  Complaint,
  ComplaintHistoryEntry,
  ComplaintLocation,
  ComplaintStoreDataV1,
  NewComplaintInput,
  SanitizedIncomingReport,
} from "@/types/complaint";
export { persistComplaintData } from "./complaintPersistence";

export const COMPLAINT_MERGE_RADIUS_METRES = 200;

export interface SimilarityMatch {
  complaint: Complaint;
  reason: string;
}

function normalizedLandmarkTokens(landmark: string): Set<string> {
  const normalized = landmark
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  const ignored = new Set(["a", "an", "and", "at", "by", "de", "near", "of", "the", "to"]);
  return new Set(normalized.split(/\s+/).filter((token) => token.length > 1 && !ignored.has(token)));
}

export function normalizedLandmarksOverlap(left: string, right: string): boolean {
  const leftTokens = normalizedLandmarkTokens(left);
  const rightTokens = normalizedLandmarkTokens(right);
  return [...leftTokens].some((token) => rightTokens.has(token));
}

export function distanceBetweenLocationsMetres(left: ComplaintLocation, right: ComplaintLocation): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const latitudeDelta = radians(right.latitude - left.latitude);
  const longitudeDelta = radians(right.longitude - left.longitude);
  const rawA = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(left.latitude)) * Math.cos(radians(right.latitude))
    * Math.sin(longitudeDelta / 2) ** 2;
  const a = Math.min(1, Math.max(0, rawA));
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function active(complaint: Complaint): boolean {
  return complaint.status === "open" || complaint.status === "awaiting_verification";
}

export function findSimilarActiveComplaints(
  complaints: Complaint[],
  report: Pick<NewComplaintInput, "category" | "location">,
): SimilarityMatch[] {
  return complaints.flatMap((complaint) => {
    if (!active(complaint) || complaint.category !== report.category) return [];
    const distance = distanceBetweenLocationsMetres(complaint.location, report.location);
    if (distance > COMPLAINT_MERGE_RADIUS_METRES || !normalizedLandmarksOverlap(complaint.location.landmark, report.location.landmark)) {
      return [];
    }
    return [{
      complaint,
      reason: `Same ${report.category} category, within ${Math.round(distance)} metres (200 metre limit), and normalized landmarks overlap.`,
    }];
  });
}

function incomingReport(report: Complaint): SanitizedIncomingReport {
  return {
    category: report.category,
    title: report.title,
    description: report.description,
    language: report.language,
    location: { ...report.location },
    reportedAt: report.createdAt,
  };
}

export function mergeComplaintReport(
  canonical: Complaint,
  incoming: Complaint,
  reason: string,
  occurredAt = new Date().toISOString(),
): Complaint {
  if (!active(canonical) || !active(incoming)) throw new Error("Only active complaints can be merged.");
  if (canonical.id === incoming.id) throw new Error("A complaint cannot be merged into itself.");
  if (canonical.category !== incoming.category) throw new Error("Complaints must have the same category to merge.");
  const distance = distanceBetweenLocationsMetres(canonical.location, incoming.location);
  if (distance > COMPLAINT_MERGE_RADIUS_METRES) throw new Error("Complaints must be within 200 metres to merge.");
  if (!normalizedLandmarksOverlap(canonical.location.landmark, incoming.location.landmark)) {
    throw new Error("Complaint landmarks must overlap after normalization to merge.");
  }
  const entry: ComplaintHistoryEntry = {
    id: `${incoming.id}-merged-into-${canonical.id}`,
    complaintId: canonical.id,
    type: "merged",
    occurredAt,
    summary: `Report merged into ${canonical.id}: ${reason}`,
    details: { incomingComplaintId: incoming.id, reason, reportCount: incoming.neighbourReportCount },
    incomingReport: incomingReport(incoming),
  };
  return {
    ...canonical,
    updatedAt: occurredAt,
    neighbourReportCount: canonical.neighbourReportCount + incoming.neighbourReportCount,
    mergedComplaintIds: [...new Set([...canonical.mergedComplaintIds, incoming.id, ...incoming.mergedComplaintIds])],
    history: [...canonical.history, entry],
  };
}

export function recordComplaintMerge(
  data: ComplaintStoreDataV1,
  canonical: Complaint,
  incoming: Complaint,
  reason: string,
  occurredAt = new Date().toISOString(),
): ComplaintStoreDataV1 {
  const updated = mergeComplaintReport(canonical, incoming, reason, occurredAt);
  const complaints = data.complaints.map((complaint) => complaint.id === canonical.id
    ? updated
    : complaint);
  const mergedIds = [incoming.id, ...incoming.mergedComplaintIds];
  return {
    ...data,
    complaints,
    canonicalIdByMergedId: {
      ...data.canonicalIdByMergedId,
      ...Object.fromEntries(mergedIds.map((id) => [id, canonical.id])),
    },
  };
}

