import { computed, reactive, readonly, shallowRef, type InjectionKey } from "vue";
import type { RefinoClient } from "./api";
import { readNumberPreference, readPreference, writePreference } from "./preferences";
import { TEXT_SCALE_MAX, TEXT_SCALE_MIN } from "./graph/render/renderer";
import { clampRotateSensitivity, DEFAULT_ROTATE_SENSITIVITY } from "./graph/orbit/camera";
import {
  clampOrbitSetting,
  clampOrbitTextScale,
  ORBIT_SETTINGS_DEFAULT,
  ORBIT_TEXT_SCALE_DEFAULT,
} from "./graph/orbit/settings";
import { LAYER_GAP, LAYER_GAP_MAX, LAYER_GAP_MIN } from "./graph/layout/engine";
import { FORCE_TUNING_DEFAULT, FORCE_TUNING_MAX, FORCE_TUNING_MIN } from "./graph/layout/force";
import type { LayoutMode } from "./graph/layout/types";
import type { CanvasView, ChangeEvent, IssueRecord, LayoutDirection, NodeLite } from "./types";

/**
 * Accumulated working-set state (@refino/ui DESIGN.md, "数据：按需工作集").
 *
 * The full graph is never loaded. Each selection change expands one block
 * per selected node (full upstream closure, bounded descendants, strong
 * siblings) and merges it into the working set — earlier content stays on
 * the canvas, so exploring accumulates. Only the total working-set limit
 * evicts, least recently visited first (selection immune). Clearing the
 * selection keeps the canvas; the content resets only via deletion events.
 * Premise nodes are not displayed (ui DESIGN.md, "显示规则与样式"). Nodes keep
 * their identity in `liteCache` when evicted so re-entry is instant.
 *
 * Selection is an ordered, duplicate-free id list; the focus is its last
 * element. External changes arrive over SSE and refresh both the selection's
 * expansions and the lite shapes of accumulated nodes, so the working set
 * never goes stale.
 */

export interface CanvasConfig {
  /** Descendant decision generations fetched per anchor. */
  descendantDepth: number;
  /** Whether strong siblings of the selection join the working set. */
  showSiblings: boolean;
  /** Whether premise nodes render on the canvas as the facts layer. */
  showPremises: boolean;
  /** Sibling candidates kept per anchor (overlap-descending, id-ascending). */
  siblingLimit: number;
  /** Total nodes the working set keeps; over the limit, least recently
   * visited non-selected nodes are evicted (ui DESIGN.md, "数据：按需工作集"). */
  workingSetLimit: number;
  /** Render budget mode: estimated from viewport/hardware, or pinned. */
  budgetMode: "auto" | "manual";
  /** Manual render budget in cost units (budgetMode "manual"). */
  budgetManual: number;
  /** Zoom anchor for wheel zooming. */
  zoomAnchor: "cursor" | "center";
  /** Maximum zoom scale. */
  zoomMax: number;
  /** Canvas text size multiplier (style settings panel). */
  textScale: number;
  /** Shared node card size in virtual units (node size control). */
  nodeWidth: number;
  nodeHeight: number;
  /** Canvas layout algorithm. */
  layoutMode: LayoutMode;
  /** Display direction; both strategies sign their main axis with it. */
  direction: LayoutDirection;
  /** Common spacing between adjacent grounds layers (all layouts). */
  layerGap: number;
  /** Force-directed tuning (force layout only): gravity, friction, pair
   * repulsion magnitude and spring stiffness scale. */
  forceGravity: number;
  forceFriction: number;
  forceRepulsion: number;
  forceSpring: number;
  /** Whether the force layout's virtual root renders (display-only, with
   * its edges to the real roots; force layout only). */
  showVirtualRoot: boolean;
  /** Canvas presentation: the planar graph or the 3D orbit view. */
  canvasView: CanvasView;
  /** Right-drag trackball sensitivity in the 3D view. */
  rotateSensitivity: number;
  /** 3D view presentation: star light, lineage flow, force balance and ring
   * speed, each a multiplier around the tuned baseline. */
  orbitStarBrightness: number;
  orbitFlowSpeed: number;
  orbitFlowGlow: number;
  orbitSpring: number;
  orbitRepulsion: number;
  /** Multiplier on the premise satellites' angular speed; 0 holds them. */
  orbitRevolutionSpeed: number;
  /** Motion resistance of the 3D force simulation: higher stops it sooner. */
  orbitDamping: number;
  /** Rest-length multiplier of the 3D springs: the shape breathes in or out. */
  orbitSpacing: number;
  /** Size multiplier of the 3D decision stars' cores. */
  orbitStarSize: number;
  /** Size multiplier of the glow around every 3D star. */
  orbitGlow: number;
  /** Size multiplier of the 3D interaction halos. */
  orbitHighlight: number;
  /** Density of the 3D fog that dims far stars. */
  orbitFog: number;
  /** Pick tolerance around a 3D star, in CSS pixels. */
  orbitPickRadius: number;
  /** Share of the 3D background starfield that is drawn. */
  orbitSkyDensity: number;
  /** Most lines a 3D summary label may take. */
  orbitSummaryLines: number;
  /** Length multiplier of the 3D lineage pulse. */
  orbitFlowLength: number;
  /** Pulse count multiplier along a 3D edge. */
  orbitFlowDensity: number;
  /** Radius multiplier of the 3D premise orbits. */
  orbitSatelliteRadius: number;
  /** Text scale of the 3D view's focused content and its summaries. */
  orbitTextScale: number;
  /** Whether the canvas minimap overview floats in the top-left corner. */
  showMinimap: boolean;
}

/** Bounds of the node card size, in virtual units. The minimum sits just
 * above the collapsed control button itself; the maximum keeps cards from
 * dwarfing the view. */
export const NODE_SIZE_MIN = { width: 40, height: 36 };
export const NODE_SIZE_MAX = { width: 480, height: 280 };
export const NODE_SIZE_DEFAULT = { width: 150, height: 44 };

const DEFAULT_CONFIG: CanvasConfig = {
  descendantDepth: 2,
  showSiblings: true,
  showPremises: true,
  siblingLimit: 24,
  workingSetLimit: 2000,
  budgetMode: "auto",
  budgetManual: 6000,
  zoomAnchor: "cursor",
  zoomMax: 4,
  textScale: 1,
  nodeWidth: NODE_SIZE_DEFAULT.width,
  nodeHeight: NODE_SIZE_DEFAULT.height,
  layoutMode: "layered",
  direction: "LR",
  layerGap: LAYER_GAP,
  forceGravity: FORCE_TUNING_DEFAULT.gravity,
  forceFriction: FORCE_TUNING_DEFAULT.friction,
  forceRepulsion: FORCE_TUNING_DEFAULT.repulsion,
  forceSpring: FORCE_TUNING_DEFAULT.spring,
  showVirtualRoot: true,
  canvasView: "planar",
  rotateSensitivity: DEFAULT_ROTATE_SENSITIVITY,
  orbitStarBrightness: ORBIT_SETTINGS_DEFAULT.starBrightness,
  orbitFlowSpeed: ORBIT_SETTINGS_DEFAULT.flowSpeed,
  orbitFlowGlow: ORBIT_SETTINGS_DEFAULT.flowGlow,
  orbitSpring: ORBIT_SETTINGS_DEFAULT.spring,
  orbitRepulsion: ORBIT_SETTINGS_DEFAULT.repulsion,
  orbitRevolutionSpeed: ORBIT_SETTINGS_DEFAULT.revolutionSpeed,
  orbitDamping: ORBIT_SETTINGS_DEFAULT.damping,
  orbitSpacing: ORBIT_SETTINGS_DEFAULT.spacing,
  orbitStarSize: ORBIT_SETTINGS_DEFAULT.starSize,
  orbitGlow: ORBIT_SETTINGS_DEFAULT.glow,
  orbitHighlight: ORBIT_SETTINGS_DEFAULT.highlight,
  orbitFog: ORBIT_SETTINGS_DEFAULT.fog,
  orbitPickRadius: ORBIT_SETTINGS_DEFAULT.pickRadius,
  orbitSkyDensity: ORBIT_SETTINGS_DEFAULT.skyDensity,
  orbitSummaryLines: ORBIT_SETTINGS_DEFAULT.summaryLines,
  orbitFlowLength: ORBIT_SETTINGS_DEFAULT.flowLength,
  orbitFlowDensity: ORBIT_SETTINGS_DEFAULT.flowDensity,
  orbitSatelliteRadius: ORBIT_SETTINGS_DEFAULT.satelliteRadius,
  orbitTextScale: ORBIT_TEXT_SCALE_DEFAULT,
  showMinimap: true,
};

const CONFIG_KEYS: Record<keyof CanvasConfig, string> = {
  descendantDepth: "refino.canvas.descendantDepth",
  showSiblings: "refino.canvas.showSiblings",
  showPremises: "refino.canvas.showPremises",
  siblingLimit: "refino.canvas.siblingLimit",
  workingSetLimit: "refino.canvas.workingSetLimit",
  budgetMode: "refino.canvas.budgetMode",
  budgetManual: "refino.canvas.budgetManual",
  zoomAnchor: "refino.canvas.zoomAnchor",
  zoomMax: "refino.canvas.zoomMax",
  textScale: "refino.canvas.textScale",
  nodeWidth: "refino.canvas.nodeWidth",
  nodeHeight: "refino.canvas.nodeHeight",
  layoutMode: "refino.canvas.layoutMode",
  direction: "refino.canvas.direction",
  layerGap: "refino.canvas.layerGap",
  forceGravity: "refino.canvas.forceGravity",
  forceFriction: "refino.canvas.forceFriction",
  forceRepulsion: "refino.canvas.forceRepulsion",
  forceSpring: "refino.canvas.forceSpring",
  showVirtualRoot: "refino.canvas.showVirtualRoot",
  canvasView: "refino.canvas.canvasView",
  rotateSensitivity: "refino.canvas.rotateSensitivity",
  orbitStarBrightness: "refino.canvas.orbitStarBrightness",
  orbitFlowSpeed: "refino.canvas.orbitFlowSpeed",
  orbitFlowGlow: "refino.canvas.orbitFlowGlow",
  orbitSpring: "refino.canvas.orbitSpring",
  orbitRepulsion: "refino.canvas.orbitRepulsion",
  orbitRevolutionSpeed: "refino.canvas.orbitRevolutionSpeed",
  orbitDamping: "refino.canvas.orbitDamping",
  orbitSpacing: "refino.canvas.orbitSpacing",
  orbitStarSize: "refino.canvas.orbitStarSize",
  orbitGlow: "refino.canvas.orbitGlow",
  orbitHighlight: "refino.canvas.orbitHighlight",
  orbitFog: "refino.canvas.orbitFog",
  orbitPickRadius: "refino.canvas.orbitPickRadius",
  orbitSkyDensity: "refino.canvas.orbitSkyDensity",
  orbitSummaryLines: "refino.canvas.orbitSummaryLines",
  orbitFlowLength: "refino.canvas.orbitFlowLength",
  orbitFlowDensity: "refino.canvas.orbitFlowDensity",
  orbitSatelliteRadius: "refino.canvas.orbitSatelliteRadius",
  orbitTextScale: "refino.canvas.orbitTextScale",
  showMinimap: "refino.canvas.showMinimap",
};

/** Why the last range selection degraded to just the clicked node. */
export type RangeNotice = "rangeDisconnected";

/** Root candidates fetched for the cold-start seed (`/api/search` cap). */
const ROOT_SEED_LIMIT = 500;

interface WorkspaceState {
  /** False until the first successful expansion. */
  ready: boolean;
  loading: boolean;
  error: string | null;
  revision: number;
  issues: IssueRecord[];
  /** SSE stream open; false also when EventSource is unavailable. */
  connected: boolean;
  /** The current working set hit a server-side truncation limit. */
  truncated: boolean;
  selection: string[];
  focusId: string | null;
  hoveredId: string | null;
  notice: RangeNotice | null;
  config: CanvasConfig;
}

function loadConfig(): CanvasConfig {
  return {
    descendantDepth: readNumberPreference(
      CONFIG_KEYS.descendantDepth,
      DEFAULT_CONFIG.descendantDepth,
    ),
    showSiblings:
      readPreference(CONFIG_KEYS.showSiblings, String(DEFAULT_CONFIG.showSiblings)) === "true",
    showPremises:
      readPreference(CONFIG_KEYS.showPremises, String(DEFAULT_CONFIG.showPremises)) === "true",
    siblingLimit: readNumberPreference(CONFIG_KEYS.siblingLimit, DEFAULT_CONFIG.siblingLimit),
    workingSetLimit: Math.max(
      1,
      readNumberPreference(CONFIG_KEYS.workingSetLimit, DEFAULT_CONFIG.workingSetLimit),
    ),
    budgetMode:
      readPreference(CONFIG_KEYS.budgetMode, DEFAULT_CONFIG.budgetMode) === "manual"
        ? "manual"
        : "auto",
    budgetManual: Math.max(
      64,
      readNumberPreference(CONFIG_KEYS.budgetManual, DEFAULT_CONFIG.budgetManual),
    ),
    zoomAnchor:
      readPreference(CONFIG_KEYS.zoomAnchor, DEFAULT_CONFIG.zoomAnchor) === "center"
        ? "center"
        : "cursor",
    zoomMax: Math.max(0.5, readNumberPreference(CONFIG_KEYS.zoomMax, DEFAULT_CONFIG.zoomMax)),
    textScale: Math.min(
      TEXT_SCALE_MAX,
      Math.max(
        TEXT_SCALE_MIN,
        readNumberPreference(CONFIG_KEYS.textScale, DEFAULT_CONFIG.textScale),
      ),
    ),
    nodeWidth: clamp(
      readNumberPreference(CONFIG_KEYS.nodeWidth, DEFAULT_CONFIG.nodeWidth),
      NODE_SIZE_MIN.width,
      NODE_SIZE_MAX.width,
    ),
    nodeHeight: clamp(
      readNumberPreference(CONFIG_KEYS.nodeHeight, DEFAULT_CONFIG.nodeHeight),
      NODE_SIZE_MIN.height,
      NODE_SIZE_MAX.height,
    ),
    layoutMode: (() => {
      const mode = readPreference(CONFIG_KEYS.layoutMode, DEFAULT_CONFIG.layoutMode);
      return mode === "force" || mode === "rail" ? mode : "layered";
    })(),
    direction: parseDirection(readPreference(CONFIG_KEYS.direction, DEFAULT_CONFIG.direction)),
    layerGap: clamp(
      readNumberPreference(CONFIG_KEYS.layerGap, DEFAULT_CONFIG.layerGap),
      LAYER_GAP_MIN,
      LAYER_GAP_MAX,
    ),
    forceGravity: clamp(
      readNumberPreference(CONFIG_KEYS.forceGravity, DEFAULT_CONFIG.forceGravity),
      FORCE_TUNING_MIN.gravity,
      FORCE_TUNING_MAX.gravity,
    ),
    forceFriction: clamp(
      readNumberPreference(CONFIG_KEYS.forceFriction, DEFAULT_CONFIG.forceFriction),
      FORCE_TUNING_MIN.friction,
      FORCE_TUNING_MAX.friction,
    ),
    forceRepulsion: clamp(
      readNumberPreference(CONFIG_KEYS.forceRepulsion, DEFAULT_CONFIG.forceRepulsion),
      FORCE_TUNING_MIN.repulsion,
      FORCE_TUNING_MAX.repulsion,
    ),
    forceSpring: clamp(
      readNumberPreference(CONFIG_KEYS.forceSpring, DEFAULT_CONFIG.forceSpring),
      FORCE_TUNING_MIN.spring,
      FORCE_TUNING_MAX.spring,
    ),
    showVirtualRoot:
      readPreference(CONFIG_KEYS.showVirtualRoot, String(DEFAULT_CONFIG.showVirtualRoot)) ===
      "true",
    canvasView:
      readPreference(CONFIG_KEYS.canvasView, DEFAULT_CONFIG.canvasView) === "orbit"
        ? "orbit"
        : "planar",
    rotateSensitivity: clampRotateSensitivity(
      readNumberPreference(CONFIG_KEYS.rotateSensitivity, DEFAULT_CONFIG.rotateSensitivity),
    ),
    orbitStarBrightness: clampOrbitSetting(
      "starBrightness",
      readNumberPreference(CONFIG_KEYS.orbitStarBrightness, DEFAULT_CONFIG.orbitStarBrightness),
    ),
    orbitFlowSpeed: clampOrbitSetting(
      "flowSpeed",
      readNumberPreference(CONFIG_KEYS.orbitFlowSpeed, DEFAULT_CONFIG.orbitFlowSpeed),
    ),
    orbitFlowGlow: clampOrbitSetting(
      "flowGlow",
      readNumberPreference(CONFIG_KEYS.orbitFlowGlow, DEFAULT_CONFIG.orbitFlowGlow),
    ),
    orbitSpring: clampOrbitSetting(
      "spring",
      readNumberPreference(CONFIG_KEYS.orbitSpring, DEFAULT_CONFIG.orbitSpring),
    ),
    orbitRepulsion: clampOrbitSetting(
      "repulsion",
      readNumberPreference(CONFIG_KEYS.orbitRepulsion, DEFAULT_CONFIG.orbitRepulsion),
    ),
    orbitRevolutionSpeed: clampOrbitSetting(
      "revolutionSpeed",
      readNumberPreference(CONFIG_KEYS.orbitRevolutionSpeed, DEFAULT_CONFIG.orbitRevolutionSpeed),
    ),
    orbitDamping: clampOrbitSetting(
      "damping",
      readNumberPreference(CONFIG_KEYS.orbitDamping, DEFAULT_CONFIG.orbitDamping),
    ),
    orbitSpacing: clampOrbitSetting(
      "spacing",
      readNumberPreference(CONFIG_KEYS.orbitSpacing, DEFAULT_CONFIG.orbitSpacing),
    ),
    orbitStarSize: clampOrbitSetting(
      "starSize",
      readNumberPreference(CONFIG_KEYS.orbitStarSize, DEFAULT_CONFIG.orbitStarSize),
    ),
    orbitGlow: clampOrbitSetting(
      "glow",
      readNumberPreference(CONFIG_KEYS.orbitGlow, DEFAULT_CONFIG.orbitGlow),
    ),
    orbitHighlight: clampOrbitSetting(
      "highlight",
      readNumberPreference(CONFIG_KEYS.orbitHighlight, DEFAULT_CONFIG.orbitHighlight),
    ),
    orbitFog: clampOrbitSetting(
      "fog",
      readNumberPreference(CONFIG_KEYS.orbitFog, DEFAULT_CONFIG.orbitFog),
    ),
    orbitPickRadius: clampOrbitSetting(
      "pickRadius",
      readNumberPreference(CONFIG_KEYS.orbitPickRadius, DEFAULT_CONFIG.orbitPickRadius),
    ),
    orbitSkyDensity: clampOrbitSetting(
      "skyDensity",
      readNumberPreference(CONFIG_KEYS.orbitSkyDensity, DEFAULT_CONFIG.orbitSkyDensity),
    ),
    orbitSummaryLines: clampOrbitSetting(
      "summaryLines",
      readNumberPreference(CONFIG_KEYS.orbitSummaryLines, DEFAULT_CONFIG.orbitSummaryLines),
    ),
    orbitFlowLength: clampOrbitSetting(
      "flowLength",
      readNumberPreference(CONFIG_KEYS.orbitFlowLength, DEFAULT_CONFIG.orbitFlowLength),
    ),
    orbitFlowDensity: clampOrbitSetting(
      "flowDensity",
      readNumberPreference(CONFIG_KEYS.orbitFlowDensity, DEFAULT_CONFIG.orbitFlowDensity),
    ),
    orbitSatelliteRadius: clampOrbitSetting(
      "satelliteRadius",
      readNumberPreference(CONFIG_KEYS.orbitSatelliteRadius, DEFAULT_CONFIG.orbitSatelliteRadius),
    ),
    orbitTextScale: clampOrbitTextScale(
      readNumberPreference(CONFIG_KEYS.orbitTextScale, DEFAULT_CONFIG.orbitTextScale),
    ),
    showMinimap:
      readPreference(CONFIG_KEYS.showMinimap, String(DEFAULT_CONFIG.showMinimap)) === "true",
  };
}

/** Anything but the four spelled-out directions falls back to "LR". */
function parseDirection(raw: string): LayoutDirection {
  return raw === "TB" || raw === "RL" || raw === "BT" ? raw : "LR";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** One workspace instance: working-set state, selection and change
 * subscription over one injected client. */
export function createWorkspace(client: RefinoClient) {
  const state = reactive<WorkspaceState>({
    ready: false,
    loading: false,
    error: null,
    revision: 0,
    issues: [],
    connected: false,
    truncated: false,
    selection: [],
    focusId: null,
    hoveredId: null,
    notice: null,
    config: loadConfig(),
  });

  /** Light shapes currently in the working set (rebuilt per expansion). */
  const workingSet = shallowRef(new Map<string, NodeLite>());
  /** External-change listeners (applied SSE/reload events, post-pruning). */
  const changeListeners = new Set<(event: ChangeEvent) => void>();

  /** Every lite shape ever seen; evicted working-set nodes stay here for
   * quick restore. Pruned only on deletion events. */
  const liteCache = new Map<string, NodeLite>();

  /** LRU bookkeeping for eviction: a monotonic clock stamping nodes each
   * time they join an expansion or the selection. */
  const lastVisited = new Map<string, number>();
  let visitClock = 0;

  function prime(lite: NodeLite): void {
    liteCache.set(lite.id, lite);
  }

  /** Refreshes are asynchronous; only the latest one may touch the state. */
  let refreshToken = 0;
  let stopEvents: (() => void) | null = null;

  function dedupe(ids: readonly string[]): string[] {
    return [...new Set(ids)];
  }

  function sameSelection(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((id, i) => id === b[i]);
  }

  /**
   * Expands the given anchors and merges their blocks into the working set
   * (accumulation: earlier content stays on the canvas). Over the working
   * set limit, least recently visited non-selected nodes are evicted.
   * `token` guards the state commit: only the latest expansion may touch
   * the state. `descendantDepth` is sent as-is: undefined means the
   * unbounded walk down (the cold-start seed).
   */
  async function expandInto(
    anchors: readonly string[],
    token: number,
    descendantDepth: number | undefined,
  ): Promise<void> {
    state.loading = true;
    try {
      let truncated = false;
      const groups = await client.queryExpand(anchors, {
        descendantDepth,
        showSiblings: state.config.showSiblings,
        siblingLimit: state.config.siblingLimit,
        limit: state.config.workingSetLimit,
      });
      const joined = new Set<string>(anchors);
      for (const group of groups) {
        if ("error" in group) continue;
        const expansion = group.results[0];
        if (expansion === undefined) continue;
        truncated ||= expansion.truncated;
        for (const node of expansion.nodes) {
          prime(node);
          joined.add(node.id);
        }
      }

      const map = new Map(workingSet.value);
      for (const id of joined) {
        const lite = liteCache.get(id);
        if (lite !== undefined) map.set(id, lite);
      }

      // Stamp this expansion and the selection as most recently visited,
      // then evict the oldest non-selected nodes down to the limit.
      const stamp = ++visitClock;
      for (const id of joined) lastVisited.set(id, stamp);
      const selected = new Set(anchors);
      const over = map.size - state.config.workingSetLimit;
      if (over > 0) {
        const lru = [...map.keys()]
          .filter((id) => !selected.has(id))
          .sort((a, b) => (lastVisited.get(a) ?? 0) - (lastVisited.get(b) ?? 0) || (a < b ? -1 : 1))
          .slice(0, over);
        for (const id of lru) {
          map.delete(id);
          lastVisited.delete(id);
        }
        truncated ||= lru.length > 0 || map.size > state.config.workingSetLimit;
      }

      if (token !== refreshToken) return;
      workingSet.value = map;
      state.truncated = truncated;
      state.error = null;
      state.ready = true;
    } catch (error) {
      // Keep the previous working set on transient failures.
      if (token === refreshToken)
        state.error = error instanceof Error ? error.message : String(error);
    } finally {
      if (token === refreshToken) state.loading = false;
    }
  }

  /** Expands the current selection into the working set; an empty selection
   * keeps the canvas as it is (accumulation). */
  async function refresh(): Promise<void> {
    const anchors = dedupe(state.selection);
    if (anchors.length === 0) {
      state.ready = true;
      return;
    }
    // The token is taken only when an expansion actually starts: an
    // empty-selection refresh fetches nothing, and bumping the token here
    // would invalidate an in-flight commit — the cold-start seed loses to
    // the SSE initial snapshot (an empty-selection refresh) every load.
    const token = ++refreshToken;
    await expandInto(anchors, token, state.config.descendantDepth);
  }

  /**
   * Cold start: expand from the root decisions down to the working set
   * limit so the canvas opens on the whole inheritance structure instead of
   * an empty state (DESIGN.md, "数据：按需工作集"). A root decision is one with
   * no decision among its direct grounds (premise-only or empty grounds);
   * the definition lives in the server's `/api/search?roots` filter.
   * Downstream depth is unbounded here — the limit is the bound. Seed
   * content is stamped as least recently visited, so user exploration
   * evicts it first. Best effort: a failed seed leaves the canvas to
   * selection-driven expansion.
   */
  async function seedFromRoots(): Promise<void> {
    try {
      const page = await client.search({ roots: true, limit: ROOT_SEED_LIMIT });
      const roots = page.nodes.map((node) => node.id);
      if (roots.length === 0) return;
      // Unbounded downstream: the working-set limit is the only bound.
      await expandInto(roots, ++refreshToken, undefined);
    } catch {
      // The user's first selection re-expands anyway.
    }
  }

  function setSelection(ids: string[]): void {
    state.selection = ids;
    state.focusId = ids[ids.length - 1] ?? null;
  }

  /** Left click: make this the only selected node. */
  function select(lite: NodeLite): void {
    prime(lite);
    if (sameSelection(state.selection, [lite.id])) return;
    setSelection([lite.id]);
    state.notice = null;
    void refresh();
  }

  /** Shift click: replace the selection with the range between focus and
   * the clicked node. */
  async function rangeSelect(lite: NodeLite): Promise<void> {
    prime(lite);
    const focusId = state.focusId;
    if (focusId === null) {
      select(lite);
      return;
    }
    try {
      const result = await client.queryRange(focusId, lite.id);
      for (const node of result.nodes) prime(node);
      if (result.mode === "disconnected") {
        // No common ancestor within the budget (definitively unrelated, or
        // the budget ran out): the clicked node replaces the selection, per
        // design.
        setSelection([lite.id]);
        state.notice = "rangeDisconnected";
      } else {
        setSelection(result.nodes.map((node) => node.id));
      }
    } catch (error) {
      state.error = error instanceof Error ? error.message : String(error);
      return;
    }
    await refresh();
  }

  /** Ctrl click: toggle the node's membership in the selection. */
  function toggle(lite: NodeLite): void {
    prime(lite);
    const index = state.selection.indexOf(lite.id);
    if (index >= 0) setSelection(state.selection.filter((id) => id !== lite.id));
    else setSelection([...state.selection, lite.id]);
    void refresh();
  }

  /**
   * Set the selection from a multi-node gesture (marquee). "replace" makes
   * exactly these nodes the selection; "additive" unions them into it.
   */
  function selectMany(lites: readonly NodeLite[], mode: "replace" | "additive"): void {
    for (const lite of lites) prime(lite);
    const ids = lites.map((lite) => lite.id);
    const next = mode === "replace" ? ids : dedupe([...state.selection, ...ids]);
    if (sameSelection(state.selection, next)) return;
    setSelection(next);
    state.notice = null;
    void refresh();
  }

  /** Selection list "locate": move the node to the end, making it the focus. */
  function setFocus(id: string): void {
    if (!state.selection.includes(id)) return;
    setSelection([...state.selection.filter((existing) => existing !== id), id]);
  }

  /**
   * Locate a node by id (review drawer, issue list, palette): make it the
   * only selection, which re-expands the working set around it even when it
   * was never displayed. The lite shape falls back to a bare decision stub
   * until a real one arrives from the expansion.
   */
  function locate(id: string): void {
    select(liteCache.get(id) ?? { id, type: "decision", summary: "" });
  }

  function removeFromSelection(id: string): void {
    if (!state.selection.includes(id)) return;
    setSelection(state.selection.filter((existing) => existing !== id));
    void refresh();
  }

  /** Esc: clear the selection. The canvas keeps its accumulated content. */
  function clearSelection(): void {
    if (state.selection.length === 0) return;
    setSelection([]);
    state.hoveredId = null;
  }

  /** Hover: highlights the node and emphasizes its grounds edges. */
  function hover(id: string): void {
    state.hoveredId = id;
  }

  function unhover(): void {
    state.hoveredId = null;
  }

  function dismissNotice(): void {
    state.notice = null;
  }

  function dismissError(): void {
    state.error = null;
  }

  /** Drop deleted nodes from every layer; selection shrinks accordingly. */
  function pruneDeleted(ids: readonly string[]): void {
    const deleted = new Set(ids);
    if (deleted.size === 0) return;
    for (const id of deleted) {
      liteCache.delete(id);
      lastVisited.delete(id);
    }
    // Accumulation keeps stale entries alive unless dropped here: the next
    // refresh merges into the existing set instead of rebuilding it.
    if (workingSet.value.size > 0) {
      const map = new Map(workingSet.value);
      for (const id of deleted) map.delete(id);
      workingSet.value = map;
    }
    if (state.hoveredId !== null && deleted.has(state.hoveredId)) unhover();
    if (state.selection.some((id) => deleted.has(id))) {
      setSelection(state.selection.filter((id) => !deleted.has(id)));
    }
    void refresh();
  }

  async function refreshIssues(): Promise<void> {
    try {
      const result = await client.fetchIssues();
      state.issues = result.issues;
      state.revision = result.revision;
    } catch {
      // Issue counts are advisory; leave the previous value in place.
    }
  }

  function applyEvent(event: ChangeEvent): void {
    state.revision = event.revision;
    // Re-expand on every batch (changed ids may be new dependents or fresh
    // grounds of working-set nodes); the server batches events at 500ms.
    // Accumulated nodes outside the selection get their lite shapes
    // refreshed so summaries and grounds never go stale.
    if (event.deleted.length > 0) pruneDeleted(event.deleted);
    else {
      void refresh();
      void refreshLites(event.changed);
    }
    void refreshIssues();
    for (const listener of changeListeners) {
      try {
        listener(event);
      } catch {
        // a broken listener must not break change application
      }
    }
  }

  /**
   * Pulls fresh lite shapes for changed nodes still on the canvas. Without
   * this, accumulated (unselected) nodes would keep stale summaries and
   * grounds until they happen to join an expansion again. Advisory: failures
   * leave the previous shapes in place.
   */
  async function refreshLites(ids: readonly string[]): Promise<void> {
    const present = ids.filter((id) => workingSet.value.has(id));
    if (present.length === 0) return;
    try {
      // A 0/0 neighborhood is a batched lite fetch: each id returns itself.
      const groups = await client.queryNeighbors(present, {
        ancestorDepth: 0,
        descendantDepth: 0,
      });
      let replaced = false;
      for (const group of groups) {
        if ("error" in group) continue;
        const neighborhood = group.results[0];
        if (neighborhood === undefined) continue;
        for (const node of neighborhood.nodes) {
          if (!workingSet.value.has(node.id)) continue;
          prime(node);
          replaced = true;
        }
      }
      if (replaced && workingSet.value.size > 0) {
        const map = new Map(workingSet.value);
        for (const id of present) {
          const lite = liteCache.get(id);
          if (lite !== undefined) map.set(id, lite);
        }
        workingSet.value = map;
      }
    } catch {
      // The next expansion refetches anyway.
    }
  }

  /** Subscribe to applied external-change events (SSE batches and reloads);
   * returns an unsubscribe function. */
  function onChange(callback: (event: ChangeEvent) => void): () => void {
    changeListeners.add(callback);
    return () => changeListeners.delete(callback);
  }

  /** Begin lifecycle: seed the canvas from the roots, subscribe to the
   * change feed and fetch issues. */
  function start(): void {
    if (stopEvents !== null) return;
    stopEvents = client.connectEvents(applyEvent, (connected) => {
      state.connected = connected;
    });
    void seedFromRoots();
    void refreshIssues();
  }

  function stop(): void {
    stopEvents?.();
    stopEvents = null;
  }

  /** Manual authoritative refresh (header button): full server rescan; the
   * SSE feed re-expands the working set, and local state follows immediately. */
  async function reload(): Promise<void> {
    try {
      const event = await client.reloadGraph();
      applyEvent(event);
    } catch (error) {
      state.error = error instanceof Error ? error.message : String(error);
    }
  }

  /** Config keys that only affect presentation; changing them re-renders
   * through the components' own watchers and needs no working-set refresh. */
  const VIEW_ONLY_CONFIG_KEYS: ReadonlySet<keyof CanvasConfig> = new Set([
    "budgetManual",
    "budgetMode",
    "nodeHeight",
    "nodeWidth",
    "textScale",
    "zoomAnchor",
    "zoomMax",
    "canvasView",
    "rotateSensitivity",
    "orbitStarBrightness",
    "orbitFlowSpeed",
    "orbitFlowGlow",
    "orbitSpring",
    "orbitRepulsion",
    "orbitRevolutionSpeed",
    "orbitTextScale",
    "showMinimap",
  ]);

  function setConfig(patch: Partial<CanvasConfig>): void {
    // Writes go through an unknown-valued view: a union key's write type is
    // the intersection of the property types, which is `never` here.
    const target = state.config as Record<keyof CanvasConfig, unknown>;
    let affectsWorkingSet = false;
    for (const key of Object.keys(patch) as Array<keyof CanvasConfig>) {
      const value = patch[key];
      if (value === undefined) continue;
      target[key] = value;
      writePreference(CONFIG_KEYS[key], String(value));
      if (!VIEW_ONLY_CONFIG_KEYS.has(key)) affectsWorkingSet = true;
    }
    if (affectsWorkingSet) void refresh();
  }

  /**
   * Nodes the canvas draws: the working set's decisions, plus its premises
   * when the facts layer is on (DESIGN.md, "显示规则与样式" — premises render
   * as weakened capsules). Edges come from the grounds of the displayed
   * decisions, restricted to grounds that are themselves displayed nodes.
   */
  const displayed = computed<NodeLite[]>(() => {
    const result: NodeLite[] = [];
    for (const node of workingSet.value.values()) {
      if (node.type === "decision" || state.config.showPremises) result.push(node);
    }
    return result;
  });

  /** Lite shapes of the ordered selection, for the selection list UI. */
  const selectedNodes = computed<NodeLite[]>(() =>
    state.selection.map((id) => liteCache.get(id)).filter((n) => n !== undefined),
  );

  return {
    state: readonly(state),
    /** Working-set nodes the canvas displays, in stable order. */
    displayed,
    selectedNodes,
    start,
    stop,
    onChange,
    reload,
    select,
    rangeSelect,
    toggle,
    selectMany,
    setFocus,
    locate,
    removeFromSelection,
    clearSelection,
    hover,
    unhover,
    dismissNotice,
    dismissError,
    setConfig,
    /** Re-expand the working set from the current selection (used after local
     * mutations when the SSE feed is unavailable). */
    refresh: (): Promise<void> => refresh(),
    /** Drop nodes deleted by a local mutation; SSE carries external deletions. */
    pruneDeleted,
    /** Internal test seam. */
    isLive: () => stopEvents !== null,
  };
}

export type Workspace = ReturnType<typeof createWorkspace>;

/** Provided by the embedding root (see main.ts); components inject it. */
export const workspaceKey: InjectionKey<Workspace> = Symbol("refino-workspace");
