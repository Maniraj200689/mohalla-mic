import type { Coordinates } from "@/types/complaint";
import { isValidCoordinates } from "./map";

const PHOTON_API = "https://photon.komoot.io";

export type LocationFailureCode = "permission-denied" | "unavailable" | "timeout" | "network" | "not-found" | "invalid-response";

export class LocationServiceError extends Error {
  constructor(readonly code: LocationFailureCode, message: string) {
    super(message);
    this.name = "LocationServiceError";
  }
}

export type LocationFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type PhotonFeature = {
  type?: unknown;
  geometry?: { type?: unknown; coordinates?: unknown };
  properties?: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function featureList(value: unknown): PhotonFeature[] {
  if (!isRecord(value) || !Array.isArray(value.features)) {
    throw new LocationServiceError("invalid-response", "The location service returned an unreadable response.");
  }
  return value.features.filter((feature): feature is PhotonFeature => isRecord(feature));
}

function featureAddress(feature: PhotonFeature): string {
  const properties = feature.properties;
  if (!properties) return "";
  const street = [properties.housenumber, properties.street].filter((part): part is string => typeof part === "string" && part.trim().length > 0).join(" ");
  const fields = [properties.name, street, properties.district, properties.city, properties.state, properties.country]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .map((part) => part.trim());
  return [...new Set(fields)].join(", ");
}

async function requestJson(url: URL, fetcher: LocationFetch, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(url, { headers: { Accept: "application/geo+json, application/json" }, signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new LocationServiceError("network", "Location lookup failed. Check your connection and try again.");
  }
  if (!response.ok) throw new LocationServiceError("network", "Location lookup is temporarily unavailable.");
  try {
    return await response.json();
  } catch {
    throw new LocationServiceError("invalid-response", "The location service returned an unreadable response.");
  }
}

export async function reverseGeocode(
  coordinates: Coordinates,
  options: { fetcher?: LocationFetch; signal?: AbortSignal } = {},
): Promise<string | null> {
  if (!isValidCoordinates(coordinates)) throw new LocationServiceError("invalid-response", "The selected coordinates are invalid.");
  const url = new URL(`${PHOTON_API}/reverse`);
  url.searchParams.set("lat", String(coordinates.latitude));
  url.searchParams.set("lon", String(coordinates.longitude));
  const features = featureList(await requestJson(url, options.fetcher ?? fetch, options.signal));
  const address = features.map(featureAddress).find(Boolean);
  return address || null;
}

export interface LocationSearchResult {
  coordinates: Coordinates;
  address: string;
}

export async function searchLocations(
  query: string,
  options: { fetcher?: LocationFetch; signal?: AbortSignal; limit?: number } = {},
): Promise<LocationSearchResult[]> {
  const normalizedQuery = query.trim();
  if (!normalizedQuery) return [];
  const url = new URL(`${PHOTON_API}/api`);
  url.searchParams.set("q", normalizedQuery);
  url.searchParams.set("limit", String(options.limit ?? 5));
  const features = featureList(await requestJson(url, options.fetcher ?? fetch, options.signal));
  return features.flatMap((feature) => {
    const coordinatePair = feature.geometry?.coordinates;
    if (!Array.isArray(coordinatePair) || coordinatePair.length < 2
      || typeof coordinatePair[0] !== "number" || typeof coordinatePair[1] !== "number") return [];
    const coordinates = { longitude: coordinatePair[0], latitude: coordinatePair[1] };
    const address = featureAddress(feature);
    return isValidCoordinates(coordinates) && address ? [{ coordinates, address }] : [];
  });
}

export function getCurrentBrowserLocation(geolocation: Geolocation | undefined = typeof navigator === "undefined" ? undefined : navigator.geolocation): Promise<Coordinates> {
  if (!geolocation) return Promise.reject(new LocationServiceError("unavailable", "Location is not available in this browser."));
  return new Promise((resolve, reject) => {
    geolocation.getCurrentPosition(
      ({ coords }) => {
        const location = { latitude: coords.latitude, longitude: coords.longitude };
        if (isValidCoordinates(location)) resolve(location);
        else reject(new LocationServiceError("unavailable", "The browser returned an invalid location."));
      },
      (error) => {
        if (error.code === 1) reject(new LocationServiceError("permission-denied", "Location permission was denied. Choose a point on the map or enter a landmark."));
        else if (error.code === 3) reject(new LocationServiceError("timeout", "Getting your location took too long. Try again or choose a point on the map."));
        else reject(new LocationServiceError("unavailable", "Your current location is unavailable. Choose a point on the map or enter a landmark."));
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
    );
  });
}

/** Monotonic guard: only the most recent user selection may apply an async result. */
export function createLatestRequestGuard() {
  let generation = 0;
  return {
    next(): number { generation += 1; return generation; },
    isCurrent(ticket: number): boolean { return ticket === generation; },
    invalidate(): void { generation += 1; },
  };
}
