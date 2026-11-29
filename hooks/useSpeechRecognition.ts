import { useEffect, useLayoutEffect, useRef, useState } from "react";

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  processLocally?: boolean;
  onaudiostart: (() => void) | null;
  onaudioend: (() => void) | null;
  onspeechstart: ((event: Event) => void) | null;
  onspeechend: ((event: Event) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: { resultIndex?: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type LocalAvailability = "available" | "downloadable" | "downloading" | "unavailable";
type LocalOptions = { langs: string[]; processLocally: true };
type RecognitionConstructor = {
  new (): Recognition;
  available?: (options: LocalOptions) => Promise<LocalAvailability>;
  install?: (options: LocalOptions) => Promise<boolean>;
};
type RecognitionWindow = Window & {
  SpeechRecognition?: RecognitionConstructor;
  webkitSpeechRecognition?: RecognitionConstructor;
};

function getRecognitionConstructor() {
  const browser = window as RecognitionWindow;
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

const localLocales = new Set(["en-IN", "hi-IN"]);
const localFailure = new Set(["language-not-supported", "service-not-allowed", "network"]);

const messages: Record<string, string> = {
  "not-allowed": "Microphone permission was denied. Allow microphone access in your browser settings or type your report.",
  "service-not-allowed": "Speech recognition permission was denied. You can type your report.",
  "audio-capture": "No microphone is available. You can type your report.",
  "language-not-supported": "This browser cannot recognize the selected language. You can type your report.",
  "no-speech": "No speech was detected. Try again or type your report.",
  network: "The speech service could not connect. Try again or type your report.",
};

type Status = "idle" | "starting" | "listening" | "processing" | "completed";

const interrupted = "Speech recognition stopped. Try again or type your report.";
const finishFailed = "Could not finish speech recognition. You can type your report.";

type Session = {
  stop: () => void;
  keepCaptured: () => void;
  release: (abort: boolean) => void;
};

export function useSpeechRecognition(locale: string, onCaptured: (text: string) => void) {
  const session = useRef<Session | null>(null);
  const firstInterimReceivedAt = useRef<number | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [transcript, setTranscript] = useState({ final: "", interim: "" });
  const [error, setError] = useState("");
  const [listeningSince, setListeningSince] = useState(0);
  const capability = useRef<{ locale: string; status: LocalAvailability } | null>(null);
  const [pack, setPack] = useState<{ locale: string; status: LocalAvailability } | null>(null);
  const [packError, setPackError] = useState("");
  const [browserFallback, setBrowserFallback] = useState(false);
  const packStatus = pack?.locale === locale ? pack.status : "unavailable";

  useEffect(() => {
    const current = { locale, status: "unavailable" as LocalAvailability };
    capability.current = current;
    const Constructor = getRecognitionConstructor();
    if (localLocales.has(locale) && Constructor?.available && "processLocally" in Constructor.prototype) {
      const options: LocalOptions = { langs: [locale], processLocally: true };
      void (async () => {
        try {
          const status = await Constructor.available?.(options);
          if (capability.current !== current || !status) return;
          current.status = status === "downloadable" && !Constructor.install ? "unavailable" : status;
          setPack({ ...current });
        } catch { /* Browser recognition remains available if capability checking fails. */ }
      })();
    }
    return () => {
      capability.current = null;
      session.current?.release(true);
    };
  }, [locale]);

  async function downloadPack() {
    const current = capability.current;
    const Constructor = getRecognitionConstructor();
    if (current?.locale !== locale || current.status !== "downloadable" || session.current
      || !Constructor?.install || !Constructor.available) return;

    current.status = "downloading";
    setPack({ ...current });
    setPackError("");
    const options: LocalOptions = { langs: [locale], processLocally: true };
    try {
      // Call install directly in the button event to retain Chrome's user activation.
      if (!await Constructor.install(options) || await Constructor.available(options) !== "available") {
        throw new Error("Language pack is not ready");
      }
      if (capability.current !== current) return;
      current.status = "available";
    } catch {
      if (capability.current !== current) return;
      current.status = "downloadable";
      setPackError("The language pack could not be set up. Retry the download or use browser recognition.");
    }
    setPack({ ...current });
  }

  useLayoutEffect(() => {
    if (!transcript.interim || firstInterimReceivedAt.current === null) return;
    performance.measure("mohalla-mic:interim-event-to-render", { start: firstInterimReceivedAt.current });
    firstInterimReceivedAt.current = null;
  }, [transcript]);

  function cancel() {
    session.current?.release(true);
    setStatus("idle");
    setTranscript({ final: "", interim: "" });
    setError("");
  }

  function start() {
    if (session.current) return;
    const Constructor = getRecognitionConstructor();
    if (!Constructor) {
      setError("Speech recognition is unavailable in this browser. You can type your report.");
      return;
    }

    setError("");
    setTranscript({ final: "", interim: "" });
    setBrowserFallback(false);
    setStatus("starting");
    const requestedAt = performance.now();
    const current = capability.current;
    const RecognitionClass = Constructor;

    function markLocalUnavailable() {
      if (current && capability.current === current) {
        current.status = "unavailable";
        setPack({ ...current });
      }
    }

    function fallBack() {
      markLocalUnavailable();
      setStatus("starting");
      setBrowserFallback(true);
      begin(false);
    }

    function begin(local: boolean) {
      try {
        const recognition = new RecognitionClass();
        if (local) recognition.processLocally = true;
        let retryInBrowser = false;
        let captured = { final: "", interim: "" };
        let stopRequested = false;
        let processing = false;
        let audioStarted = false;
        let speechStartedAt: number | undefined;
        let speechEndedAt: number | undefined;
        const finalSegments: string[] = [];
        let pendingStop: { interim: string; finalCount: number } | undefined;
        let sawInterim = false;
        const active: Session = {
          release(abort) {
            if (session.current !== active) return;
            session.current = null;
            recognition.onaudiostart = null;
            recognition.onaudioend = null;
            recognition.onspeechstart = null;
            recognition.onspeechend = null;
            recognition.onresult = null;
            recognition.onerror = null;
            recognition.onend = null;
            if (abort) {
              try { recognition.abort(); } catch { /* The browser may have already closed the session. */ }
            }
          },
          keepCaptured() {
            if (session.current !== active) return;
            stopRequested = true;
            finish("", true);
          },
          stop() {
            if (session.current !== active || stopRequested) return;
            stopRequested = true;
            pendingStop = { interim: captured.interim, finalCount: finalSegments.length };
            showProcessing();
            try {
              recognition.stop();
            } catch {
              finish(finishFailed, true);
            }
          },
        };
        function showProcessing() {
          if (session.current !== active) return;
          processing = true;
          setStatus("processing");
        }

        function finish(message: string, abort = false) {
          if (session.current !== active) return;
          active.release(abort);
          const fallback = pendingStop?.finalCount === finalSegments.length ? pendingStop.interim : "";
          const text = [captured.final, captured.interim || fallback].filter(Boolean).join(" ");
          setStatus(!message && (text || stopRequested) ? "completed" : "idle");
          setTranscript({ final: "", interim: "" });
          setError(message);
          if (text) onCaptured(text);
        }

        session.current = active;
        recognition.lang = locale;
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onaudiostart = () => {
          if (session.current !== active || audioStarted) return;
          audioStarted = true;
          performance.measure("mohalla-mic:click-to-audio-start", { start: requestedAt });
          if (!processing) {
            setListeningSince(performance.now());
            setStatus("listening");
          }
        };
        recognition.onaudioend = showProcessing;
        recognition.onspeechstart = (event) => { speechStartedAt = event?.timeStamp ?? performance.now(); };
        recognition.onspeechend = (event) => { speechEndedAt = event?.timeStamp ?? performance.now(); };
        recognition.onresult = ({ resultIndex = 0, results }) => {
          if (session.current !== active) return;
          const receivedAt = performance.now();
          const previousFinalCount = finalSegments.length;
          const retained = Math.min(previousFinalCount, resultIndex, results.length);
          finalSegments.length = retained;
          // Web Speech final results form a stable prefix. Rebuild the interim suffix
          // from each snapshot because the provider can rewrite or remove it.
          let index = retained;
          for (; index < results.length && results[index].isFinal; index++) {
            finalSegments.push(results[index][0].transcript.trim());
          }
          const interim: string[] = [];
          for (; index < results.length; index++) interim.push(results[index][0].transcript.trim());
          captured = {
            final: retained === finalSegments.length && retained === previousFinalCount
              ? captured.final : finalSegments.filter(Boolean).join(" "),
            interim: interim.filter(Boolean).join(" "),
          };
          if (stopRequested && captured.interim) {
            pendingStop = { interim: captured.interim, finalCount: finalSegments.length };
          }
          if (captured.interim && !sawInterim) {
            sawInterim = true;
            firstInterimReceivedAt.current = receivedAt;
          }
          if (captured.interim && speechStartedAt !== undefined) {
            if (speechStartedAt <= receivedAt) {
              performance.measure("mohalla-mic:speech-start-to-interim", { start: speechStartedAt, end: receivedAt });
            }
            speechStartedAt = undefined;
          }
          if (finalSegments.length > previousFinalCount && speechEndedAt !== undefined) {
            if (speechEndedAt <= receivedAt) {
              performance.measure("mohalla-mic:speech-end-to-final", { start: speechEndedAt, end: receivedAt });
            }
            speechEndedAt = undefined;
          }
          setTranscript(captured);
        };
        recognition.onerror = ({ error }) => {
          if (session.current !== active) return;
          if (local && localFailure.has(error)) {
            if (!stopRequested && !captured.final && !captured.interim) {
              // Wait for the native session to disconnect before requesting the mic again.
              retryInBrowser = true;
              return;
            }
            markLocalUnavailable();
            finish("On-device recognition became unavailable. Retry with browser recognition or type your report.");
            return;
          }
          const expectedStop = stopRequested && (error === "aborted" || error === "no-speech");
          finish(expectedStop ? "" : messages[error] ?? interrupted);
        };
        recognition.onend = () => {
          if (session.current !== active) return;
          if (retryInBrowser && !stopRequested && !captured.final && !captured.interim) {
            active.release(false);
            fallBack();
            return;
          }
          finish(stopRequested || captured.final || captured.interim ? "" : messages["no-speech"]);
        };
        recognition.start();
      } catch (failure) {
        cancel();
        if (local && failure instanceof DOMException && failure.name === "NotSupportedError") {
          fallBack();
          return;
        }
        setError(failure instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(failure.name)
          ? messages["not-allowed"] : "Could not start speech recognition. You can type your report.");
      }
    }

    begin(current?.locale === locale && current.status === "available");
  }

  function stop() {
    session.current?.stop();
  }

  function keepCaptured() {
    session.current?.keepCaptured();
  }

  return { start, stop, keepCaptured, cancel, status, transcript, error, listeningSince, packStatus, packError, downloadPack, browserFallback };
}
