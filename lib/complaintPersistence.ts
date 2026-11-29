import type { Complaint, ComplaintStoreDataV1 } from "@/types/complaint";

export interface ComplaintDataStorage {
  setItem(key: string, value: string): void;
}

/** Applies an updated complaint to the versioned collection without mutating its input. */
export function replaceComplaintInStoreData(
  data: ComplaintStoreDataV1,
  updated: Complaint,
): ComplaintStoreDataV1 {
  let found = false;
  const complaints = data.complaints.map((complaint) => {
    if (complaint.id !== updated.id) return complaint;
    found = true;
    return updated;
  });
  if (!found) throw new Error(`Complaint ${updated.id} is not present in stored data.`);
  return { ...data, complaints };
}

/** Writes the complete versioned collection through the adapter used by complaintStore. */
export function persistComplaintData(storage: ComplaintDataStorage, key: string, data: ComplaintStoreDataV1): void {
  storage.setItem(key, JSON.stringify(data));
}
