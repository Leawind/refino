/**
 * User-facing settings of the orbit view (ui DESIGN.md, "三维视图"): the light
 * and size of the marks, the lineage flow, the force simulation and the
 * satellites. Every value is a multiplier around the tuned baseline — 1 reads
 * as designed — and the limits mark the range in which the picture still holds
 * together. The text size is not part of the scene: it scales DOM content only,
 * so it lives here beside its peers rather than in the renderer.
 */

import {
  ORBIT_FORCE_TUNING_DEFAULT,
  ORBIT_FORCE_TUNING_MAX,
  ORBIT_FORCE_TUNING_MIN,
} from "./force";

export interface OrbitSettings {
  /** Light of decisions, premises, their glows and the background starfield. */
  starBrightness: number;
  /** Size of the decision stars' cores; the premises follow at their own
   * scale. */
  starSize: number;
  /** Glow around every star: the soft light that makes a decision read as a
   * light rather than a dot. */
  glow: number;
  /** Size of the interaction halos around hovered and selected stars. */
  highlight: number;
  /** Travel speed of the upstream-to-downstream pulse. */
  flowSpeed: number;
  /** Light of the pulse; 0 leaves the plain line without any flow. */
  flowGlow: number;
  /** Length of one pulse along its edge. */
  flowLength: number;
  /** How many pulses an edge carries; higher packs them closer together. */
  flowDensity: number;
  /** Stiffness of the layout springs. */
  spring: number;
  /** Pair repulsion that spreads the decisions and their rings. */
  repulsion: number;
  /** Motion resistance of the simulation: higher values stop the shape
   * sooner instead of letting it drift. */
  damping: number;
  /** Rest length multiplier: the whole shape breathes in or out without
   * touching its balance. */
  spacing: number;
  /** Density of the fog that dims far stars. */
  fog: number;
  /** Pick tolerance around a star, in CSS pixels. */
  pickRadius: number;
  /** Share of the background starfield that is drawn. */
  skyDensity: number;
  /** Most lines a summary label may take before it is cut. */
  summaryLines: number;
  /** Angular speed of the premise satellites; 0 holds every ring still. */
  revolutionSpeed: number;
  /** Radius of the premise orbits. */
  satelliteRadius: number;
}

export interface OrbitSettingLimit {
  min: number;
  max: number;
  step: number;
}

export const ORBIT_SETTINGS_DEFAULT: OrbitSettings = {
  starBrightness: 1,
  starSize: 1,
  glow: 1,
  highlight: 1,
  flowSpeed: 1,
  flowGlow: 1,
  flowLength: 1,
  flowDensity: 1,
  spring: ORBIT_FORCE_TUNING_DEFAULT.spring,
  repulsion: ORBIT_FORCE_TUNING_DEFAULT.repulsion,
  damping: ORBIT_FORCE_TUNING_DEFAULT.damping,
  spacing: ORBIT_FORCE_TUNING_DEFAULT.spacing,
  fog: 1,
  pickRadius: 16,
  skyDensity: 1,
  summaryLines: 2,
  revolutionSpeed: 1,
  satelliteRadius: 1,
};

export const ORBIT_SETTING_LIMITS: Record<keyof OrbitSettings, OrbitSettingLimit> = {
  starBrightness: { min: 0.3, max: 2, step: 0.05 },
  starSize: { min: 0.4, max: 2.5, step: 0.05 },
  glow: { min: 0.2, max: 2.5, step: 0.05 },
  highlight: { min: 0.2, max: 2.5, step: 0.05 },
  flowSpeed: { min: 0.2, max: 3, step: 0.1 },
  flowGlow: { min: 0, max: 3, step: 0.1 },
  flowLength: { min: 0.3, max: 3, step: 0.1 },
  flowDensity: { min: 0.3, max: 3, step: 0.1 },
  spring: { min: ORBIT_FORCE_TUNING_MIN.spring, max: ORBIT_FORCE_TUNING_MAX.spring, step: 0.1 },
  repulsion: {
    min: ORBIT_FORCE_TUNING_MIN.repulsion,
    max: ORBIT_FORCE_TUNING_MAX.repulsion,
    step: 0.1,
  },
  damping: {
    min: ORBIT_FORCE_TUNING_MIN.damping,
    max: ORBIT_FORCE_TUNING_MAX.damping,
    step: 0.05,
  },
  spacing: {
    min: ORBIT_FORCE_TUNING_MIN.spacing,
    max: ORBIT_FORCE_TUNING_MAX.spacing,
    step: 0.05,
  },
  fog: { min: 0.2, max: 2, step: 0.05 },
  pickRadius: { min: 8, max: 28, step: 1 },
  skyDensity: { min: 0, max: 2, step: 0.1 },
  summaryLines: { min: 1, max: 4, step: 1 },
  revolutionSpeed: { min: 0, max: 3, step: 0.1 },
  satelliteRadius: { min: 0.4, max: 2, step: 0.05 },
};

/** Font scale of the focused content and the summaries around it. */
export const ORBIT_TEXT_SCALE_DEFAULT = 1;
export const ORBIT_TEXT_SCALE_MIN = 0.7;
export const ORBIT_TEXT_SCALE_MAX = 1.8;

/** One setting clamped into its limit; a non-finite value falls back to the
 * baseline so a corrupted preference never breaks the scene. */
export function clampOrbitSetting(key: keyof OrbitSettings, value: number): number {
  if (!Number.isFinite(value)) return ORBIT_SETTINGS_DEFAULT[key];
  const limit = ORBIT_SETTING_LIMITS[key];
  return Math.min(limit.max, Math.max(limit.min, value));
}

export function clampOrbitTextScale(value: number): number {
  if (!Number.isFinite(value)) return ORBIT_TEXT_SCALE_DEFAULT;
  return Math.min(ORBIT_TEXT_SCALE_MAX, Math.max(ORBIT_TEXT_SCALE_MIN, value));
}
