import type { Complaint, ComplaintCategory, ComplaintStatus, Coordinates } from "../types/complaint";

export const DEMO_STREET_CENTER: Coordinates = { latitude: 12.9716, longitude: 77.5946 };

export const FICTIONAL_LOCATION_CHOICES: ReadonlyArray<{ label: string; address: string; coordinates: Coordinates }> = [
  { label: "Demo Street bus stop", address: "Fictional Demo Street Bus Stop", coordinates: DEMO_STREET_CENTER },
  { label: "Banyan corner", address: "Fictional Banyan Corner", coordinates: { latitude: 12.97205, longitude: 77.595 } },
  { label: "Rose bakery junction", address: "Fictional Rose Bakery Junction", coordinates: { latitude: 12.9725, longitude: 77.59425 } },
];

export const CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  garbage: "Garbage",
  water: "Water",
  streetlight: "Streetlight",
};

export const STATUS_LABELS: Record<ComplaintStatus, string> = {
  open: "Open",
  awaiting_verification: "Awaiting verification",
  verified_fixed: "Verified fixed",
};

export const CATEGORY_COLORS: Record<ComplaintCategory, string> = {
  garbage: "#dc6b3d",
  water: "#3689bf",
  streetlight: "#b37a20",
};

export function isValidCoordinates(value: Coordinates): boolean {
  return Number.isFinite(value.latitude)
    && value.latitude >= -90 && value.latitude <= 90
    && Number.isFinite(value.longitude)
    && value.longitude >= -180 && value.longitude <= 180;
}

export function getComplaintMapCenter(complaints: Complaint[]): Coordinates {
  if (complaints.length === 0) return DEMO_STREET_CENTER;
  return {
    latitude: complaints.reduce((sum, complaint) => sum + complaint.location.latitude, 0) / complaints.length,
    longitude: complaints.reduce((sum, complaint) => sum + complaint.location.longitude, 0) / complaints.length,
  };
}

