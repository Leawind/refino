import { renderContext } from "./context.js";
import type { KnownChange } from "./known-set.js";
import type { StaleReport } from "./stale.js";
import type { Graph, RefinoNode } from "refino";
import type { DeltaEvent, ToolRefs } from "./types.js";

/**
 * Model-facing message texts shared by the tool plugins. Pure rendering: hosts
 * frame these as durable plugin-sourced messages. Texts that name tools cite them
 * through the host's tool-name refs — host-owned names (`refino_*`) or bare short
 * names when the host injects full names itself (MCP hosts); never a hard-coded
 * host prefix.
 */

/** Wrap text in the plugin-owned `<system-reminder>` frame; exported for host-specific texts. */
export function reminderFrame(body: string): string {
  return frame(body);
}

/** Wrap rendered context in the plugin-owned `<system-reminder>` frame. */
function frame(body: string): string {
  return `<system-reminder>\n${sanitize(body)}\n</system-reminder>`;
}

/** A repository-controlled closing tag inside node text must not close the frame. */
function sanitize(text: string): string {
  return text.replaceAll("</system-reminder", "</system-reminder\\>");
}

/**
 * The initial task context: the anchors as summaries, a review reminder when
 * nodes are overdue, and the exploring/derived-status protocol statement.
 * Summaries only (two-level injection) — full bodies are fetched via tools.
 */
export function initialContextText(
  graph: Graph,
  anchors: readonly string[],
  tools: ToolRefs,
  stale?: StaleReport,
): string {
  return frame(
    [
      "以下是与当前任务相关的 DLG（决策谱系图）上下文。决策是项目已作出的、会限制后续实现选择空间的决定；前提是项目运作依赖的客观事实。",
      renderContext(graph, anchors),
      staleHint(stale),
      `以上为摘要级内容，正文与理由未包含。完整内容与上下游经 ${tools.show} 等查询工具按需获取；检索经 ${tools.search}（覆盖 id、摘要、正文与理由）。`,
      "写节点正文时用简洁的 Markdown：短段落、要点列表、行内代码与代码块，不写标题、不复述摘要。",
    ]
      .filter((part) => part.length > 0)
      .join("\n\n"),
  );
}

/** One line of review debt, omitted when nothing is overdue. */
function staleHint(stale: StaleReport | undefined): string {
  if (stale === undefined) return "";
  const total = stale.overdue.length + stale.never.length;
  if (total === 0) return "";
  const parts: string[] = [];
  if (stale.overdue.length > 0)
    parts.push(`${stale.overdue.length} 个节点超过 ${stale.days} 天未复核`);
  if (stale.never.length > 0) parts.push(`${stale.never.length} 个节点从未复核`);
  return `- 复核提醒：${parts.join("、")}（明细与排序用 stale 查询工具）。`;
}

const ORIENTATION_ROOTS = 8;

/**
 * Root decisions shown in the over-budget orientation. Shared with the known-set
 * seeding so the session's tracked baseline matches what the orientation actually
 * injected.
 */
export function orientationRoots(graph: Graph): RefinoNode[] {
  return [...graph.nodes.values()]
    .filter((node) => node.type === "decision" && node.grounds.length === 0)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, ORIENTATION_ROOTS);
}

/**
 * Minimal orientation for graphs above the auto-anchor budget — enough for the
 * model to locate nodes by search instead of working without any project context.
 */
export function orientationText(graph: Graph, tools: ToolRefs): string {
  const roots = orientationRoots(graph);
  const lines = [
    `已连接 DLG（决策谱系图，共 ${graph.nodes.size} 个节点）。图超过自动锚点预算，本次未注入全图摘要。`,
  ];
  if (roots.length > 0) {
    lines.push(
      roots.length === ORIENTATION_ROOTS
        ? `根决策（决策空间顶层）摘要，前 ${ORIENTATION_ROOTS} 个：`
        : "根决策（决策空间顶层）摘要：",
    );
    lines.push(...roots.map((node) => `- ${node.id} ${node.summary}`));
  }
  lines.push(
    `用 ${tools.search} 按摘要、正文或 ID 定位节点，${tools.show} / ${tools.grounds} 按需查询；长期未复核的节点用 ${tools.stale} 查看。`,
  );
  return frame(lines.join("\n"));
}

/**
 * One injected update: session-known-set field-level changes, anchor delta
 * events and the pending-review set. Known changes carry old→new and
 * added/removed values because they are the only place the model learns what
 * shifted since it last looked; nodes never seen stay silent (the known set
 * is the notification's reference frame).
 * Pending review stays change-source-derived and unfiltered: re-check
 * upstream before modifying, independent of what the model has read. The
 * rendered text is a pure function of its inputs, which the injection-side
 * identical-text guard relies on.
 */
export function updateText(
  delta: DeltaEvent[],
  known: KnownChange[],
  pending: RefinoNode[],
): string | undefined {
  const lines: string[] = [];
  for (const change of [...known].sort(CHANGE_ORDER)) {
    lines.push(knownLine(change));
  }
  for (const event of delta) {
    const label = DELTA_LABELS[event.type];
    if (label) lines.push(`- ${label}: ${event.id}`);
  }
  if (pending.length > 0) {
    lines.push(
      `- 待审查（其直接上游已变化，修改前先复核）: ${pending.map((node) => node.id).join(", ")}`,
    );
  }
  if (lines.length === 0) return undefined;
  return frame(["DLG 上下文更新：", ...lines].join("\n"));
}

const CHANGE_ORDER = (a: KnownChange, b: KnownChange): number =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : KIND_RANK[a.kind] - KIND_RANK[b.kind];

const KIND_RANK: Record<KnownChange["kind"], number> = {
  deleted: 0,
  rebuilt: 1,
  summary: 2,
  exploring: 3,
  grounds: 4,
  children: 5,
  content: 6,
  touched: 7,
} as const;

function knownLine(change: KnownChange): string {
  switch (change.kind) {
    case "deleted":
      return change.summary === undefined
        ? `- ${change.id} 已删除`
        : `- ${change.id} 已删除（原摘要：${change.summary}）`;
    case "rebuilt":
      return `- ${change.id} 以另一类型重建（${change.fromType} → ${change.toType}），此前信息已失效`;
    case "summary":
      return `- ${change.id} 摘要变更：${change.from} → ${change.to}`;
    case "exploring":
      return change.to
        ? `- ${change.id} 已标记为探索中（试行承诺，其下游细化随之探索中）`
        : `- ${change.id} 已定案（探索中标记移除，子树随之定案）`;
    case "grounds":
      return `- ${change.id} 依据变更：${listChange(change.added, change.removed)}`;
    case "children":
      return `- ${change.id} 直接下游变更：${listChange(change.added, change.removed)}`;
    case "content":
      return `- ${change.id} 正文已更新（如仍需引用请重新获取）`;
    case "touched":
      return `- ${change.id} 已变更`;
  }
}

function listChange(added: string[], removed: string[]): string {
  const parts: string[] = [];
  if (added.length > 0) parts.push(`新增 ${added.join("、")}`);
  if (removed.length > 0) parts.push(`移除 ${removed.join("、")}`);
  return parts.join("；");
}

const DELTA_LABELS: Record<DeltaEvent["type"], string> = {
  anchor_added: "新增作用域锚点",
  anchor_removed: "移除作用域锚点",
} as const;
