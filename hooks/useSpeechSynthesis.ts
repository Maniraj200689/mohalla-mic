import { useEffect, useRef, useState } from "react";

const VOICE_LOAD_TIMEOUT_MS = 2000;

function normalizeLocale(locale: string) {
  return locale.toLowerCase().replaceAll("_", "-");
}

export function useSpeechSynthesis() {
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const retry = useRef<((timedOut: boolean) => void) | null>(null);
  const loadTimeout = useRef<number | undefined>(undefined);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const engine = window.speechSynthesis;
    if (!engine || typeof window.SpeechSynthesisUtterance !== "function") return;
    const onVoicesChanged = () => retry.current?.(false);
    engine.addEventListener("voiceschanged", onVoicesChanged);
    engine.getVoices();
    return () => {
      engine.removeEventListener("voiceschanged", onVoicesChanged);
      retry.current = null;
      window.clearTimeout(loadTimeout.current);
      if (active.current) {
        active.current = null;
        engine.cancel();
      }
    };
  }, []);

  function clearVoiceWait() {
    retry.current = null;
    window.clearTimeout(loadTimeout.current);
  }

  function stop() {
    clearVoiceWait();
    if (active.current) {
      active.current = null;
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
    setError("");
  }

  function speak(text: string, locale: string) {
    const requestedAt = performance.now();
    stop();
    const engine = window.speechSynthesis;
    if (!engine || typeof window.SpeechSynthesisUtterance !== "function") {
      setError("Read-back is unavailable. You can review the written summary.");
      return;
    }
    const requestedLocale = normalizeLocale(locale);
    const language = requestedLocale.split("-")[0];
    function play(engine: SpeechSynthesis, timedOut: boolean) {
      const voices = engine.getVoices();
      if (voices.length === 0 && !timedOut) return false;
      clearVoiceWait();
      const matching = voices.filter((item) => normalizeLocale(item.lang).split("-")[0] === language);
      const exact = matching.filter((item) => normalizeLocale(item.lang) === requestedLocale);
      const candidates = exact.length ? exact : matching;
      const voice = candidates.find((item) => item.localService && item.default)
        ?? candidates.find((item) => item.localService)
        ?? candidates.find((item) => item.default)
        ?? candidates[0];
      if (!voice) {
        setSpeaking(false);
        setError("No voice is available for this language. You can review the written summary.");
        return true;
      }
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = voice.lang;
      utterance.voice = voice;
      utterance.rate = 0.95;
      utterance.onstart = () => {
        if (active.current === utterance) {
          performance.measure("mohalla-mic:read-back-to-playback", { start: requestedAt });
        }
      };
      const finish = (message: string) => {
        if (active.current !== utterance) return;
        active.current = null;
        setSpeaking(false);
        setError(message);
      };
      utterance.onend = () => finish("");
      utterance.onerror = () => finish("Read-back could not finish. You can review the written summary.");
      active.current = utterance;
      setSpeaking(true);
      engine.speak(utterance);
      return true;
    }

    function tryPlay(engine: SpeechSynthesis, timedOut: boolean) {
      try {
        return play(engine, timedOut);
      } catch {
        stop();
        setError("Read-back could not start. You can review the written summary.");
        return true;
      }
    }

    if (tryPlay(engine, false)) return;
    setSpeaking(true);
    retry.current = (timedOut) => tryPlay(engine, timedOut);
    loadTimeout.current = window.setTimeout(() => retry.current?.(true), VOICE_LOAD_TIMEOUT_MS);
  }

  return { speak, stop, speaking, error };
}
