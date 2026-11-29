// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSpeechRecognition } from "./useSpeechRecognition";

function setup(locale = "en-IN") {
  const recognition = {
    lang: "",
    onstart: null as (() => void) | null,
    onspeechstart: null as (() => void) | null,
    onspeechend: null as (() => void) | null,
    onend: null as (() => void) | null,
    onerror: null as ((event: { error: string }) => void) | null,
    onresult: null as ((event: { results: { isFinal: boolean; 0: { transcript: string } }[] }) => void) | null,
    start: vi.fn(() => recognition.onstart?.()),
    stop: vi.fn(),
    abort: vi.fn(),
  };
  vi.useFakeTimers();
  vi.stubGlobal("SpeechRecognition", class { constructor() { return recognition; } });
  const onFinal = vi.fn();
  const { result, unmount } = renderHook(() => useSpeechRecognition(locale, onFinal));
  act(() => result.current.start());
  const emitResult = (...segments: { text: string; final: boolean }[]) => act(() => {
    recognition.onresult?.({
      results: segments.map(({ text, final }) => ({ isFinal: final, 0: { transcript: text } })),
    });
  });
  return { recognition, onFinal, result, unmount, emitResult };
}

const advance = (milliseconds: number) => act(() => vi.advanceTimersByTime(milliseconds));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("speech activity with a simulated recognition engine", () => {
  it.each(["en-IN", "hi-IN", "kn-IN"])("auto-stops and retains the complete final transcript for %s", (locale) => {
    const { recognition, onFinal, result, emitResult } = setup(locale);
    expect(recognition.lang).toBe(locale);
    expect(recognition.start).toHaveBeenCalledOnce();
    expect(result.current.status).toBe("listening");
    act(() => recognition.onspeechstart?.());
    emitResult({ text: "First part", final: true }, { text: "draft", final: false });
    advance(8000);
    expect(recognition.stop).not.toHaveBeenCalled();
    act(() => recognition.onspeechend?.());
    advance(1499);
    expect(recognition.stop).not.toHaveBeenCalled();
    advance(1);
    expect(recognition.stop).toHaveBeenCalledOnce();
    expect(result.current.status).toBe("stopping");
    expect(onFinal).not.toHaveBeenCalled();
    emitResult({ text: "First part", final: true }, { text: "last part", final: true });
    act(() => recognition.onend?.());
    expect(onFinal).toHaveBeenCalledExactlyOnceWith("First part last part");
    expect(result.current.status).toBe("idle");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts a fresh 1.5-second window after resumed speech ends", () => {
    const { recognition } = setup();
    act(() => recognition.onspeechstart?.());
    act(() => recognition.onspeechend?.());
    advance(1400);
    act(() => recognition.onspeechstart?.());
    advance(6000);
    expect(recognition.stop).not.toHaveBeenCalled();
    act(() => recognition.onspeechend?.());
    advance(1499);
    expect(recognition.stop).not.toHaveBeenCalled();
    advance(1);
    expect(recognition.stop).toHaveBeenCalledOnce();
  });

  it("allows manual stop while a silence timer is pending", () => {
    const { recognition, onFinal, result, emitResult } = setup();
    act(() => recognition.onspeechstart?.());
    act(() => recognition.onspeechend?.());
    act(() => result.current.stop());
    advance(1500);
    expect(recognition.stop).toHaveBeenCalledOnce();
    emitResult({ text: "Manual stop", final: true });
    act(() => recognition.onend?.());
    expect(onFinal).toHaveBeenCalledExactlyOnceWith("Manual stop");
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["cancel", "unmount", "error", "end"])("cleans up a pending timer on %s", (action) => {
    const { recognition, result, unmount } = setup();
    act(() => recognition.onspeechstart?.());
    act(() => recognition.onspeechend?.());
    act(() => {
      if (action === "cancel") result.current.cancel();
      if (action === "unmount") unmount();
      if (action === "error") recognition.onerror?.({ error: "audio-capture" });
      if (action === "end") recognition.onend?.();
    });
    expect(vi.getTimerCount()).toBe(0);
    expect(recognition.onspeechstart).toBeNull();
    expect(recognition.onspeechend).toBeNull();
    expect(recognition.stop).not.toHaveBeenCalled();
    expect(recognition.abort).toHaveBeenCalledTimes(action === "cancel" || action === "unmount" ? 1 : 0);
  });

  it("leaves initial silence to the browser and gives a written fallback", () => {
    const { recognition, result } = setup();
    advance(10000);
    expect(recognition.stop).not.toHaveBeenCalled();
    act(() => recognition.onerror?.({ error: "no-speech" }));
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toMatch(/No speech was detected/);
  });

  it("releases a stalled recognizer and keeps final text already delivered", () => {
    const { recognition, result, onFinal, emitResult } = setup();
    act(() => result.current.stop());
    emitResult({ text: "Confirmed segment", final: true });
    advance(15000);
    expect(recognition.abort).toHaveBeenCalledOnce();
    expect(result.current.status).toBe("idle");
    expect(onFinal).toHaveBeenCalledExactlyOnceWith("Confirmed segment");
  });
});
