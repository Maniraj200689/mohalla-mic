// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useSpeechRecognition } from "./useSpeechRecognition";

function setup(locale = "en-IN") {
  const recognition = {
    lang: "",
    continuous: true,
    interimResults: false,
    onaudiostart: null as (() => void) | null,
    onaudioend: null as (() => void) | null,
    onspeechstart: null as (() => void) | null,
    onspeechend: null as (() => void) | null,
    onend: null as (() => void) | null,
    onerror: null as ((event: { error: string }) => void) | null,
    onresult: null as ((event: { resultIndex?: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void) | null,
    start: vi.fn(),
    stop: vi.fn(),
    abort: vi.fn(),
  };
  vi.useFakeTimers();
  const initialize = vi.fn();
  vi.stubGlobal("SpeechRecognition", class {
    constructor() { initialize(); return recognition; }
  });
  const onCaptured = vi.fn();
  const { result, unmount } = renderHook(() => useSpeechRecognition(locale, onCaptured));
  act(() => result.current.start());
  expect(result.current.status).toBe("starting");
  act(() => recognition.onaudiostart?.());
  const emitResult = (...segments: { text: string; final: boolean }[]) => act(() => {
    recognition.onresult?.({
      results: segments.map(({ text, final }) => ({ isFinal: final, 0: { transcript: text } })),
    });
  });
  return { recognition, initialize, onCaptured, result, unmount, emitResult };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("speech recognition with a simulated browser engine", () => {
  it.each(["en-IN", "hi-IN", "kn-IN"])("updates immediately and completes normally in %s", (locale) => {
    const { recognition, initialize, onCaptured, result, emitResult } = setup(locale);
    expect(recognition).toMatchObject({ lang: locale, continuous: true, interimResults: true });
    expect(result.current.status).toBe("listening");
    act(() => result.current.start());
    expect(initialize).toHaveBeenCalledOnce();
    expect(recognition.start).toHaveBeenCalledOnce();

    emitResult({ text: "Water", final: false });
    expect(result.current.transcript).toEqual({ final: "", interim: "Water" });
    emitResult({ text: "Water near the park", final: false });
    expect(result.current.transcript.interim).toBe("Water near the park");
    act(() => recognition.onspeechend?.());
    expect(result.current.status).toBe("listening");
    act(() => recognition.onaudioend?.());
    expect(result.current.status).toBe("processing");
    expect(recognition.stop).not.toHaveBeenCalled();
    emitResult({ text: "Water near the park.", final: true });
    expect(result.current.transcript).toEqual({ final: "Water near the park.", interim: "" });
    act(() => recognition.onend?.());

    expect(result.current.status).toBe("completed");
    expect(result.current.error).toBe("");
    expect(onCaptured).toHaveBeenCalledExactlyOnceWith("Water near the park.");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps listening through a pause and combines multiple sentences without repeating final segments", () => {
    const { recognition, onCaptured, result, emitResult } = setup();
    act(() => recognition.onspeechstart?.());
    emitResult({ text: "The streetlight is out near Majestic bus station.", final: true });
    act(() => recognition.onspeechend?.());
    act(() => vi.advanceTimersByTime(4000));
    expect(result.current.status).toBe("listening");
    expect(recognition.stop).not.toHaveBeenCalled();
    act(() => recognition.onspeechstart?.());
    emitResult(
      { text: "The streetlight is out near Majestic bus station.", final: true },
      { text: "It has been out", final: false },
    );
    expect(result.current.transcript.interim).toBe("It has been out");
    act(() => result.current.stop());
    emitResult(
      { text: "The streetlight is out near Majestic bus station.", final: true },
      { text: "It has been out since yesterday evening.", final: true },
    );
    act(() => recognition.onend?.());
    expect(onCaptured).toHaveBeenCalledExactlyOnceWith(
      "The streetlight is out near Majestic bus station. It has been out since yesterday evening.",
    );
  });

  it("keeps the finalized prefix when the browser updates only the interim suffix", () => {
    const { recognition, result, emitResult } = setup();
    emitResult({ text: "Water near Cubbon Park.", final: true }, { text: "Please", final: false });
    const unchanged = { isFinal: true, get 0(): { transcript: string } { throw new Error("unchanged final was read again"); } };
    act(() => recognition.onresult?.({ resultIndex: 1, results: [
      unchanged, { isFinal: false, 0: { transcript: "Please send help." } },
    ] }));
    expect(result.current.transcript).toEqual({ final: "Water near Cubbon Park.", interim: "Please send help." });
  });

  it("preserves words visible at Stop when the browser retracts interim text without replacement", () => {
    const { recognition, result, onCaptured, emitResult } = setup();
    emitResult({ text: "Water near Cubbon Park.", final: true }, { text: "Please send help.", final: false });
    act(() => result.current.stop());
    act(() => recognition.onresult?.({ resultIndex: 1, results: [
      { isFinal: true, 0: { transcript: "Water near Cubbon Park." } },
    ] }));
    act(() => recognition.onend?.());
    expect(onCaptured).toHaveBeenCalledExactlyOnceWith("Water near Cubbon Park. Please send help.");
  });

  it("stops immediately and keeps interim text if the browser ends without a final result", () => {
    const { recognition, onCaptured, result, emitResult } = setup();
    emitResult({ text: "Captured words", final: false });
    act(() => result.current.stop());
    act(() => result.current.stop());
    expect(recognition.stop).toHaveBeenCalledOnce();
    expect(result.current.status).toBe("processing");
    const end = recognition.onend;
    act(() => {
      end?.();
      end?.();
    });
    expect(onCaptured).toHaveBeenCalledExactlyOnceWith("Captured words");
    expect(result.current.status).toBe("completed");
    expect(result.current.error).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the currently visible transcript if the service stalls during processing", () => {
    const { recognition, onCaptured, result, emitResult } = setup();
    emitResult({ text: "Words captured so far", final: false });
    act(() => result.current.stop());
    act(() => result.current.keepCaptured());
    expect(recognition.abort).toHaveBeenCalledOnce();
    expect(onCaptured).toHaveBeenCalledExactlyOnceWith("Words captured so far");
    expect(result.current.status).toBe("completed");
    expect(result.current.error).toBe("");
  });

  it.each(["end", "no-speech", "aborted"])("treats empty manual stop as completion on %s", (event) => {
    const { recognition, onCaptured, result } = setup();
    act(() => result.current.stop());
    act(() => event === "end" ? recognition.onend?.() : recognition.onerror?.({ error: event }));
    expect(result.current.status).toBe("completed");
    expect(result.current.error).toBe("");
    expect(onCaptured).not.toHaveBeenCalled();
  });

  it.each(["end", "no-speech"])("reports silence on %s during automatic completion", (event) => {
    const { recognition, onCaptured, result } = setup();
    act(() => event === "end" ? recognition.onend?.() : recognition.onerror?.({ error: event }));
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toMatch(/No speech was detected/);
    expect(onCaptured).not.toHaveBeenCalled();
  });

  it.each([
    ["network", /could not connect/],
    ["not-allowed", /Microphone permission was denied/],
    ["audio-capture", /No microphone is available/],
    ["aborted", /recognition stopped/],
  ] as const)("preserves captured text and reports %s distinctly", (error, message) => {
    const { recognition, onCaptured, result, emitResult } = setup();
    emitResult({ text: "Latest captured words", final: false });
    const end = recognition.onend;
    act(() => {
      recognition.onerror?.({ error });
      end?.();
    });
    expect(result.current.status).toBe("idle");
    expect(result.current.error).toMatch(message);
    expect(onCaptured).toHaveBeenCalledExactlyOnceWith("Latest captured words");
  });

  it.each(["cancel", "unmount"])("detaches handlers and aborts on %s", (action) => {
    const { recognition, onCaptured, result, unmount, emitResult } = setup();
    emitResult({ text: "Discarded words", final: false });
    const end = recognition.onend;
    act(() => {
      if (action === "cancel") result.current.cancel();
      else unmount();
      end?.();
    });
    expect(recognition.onend).toBeNull();
    expect(recognition.onresult).toBeNull();
    expect(recognition.abort).toHaveBeenCalledOnce();
    expect(onCaptured).not.toHaveBeenCalled();
  });
});

function setupLocal(locale = "en-IN", initial: "available" | "downloadable" | "unavailable" = "available") {
  class Recognition {
    static available = vi.fn().mockResolvedValue(initial);
    static install = vi.fn().mockResolvedValue(true);
    get processLocally() { return this.local; }
    set processLocally(value: boolean) { this.local = value; }
    private local = false;
    lang = "";
    interimResults = false;
    onend?: () => void;
    onaudiostart?: () => void;
    onresult?: (event: { results: { isFinal: boolean; 0: { transcript: string } }[] }) => void;
    onerror?: (event: { error: string }) => void;
    start = vi.fn();
    stop = vi.fn();
    abort = vi.fn();
    constructor() { instances.push(this); }
  }
  const instances: Recognition[] = [];
  vi.stubGlobal("SpeechRecognition", Recognition);
  const onCaptured = vi.fn();
  const { result } = renderHook(() => useSpeechRecognition(locale, onCaptured));
  return { Recognition, instances, onCaptured, result };
}

describe("optional on-device recognition", () => {
  it.each(["en-IN", "hi-IN"])("uses an installed pack for %s without asking to install it", async (locale) => {
    const { Recognition, instances, result, onCaptured } = setupLocal(locale);
    await waitFor(() => expect(result.current.packStatus).toBe("available"));
    expect(Recognition.available).toHaveBeenCalledWith({ langs: [locale], processLocally: true });
    expect(Recognition.install).not.toHaveBeenCalled();
    expect(instances).toHaveLength(0);
    act(() => result.current.start());
    expect(instances[0]).toMatchObject({ processLocally: true, lang: locale, interimResults: true });
    act(() => instances[0].onresult?.({ results: [{ isFinal: false, 0: { transcript: "Captured locally" } }] }));
    expect(result.current.transcript.interim).toBe("Captured locally");
    act(() => instances[0].onend?.());
    expect(onCaptured).toHaveBeenCalledExactlyOnceWith("Captured locally");
  });

  it("retains browser recognition for Kannada", () => {
    const { Recognition, instances, result } = setupLocal("kn-IN");
    act(() => result.current.start());
    expect(instances[0]).toMatchObject({ processLocally: false, lang: "kn-IN" });
    expect(Recognition.available).not.toHaveBeenCalled();
    expect(Recognition.install).not.toHaveBeenCalled();
  });

  it("uses browser recognition until the user explicitly requests an available download", async () => {
    const { Recognition, instances, result } = setupLocal("hi-IN", "downloadable");
    await waitFor(() => expect(result.current.packStatus).toBe("downloadable"));
    expect(Recognition.install).not.toHaveBeenCalled();
    act(() => result.current.start());
    expect(instances[0].processLocally).toBe(false);
    act(() => result.current.cancel());
    Recognition.available.mockResolvedValue("available");
    await act(async () => { await result.current.downloadPack(); });
    expect(Recognition.install).toHaveBeenCalledExactlyOnceWith({ langs: ["hi-IN"], processLocally: true });
    expect(result.current.packStatus).toBe("available");
    act(() => result.current.start());
    expect(instances[1].processLocally).toBe(true);
  });

  it.each(["declined", "rejected", "not ready"])("keeps browser recognition when installation is %s", async (failure) => {
    const { Recognition, instances, result } = setupLocal("en-IN", "downloadable");
    await waitFor(() => expect(result.current.packStatus).toBe("downloadable"));
    if (failure === "declined") Recognition.install.mockResolvedValue(false);
    if (failure === "rejected") Recognition.install.mockRejectedValue(new DOMException("Blocked", "NotAllowedError"));
    await act(async () => { await result.current.downloadPack(); });
    expect(result.current.packStatus).toBe("downloadable");
    expect(result.current.packError).toMatch(/could not be set up/);
    act(() => result.current.start());
    expect(instances[0].processLocally).toBe(false);
  });

  it("retries once in browser mode after the local session has disconnected", async () => {
    const { instances, result } = setupLocal();
    await waitFor(() => expect(result.current.packStatus).toBe("available"));
    act(() => result.current.start());
    act(() => instances[0].onerror?.({ error: "language-not-supported" }));
    expect(instances).toHaveLength(1);
    act(() => instances[0].onend?.());
    expect(instances).toHaveLength(2);
    expect(instances[1]).toMatchObject({ processLocally: false, lang: "en-IN", interimResults: true });
    expect(result.current.browserFallback).toBe(true);
    act(() => instances[1].onerror?.({ error: "network" }));
    expect(instances).toHaveLength(2);
    expect(result.current.error).toMatch(/could not connect/);
  });

  it("keeps locally captured words and allows a browser retry after losing local capability", async () => {
    const { instances, result, onCaptured } = setupLocal();
    await waitFor(() => expect(result.current.packStatus).toBe("available"));
    act(() => result.current.start());
    act(() => instances[0].onresult?.({ results: [{ isFinal: false, 0: { transcript: "Keep these words" } }] }));
    act(() => instances[0].onerror?.({ error: "service-not-allowed" }));
    expect(instances).toHaveLength(1);
    expect(onCaptured).toHaveBeenCalledExactlyOnceWith("Keep these words");
    expect(result.current.packStatus).toBe("unavailable");
    act(() => result.current.start());
    expect(instances[1].processLocally).toBe(false);
  });

  it("preserves captured words without restarting after microphone permission is denied", async () => {
    const { instances, result, onCaptured } = setupLocal();
    await waitFor(() => expect(result.current.packStatus).toBe("available"));
    act(() => result.current.start());
    act(() => instances[0].onresult?.({ results: [{ isFinal: false, 0: { transcript: "Existing words" } }] }));
    act(() => instances[0].onerror?.({ error: "not-allowed" }));
    act(() => instances[0].onend?.());
    expect(instances).toHaveLength(1);
    expect(onCaptured).toHaveBeenCalledExactlyOnceWith("Existing words");
    expect(result.current.error).toMatch(/permission was denied/);
  });
});
