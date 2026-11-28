"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Complaint } from "@/types/complaint";
import { complaintStore } from "@/lib/storage";
import { CATEGORY_LABELS, getComplaintMapCenter, STATUS_LABELS } from "@/lib/map";
import styles from "./map.module.css";

const MapCanvas = dynamic(() => import("./MapCanvas"), {
  ssr: false,
  loading: () => <div className={styles.loading} role="status">Loading map…</div>,
});

export type ComplaintMapProps = {
  complaints?: Complaint[];
  selectedComplaintId?: string;
  onComplaintSelect?: (complaint: Complaint) => void;
  className?: string;
};

export function ComplaintMap({ complaints: providedComplaints, selectedComplaintId, onComplaintSelect, className }: ComplaintMapProps) {
  const [storedComplaints, setStoredComplaints] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(providedComplaints === undefined);
  const [storageError, setStorageError] = useState(false);
  const [tilesUnavailable, setTilesUnavailable] = useState(false);

  const refresh = useCallback(() => {
    try {
      setStoredComplaints(complaintStore.list());
      setStorageError(false);
    } catch {
      setStorageError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (providedComplaints !== undefined) return;
    const timer = window.setTimeout(refresh, 0);
    const unsubscribe = complaintStore.subscribe(refresh);
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [providedComplaints, refresh]);

  const complaints = providedComplaints ?? storedComplaints;

  return (
    <section className={`${styles.panel} ${className ?? ""}`} aria-label="Neighbourhood complaint map">
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>DEMO STREET · BENGALURU</p>
          <h2 className={styles.title}>Neighbourhood map</h2>
        </div>
        {!loading && !storageError && <span className={styles.count}>{complaints.length} reports</span>}
      </header>
      {loading ? <div className={styles.loading} role="status">Loading complaints…</div> : storageError ? (
        <div className={styles.message} role="alert">Complaints could not be loaded from this device. Check browser storage and try again.</div>
      ) : complaints.length === 0 ? (
        <div className={styles.message}>No complaints to show yet. New reports will appear here.</div>
      ) : (
        <>
          {tilesUnavailable && <div className={styles.notice} role="status">Map tiles are unavailable. Report details remain available below.</div>}
          <MapCanvas complaints={complaints} initialCenter={getComplaintMapCenter(complaints)} selectedComplaintId={selectedComplaintId} onComplaintSelect={onComplaintSelect} onTilesUnavailable={setTilesUnavailable} />
          <ul className={styles.legend} aria-label="Complaint categories">
            {Object.entries(CATEGORY_LABELS).map(([category, label]) => (
              <li key={category}><span className={`${styles.dot} ${styles[category]}`} />{label}</li>
            ))}
          </ul>
          <ul className={styles.reportList} aria-label="Complaints">
            {complaints.map((complaint) => (
              <li key={complaint.id}>
                <button className={styles.reportButton} type="button" onClick={() => onComplaintSelect?.(complaint)}>
                  <span className={`${styles.dot} ${styles[complaint.category]}`} aria-hidden="true" />
                  <span className={styles.reportText}><strong>{complaint.title}</strong><small>{complaint.location.landmark}</small></span>
                  <span className={styles.reportMeta}>{CATEGORY_LABELS[complaint.category]} · {STATUS_LABELS[complaint.status]}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

