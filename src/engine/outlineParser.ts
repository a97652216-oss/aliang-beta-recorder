export interface OutlineCard {
  id: string;
  index: number;
  section?: string;
  headline: string;
  bullets: string[];
  keywords: string[];
}

export const DEFAULT_OUTLINE_MARKDOWN = `## 【开场】直击痛点：告别盯稿念经
- 录屏口播最怕 **眼神飘移** 和 **背稿卡壳**
- 贴近 **摄像头正下方** 置顶，自然直视镜头

## 【核心】大纲卡片提词怎么用
- 直接粘贴或导入 **Markdown 大纲**（支持 \`#\` / \`-\` / \`【标签】\`）
- 大字号高对比度只高亮 **当前要点**，扫一眼就能接着讲

## 【操作】极简快捷键不打断节奏
- \`空格\` / \`↓\` / \`→\` 切到下一要点，\`↑\` / \`←\` 回看上一要点
- \`P\` 一键暂停，\`R\` 一键重来回到第一页

## 【结尾】防穿帮隐身 + 跨平台开源
- 默认开启 **录屏防穿帮保护**，画面完全拍不到提词器
- 支持 **macOS & Windows** 双端安装包，开箱即用`;

const TAG_PREFIX_RE = /^【([^】]{1,16})】\s*(.*)$/;
const HEADING_RE = /^(#{1,6})\s+(.+)$/;
const BULLET_RE = /^(\s*)(?:[-*+]|\d+[.)])\s+(.+)$/;

export function stripInlineMarkdown(raw: string): string {
  return raw
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractKeywords(raw: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const push = (word: string) => {
    const clean = word.trim();
    if (!clean || clean.length > 24 || seen.has(clean)) return;
    seen.add(clean);
    found.push(clean);
  };

  for (const m of raw.matchAll(/\*\*([^*]+)\*\*/g)) push(m[1]);
  for (const m of raw.matchAll(/__([^_]+)__/g)) push(m[1]);
  for (const m of raw.matchAll(/`([^`]+)`/g)) push(m[1]);

  return found.slice(0, 6);
}

function splitTagPrefix(text: string): { section?: string; rest: string } {
  const match = text.trim().match(TAG_PREFIX_RE);
  if (!match) return { rest: text.trim() };
  const section = match[1].trim();
  const rest = match[2].trim();
  return { section, rest: rest || section };
}

export function parseMarkdownOutline(markdown: string): OutlineCard[] {
  const normalized = (markdown || "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) {
    return [
      {
        id: "card-0",
        index: 0,
        section: "提示",
        headline: "粘贴或导入 Markdown 大纲即可开始卡片提词",
        bullets: ["支持 # 标题、- 列表项、**关键词高亮** 与 【框架标签】"],
        keywords: ["Markdown 大纲", "关键词高亮"],
      },
    ];
  }

  const lines = normalized
    .split("\n")
    .map((l) => l.replace(/\s+$/, ""))
    .filter((l) => l.trim().length > 0 && !/^\s*[-*_]{3,}\s*$/.test(l));

  const hasHeadings = lines.some((l) => HEADING_RE.test(l.trim()));
  const hasBullets = lines.some((l) => BULLET_RE.test(l));

  const rawCards: Array<{
    section?: string;
    headlineRaw: string;
    bulletsRaw: string[];
  }> = [];

  if (hasHeadings) {
    let activeTopSection: string | undefined;
    let current: { section?: string; headlineRaw: string; bulletsRaw: string[] } | null = null;
    const hasSubHeadings = lines.some((l) => /^#{2,6}\s+/.test(l.trim()));

    for (const line of lines) {
      const trimmed = line.trim();
      const heading = trimmed.match(HEADING_RE);
      if (heading) {
        const level = heading[1].length;
        const body = heading[2].trim();
        if (level === 1 && hasSubHeadings) {
          activeTopSection = stripInlineMarkdown(body);
          continue;
        }
        const { section, rest } = splitTagPrefix(body);
        current = {
          section: section || activeTopSection,
          headlineRaw: rest,
          bulletsRaw: [],
        };
        rawCards.push(current);
        continue;
      }

      const bullet = line.match(BULLET_RE);
      const itemRaw = bullet ? bullet[2].trim() : trimmed;
      if (!current) {
        const { section, rest } = splitTagPrefix(itemRaw);
        current = { section, headlineRaw: rest, bulletsRaw: [] };
        rawCards.push(current);
      } else {
        current.bulletsRaw.push(itemRaw);
      }
    }
  } else if (hasBullets) {
    let current: { section?: string; headlineRaw: string; bulletsRaw: string[] } | null = null;
    const topIndent = Math.min(
      ...lines
        .map((l) => l.match(BULLET_RE))
        .filter((m): m is RegExpMatchArray => Boolean(m))
        .map((m) => m[1].replace(/\t/g, "  ").length),
    );

    for (const line of lines) {
      const bullet = line.match(BULLET_RE);
      if (bullet) {
        const indent = bullet[1].replace(/\t/g, "  ").length;
        const itemRaw = bullet[2].trim();
        if (indent <= topIndent || !current) {
          const { section, rest } = splitTagPrefix(itemRaw);
          current = { section, headlineRaw: rest, bulletsRaw: [] };
          rawCards.push(current);
        } else {
          current.bulletsRaw.push(itemRaw);
        }
      } else {
        const trimmed = line.trim();
        const { section, rest } = splitTagPrefix(trimmed);
        if (section || !current) {
          current = { section, headlineRaw: rest, bulletsRaw: [] };
          rawCards.push(current);
        } else {
          current.bulletsRaw.push(trimmed);
        }
      }
    }
  } else {
    for (const line of lines) {
      const trimmed = line.trim();
      const { section, rest } = splitTagPrefix(trimmed);
      rawCards.push({ section, headlineRaw: rest, bulletsRaw: [] });
    }
  }

  return rawCards
    .map((card, idx) => {
      const headline = stripInlineMarkdown(card.headlineRaw);
      const bullets = card.bulletsRaw.map(stripInlineMarkdown).filter(Boolean);
      const kwSource = [card.headlineRaw, ...card.bulletsRaw].join(" ");
      const keywords = extractKeywords(kwSource);
      return {
        id: `card-${idx}`,
        index: idx,
        section: card.section,
        headline,
        bullets,
        keywords,
      };
    })
    .filter((card) => card.headline.length > 0);
}
