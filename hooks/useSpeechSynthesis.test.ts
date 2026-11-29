// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSpeechSynthesis } from "./useSpeechSynthesis";

function mockEngine(...locales: string[]) {
  const voices = locales.map((lang) => ({ lang }));
  const engine = Object.assign(new EventTarget(), {
    getVoices: vi.fn(() => voices),
    speak: vi.fn(),
    cancel: vi.fn(),
  });
  vi.stubGlobal("speechSynthesis", engine);
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
  return { engine, voices };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("speech synthesis with a mocked browser engine", () => {
  it("warms the list and plays with an English fallback when voices arrive", () => {
    const { engine, voices } = mockEngine();
    const { result } = renderHook(useSpeechSynthesis);
    expect(engine.getVoices).toHaveBeenCalledOnce();
    act(() => result.current.speak("Test", "en-IN"));
    expect(result.current.error).toBe("");
    expect(engine.speak).not.toHaveBeenCalled();
    act(() => {
      voices.push({ lang: "fr-FR" }, { lang: "en-US" });
      engine.dispatchEvent(new Event("voiceschanged"));
    });
    expect(engine.speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      voice: voices[1], lang: "en-US", text: "Test",
    }));
    act(() => engine.speak.mock.calls[0][0].onend());
    expect(result.current.speaking).toBe(false);
  });

  it.each([["en-IN", "en_IN"], ["hi-IN", "hi"], ["kn-IN", "kn-IN"]])(
    "selects a matching voice for %s",
    (requested, available) => {
      const { engine, voices } = mockEngine("en-US", available);
      const { result } = renderHook(useSpeechSynthesis);
      act(() => result.current.speak("Test", requested));
      expect(engine.speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ voice: voices[1] }));
    },
  );

  it.each(["hi-IN", "kn-IN"])("keeps written review when %s has no matching voice", (locale) => {
    const { engine } = mockEngine("en-US");
    const { result } = renderHook(useSpeechSynthesis);
    act(() => result.current.speak("Test", locale));
    expect(engine.speak).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/written summary/);
  });

  it("falls back to the written summary when the list stays empty", () => {
    vi.useFakeTimers();
    const { engine } = mockEngine();
    const { result } = renderHook(useSpeechSynthesis);
    act(() => result.current.speak("Test", "en-IN"));
    act(() => vi.runAllTimers());
    expect(engine.speak).not.toHaveBeenCalled();
    expect(result.current.speaking).toBe(false);
    expect(result.current.error).toMatch(/written summary/);
  });

  it.each(["stop", "unmount"])("discards pending playback on %s", (action) => {
    vi.useFakeTimers();
    const { engine, voices } = mockEngine();
    const { result, unmount } = renderHook(useSpeechSynthesis);
    act(() => result.current.speak("Test", "en-IN"));
    act(() => action === "stop" ? result.current.stop() : unmount());
    act(() => {
      voices.push({ lang: "en-US" });
      engine.dispatchEvent(new Event("voiceschanged"));
      vi.runAllTimers();
    });
    expect(engine.speak).not.toHaveBeenCalled();
  });

  it("offers the written summary when synthesis is unsupported", () => {
    vi.stubGlobal("speechSynthesis", undefined);
    const { result } = renderHook(useSpeechSynthesis);
    act(() => result.current.speak("Test", "en-IN"));
    expect(result.current.error).toMatch(/unavailable.*written summary/);
  });
});
