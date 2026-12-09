import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type WhiteboardTimelineLayout = "horizontal" | "vertical";
export type WhiteboardMode = "timeline" | "mindmap";

export interface WhiteboardChapterInput {
  title: string;
  startMs?: number;
}

export interface WhiteboardOutlineOptions {
  title?: string;
  outlineText?: string;
  chapters?: WhiteboardChapterInput[];
  stealth?: boolean;
  mode?: WhiteboardMode;
  layout?: WhiteboardTimelineLayout;
}

export interface FrameworkTimelineNode {
  id: string;
  tag: string;
  label: string;
  title: string;
  points: string[];
  startMs?: number;
}

export interface CloverboardInboxPayload {
  version: 1;
  source: "aliang-beta-1";
  mode: WhiteboardMode;
  layout: WhiteboardTimelineLayout;
  stealth: boolean;
  title: string;
  outline: string;
  markdown: string;
  nodes: FrameworkTimelineNode[];
  updatedAt: string;
}

export interface WriteCloverboardOutlineOptions extends WhiteboardOutlineOptions {
  homeDir?: string;
  inboxPath?: string;
  outlinePath?: string;
  now?: Date;
}

export interface WriteCloverboardOutlineResult {
  inboxPath: string;
  outlinePath: string;
  markdown: string;
  payload: CloverboardInboxPayload;
  deepLinkUrl: string;
}

export const DEFAULT_FRAMEWORK_TAGS = ["钩子", "痛点", "核心", "案例", "结尾"] as const;

const FRAMEWORK_TAG_LINE_RE = /^(?:#{1,6}\s*|[-*+]\s*|\d+[.)、]\s*)?【([^】]{1,12})】\s*(.*)$/;

function normalizeLayout(layout?: string): WhiteboardTimelineLayout {
  return layout === "vertical" ? "vertical" : "horizontal";
}

function normalizeMode(mode?: string): WhiteboardMode {
  return mode === "mindmap" ? "mindmap" : "timeline";
}

function stripBulletPrefix(line: string): string {
  return line.replace(/^(?:[-*+]\s+|\d+[.)、]\s*)/, "").trim();
}

function pickFrameworkTagsForCount(count: number): string[] {
  if (count <= 1) return ["核心"];
  if (count === 2) return ["钩子", "结尾"];
  if (count === 3) return ["钩子", "核心", "结尾"];
  if (count === 4) return ["钩子", "痛点", "核心", "结尾"];
  return [...DEFAULT_FRAMEWORK_TAGS];
}

export function extractFrameworkTimelineNodes(
  outlineText: string,
  chapters?: WhiteboardChapterInput[],
): FrameworkTimelineNode[] {
  const rawLines = (outlineText || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  // 1. Preserve explicit framework logic words such as 【钩子】【痛点】【核心】【案例】【结尾】
  const explicitNodes: FrameworkTimelineNode[] = [];
  let current: FrameworkTimelineNode | null = null;

  for (const line of rawLines) {
    const match = line.match(FRAMEWORK_TAG_LINE_RE);
    if (match) {
      const tag = match[1].trim();
      const rest = match[2].trim();
      current = {
        id: `node-${explicitNodes.length + 1}`,
        tag,
        label: `【${tag}】`,
        title: rest || tag,
        points: rest ? [rest] : [],
      };
      explicitNodes.push(current);
      continue;
    }
    const clean = stripBulletPrefix(line);
    if (!clean) continue;
    if (current) {
      current.points.push(clean);
    } else {
      // Leading text before the first explicit tag becomes 【钩子】
      current = {
        id: `node-${explicitNodes.length + 1}`,
        tag: "钩子",
        label: "【钩子】",
        title: clean,
        points: [clean],
      };
      explicitNodes.push(current);
    }
  }

  if (explicitNodes.length > 0 && rawLines.some((line) => FRAMEWORK_TAG_LINE_RE.test(line))) {
    // Attach matching chapter timestamps when available
    if (chapters && chapters.length > 0) {
      explicitNodes.forEach((node, idx) => {
        if (typeof chapters[idx]?.startMs === "number") {
          node.startMs = chapters[idx].startMs;
        }
      });
    }
    return explicitNodes;
  }

  // 2. If chapters exist without explicit tags in outlineText, build timeline nodes from chapters
  if (chapters && chapters.length > 0) {
    const fallbackTags = pickFrameworkTagsForCount(chapters.length);
    return chapters.map((ch, idx) => {
      const match = ch.title.trim().match(FRAMEWORK_TAG_LINE_RE);
      const tag = match ? match[1].trim() : fallbackTags[Math.min(idx, fallbackTags.length - 1)];
      const title = match ? match[2].trim() || tag : ch.title.trim();
      const extraPoint = rawLines[idx] ? stripBulletPrefix(rawLines[idx]) : "";
      const points = extraPoint && extraPoint !== title ? [title, extraPoint] : [title];
      return {
        id: `node-${idx + 1}`,
        tag,
        label: `【${tag}】`,
        title,
        points,
        ...(typeof ch.startMs === "number" ? { startMs: ch.startMs } : {}),
      };
    });
  }

  // 3. Plain paragraphs without explicit tags: map onto canonical framework logic words
  const paragraphs = rawLines.map(stripBulletPrefix).filter(Boolean);
  if (paragraphs.length > 0) {
    const tags = pickFrameworkTagsForCount(paragraphs.length);
    const nodes: FrameworkTimelineNode[] = tags.map((tag, idx) => ({
      id: `node-${idx + 1}`,
      tag,
      label: `【${tag}】`,
      title: paragraphs[idx] || tag,
      points: paragraphs[idx] ? [paragraphs[idx]] : [],
    }));
    // Fold any extra paragraphs beyond 5 into 【案例】 (or the penultimate node)
    if (paragraphs.length > tags.length) {
      const targetIdx = Math.max(0, nodes.length - 2);
      for (let i = tags.length; i < paragraphs.length; i += 1) {
        nodes[targetIdx].points.push(paragraphs[i]);
      }
    }
    return nodes;
  }

  // 4. Default 5-stage narrative template when script is empty
  return [
    { id: "node-1", tag: "钩子", label: "【钩子】", title: "3秒抛出本期核心结果与反常识结论", points: ["3秒抛出本期核心结果与反常识结论"] },
    { id: "node-2", tag: "痛点", label: "【痛点】", title: "直击观众当前卡点与低效做法", points: ["直击观众当前卡点与低效做法"] },
    { id: "node-3", tag: "核心", label: "【核心】", title: "拆解关键步骤与底层方法论", points: ["拆解关键步骤与底层方法论"] },
    { id: "node-4", tag: "案例", label: "【案例】", title: "结合实操画面展示对比效果", points: ["结合实操画面展示对比效果"] },
    { id: "node-5", tag: "结尾", label: "【结尾】", title: "总结行动清单并引导关注互动", points: ["总结行动清单并引导关注互动"] },
  ];
}

export function buildWhiteboardOutlineMarkdown(
  title: string,
  outlineText: string,
  chapters?: WhiteboardChapterInput[],
  options?: { layout?: WhiteboardTimelineLayout; stealth?: boolean; mode?: WhiteboardMode },
): { markdown: string; nodes: FrameworkTimelineNode[] } {
  const cleanTitle = (title || "录制提词时间线").trim();
  const layout = normalizeLayout(options?.layout);
  const mode = normalizeMode(options?.mode);
  const stealth = options?.stealth !== false;
  const nodes = extractFrameworkTimelineNodes(outlineText, chapters);

  const layoutLabel = layout === "vertical" ? "纵向时间线 (vertical)" : "横向时间线 (horizontal)";
  const modeLabel = mode === "timeline" ? "时间线叙事" : "思维导图";
  const lines: string[] = [
    `# ${cleanTitle}`,
    "",
    `> ${stealth ? "隐身提词模式（录屏不可见）" : "白板提词模式"} · ${modeLabel} · ${layoutLabel}`,
    "",
  ];

  for (const node of nodes) {
    const timeSuffix = typeof node.startMs === "number" ? ` (${(node.startMs / 1000).toFixed(1)}s)` : "";
    lines.push(`## ${node.label}${timeSuffix}`);
    const points = node.points.length > 0 ? node.points : [node.title];
    for (const point of points) {
      lines.push(`- ${point}`);
    }
    lines.push("");
  }

  return { markdown: `${lines.join("\n").trimEnd()}\n`, nodes };
}

export function buildCloverboardImportUrl(opts?: {
  stealth?: boolean;
  mode?: WhiteboardMode;
  layout?: WhiteboardTimelineLayout;
}): string {
  const stealth = opts?.stealth !== false ? "1" : "0";
  const mode = normalizeMode(opts?.mode);
  const layout = normalizeLayout(opts?.layout);
  return `cloverboard://import?stealth=${stealth}&mode=${mode}&layout=${layout}`;
}

export function buildCloverboardLaunchArgs(opts?: {
  stealth?: boolean;
  mode?: WhiteboardMode;
  layout?: WhiteboardTimelineLayout;
}): { command: string; args: string[]; deepLinkUrl: string } {
  const deepLinkUrl = buildCloverboardImportUrl(opts);
  return {
    command: "open",
    args: ["-g", deepLinkUrl],
    deepLinkUrl,
  };
}

export function resolveCloverboardInboxPath(homeDir?: string, overridePath?: string): string {
  if (overridePath) return overridePath;
  if (process.env.CLOVERBOARD_INBOX_PATH) return process.env.CLOVERBOARD_INBOX_PATH;
  return path.join(homeDir || os.homedir(), ".cloverboard", "inbox.json");
}

export function writeCloverboardInbox(opts?: WriteCloverboardOutlineOptions): WriteCloverboardOutlineResult {
  const homeDir = opts?.homeDir || os.homedir();
  const layout = normalizeLayout(opts?.layout);
  const mode = normalizeMode(opts?.mode);
  const stealth = opts?.stealth !== false;
  const title = (opts?.title || "录制提词时间线").trim();

  const { markdown, nodes } = buildWhiteboardOutlineMarkdown(title, opts?.outlineText || "", opts?.chapters, {
    layout,
    mode,
    stealth,
  });

  const payload: CloverboardInboxPayload = {
    version: 1,
    source: "aliang-beta-1",
    mode,
    layout,
    stealth,
    title,
    outline: markdown,
    markdown,
    nodes,
    updatedAt: (opts?.now || new Date()).toISOString(),
  };

  const inboxPath = resolveCloverboardInboxPath(homeDir, opts?.inboxPath);
  fs.mkdirSync(path.dirname(inboxPath), { recursive: true });
  fs.writeFileSync(inboxPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");

  const outlinePath =
    opts?.outlinePath || path.join(homeDir, ".aliang-beta-1", "whiteboard-outlines", "recording-outline.md");
  fs.mkdirSync(path.dirname(outlinePath), { recursive: true });
  fs.writeFileSync(outlinePath, markdown, "utf8");

  const deepLinkUrl = buildCloverboardImportUrl({ stealth, mode, layout });
  return { inboxPath, outlinePath, markdown, payload, deepLinkUrl };
}
