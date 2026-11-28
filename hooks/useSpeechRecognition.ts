import { useEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const messages: Record<string, string> = {
  "not-allowed": "Microphone permission was denied. You can type your report.",
  "service-not-allowed": "Speech recognition permission was denied. You can type your report.",
  "audio-capture": "No microphone is available. You can type your report.",
  "language-not-supported": "This browser cannot recognize the selected language. You can type your report.",
  "no-speech": "No speech was detected. Try again or type your report.",
  network: "The speech service could not connect. Try again or type your report.",
};

type Status = "idle" | "starting" | "listening" | "stopping";

const SILENCE_MS = 1500;
const FINAL_RESULT_TIMEOUT_MS = 15000;
const interrupted = "Speech recognition stopped. Try again or type your report.";
const finishFailed = "Could not finish speech recognition. You can type your report.";

type Session = {
  stop: () => void;
  release: (abort: boolean) => void;
};

export function useSpeechRecognition(locale: string, onFinal: (text: string) => void) {
  const session = useRef<Session | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [transcript, setTranscript] = useState({ final: "", interim: "" });
  const [error, setError] = useState("");

  useEffect(() => () => session.current?.release(true), []);

  function cancel() {
    session.current?.release(true);
    setStatus("idle");
    setTranscript({ final: "", interim: "" });
    setError("");
  }

  function start() {
    if (session.current) return;
    const browser = window as RecognitionWindow;
    const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Constructor) {
      setError("Speech recognition is unavailable in this browser. You can type your report.");
      return;
    }

    setError("");
    setTranscript({ final: "", interim: "" });
    try {
      const recognition = new Constructor();
      let final = "";
      let speechActive = false;
      let detectedSpeech = false;
      let stopping = false;
      let timer: number | undefined;
      const clearTimer = () => window.clearTimeout(timer);
      const active: Session = {
        release(abort) {
          if (session.current !== active) return;
          session.current = null;
          clearTimer();
          recognition.onstart = null;
          recognition.onspeechstart = null;
          recognition.onspeechend = null;
          recognition.onresult = null;
          recognition.onerror = null;
          recognition.onend = null;
          if (abort) recognition.abort();
        },
        stop() {
          if (session.current !== active || stopping) return;
          stopping = true;
          clearTimer();
          setStatus("stopping");
          timer = window.setTimeout(() => finish(finishFailed, true), FINAL_RESULT_TIMEOUT_MS);
          try {
            recognition.stop();
          } catch {
            finish(finishFailed, true);
          }
        },
      };
      function finish(message: string, abort = false) {
        if (session.current !== active) return;
        active.release(abort);
        setStatus("idle");
        setTranscript({ final: "", interim: "" });
        setError(message);
        if (final) onFinal(final);
      }

      session.current = active;
      recognition.lang = locale;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onstart = () => {
        if (session.current === active && !stopping) setStatus("listening");
      };
      recognition.onspeechstart = () => {
        if (session.current !== active || stopping) return;
        detectedSpeech = true;
        speechActive = true;
        clearTimer();
      };
      recognition.onspeechend = () => {
        if (session.current !== active || stopping || !speechActive) return;
        speechActive = false;
        // Transcript delivery can lag behind speech. Only native activity events arm this timer.
        timer = window.setTimeout(active.stop, SILENCE_MS);
      };
      recognition.onresult = ({ results }) => {
        if (session.current !== active) return;
        const all = Array.from(results);
        final = all.filter((result) => result.isFinal).map((result) => result[0].transcript.trim()).join(" ").trim();
        const interim = all.filter((result) => !result.isFinal).map((result) => result[0].transcript.trim()).join(" ");
        setTranscript({ final, interim });
      };
      recognition.onerror = ({ error }) => finish(messages[error] ?? interrupted);
      recognition.onend = () => {
        if (stopping && final) finish("");
        else finish(detectedSpeech || final ? interrupted : messages["no-speech"]);
      };
      setStatus("starting");
      recognition.start();
    } catch (failure) {
      cancel();
      setError(failure instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(failure.name)
        ? messages["not-allowed"] : "Could not start speech recognition. You can type your report.");
    }
  }

  function stop() {
    if (status === "listening") session.current?.stop();
  }

  return { start, stop, cancel, status, transcript, error };
}
