import { describe, expect, it, vi } from "vitest";
import {
  createLatestRequestGuard,
  getCurrentBrowserLocation,
  LocationServiceError,
  reverseGeocode,
  searchLocations,
} from "./location";

function response(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response;
}

describe("location utilities", () => {
  it("reverse geocodes coordinates into a readable deduplicated address", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      expect(input).toBeInstanceOf(URL);
      return response({ features: [{ properties: {
      name: "Central Park", housenumber: "12", street: "Main Road", district: "Central Park", city: "Bengaluru", country: "India",
      } }] });
    });
    await expect(reverseGeocode({ latitude: 12.9, longitude: 77.5 }, { fetcher }))
      .resolves.toBe("Central Park, 12 Main Road, Bengaluru, India");
    expect(String(fetcher.mock.calls[0][0])).toContain("/reverse?");
  });

  it("searches only when called and returns valid arbitrary coordinates", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      expect(input).toBeInstanceOf(URL);
      return response({ features: [
      { geometry: { coordinates: [77.59, 12.97] }, properties: { name: "Oak Square", city: "Bengaluru" } },
      { geometry: { coordinates: [900, 12] }, properties: { name: "Invalid point" } },
      ] });
    });
    await expect(searchLocations("Oak Square Bengaluru", { fetcher })).resolves.toEqual([{
      coordinates: { longitude: 77.59, latitude: 12.97 }, address: "Oak Square, Bengaluru",
    }]);
    expect(String(fetcher.mock.calls[0][0])).toContain("/api?q=Oak+Square+Bengaluru");
    expect(await searchLocations("   ", { fetcher })).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("returns no address for unmapped coordinates and exposes network errors", async () => {
    await expect(reverseGeocode({ latitude: 0, longitude: 0 }, { fetcher: async () => response({ features: [] }) }))
      .resolves.toBeNull();
    await expect(reverseGeocode({ latitude: 0, longitude: 0 }, { fetcher: async () => response({}, false) }))
      .rejects.toMatchObject({ code: "network" });
  });

  it("reports browser geolocation permission denial and unsupported browsers clearly", async () => {
    const denied: Geolocation = {
      getCurrentPosition: (_success, error) => error?.({ code: 1, message: "denied" } as GeolocationPositionError),
      watchPosition: () => 0,
      clearWatch: () => undefined,
    };
    await expect(getCurrentBrowserLocation(denied)).rejects.toMatchObject({ code: "permission-denied" });
    await expect(getCurrentBrowserLocation(undefined)).rejects.toMatchObject({ code: "unavailable" });
  });

  it("allows only the newest selection request to update the address", () => {
    const guard = createLatestRequestGuard();
    const oldSelection = guard.next();
    const newSelection = guard.next();
    expect(guard.isCurrent(oldSelection)).toBe(false);
    expect(guard.isCurrent(newSelection)).toBe(true);
    guard.invalidate();
    expect(guard.isCurrent(newSelection)).toBe(false);
  });

  it("rejects invalid coordinate requests", async () => {
    try {
      await reverseGeocode({ latitude: 91, longitude: 0 }, { fetcher: async () => response({ features: [] }) });
      throw new Error("Expected invalid coordinate rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(LocationServiceError);
      expect(error).toMatchObject({ code: "invalid-response" });
    }
  });
});
