"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Coordinates } from "@/types/complaint";
import { DEMO_STREET_CENTER, isValidCoordinates } from "@/lib/map";
import styles from "./map.module.css";

const MapCanvas = dynamic(() => import("./MapCanvas"), {
  ssr: false,
  loading: () => <div className={styles.loading} role="status">Loading map…</div>,
});

export type LocationPickerMapProps = {
  value?: Coordinates;
  onChange: (coordinates: Coordinates) => void;
  className?: string;
};

export function LocationPickerMap({ value, onChange, className }: LocationPickerMapProps) {
  const [localSelection, setLocalSelection] = useState<Coordinates>(value ?? DEMO_STREET_CENTER);
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const selection = value && isValidCoordinates(value) ? value : localSelection;
  const changeSelection = (coordinates: Coordinates) => {
    if (!isValidCoordinates(coordinates)) return;
    setLocalSelection(coordinates);
    onChange(coordinates);
  };

  return (
    <section className={`${styles.panel} ${className ?? ""}`} aria-label="Choose report location">
      <header className={styles.header}>
        <div><p className={styles.eyebrow}>REPORT LOCATION</p><h2 className={styles.title}>Pin the place</h2></div>
      </header>
      <p className={styles.hint}>Drag the pin or tap the map to set the report location.</p>
      {tilesUnavailable && <div className={styles.notice} role="status">Map tiles are unavailable. You can still choose a point on the map.</div>}
      <MapCanvas selection={selection} onSelectionChange={changeSelection} onTilesUnavailable={setTilesUnavailable} />
      <p className={styles.coordinates} aria-live="polite">Selected: {selection.latitude.toFixed(5)}, {selection.longitude.toFixed(5)}</p>
    </section>
  );
}

