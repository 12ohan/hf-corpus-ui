/**
 * Semantic palette tokens. Colours live in CSS custom properties (see styles.css) so light/dark
 * swap in one place; these helpers map data values to the right variable.
 *
 * The 7 modality hues were checked with the dataviz palette validator (adjacent CVD ΔE ≥ 10,
 * normal-vision ΔE ≥ 17.9) in both light and dark; `unknown` and `global` are neutrals.
 */
import type { ModalityScope, NicheScope } from "../types/corpus";

export const MODALITIES: readonly ModalityScope[] = [
  "text_lm",
  "multimodal_vlm",
  "vision_diffusion",
  "audio_speech",
  "robotics_rl",
  "science_bio_other",
  "text_encoder_embed",
  "unknown",
];

export const MINERAL_NAMES: Record<NicheScope, string> = {
  text_lm: "lapis",
  multimodal_vlm: "carnelian",
  vision_diffusion: "malachite",
  audio_speech: "ochre",
  robotics_rl: "rhodonite",
  science_bio_other: "jade",
  text_encoder_embed: "amethyst",
  unknown: "slate",
  global: "graphite",
};

export function modalityVar(scope: string): string {
  const known = (MODALITIES as readonly string[]).includes(scope) || scope === "global";
  return `var(--mod-${known ? scope : "unknown"})`;
}

/** Epistemic status families. `preliminary` shares the provisional amber; `supported` the emerald. */
export type StatusFamily =
  | "replicated"
  | "observed"
  | "provisional"
  | "contested"
  | "refuted"
  | "superseded"
  | "untagged_legacy";

export function statusFamily(status: string | null | undefined): StatusFamily {
  switch (status) {
    case "replicated":
    case "supported":
      return "replicated";
    case "observed":
      return "observed";
    case "provisional":
    case "preliminary":
      return "provisional";
    case "contested":
      return "contested";
    case "refuted":
      return "refuted";
    case "superseded":
      return "superseded";
    default:
      return "untagged_legacy";
  }
}

export function statusVar(status: string | null | undefined): string {
  return `var(--st-${statusFamily(status)})`;
}

/** Display order: errata-relevant statuses first so they are never buried. */
export const STATUS_ORDER: readonly string[] = [
  "refuted",
  "contested",
  "superseded",
  "provisional",
  "preliminary",
  "untagged_legacy",
  "observed",
  "supported",
  "replicated",
];

export const THEME_STORAGE_KEY = "hfca-theme";
