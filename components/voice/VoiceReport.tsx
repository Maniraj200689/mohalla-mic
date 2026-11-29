"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Mic } from "lucide-react";
import { useSpeechRecognition } from "../../hooks/useSpeechRecognition";
import { useSpeechSynthesis } from "../../hooks/useSpeechSynthesis";
import { categorize } from "../../lib/categorize";
import { extractLandmark, isPrivateLandmark } from "../../lib/extractLandmark";
import { sampleComplaints, speechLocales } from "../../lib/sampleComplaints";
import { sanitize } from "../../lib/sanitize";
import { summarize } from "../../lib/summarize";
import type {
  Complaint, ComplaintCategory, ComplaintDraft, ComplaintLanguage, ComplaintStore, NewComplaintInput,
} from "../../types/complaint";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import styles from "./voice-report.module.css";

export type VoiceReportStorage = Pick<ComplaintStore, "create">;

export interface VoiceReportProps {
  language: ComplaintLanguage;
  resolveLocation: (
    draft: Readonly<ComplaintDraft>,
  ) => ResolvedReportLocation | Promise<ResolvedReportLocation>;
  selectedLandmark?: string;
  reviewLocationLabel?: string;
  storage: VoiceReportStorage;
  onSaved?: (complaint: Complaint) => void;
}

type ResolvedReportLocation = (NonNullable<ComplaintDraft["coordinates"]> & { landmark?: string }) | null;

const statusText = {
  idle: "",
  starting: "Connecting to the microphone…",
  listening: "Listening…",
  processing: "Processing speech…",
  completed: "Recording completed.",
};

const landmarkPrompt = "Enter a nearby public landmark, such as a park, school, or bus stop.";

function RecordingTimer({ since }: { since: number }) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setElapsed(Math.floor((performance.now() - since) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [since]);
  const time = [Math.floor(elapsed / 60), elapsed % 60].map((value) => String(value).padStart(2, "0")).join(":");
  return <span role="timer" aria-label="Recording time">{time}</span>;
}

export function VoiceReport(props: VoiceReportProps) {
  const [description, setDescription] = useState("");
  return <ReportSession key={props.language} {...props} description={description} setDescription={setDescription} />;
}

type ReportSessionProps = VoiceReportProps & {
  description: string;
  setDescription: React.Dispatch<React.SetStateAction<string>>;
};

function ReportSession({ language, resolveLocation, selectedLandmark, reviewLocationLabel, storage, onSaved, description, setDescription }: ReportSessionProps) {
  const id = useId();
  const [categoryOverride, setCategoryOverride] = useState<ComplaintCategory | "">("");
  const [landmarkOverride, setLandmarkOverride] = useState<string | null>(null);
  const [review, setReview] = useState<NewComplaintInput | null>(null);
  const [error, setError] = useState("");
  const [resolving, setResolving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [readBackRequested, setReadBackRequested] = useState(false);
  const reviewRequest = useRef<symbol | null>(null);
  const saveGuard = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const editField = useRef<HTMLTextAreaElement>(null);
  const returnToEdit = useRef(false);
  const locale = speechLocales[language];
  const speech = useSpeechRecognition(locale, (captured) => {
    setDescription((current) => [current.trim(), captured].filter(Boolean).join(" "));
  });
  const readBack = useSpeechSynthesis();
  const category = categoryOverride || categorize(sanitize(description));
  const landmark = landmarkOverride ?? extractLandmark(sanitize(description), language);
  const canStop = speech.status === "starting" || speech.status === "listening";
  const recording = canStop || speech.status === "processing";
  const liveTranscript = [speech.transcript.final, speech.transcript.interim].filter(Boolean).join(" ");
  const needsLandmark = !landmark.trim() || isPrivateLandmark(landmark);
  const mapLandmark = selectedLandmark ?? reviewLocationLabel;
  const publicSelection = mapLandmark && !isPrivateLandmark(mapLandmark) ? mapLandmark : undefined;

  useEffect(() => () => { reviewRequest.current = null; }, []);
  useEffect(() => {
    if (review) reviewHeading.current?.focus();
    else if (returnToEdit.current) {
      returnToEdit.current = false;
      editField.current?.focus();
    }
  }, [review]);

  async function prepareReview() {
    if (reviewRequest.current || recording) return;
    setError("");
    const cleanDescription = sanitize(description);
    const cleanLandmark = sanitize(landmark);
    if (!cleanLandmark || isPrivateLandmark(cleanLandmark)) {
      setError(landmarkPrompt);
      return;
    }
    if (!cleanDescription || !category) {
      setError("Enter a description and select a category.");
      return;
    }

    const request = Symbol();
    reviewRequest.current = request;
    setResolving(true);
    try {
      const draft: ComplaintDraft = {
        description: cleanDescription, category, language, landmark: cleanLandmark, coordinates: null,
      };
      const coordinates = await resolveLocation(draft);
      if (reviewRequest.current !== request) return;
      if (!coordinates || !Number.isFinite(coordinates.latitude) || !Number.isFinite(coordinates.longitude)
        || Math.abs(coordinates.latitude) > 90 || Math.abs(coordinates.longitude) > 180) {
        setError("Location could not be resolved. Check the landmark and try again.");
        return;
      }
      const reviewedLandmark = sanitize(reviewLocationLabel ?? coordinates.landmark ?? cleanLandmark);
      if (!reviewedLandmark || isPrivateLandmark(reviewedLandmark)) {
        setError("Choose a public location on the map before reviewing the report.");
        return;
      }
      const summary = summarize(cleanDescription, category, language);
      setReadBackRequested(false);
      setReview({
        category,
        title: sanitize(summary.title),
        description: sanitize(summary.description),
        language,
        location: { latitude: coordinates.latitude, longitude: coordinates.longitude, landmark: reviewedLandmark },
        confirmed: true,
      });
    } catch {
      if (reviewRequest.current === request) setError("Location lookup failed. Please try again.");
    } finally {
      if (reviewRequest.current === request) {
        reviewRequest.current = null;
        setResolving(false);
      }
    }
  }

  function confirm() {
    if (!review || saveGuard.current) return;
    saveGuard.current = true;
    setError("");
    readBack.stop();
    let complaint: Complaint;
    try {
      complaint = storage.create({ ...review, location: { ...review.location } });
    } catch {
      saveGuard.current = false;
      setError("Could not save the report. Your review is still available. Try again.");
      return;
    }
    setSaved(true);
    setReview(null);
    setDescription("");
    setLandmarkOverride(null);
    setCategoryOverride("");
    onSaved?.(complaint);
  }

  if (saved) return <p role="status">Report saved.</p>;

  if (review) return (
    <Card as="section" className="style-panel" aria-labelledby={`${id}-review`}>
      <h2 id={`${id}-review`} tabIndex={-1} ref={reviewHeading}>Review your report</h2>
      <p lang={language}><strong>{review.title}</strong></p>
      <p lang={language}>{review.description}</p>
      <p>Landmark: <span lang={language}>{review.location.landmark}</span></p>
      {description === sampleComplaints[language] && <p>Fictional sample · demo location</p>}
      <p>Coordinates: {review.location.latitude}, {review.location.longitude}</p>
      <div className="utility-row">
        <Button variant="secondary" onClick={() => {
          if (readBack.speaking) readBack.stop();
          else {
            setReadBackRequested(true);
            readBack.speak(review.description, locale);
          }
        }}>
          {readBack.speaking ? "Stop read-back" : readBackRequested ? "Replay summary" : "Read summary aloud"}
        </Button>
        <Button onClick={confirm}>Yes, save report</Button>
        <Button variant="secondary" onClick={() => {
          readBack.stop();
          setError("");
          returnToEdit.current = true;
          setReview(null);
        }}>No, edit report</Button>
      </div>
      {readBack.error && <p role="status">{readBack.error}</p>}
      {error && <p role="alert">{error}</p>}
    </Card>
  );

  return (
    <Card as="section" className="style-panel" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}>Speak or type your report</h2>
      <p id={`${id}-privacy`} className="quiet-note">
        On-device recognition processes speech locally when ready. Otherwise, your browser may send speech to its recognition service. Mohalla Mic never stores audio.
      </p>
      <div className="utility-row">
        {canStop
          ? <Button onClick={speech.stop}>
              {speech.status === "listening" && <Mic size={17} aria-hidden="true" className={styles.listeningIcon} />}
              Stop recording
            </Button>
          : <Button aria-describedby={`${id}-privacy`} disabled={recording || resolving} onClick={() => {
              readBack.stop();
              speech.start();
            }}>{speech.error ? "Retry microphone" : "Start microphone"}</Button>}
        {canStop && <Button variant="secondary" onClick={speech.cancel}>Cancel recording</Button>}
        {speech.status === "processing" && <Button variant="secondary" onClick={speech.keepCaptured}>Finish with captured text</Button>}
        <Button variant="secondary" disabled={recording || resolving} onClick={() => {
          speech.cancel();
          setDescription(sampleComplaints[language]);
          setCategoryOverride("");
          setLandmarkOverride(null);
          setError("");
        }}>Use fictional sample</Button>
      </div>
      {speech.packStatus === "downloadable" && <p className="quiet-note">
        You can approve a one-time browser language pack setup for on-device recognition.
      </p>}
      {speech.packStatus === "downloadable" && <Button variant="secondary" disabled={recording || resolving} onClick={speech.downloadPack}>
        Download {language === "hi" ? "Hindi" : "English"} language pack
      </Button>}
      {speech.packStatus === "downloading" && <p className="quiet-note" role="status">Setting up the language pack. Browser recognition is available meanwhile.</p>}
      {speech.packStatus === "available" && <p className="quiet-note">On-device recognition is ready.</p>}
      {speech.packStatus === "downloadable" && speech.packError && <p role="alert">{speech.packError}</p>}
      {speech.browserFallback && <p className="quiet-note" role="status">On-device recognition became unavailable. Using browser recognition.</p>}
      <p role="status">{statusText[speech.status]}</p>
      {speech.status === "listening" && <RecordingTimer since={speech.listeningSince} />}
      {speech.error && <p role="alert">{speech.error}</p>}
      {recording && liveTranscript && <p lang={language}>{liveTranscript}</p>}
      <fieldset disabled={resolving} className="space-y-3">
        <label className="block">
          Description
          <textarea ref={editField} className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-3" rows={4}
            lang={language} value={description}
            onChange={(event) => setDescription(event.target.value)} />
        </label>
        <label className="block">
          Category
          <select className="block rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-2" value={categoryOverride || ""}
            onChange={(event) => setCategoryOverride(event.target.value as ComplaintCategory | "")}>
            <option value="">{category ? `Suggested: ${category}` : "Choose a category"}</option>
            <option value="garbage">Garbage</option>
            <option value="water">Water</option>
            <option value="streetlight">Streetlight</option>
          </select>
        </label>
        <label className="block">
          Public landmark
          <input className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-2" lang={language}
            aria-describedby={needsLandmark && error !== landmarkPrompt ? `${id}-landmark-help` : undefined}
            value={landmark} onChange={(event) => {
              setLandmarkOverride(event.target.value);
              if (error === landmarkPrompt) setError("");
            }} />
        </label>
        {needsLandmark && error !== landmarkPrompt && <p id={`${id}-landmark-help`} className="quiet-note">{landmarkPrompt}</p>}
        {needsLandmark && publicSelection && <Button variant="secondary" onClick={() => {
          setLandmarkOverride(publicSelection);
          setError("");
        }}>Use selected location</Button>}
        <Button disabled={recording || resolving} onClick={prepareReview}>{resolving ? "Resolving location…" : "Review report"}</Button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </Card>
  );
}
