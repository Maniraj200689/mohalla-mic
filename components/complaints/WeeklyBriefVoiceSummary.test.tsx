import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildWeeklyBrief } from "@/lib/weeklyBrief";
import type { ComplaintLanguage } from "@/types/complaint";
import { WeeklyBriefVoiceSummary } from "./WeeklyBriefVoiceSummary";

const context = vi.hoisted(() => ({
  language: "en" as ComplaintLanguage,
  pathname: "/brief",
}));

vi.mock("next/navigation", () => ({ usePathname: () => context.pathname }));
vi.mock("@/components/layout/preferences-provider", () => ({ usePreferences: () => context }));

function mockEngine(...locales: string[]) {
  const voices = locales.map((lang) => ({ lang }));
  const engine = Object.assign(new EventTarget(), {
    getVoices: vi.fn(() => voices),
    speak: vi.fn<(utterance: SpeechSynthesisUtterance) => void>(),
    cancel: vi.fn(),
  });
  vi.stubGlobal("speechSynthesis", engine);
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
  return { engine, voices };
}

const emptyBrief = buildWeeklyBrief([]);
const brief = {
  ...emptyBrief,
  voiceSummary: "Private description",
  problems: [{
    complaintId: "private-id",
    category: "garbage" as const,
    title: "Private title",
    landmark: "123 Private Lane, 12.9716, 77.5946",
    status: "open" as const,
    reportCount: 23,
    neighbourReportCount: 23,
    daysOpen: 2,
  }],
  statistics: {
    ...emptyBrief.statistics,
    reportsLast7Days: 23,
    verificationRoundsStartedLast7Days: 11,
    verificationRoundsCompletedLast7Days: 9,
    verificationPassedLast7Days: 5,
    verificationFailedLast7Days: 4,
    openComplaints: 7,
    awaitingVerification: 3,
    verifiedFixed: 2,
  },
};

beforeEach(() => {
  context.language = "en";
  context.pathname = "/brief";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("weekly brief voice summary", () => {
  it.each([
    ["en", "Play weekly summary", "past seven days: 23"],
    ["hi", "साप्ताहिक सारांश चलाएँ", "रिपोर्टों की संख्या 23"],
    ["kn", "ವಾರದ ಸಾರಾಂಶವನ್ನು ಚಾಲನೆ ಮಾಡಿ", "ವರದಿಗಳ ಸಂಖ್ಯೆ 23"],
  ] as const)("plays a localized aggregate summary in %s", (language, label, excerpt) => {
    context.language = language;
    const locale = `${language}-IN`;
    const { engine } = mockEngine(locale);
    render(<WeeklyBriefVoiceSummary brief={brief} />);
    fireEvent.click(screen.getByRole("button", { name: label }));

    expect(engine.speak).toHaveBeenCalledOnce();
    const [utterance] = engine.speak.mock.calls[0];
    expect(utterance.lang).toBe(locale);
    expect(utterance.text).toContain(excerpt);
    expect(utterance.text.match(/\d+/g)).toEqual(["23", "11", "9", "5", "4", "7", "3", "2"]);
    expect(utterance.text).not.toMatch(/Private|private-id|12\.9716|77\.5946/);
    expect(screen.getByText(utterance.text).closest("section")?.lang).toBe(locale);
  });

  it("plays the empty state and stops playback through the controls", () => {
    const { engine } = mockEngine("en-IN");
    render(<WeeklyBriefVoiceSummary brief={emptyBrief} />);
    const play = screen.getByRole("button", { name: "Play weekly summary" });
    const stop = screen.getByRole("button", { name: "Stop weekly summary" });
    expect(stop.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(play);
    fireEvent.click(play);
    expect(engine.speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      text: "No complaints are recorded in this neighbourhood yet.",
    }));
    fireEvent.click(stop);
    expect(engine.cancel).toHaveBeenCalledOnce();
    expect(play.getAttribute("aria-disabled")).toBe("false");
  });

  it.each(["language", "navigation", "unmount"])("cancels active playback on %s", (change) => {
    const { engine } = mockEngine("en-IN", "hi-IN");
    const { rerender, unmount } = render(<WeeklyBriefVoiceSummary brief={brief} />);
    fireEvent.click(screen.getByRole("button", { name: "Play weekly summary" }));
    if (change === "unmount") {
      unmount();
    } else {
      if (change === "language") context.language = "hi";
      if (change === "navigation") context.pathname = "/app";
      rerender(<WeeklyBriefVoiceSummary brief={brief} />);
    }
    expect(engine.cancel).toHaveBeenCalledOnce();
    expect(engine.speak).toHaveBeenCalledOnce();
  });

  it("discards playback waiting for voices when the language changes", () => {
    const { engine, voices } = mockEngine();
    const { rerender } = render(<WeeklyBriefVoiceSummary brief={brief} />);
    fireEvent.click(screen.getByRole("button", { name: "Play weekly summary" }));
    context.language = "hi";
    rerender(<WeeklyBriefVoiceSummary brief={brief} />);
    act(() => {
      voices.push({ lang: "en-IN" });
      engine.dispatchEvent(new Event("voiceschanged"));
    });
    expect(engine.speak).not.toHaveBeenCalled();
  });

  it.each(["missing voice", "unsupported API", "speech error"])("keeps the written summary after a %s", (failure) => {
    const { engine } = mockEngine(failure === "missing voice" ? "fr-FR" : "en-IN");
    if (failure === "unsupported API") vi.stubGlobal("speechSynthesis", undefined);
    render(<WeeklyBriefVoiceSummary brief={brief} />);
    const play = screen.getByRole("button", { name: "Play weekly summary" });
    fireEvent.click(play);
    if (failure === "speech error") {
      const [utterance] = engine.speak.mock.calls[0];
      act(() => utterance.onerror?.call(
        utterance, new Event("error") as SpeechSynthesisErrorEvent,
      ));
    } else {
      expect(engine.speak).not.toHaveBeenCalled();
    }
    expect(screen.getByRole("status").textContent).toMatch(/could not be played/);
    expect(screen.getByText(/past seven days: 23/)).toBeTruthy();
    expect(play.getAttribute("aria-disabled")).toBe("false");
  });
});
