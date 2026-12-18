export interface EditorialVoicePreset {
  id: string;
  name: string;
  profile: string;
  lang: string;
  geminiVoice: 'Kore' | 'Charon' | 'Zephyr' | 'Fenrir' | 'Puck';
  style: string;
}

export interface OrpheusVoicePreset {
  id: string;
  orpheusVoice: 'tara' | 'leah' | 'jess' | 'leo' | 'dan' | 'mia' | 'zac' | 'zoe';
  name: string;
  profile: string;
}

export const ORPHEUS_VOICE_PREFIX = 'orpheus::';

export const ORPHEUS_VOICES: OrpheusVoicePreset[] = [
  { id: 'orpheus::tara', orpheusVoice: 'tara', name: 'Tara', profile: 'Natural Editorial' },
  { id: 'orpheus::leah', orpheusVoice: 'leah', name: 'Leah', profile: 'Calm Feature' },
  { id: 'orpheus::leo', orpheusVoice: 'leo', name: 'Leo', profile: 'Crisp Briefing' },
  { id: 'orpheus::dan', orpheusVoice: 'dan', name: 'Dan', profile: 'Warm Narrative' },
  { id: 'orpheus::mia', orpheusVoice: 'mia', name: 'Mia', profile: 'Smooth Essay' },
  { id: 'orpheus::jess', orpheusVoice: 'jess', name: 'Jess', profile: 'Clear Digest' },
  { id: 'orpheus::zac', orpheusVoice: 'zac', name: 'Zac', profile: 'Measured Baritone' },
  { id: 'orpheus::zoe', orpheusVoice: 'zoe', name: 'Zoe', profile: 'Modern Studio' },
];

export const DEFAULT_ORPHEUS_VOICE_ID = ORPHEUS_VOICES[0].id;

export function findOrpheusVoice(idOrName: string): OrpheusVoicePreset | undefined {
  const normalized = idOrName.trim().toLowerCase();
  return ORPHEUS_VOICES.find(
    (v) => v.id === normalized || v.orpheusVoice === normalized
  );
}

export function isOrpheusVoiceId(id: string): boolean {
  return ORPHEUS_VOICES.some((v) => v.id === id);
}

export const EDITORIAL_VOICES: EditorialVoicePreset[] = [
  {
    id: 'editorial-claire',
    name: 'Claire',
    profile: 'Calm Editorial',
    lang: 'en-US',
    geminiVoice: 'Kore',
    style:
      'Smooth, poised modern audio journalism narrator with warm clarity, unhurried conversational phrasing, subtle natural pauses at punctuation, and zero theatrical exaggeration.',
  },
  {
    id: 'editorial-arthur',
    name: 'Arthur',
    profile: 'Crisp Briefing',
    lang: 'en-GB',
    geminiVoice: 'Charon',
    style:
      'Polished British newsroom narrator with a composed, resonant baritone, crisp diction, balanced cadence, and calm editorial authority.',
  },
  {
    id: 'editorial-maya',
    name: 'Maya',
    profile: 'Warm Feature',
    lang: 'en-US',
    geminiVoice: 'Zephyr',
    style:
      'Warm, intimate long-form documentary narrator with smooth modern rhythm, relaxed breath control, and understated natural inflection.',
  },
  {
    id: 'editorial-julian',
    name: 'Julian',
    profile: 'Deep Essay',
    lang: 'en-US',
    geminiVoice: 'Fenrir',
    style:
      'Measured, rich-toned essay narrator with steady pacing, grounded warmth, and calm intellectual clarity.',
  },
  {
    id: 'editorial-noah',
    name: 'Noah',
    profile: 'Light Digest',
    lang: 'en-US',
    geminiVoice: 'Puck',
    style:
      'Clear, approachable modern briefing narrator with effortless articulation, gentle forward momentum, and relaxed conversational warmth.',
  },
];

export const DEFAULT_EDITORIAL_VOICE_ID = EDITORIAL_VOICES[0].id;

export function findEditorialVoice(id: string): EditorialVoicePreset | undefined {
  return EDITORIAL_VOICES.find((v) => v.id === id);
}

export function isEditorialVoiceId(id: string): boolean {
  return EDITORIAL_VOICES.some((v) => v.id === id);
}
