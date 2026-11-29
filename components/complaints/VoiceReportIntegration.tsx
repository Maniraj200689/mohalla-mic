"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { Complaint, ComplaintDraft, Coordinates, NewComplaintInput } from "../../types/complaint";
import { complaintStore } from "../../lib/storage";
import { VoiceReport, type VoiceReportProps } from "../voice/VoiceReport";
import { LocationPickerMap, type LocationSelection } from "../map/LocationPickerMap";
import { LanguageSelector } from "../layout/language-selector";
import { usePreferences } from "../layout/preferences-provider";
import { Button, Card } from "../ui";

export function VoiceReportIntegration() {
  const { language, ready } = usePreferences();
  const [selectedCoordinates, setSelectedCoordinates] = useState<Coordinates | null>(null);
  const [locationSelection, setLocationSelection] = useState<LocationSelection | null>(null);
  const [hasExplicitCoordinateSelection, setHasExplicitCoordinateSelection] = useState(false);
  const explicitCoordinateSelectionRef = useRef(false);
  const [reportStarted, setReportStarted] = useState(false);
  const [savedComplaintId, setSavedComplaintId] = useState<string | null>(null);

  const onCoordinatesChange = useCallback((coordinates: Coordinates) => {
    explicitCoordinateSelectionRef.current = true;
    setHasExplicitCoordinateSelection(true);
    setSelectedCoordinates(coordinates);
  }, []);

  const onLocationChange = useCallback((location: LocationSelection) => {
    // A typed address alone must not silently inherit the map's initial demo center.
    if (location.addressStatus === "manual" && !explicitCoordinateSelectionRef.current) return;
    setLocationSelection(location);
    setSelectedCoordinates({ latitude: location.latitude, longitude: location.longitude });
  }, []);

  const selectedAddress = locationSelection?.address.trim() ?? "";
  const locationReady = Boolean(
    hasExplicitCoordinateSelection
      && selectedCoordinates
      && selectedAddress
      && locationSelection?.addressStatus !== "loading"
      && locationSelection?.addressStatus !== "unavailable",
  );

  const resolveLocation: VoiceReportProps["resolveLocation"] = useCallback((draft: Readonly<ComplaintDraft>) => {
    if (!locationReady || !selectedCoordinates || !selectedAddress || !draft.landmark.trim()) return null;
    return { ...selectedCoordinates };
  }, [locationReady, selectedAddress, selectedCoordinates]);

  const onSaved: NonNullable<VoiceReportProps["onSaved"]> = useCallback((complaint: Complaint) => {
    setSavedComplaintId(complaint.id);
  }, []);

  const storage: VoiceReportProps["storage"] = useMemo(() => ({
    create: (input: NewComplaintInput) => {
      if (!locationReady || !selectedCoordinates || !selectedAddress) {
        throw new Error("Choose a map location and readable address before saving.");
      }
      return complaintStore.create({
        ...input,
        location: {
          ...input.location,
          latitude: selectedCoordinates.latitude,
          longitude: selectedCoordinates.longitude,
          landmark: selectedAddress,
        },
      });
    },
  }), [locationReady, selectedAddress, selectedCoordinates]);

  return <div className="space-y-5">
    <Card as="section" className="style-panel" aria-labelledby="report-language-heading">
      <h2 id="report-language-heading" className="m-0 mb-4 text-lg font-semibold">Choose your report language</h2>
      <LanguageSelector label="Select a language for your report" />
    </Card>

    <Card as="section" className="style-panel" aria-labelledby="report-location-heading">
      <h2 id="report-location-heading" className="m-0 mb-2 text-lg font-semibold">Choose a report location</h2>
      {!reportStarted ? <>
        <p className="quiet-note mb-4">Search for a real address, choose a point on the map, or use an optional fictional demo place. Your browser asks permission before sharing your current location. Nothing is saved until you confirm the report.</p>
        <div className="location-picker-map-frame">
          <LocationPickerMap
            value={selectedCoordinates ?? undefined}
            onChange={onCoordinatesChange}
            onLocationChange={onLocationChange}
          />
        </div>
        {!locationReady && <p className="quiet-note mt-3" role="status">
          {!selectedCoordinates
            ? "Search for a place or select a point on the map before entering a manual address."
            : locationSelection?.addressStatus === "loading"
              ? "Finding a readable address for this point…"
              : "Enter a readable address or nearby public landmark to continue."}
        </p>}
        <div className="mt-4">
          <Button disabled={!ready || !locationReady} onClick={() => setReportStarted(true)}>Continue with selected location</Button>
        </div>
      </> : <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="m-0 text-sm font-semibold text-[var(--text-secondary)]">Selected address: {selectedAddress} · {selectedCoordinates?.latitude.toFixed(5)}, {selectedCoordinates?.longitude.toFixed(5)}</p>
        {!savedComplaintId && <Button variant="secondary" onClick={() => {
          setReportStarted(false);
          explicitCoordinateSelectionRef.current = false;
          setHasExplicitCoordinateSelection(false);
          setSelectedCoordinates(null);
          setLocationSelection(null);
        }}>Change location and discard draft</Button>}
      </div>}
    </Card>

    {reportStarted && locationReady && ready && <VoiceReport
      language={language}
      resolveLocation={resolveLocation}
      storage={storage}
      onSaved={onSaved}
    />}
    {savedComplaintId && <p role="status" className="quiet-note">Confirmed report {savedComplaintId} was saved in this browser.</p>}
  </div>;
}
