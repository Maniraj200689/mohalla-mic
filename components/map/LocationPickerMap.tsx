"use client";

import dynamic from "next/dynamic";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Coordinates } from "@/types/complaint";
import {
  createLatestRequestGuard,
  getCurrentBrowserLocation,
  LocationServiceError,
  reverseGeocode,
  searchLocations,
  type LocationSearchResult,
} from "@/lib/location";
import { DEMO_STREET_CENTER, FICTIONAL_LOCATION_CHOICES, isValidCoordinates } from "@/lib/map";
import styles from "./map.module.css";

const MapCanvas = dynamic(() => import("./MapCanvas"), {
  ssr: false,
  loading: () => <div className={styles.loading} role="status">Loading mapâ€¦</div>,
});

export type LocationAddressStatus = "loading" | "resolved" | "unavailable" | "manual" | "demo";

export interface LocationSelection extends Coordinates {
  /** Readable address or manually entered landmark; empty while lookup is pending. */
  address: string;
  addressStatus: LocationAddressStatus;
}

export type LocationPickerMapProps = {
  value?: Coordinates;
  onChange: (coordinates: Coordinates) => void;
  /** Fires on selection and again when reverse geocoding finishes. */
  onLocationChange?: (location: LocationSelection) => void;
  className?: string;
};

const addressError = (error: unknown) => error instanceof LocationServiceError
  ? error.message
  : "Address lookup failed. Enter a nearby landmark manually.";

export function LocationPickerMap({ value, onChange, onLocationChange, className }: LocationPickerMapProps) {
  const [localSelection, setLocalSelection] = useState<Coordinates>(value && isValidCoordinates(value) ? value : DEMO_STREET_CENTER);
  const [address, setAddress] = useState("");
  const [addressStatus, setAddressStatus] = useState<LocationAddressStatus>("unavailable");
  const [addressMessage, setAddressMessage] = useState("");
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<LocationSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState("");
  const sequence = useRef(createLatestRequestGuard());
  const interactionSequence = useRef(createLatestRequestGuard());
  const searchSequence = useRef(createLatestRequestGuard());
  const lookupController = useRef<AbortController | null>(null);
  const searchController = useRef<AbortController | null>(null);
  const lookupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selection = value && isValidCoordinates(value) ? value : localSelection;

  useEffect(() => () => {
    sequence.current.invalidate();
    interactionSequence.current.invalidate();
    searchSequence.current.invalidate();
    lookupController.current?.abort();
    searchController.current?.abort();
    if (lookupTimer.current) clearTimeout(lookupTimer.current);
  }, []);

  const publish = useCallback((coordinates: Coordinates, nextAddress: string, nextStatus: LocationAddressStatus) => {
    onLocationChange?.({ ...coordinates, address: nextAddress, addressStatus: nextStatus });
  }, [onLocationChange]);

  const applyCoordinates = useCallback(async (coordinates: Coordinates) => {
    if (!isValidCoordinates(coordinates)) return;
    interactionSequence.current.next();
    setLocalSelection(coordinates);
    setAddress("");
    setAddressStatus("loading");
    setAddressMessage("");
    onChange(coordinates);
    publish(coordinates, "", "loading");
    lookupController.current?.abort();
    if (lookupTimer.current) clearTimeout(lookupTimer.current);
    const controller = new AbortController();
    lookupController.current = controller;
    const ticket = sequence.current.next();
    try {
      await new Promise<void>((resolve) => {
        lookupTimer.current = setTimeout(resolve, 250);
      });
      if (!sequence.current.isCurrent(ticket)) return;
      const resolved = await reverseGeocode(coordinates, { signal: controller.signal });
      if (!sequence.current.isCurrent(ticket)) return;
      if (resolved) {
        setAddress(resolved);
        setAddressStatus("resolved");
        publish(coordinates, resolved, "resolved");
      } else {
        setAddressStatus("unavailable");
        setAddressMessage("No readable address was found here. Add a nearby landmark below.");
        publish(coordinates, "", "unavailable");
      }
    } catch (error) {
      if (!sequence.current.isCurrent(ticket) || (error instanceof DOMException && error.name === "AbortError")) return;
      setAddressStatus("unavailable");
      setAddressMessage(addressError(error));
      publish(coordinates, "", "unavailable");
    }
  }, [onChange, publish]);

  const applyResolvedLocation = useCallback((coordinates: Coordinates, resolvedAddress: string, status: "resolved" | "demo") => {
    interactionSequence.current.next();
    sequence.current.invalidate();
    lookupController.current?.abort();
    setLocalSelection(coordinates);
    setAddress(resolvedAddress);
    setAddressStatus(status);
    setAddressMessage("");
    onChange(coordinates);
    publish(coordinates, resolvedAddress, status);
  }, [onChange, publish]);

  const useCurrentLocation = async () => {
    const ticket = interactionSequence.current.next();
    setLocating(true);
    setLocationMessage("");
    try {
      const coordinates = await getCurrentBrowserLocation();
      if (!interactionSequence.current.isCurrent(ticket)) return;
      await applyCoordinates(coordinates);
    } catch (error) {
      if (interactionSequence.current.isCurrent(ticket)) setLocationMessage(addressError(error));
    } finally {
      setLocating(false);
    }
  };

  const submitSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    const ticket = searchSequence.current.next();
    setSearching(true);
    setSearchMessage("");
    setSearchResults([]);
    try {
      const results = await searchLocations(searchQuery, { signal: controller.signal, limit: 5 });
      if (!searchSequence.current.isCurrent(ticket)) return;
      setSearchResults(results);
      if (results.length === 0) setSearchMessage("No matching places found. Try another search or choose on the map.");
    } catch (error) {
      if (!searchSequence.current.isCurrent(ticket) || (error instanceof DOMException && error.name === "AbortError")) return;
      setSearchMessage(addressError(error));
    } finally {
      if (searchSequence.current.isCurrent(ticket)) setSearching(false);
    }
  };

  const editManualAddress = (nextAddress: string) => {
    interactionSequence.current.next();
    sequence.current.invalidate();
    lookupController.current?.abort();
    setAddress(nextAddress);
    setAddressStatus(nextAddress.trim() ? "manual" : "unavailable");
    setAddressMessage(nextAddress.trim() ? "Using the landmark you entered." : "Enter a nearby public landmark if no address is available.");
    publish(selection, nextAddress, nextAddress.trim() ? "manual" : "unavailable");
  };

  return (
    <section className={`${styles.panel} ${className ?? ""}`} aria-label="Choose report location">
      <header className={styles.header}>
        <div><p className={styles.eyebrow}>REPORT LOCATION</p><h2 className={styles.title}>Pin the place</h2></div>
      </header>
      <p className={styles.hint}>Search for a place or move the map pin. Search text and selected coordinates are sent to Photon for lookup. Your device location is read only after you choose the button below and is not saved until you confirm the report.</p>
      <div className={styles.locationTools}>
        <button className={styles.locationButton} type="button" onClick={useCurrentLocation} disabled={locating}>
          {locating ? "Getting locationâ€¦" : "Use my current location"}
        </button>
        <span className={styles.toolNote}>Your browser will ask permission.</span>
      </div>
      {locationMessage && <p className={styles.error} role="status">{locationMessage}</p>}

      <form className={styles.searchForm} onSubmit={submitSearch}>
        <label htmlFor="location-search">Search for an address or place</label>
        <div className={styles.searchRow}>
          <input id="location-search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Street, landmark, or area" />
          <button type="submit" disabled={searching || !searchQuery.trim()}>{searching ? "Searchingâ€¦" : "Search"}</button>
        </div>
        <span className={styles.toolNote}>Search runs when you press Search; it does not send autocomplete requests.</span>
      </form>
      {searchMessage && <p className={styles.error} role="status">{searchMessage}</p>}
      {searchResults.length > 0 && <ul className={styles.searchResults} aria-label="Location search results">
        {searchResults.map((result, index) => <li key={`${result.coordinates.latitude},${result.coordinates.longitude},${index}`}>
          <button type="button" onClick={() => {
            applyResolvedLocation(result.coordinates, result.address, "resolved");
            setSearchResults([]);
            setSearchQuery(result.address);
          }}>{result.address}</button>
        </li>)}
      </ul>}

      <details className={styles.demoChoices}>
        <summary>Choose an optional fictional demo place</summary>
        <div>{FICTIONAL_LOCATION_CHOICES.map((choice) => <button key={choice.label} type="button" onClick={() => applyResolvedLocation(choice.coordinates, choice.address, "demo")}>
          {choice.label}
        </button>)}</div>
      </details>
      <p className={styles.hint}>Drag the pin or tap anywhere on the map to select an arbitrary point.</p>
      {tilesUnavailable && <div className={styles.notice} role="status">Map tiles are unavailable. If the map cannot be used, search for a place or enter its landmark.</div>}
      <MapCanvas selection={selection} onSelectionChange={(coordinates) => { void applyCoordinates(coordinates); }} onTilesUnavailable={setTilesUnavailable} />
      <p className={styles.coordinates} aria-live="polite">Selected: {selection.latitude.toFixed(5)}, {selection.longitude.toFixed(5)}</p>
      <div className={styles.addressField}>
        <label htmlFor="selected-location-address">Readable address or nearby landmark</label>
        <input
          id="selected-location-address"
          value={address}
          onChange={(event) => editManualAddress(event.target.value)}
          placeholder={addressStatus === "loading" ? "Looking up addressâ€¦" : "Enter a public landmark if needed"}
          aria-describedby="selected-location-status"
        />
        <p id="selected-location-status" className={addressStatus === "unavailable" ? styles.error : styles.toolNote} role="status" aria-live="polite">
          {addressMessage || (addressStatus === "loading" ? "Looking up the selected placeâ€¦" : addressStatus === "demo" ? "Fictional demo place selected." : addressStatus === "resolved" ? "Address found. Edit it if needed." : "Address unavailable; you can enter a landmark manually.")}
        </p>
      </div>
      <p className={styles.attribution}>Search and address data Â© OpenStreetMap contributors, provided by <a href="https://github.com/komoot/photon" target="_blank" rel="noreferrer">Photon</a>.</p>
    </section>
  );
}
