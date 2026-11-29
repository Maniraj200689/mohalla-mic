// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { WeeklyBriefVoiceSummary } from "./WeeklyBriefVoiceSummary";

const speech = vi.hoisted(() => ({ speak: vi.fn(), stop: vi.fn(), speaking: false, error: "" }));
vi.mock("@/hooks/useSpeechSynthesis", () => ({ useSpeechSynthesis: () => speech }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  speech.speaking = false;
  speech.error = "";
});

describe("WeeklyBriefVoiceSummary", () => {
  it("plays the supplied English store summary through Person 2's speech hook", () => {
    render(<WeeklyBriefVoiceSummary summary="Two reports are awaiting verification." />);
    fireEvent.click(screen.getByRole("button", { name: "Play Voice Summary" }));
    expect(speech.speak).toHaveBeenCalledWith("Two reports are awaiting verification.", "en-IN");
  });

  it("stops active playback and respects the disabled state", () => {
    speech.speaking = true;
    const { rerender } = render(<WeeklyBriefVoiceSummary summary="A summary." />);
    fireEvent.click(screen.getByRole("button", { name: "Stop Voice Summary" }));
    expect(speech.stop).toHaveBeenCalledOnce();

    rerender(<WeeklyBriefVoiceSummary summary="A summary." disabled />);
    expect((screen.getByRole("button", { name: "Stop Voice Summary" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("exposes playback errors to assistive technology", () => {
    speech.error = "Read-back is unavailable. You can review the written summary.";
    render(<WeeklyBriefVoiceSummary summary="The neighbourhood update." />);
    expect(screen.getByRole("status").textContent).toMatch(/Read-back is unavailable/);
  });
});
