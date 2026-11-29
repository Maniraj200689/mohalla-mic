"use client";

import { Volume2, VolumeX } from "lucide-react";
import { speechLocales } from "@/lib/sampleComplaints";
import { useSpeechSynthesis } from "@/hooks/useSpeechSynthesis";
import { Button } from "@/components/ui";

export interface WeeklyBriefVoiceSummaryProps {
  /** Factual summary returned by complaintStore.getWeeklyBriefData(). */
  summary: string;
  /** Used while the data is loading or unavailable. Empty-state summaries can still be played. */
  disabled?: boolean;
}

export function WeeklyBriefVoiceSummary({ summary, disabled = false }: WeeklyBriefVoiceSummaryProps) {
  const { speak, stop, speaking, error } = useSpeechSynthesis();

  function togglePlayback() {
    if (speaking) stop();
    else speak(summary, speechLocales.en);
  }

  return <div className="brief-voice-control">
    <Button variant="secondary" disabled={disabled || !summary.trim()} onClick={togglePlayback}>
      {speaking ? <VolumeX size={17} aria-hidden="true" /> : <Volume2 size={17} aria-hidden="true" />}
      {speaking ? "Stop Voice Summary" : "Play Voice Summary"}
    </Button>
    {error && <p role="status">{error}</p>}
  </div>;
}
