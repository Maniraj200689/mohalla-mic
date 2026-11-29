"use client";

import { useId } from "react";
import { usePathname } from "next/navigation";
import { usePreferences } from "@/components/layout/preferences-provider";
import { Button, Card } from "@/components/ui";
import { useSpeechSynthesis } from "@/hooks/useSpeechSynthesis";
import type { WeeklyBriefData } from "@/lib/weeklyBrief";
import type { ComplaintLanguage } from "@/types/complaint";

const copy = {
  en: {
    heading: "Weekly voice summary",
    play: "Play weekly summary",
    stop: "Stop weekly summary",
    active: "Voice playback requested.",
    error: "The summary could not be played. You can read it below.",
    empty: "No complaints are recorded in this neighbourhood yet.",
  },
  hi: {
    heading: "साप्ताहिक सारांश सुनें",
    play: "साप्ताहिक सारांश चलाएँ",
    stop: "साप्ताहिक सारांश रोकें",
    active: "सारांश चलाने का अनुरोध किया गया है।",
    error: "सारांश चलाया नहीं जा सका। आप इसे नीचे पढ़ सकते हैं।",
    empty: "इस मोहल्ले में अभी तक कोई शिकायत दर्ज नहीं हुई है।",
  },
  kn: {
    heading: "ವಾರದ ಸಾರಾಂಶವನ್ನು ಆಲಿಸಿ",
    play: "ವಾರದ ಸಾರಾಂಶವನ್ನು ಚಾಲನೆ ಮಾಡಿ",
    stop: "ವಾರದ ಸಾರಾಂಶವನ್ನು ನಿಲ್ಲಿಸಿ",
    active: "ಸಾರಾಂಶವನ್ನು ಓದುವಂತೆ ಕೇಳಲಾಗಿದೆ.",
    error: "ಸಾರಾಂಶವನ್ನು ಓದಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ನೀವು ಅದನ್ನು ಕೆಳಗೆ ಓದಬಹುದು.",
    empty: "ಈ ನೆರೆಹೊರೆಯಲ್ಲಿ ಇನ್ನೂ ಯಾವುದೇ ದೂರು ದಾಖಲಾಗಿಲ್ಲ.",
  },
};

function formatSummary({ statistics }: WeeklyBriefData, language: ComplaintLanguage) {
  const {
    reportsLast7Days, verificationRoundsStartedLast7Days, verificationRoundsCompletedLast7Days,
    verificationPassedLast7Days, verificationFailedLast7Days, openComplaints,
    awaitingVerification, verifiedFixed,
  } = statistics;

  if (openComplaints + awaitingVerification + verifiedFixed === 0) return copy[language].empty;

  if (language === "hi") {
    return `पिछले सात दिनों में पड़ोसियों की रिपोर्टों की संख्या ${reportsLast7Days} रही। सत्यापन के ${verificationRoundsStartedLast7Days} दौर शुरू हुए और ${verificationRoundsCompletedLast7Days} पूरे हुए। इनमें ${verificationPassedLast7Days} सफल रहे और ${verificationFailedLast7Days} असफल रहे। अभी ${openComplaints} शिकायतें खुली हैं, ${awaitingVerification} सत्यापन की प्रतीक्षा में हैं, और ${verifiedFixed} में समाधान की पुष्टि हो चुकी है।`;
  }
  if (language === "kn") {
    return `ಕಳೆದ ಏಳು ದಿನಗಳಲ್ಲಿ ನೆರೆಹೊರೆಯವರ ವರದಿಗಳ ಸಂಖ್ಯೆ ${reportsLast7Days}. ಪರಿಶೀಲನೆಯ ${verificationRoundsStartedLast7Days} ಸುತ್ತುಗಳು ಆರಂಭವಾದವು ಮತ್ತು ${verificationRoundsCompletedLast7Days} ಸುತ್ತುಗಳು ಪೂರ್ಣಗೊಂಡವು. ಅವುಗಳಲ್ಲಿ ${verificationPassedLast7Days} ಯಶಸ್ವಿಯಾದವು ಮತ್ತು ${verificationFailedLast7Days} ವಿಫಲವಾದವು. ಈಗ ${openComplaints} ದೂರುಗಳು ತೆರೆದಿವೆ, ${awaitingVerification} ದೂರುಗಳು ಪರಿಶೀಲನೆಗಾಗಿ ಕಾಯುತ್ತಿವೆ ಮತ್ತು ${verifiedFixed} ದೂರುಗಳು ಪರಿಹಾರಗೊಂಡಿರುವುದು ದೃಢಪಟ್ಟಿದೆ.`;
  }
  return `Neighbour reports in the past seven days: ${reportsLast7Days}. Verification rounds started: ${verificationRoundsStartedLast7Days}. Rounds completed: ${verificationRoundsCompletedLast7Days}, with ${verificationPassedLast7Days} passed and ${verificationFailedLast7Days} failed. Current complaints: ${openComplaints} open, ${awaitingVerification} awaiting verification, and ${verifiedFixed} verified fixed.`;
}

export function WeeklyBriefVoiceSummary({ brief }: { brief: WeeklyBriefData }) {
  const pathname = usePathname();
  const { language } = usePreferences();

  // Remount the player so the speech hook cancels both active and queued playback.
  return <SummaryPlayer key={JSON.stringify([pathname, language])} brief={brief} language={language} />;
}

function SummaryPlayer({ brief, language }: { brief: WeeklyBriefData; language: ComplaintLanguage }) {
  const headingId = useId();
  const { speak, stop, speaking, error } = useSpeechSynthesis();
  const localized = copy[language];
  const locale = `${language}-IN`;
  const summary = formatSummary(brief, language);

  return (
    <Card as="section" className="brief-empty" lang={locale} aria-labelledby={headingId}>
      <h2 id={headingId}>{localized.heading}</h2>
      <Button aria-disabled={speaking} onClick={() => { if (!speaking) speak(summary, locale); }}>
        {localized.play}
      </Button>{" "}
      <Button variant="secondary" aria-disabled={!speaking} onClick={() => { if (speaking) stop(); }}>
        {localized.stop}
      </Button>
      <div role="status">{error ? localized.error : speaking ? localized.active : ""}</div>
      <p>{summary}</p>
    </Card>
  );
}
