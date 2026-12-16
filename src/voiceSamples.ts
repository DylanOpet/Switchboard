import { voices } from "./model";

// Public, prerecorded samples from the OpenAI Live playground's voice picker.
// No profile field, user-entered string or API key is part of a media URL.
type Voice = (typeof voices)[number];
const samples: Record<Voice, [string, string, "flac" | "wav"]> = {
  Marin: ["North American", "Lively and sincere", "flac"],
  Cedar: ["North American", "Bright and open", "flac"],
  Alloy: ["North American", "Clear and even", "flac"],
  Ash: ["North American", "Relaxed and assured", "flac"],
  Coral: ["North American", "Easygoing", "flac"],
  Sage: ["North American", "Confident and upbeat", "flac"],
  Verse: ["North American", "Calm and reassuring", "flac"],
  Halo: ["British", "", "wav"],
  Willow: ["Irish", "Bright and expressive", "wav"],
  Meridian: ["North American", "Steady and measured", "wav"],
  Gleam: ["North American", "Warm and conversational", "wav"],
  Pearl: ["Australian", "", "wav"],
  Quartz: ["Australian", "Warm and conversational", "wav"],
  Ripple: ["Australian", "Warm and conversational", "wav"],
  Stone: ["Irish", "Calm and precise", "wav"],
  Vesper: ["British", "Clear and direct", "wav"],
  Delta: ["Southern US", "Warm and easygoing", "wav"],
  Cinder: ["Southern US", "Steady and grounded", "wav"],
};

export const voiceSamples = voices.map((label) => {
  const [accent, style, format] = samples[label];
  const value = label.toLowerCase();
  return {
    label,
    value,
    description: [accent, style].filter(Boolean).join(" · "),
    url: `https://cdn.openai.com/API/voice-previews/${value}.${format}`,
  };
});
