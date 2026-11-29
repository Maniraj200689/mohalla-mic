import type { ComplaintLanguage } from "../types/complaint";

const landmarkPatterns: Record<ComplaintLanguage, RegExp> = {
  en: /\b(?:near|next to|opposite|in front of|beside)\s+(?:the\s+)?([^,.!?;।]+?)(?=\s+(?:is|are|has|have|was|were|and|but|with|since|today|yesterday|for the last)\b|[,.!?;।]|$)/iu,
  hi: /([^,.!?;।]+?)\s+(?:के पास|के सामने|के बगल में|के नज़दीक|के नजदीक)(?=\s|[,.!?;।]|$)/u,
  kn: /([^,.!?;]+?)\s+(?:ಬಳಿಯ|ಬಳಿ|ಹತ್ತಿರ|ಎದುರು|ಪಕ್ಕದಲ್ಲಿ)(?=\s|[,.!?;]|$)/u,
};

const privateReferences = [
  /\b(?:my|our|your|his|her|their|someone['’]s)\s+(?:house|home|flat|apartment|residence)\b/iu,
  /(?<![\p{L}\p{M}])(?:मेरे|मेरा|मेरी|हमारे|हमारा|हमारी|अपने|अपना|अपनी)\s+(?:घर|मकान|फ्लैट)(?![\p{L}\p{M}])/u,
  /(?<![\p{L}\p{M}])(?:ನನ್ನ|ನಮ್ಮ|ನಿಮ್ಮ|ಅವರ)\s+(?:ಮನೆ|ಫ್ಲಾಟ್)/u,
];

export function isPrivateLandmark(text: string): boolean {
  const normalized = text.normalize("NFC");
  return privateReferences.some((pattern) => pattern.test(normalized));
}

export function extractLandmark(text: string, language: ComplaintLanguage): string {
  const normalized = text.normalize("NFC");
  const nativeMatches = [...normalized.matchAll(new RegExp(landmarkPatterns[language], language === "en" ? "giu" : "gu"))];
  const matches = nativeMatches.length || language === "en"
    ? nativeMatches
    : [...normalized.matchAll(new RegExp(landmarkPatterns.en, "giu"))];
  const candidate = matches.length === 1 ? matches[0][1].trim() : "";
  return isPrivateLandmark(candidate) ? "" : candidate;
}
