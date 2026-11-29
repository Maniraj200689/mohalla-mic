import type { ComplaintCategory } from "../types/complaint";

const keywords: Record<ComplaintCategory, string[]> = {
  garbage: ["garbage", "trash", "rubbish", "waste", "litter", "kachra", "कचरा", "कचरे", "कूड़ा", "कूड़े", "कूड़ा", "कूड़े", "ಕಸ", "ಕಸದ", "ತ್ಯಾಜ್ಯ"],
  water: ["water", "pipe burst", "burst pipe", "pipe leaking", "pipe is leaking", "paani", "पानी", "जल", "पाइप फट", "ನೀರು", "ನೀರಿನ", "ನೀರಿಗೆ", "ನೀರೂ"],
  streetlight: ["streetlight", "streetlights", "street light", "street lights", "street-light", "street-lights", "स्ट्रीट लाइट", "सड़क की बत्ती", "बत्ती नहीं जल", "ಬೀದಿ ದೀಪ", "ಬೀದಿ ದೀಪಗಳು", "ಬೀದಿದೀಪ"],
};

const categoryPatterns = (Object.keys(keywords) as ComplaintCategory[]).map((category) => ({
  category,
  pattern: new RegExp(`(?:^|[^\\p{L}\\p{M}\\p{N}])(?:${keywords[category].join("|").normalize("NFC")})(?=$|[^\\p{L}\\p{M}\\p{N}])`, "u"),
}));

export function categorize(text: string): ComplaintCategory | null {
  const normalized = text.normalize("NFC").toLowerCase().replace(/\s+/g, " ");
  const matches = categoryPatterns.filter(({ pattern }) => pattern.test(normalized));
  return matches.length === 1 ? matches[0].category : null;
}
