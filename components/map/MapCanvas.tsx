"use client";

import { useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import type { Complaint, Coordinates } from "@/types/complaint";
import { CATEGORY_COLORS, CATEGORY_LABELS, DEMO_STREET_CENTER, STATUS_LABELS } from "@/lib/map";
import styles from "./map.module.css";

type CanvasProps = {
  complaints?: Complaint[];
  initialCenter?: Coordinates;
  selection?: Coordinates;
  onSelectionChange?: (coordinates: Coordinates) => void;
  selectedComplaintId?: string;
  onComplaintSelect?: (complaint: Complaint) => void;
  onTilesUnavailable?: (unavailable: boolean) => void;
};

function CenterOnSelection({ position }: { position: Coordinates }) {
  const map = useMap();
  useEffect(() => {
    map.setView([position.latitude, position.longitude], Math.max(map.getZoom(), 16));
  }, [map, position.latitude, position.longitude]);
  return null;
}

function ClickToSelect({ onChange }: { onChange: (coordinates: Coordinates) => void }) {
  useMapEvents({ click: (event) => onChange({ latitude: event.latlng.lat, longitude: event.latlng.lng }) });
  return null;
}

export default function MapCanvas({
  complaints = [], initialCenter = DEMO_STREET_CENTER, selection, onSelectionChange, selectedComplaintId, onComplaintSelect, onTilesUnavailable,
}: CanvasProps) {
  const [tileFailures, setTileFailures] = useState(0);
  const center = selection ?? initialCenter;
  const pickerIcon = useMemo(() => L.divIcon({
    className: styles.pickerIcon,
    html: '<span></span>',
    iconSize: [30, 38],
    iconAnchor: [15, 35],
  }), []);

  useEffect(() => onTilesUnavailable?.(tileFailures > 0), [onTilesUnavailable, tileFailures]);

  return (
    <div className={styles.canvas}>
      <MapContainer center={[center.latitude, center.longitude]} zoom={15} scrollWheelZoom className={styles.leafletMap}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{ tileerror: () => setTileFailures((failures) => failures + 1), tileload: () => setTileFailures(0) }}
        />
        {selection && onSelectionChange && (
          <>
            <CenterOnSelection position={selection} />
            <ClickToSelect onChange={onSelectionChange} />
            <Marker
              position={[selection.latitude, selection.longitude]}
              icon={pickerIcon}
              draggable
              eventHandlers={{ dragend: (event) => {
                const point = event.target.getLatLng();
                onSelectionChange({ latitude: point.lat, longitude: point.lng });
              } }}
            >
              <Popup>Drag this pin or tap the map to choose a location.</Popup>
            </Marker>
          </>
        )}
        {complaints.map((complaint) => (
          <CircleMarker
            key={complaint.id}
            center={[complaint.location.latitude, complaint.location.longitude]}
            radius={selectedComplaintId === complaint.id ? 10 : 8}
            pathOptions={{ color: "#fff", weight: 2, fillColor: CATEGORY_COLORS[complaint.category], fillOpacity: 0.95 }}
            eventHandlers={{ click: () => onComplaintSelect?.(complaint) }}
          >
            <Popup>
              <strong>{complaint.title}</strong>
              <br />{CATEGORY_LABELS[complaint.category]} · {STATUS_LABELS[complaint.status]}
              <br />{complaint.location.landmark}
              {complaint.reopenCount > 0 && <><br />Reopened {complaint.reopenCount} {complaint.reopenCount === 1 ? "time" : "times"}</>}
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
