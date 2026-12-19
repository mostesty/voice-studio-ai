import type { RawVoiceEntry, VoiceGender, VoiceInfo } from '../types/tts';

export const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

export const MODEL_SIZE_ESTIMATES: Record<string, string> = {
  fp32: '~310 MB',
  fp16: '~160 MB',
  q8: '~86 MB',
  q4: '~65 MB',
  q4f16: '~80 MB',
};

const GRADE_RANK: Record<string, number> = {
  'A+': 13,
  A: 12,
  'A-': 11,
  'B+': 10,
  B: 9,
  'B-': 8,
  'C+': 7,
  C: 6,
  'C-': 5,
  'D+': 4,
  D: 3,
  'D-': 2,
  'F+': 1,
  F: 0,
};

export function formatAccent(language: string): string {
  switch (language) {
    case 'en-us':
      return 'American English';
    case 'en-gb':
      return 'British English';
    default:
      return language.toUpperCase();
  }
}

export function getGradeRank(grade: string): number {
  return GRADE_RANK[grade] ?? -1;
}

export function normalizeVoiceMap(rawMap: Record<string, RawVoiceEntry>): VoiceInfo[] {
  return Object.entries(rawMap)
    .map(([id, entry]) => ({
      id,
      name: entry.name,
      language: entry.language,
      accent: formatAccent(entry.language),
      gender: (entry.gender === 'Male' ? 'Male' : 'Female') as VoiceGender,
      traits: entry.traits,
      targetQuality: entry.targetQuality,
      overallGrade: entry.overallGrade,
    }))
    .sort((a, b) => {
      const rankDiff = getGradeRank(b.overallGrade) - getGradeRank(a.overallGrade);
      if (rankDiff !== 0) return rankDiff;
      return a.name.localeCompare(b.name);
    });
}

/**
 * Initial catalog matching kokoro-js v1.2.1's bundled VOICES export so the
 * Voice Library renders immediately before lazy-loading the 2MB engine chunk.
 * Once KokoroTTS.from_pretrained() resolves, this list is replaced directly
 * with `tts.voices` from the loaded model instance.
 */
const INITIAL_KOKORO_VOICES: Record<string, RawVoiceEntry> = {
  af_heart: { name: 'Heart', language: 'en-us', gender: 'Female', targetQuality: 'A', overallGrade: 'A' },
  af_alloy: { name: 'Alloy', language: 'en-us', gender: 'Female', targetQuality: 'B', overallGrade: 'C' },
  af_aoede: { name: 'Aoede', language: 'en-us', gender: 'Female', targetQuality: 'B', overallGrade: 'C+' },
  af_bella: { name: 'Bella', language: 'en-us', gender: 'Female', targetQuality: 'A', overallGrade: 'A-' },
  af_jessica: { name: 'Jessica', language: 'en-us', gender: 'Female', targetQuality: 'C', overallGrade: 'D' },
  af_kore: { name: 'Kore', language: 'en-us', gender: 'Female', targetQuality: 'B', overallGrade: 'C+' },
  af_nicole: { name: 'Nicole', language: 'en-us', gender: 'Female', targetQuality: 'B', overallGrade: 'B-' },
  af_nova: { name: 'Nova', language: 'en-us', gender: 'Female', targetQuality: 'B', overallGrade: 'C' },
  af_river: { name: 'River', language: 'en-us', gender: 'Female', targetQuality: 'C', overallGrade: 'D' },
  af_sarah: { name: 'Sarah', language: 'en-us', gender: 'Female', targetQuality: 'B', overallGrade: 'C+' },
  af_sky: { name: 'Sky', language: 'en-us', gender: 'Female', targetQuality: 'B', overallGrade: 'C-' },
  am_adam: { name: 'Adam', language: 'en-us', gender: 'Male', targetQuality: 'D', overallGrade: 'F+' },
  am_echo: { name: 'Echo', language: 'en-us', gender: 'Male', targetQuality: 'C', overallGrade: 'D' },
  am_eric: { name: 'Eric', language: 'en-us', gender: 'Male', targetQuality: 'C', overallGrade: 'D' },
  am_fenrir: { name: 'Fenrir', language: 'en-us', gender: 'Male', targetQuality: 'B', overallGrade: 'C+' },
  am_liam: { name: 'Liam', language: 'en-us', gender: 'Male', targetQuality: 'C', overallGrade: 'D' },
  am_michael: { name: 'Michael', language: 'en-us', gender: 'Male', targetQuality: 'B', overallGrade: 'C+' },
  am_onyx: { name: 'Onyx', language: 'en-us', gender: 'Male', targetQuality: 'C', overallGrade: 'D' },
  am_puck: { name: 'Puck', language: 'en-us', gender: 'Male', targetQuality: 'B', overallGrade: 'C+' },
  am_santa: { name: 'Santa', language: 'en-us', gender: 'Male', targetQuality: 'C', overallGrade: 'D-' },
  bf_alice: { name: 'Alice', language: 'en-gb', gender: 'Female', targetQuality: 'C', overallGrade: 'D' },
  bf_emma: { name: 'Emma', language: 'en-gb', gender: 'Female', targetQuality: 'B', overallGrade: 'B-' },
  bf_isabella: { name: 'Isabella', language: 'en-gb', gender: 'Female', targetQuality: 'B', overallGrade: 'C' },
  bf_lily: { name: 'Lily', language: 'en-gb', gender: 'Female', targetQuality: 'C', overallGrade: 'D' },
  bm_daniel: { name: 'Daniel', language: 'en-gb', gender: 'Male', targetQuality: 'C', overallGrade: 'D' },
  bm_fable: { name: 'Fable', language: 'en-gb', gender: 'Male', targetQuality: 'B', overallGrade: 'C' },
  bm_george: { name: 'George', language: 'en-gb', gender: 'Male', targetQuality: 'B', overallGrade: 'C' },
  bm_lewis: { name: 'Lewis', language: 'en-gb', gender: 'Male', targetQuality: 'C', overallGrade: 'D+' },
};

export const INITIAL_VOICES: VoiceInfo[] = normalizeVoiceMap(INITIAL_KOKORO_VOICES);

/**
 * Curated narration presets built solely on existing open-source Kokoro voices.
 * Native voices remain unchanged and retain their original IDs and names.
 */
export const VOICE_PRESETS: VoiceInfo[] = [
  {
    id: 'preset_brian_style',
    modelVoiceId: 'am_michael',
    name: 'Brian Style',
    language: 'en-us',
    accent: 'American English',
    gender: 'Male',
    targetQuality: 'B',
    overallGrade: 'C+',
    isPreset: true,
    description:
      'Mature, warm, confident narration preset for tutorials, storytelling, podcasts, and explainers. Based on Kokoro am_michael.',
    recommendedSpeed: 0.95,
    previewText:
      'Clear pacing turns complex ideas into stories people remember. This Brian Style narration preset runs locally in your browser using Kokoro’s open-source Michael voice, tuned for tutorials, podcasts, and explainers.',
  },
  {
    id: 'preset_brian_main',
    modelVoiceId: 'am_onyx',
    name: 'Brian (Main)',
    language: 'en-us',
    accent: 'American English',
    gender: 'Male',
    targetQuality: 'C',
    overallGrade: 'D',
    isPreset: true,
    description:
      'Deep, dark-toned, bass-heavy General American male narrator for rich, confident delivery. Backed by Kokoro am_onyx (distinct from Michael and Brian Style); not an exact replica of ElevenLabs Brian.',
    recommendedSpeed: 0.95,
    previewText:
      'Some stories deserve a deeper, steadier voice. This is Brian Main, running locally on Kokoro’s Onyx voice for a darker, bass-rich General American narration tone.',
  },
];

export function getPreviewSentence(voice: VoiceInfo): string {
  if (voice.previewText) return voice.previewText;
  const tone =
    voice.language === 'en-gb'
      ? `Hello, I'm ${voice.name}. This speech is generated directly inside your browser.`
      : `Hi, I'm ${voice.name}. Everything you're hearing is generated locally inside your browser.`;
  return tone;
}

export const SAMPLE_PROMPTS: { label: string; text: string }[] = [
  {
    label: 'Introduction',
    text: 'Welcome to Resonance. Every word you hear is synthesized directly inside your browser using the open-source Kokoro 82M model — no cloud servers, no API keys, and complete privacy.',
  },
  {
    label: 'Storytelling',
    text: 'The lighthouse keeper checked his watch one last time before climbing the winding iron stairs. Outside, the Atlantic rolled against the cliffs in slow, rhythmic thunder, while a faint ribbon of amber began to divide the horizon.',
  },
  {
    label: 'Product Brief',
    text: 'Great software feels effortless because the complexity stays out of your way. Start with a clear problem, design for speed and legibility, and keep every interaction grounded in real user outcomes.',
  },
  {
    label: 'Documentary',
    text: 'Beneath the surface of the Pacific Ocean, hydrothermal vents release superheated mineral clouds that sustain entire ecosystems without a single ray of sunlight.',
  },
];
