import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileUp,
  Layers,
  Lock,
  Network,
  Pause,
  Pin,
  Play,
  RotateCcw,
  ScrollText,
  Unlock,
  X,
} from "lucide-react";
import { DEFAULT_OUTLINE_MARKDOWN, parseMarkdownOutline } from "../engine/outlineParser";
import type { WhiteboardTimelineLayout } from "../types/electron";
import { IonBadge } from "./IonBadge";

type PrompterMode = "outline" | "scroll";

export const TeleprompterView: React.FC = () => {
  const [text, setText] = useState(DEFAULT_OUTLINE_MARKDOWN);
  const [mode, setMode] = useState<PrompterMode>("outline");
  const [activeIndex, setActiveIndex] = useState(0);
  const [outlinePaused, setOutlinePaused] = useState(false);
  const [fontSize, setFontSize] = useState(28);
  const [opacity, setOpacity] = useState(0.9);
  const [speed, setSpeed] = useState(36);
  const [mirror, setMirror] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [editing, setEditing] = useState(false);
  const [clickThrough, setClickThrough] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [wbLayout, setWbLayout] = useState<WhiteboardTimelineLayout>("horizontal");
  const [notice, setNotice] = useState("");

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const cards = useMemo(() => parseMarkdownOutline(text), [text]);
  const safeIndex = Math.min(activeIndex, Math.max(0, cards.length - 1));
  const currentCard = cards[safeIndex] || cards[0];
  const nextCard = safeIndex + 1 < cards.length ? cards[safeIndex + 1] : null;

  const flashNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(""), 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (activeIndex >= cards.length && cards.length > 0) {
      setActiveIndex(cards.length - 1);
    }
  }, [activeIndex, cards.length]);

  useEffect(() => {
    if (!window.aliangAPI) return;
    return window.aliangAPI.onTeleprompterSync((payload) => {
      if (typeof payload.text === "string" && payload.text.trim()) {
        setText(payload.text);
        setActiveIndex(0);
      }
      if (payload.mode === "outline" || payload.mode === "scroll") setMode(payload.mode);
      if (typeof payload.fontSize === "number") setFontSize(payload.fontSize);
      if (typeof payload.opacity === "number") setOpacity(payload.opacity);
      if (typeof payload.scrollSpeed === "number") setSpeed(payload.scrollSpeed);
      if (typeof payload.mirrorHorizontal === "boolean") setMirror(payload.mirrorHorizontal);
      if (typeof payload.playing === "boolean") setPlaying(payload.playing);
    });
  }, []);

  // Auto-scroll tick for full-script scroll mode
  useEffect(() => {
    if (mode !== "scroll" || !playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      if (scrollerRef.current) {
        scrollerRef.current.scrollTop += speed * dt;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, playing, speed]);

  const goPrevCard = useCallback(() => {
    setOutlinePaused(false);
    setActiveIndex((idx) => Math.max(0, idx - 1));
  }, []);

  const goNextCard = useCallback(() => {
    setOutlinePaused(false);
    setActiveIndex((idx) => Math.min(cards.length - 1, idx + 1));
  }, [cards.length]);

  const handleRestart = useCallback(() => {
    if (mode === "outline") {
      setActiveIndex(0);
      setOutlinePaused(false);
      flashNotice("已回到第 1 张大纲卡片");
    } else {
      if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
      setPlaying(false);
      flashNotice("已回到提词开头");
    }
  }, [mode, flashNotice]);

  const handleTogglePause = useCallback(() => {
    if (mode === "outline") {
      setOutlinePaused((prev) => {
        const next = !prev;
        flashNotice(next ? "已暂停提词（按 P 继续）" : "已恢复提词");
        return next;
      });
    } else {
      setPlaying((prev) => !prev);
    }
  }, [mode, flashNotice]);

  // Minimalist keyboard shortcuts: Space/Arrows flip cards, P pause, R restart
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (e.key === "Escape") {
        e.preventDefault();
        if (editing) setEditing(false);
        else if (clickThrough) { setClickThrough(false); window.aliangAPI?.setTeleprompterClickThrough(false); }
        else if (playing) setPlaying(false);
        else void window.aliangAPI?.toggleTeleprompter(false);
        return;
      }
      if (editing || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === "Space") {
        e.preventDefault();
        if (mode === "outline") {
          if (e.shiftKey) goPrevCard();
          else goNextCard();
        } else {
          setPlaying((prev) => !prev);
        }
        return;
      }

      if (mode === "outline") {
        if (e.code === "ArrowDown" || e.code === "ArrowRight" || e.code === "PageDown") {
          e.preventDefault();
          goNextCard();
          return;
        }
        if (e.code === "ArrowUp" || e.code === "ArrowLeft" || e.code === "PageUp") {
          e.preventDefault();
          goPrevCard();
          return;
        }
      }

      if (e.code === "KeyP") {
        e.preventDefault();
        handleTogglePause();
        return;
      }

      if (e.code === "KeyR" || e.code === "Home") {
        e.preventDefault();
        handleRestart();
      }
    };

    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (editing || tag === "INPUT" || tag === "TEXTAREA") return;
      const pasted = e.clipboardData?.getData("text/plain")?.trim();
      if (!pasted) return;
      e.preventDefault();
      const parsed = parseMarkdownOutline(pasted);
      setText(pasted);
      setActiveIndex(0);
      setOutlinePaused(false);
      setMode("outline");
      flashNotice(`已粘贴 Markdown 大纲（${parsed.length} 张要点卡）`);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("paste", onPaste);
    };
  }, [editing, clickThrough, playing, mode, goNextCard, goPrevCard, handleTogglePause, handleRestart, flashNotice]);

  const handleImportMarkdownFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      if (!content.trim()) {
        flashNotice("导入文件为空");
        return;
      }
      const parsed = parseMarkdownOutline(content);
      setText(content);
      setActiveIndex(0);
      setOutlinePaused(false);
      setEditing(false);
      setMode("outline");
      flashNotice(`已导入 ${file.name}（${parsed.length} 张要点卡）`);
    };
    reader.readAsText(file, "utf-8");
    e.target.value = "";
  };

  return (
    <div
      className="teleprompter-window al-glass-liquid al-on-glass"
      style={{
        position: "relative",
        width: "100vw",
        height: "100vh",
        background: `color-mix(in srgb, var(--al-bg-page) ${Math.round(Math.max(42, opacity * 78))}%, transparent)`,
        borderRadius: "var(--al-r-panel)",
        border: "1px solid var(--al-glass-border)",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        color: "var(--text-primary)",
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        aria-label="导入 Markdown 大纲文件"
        style={{ display: "none" }}
        onChange={handleImportMarkdownFile}
      />

      {/* Top draggable control strip */}
      <div
        className="drag-region"
        style={{
          minHeight: 40,
          padding: 8,
          flexWrap: "wrap",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          background: "transparent",
          borderBottom: "1px solid var(--al-border-hairline)",
          flexShrink: 0,
        }}
      >
        <div className="no-drag" style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <IonBadge id="reader" variant="solid" />
          {/* Mode segmented switch */}
          <div
            role="tablist"
            aria-label="提词模式切换"
            style={{
              display: "inline-flex",
              background: "var(--al-bg-fill)",
              borderRadius: "var(--al-r-control)",
              padding: 4,
              gap: 4,
              flexShrink: 0,
            }}
          >
            <button
              role="tab"
              aria-selected={mode === "outline"}
              onClick={() => {
                setMode("outline");
                setPlaying(false);
              }}
              style={{
                height: 20,
                padding: "0 4px",
                borderRadius: "var(--al-r-control)",
                fontSize: 12,
                fontWeight: 600,
                whiteSpace: "nowrap",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                background: mode === "outline" ? "var(--accent)" : "transparent",
                color: mode === "outline" ? "var(--al-text-on-accent)" : "var(--text-secondary)",
              }}
            >
              <Layers size={11} />
              <span>大纲卡片</span>
            </button>
            <button
              role="tab"
              aria-selected={mode === "scroll"}
              onClick={() => setMode("scroll")}
              style={{
                height: 20,
                padding: "0 4px",
                borderRadius: "var(--al-r-control)",
                fontSize: 12,
                fontWeight: 600,
                whiteSpace: "nowrap",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                background: mode === "scroll" ? "var(--accent)" : "transparent",
                color: mode === "scroll" ? "var(--al-text-on-accent)" : "var(--text-secondary)",
              }}
            >
              <ScrollText size={11} />
              <span>全文滚动</span>
            </button>
          </div>
        </div>

        <div className="no-drag" style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          <button
            className="btn-ghost"
            style={{ height: 24, padding: "0 4px", fontSize: 12, whiteSpace: "nowrap" }}
            title="导入本地 .md / .txt 大纲文件"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp size={11} />
            <span>导入MD</span>
          </button>
          <button
            className="btn-ghost"
            style={{ height: 24, padding: "0 4px", fontSize: 12, whiteSpace: "nowrap" }}
            title="粘贴或编辑 Markdown 大纲 / 提词稿"
            onClick={() => setEditing(!editing)}
          >
            {editing ? "完成" : "改稿"}
          </button>
          <button
            className="btn-ghost"
            style={{ height: 24, width: 24, padding: 0 }}
            title="贴近 MacBook 摄像头正下方居中停靠（减少眼神飘移）"
            aria-label="贴近镜头停靠"
            onClick={async () => {
              const res = await window.aliangAPI?.dockTeleprompterToCamera?.();
              flashNotice(res?.ok ? "已贴近摄像头正下方停靠" : "桌面版支持窗口贴近镜头");
            }}
          >
            <Crosshair size={12} />
          </button>
          <button
            className="btn-ghost"
            style={{
              height: 24,
              width: 24,
              padding: 0,
              color: alwaysOnTop ? "var(--accent)" : "var(--text-secondary)",
            }}
            aria-label="切换窗口置顶"
            aria-pressed={alwaysOnTop}
            title={alwaysOnTop ? "当前已置顶（点击取消置顶）" : "点击恢复置顶"}
            onClick={async () => {
              const next = !alwaysOnTop;
              setAlwaysOnTop(next);
              await window.aliangAPI?.setTeleprompterAlwaysOnTop?.(next);
              flashNotice(next ? "已开启窗口置顶" : "已取消窗口置顶");
            }}
          >
            <Pin size={12} />
          </button>
          <button
            className="btn-ghost"
            style={{ height: 24, padding: "0 4px", fontSize: 12, whiteSpace: "nowrap" }}
            aria-label="切换白板时间线方向"
            title={`白板时间线方向：${wbLayout === "vertical" ? "纵向 (vertical)" : "横向 (horizontal)"}`}
            onClick={() => setWbLayout((prev) => (prev === "horizontal" ? "vertical" : "horizontal"))}
          >
            {wbLayout === "vertical" ? "纵向" : "横向"}
          </button>
          <button
            className="btn-ghost"
            style={{ height: 24, padding: "0 4px", fontSize: 12, whiteSpace: "nowrap" }}
            title="将当前提词稿按框架逻辑词写入 ~/.cloverboard/inbox.json 并后台唤起手写白板（隐身时间线提词）"
            onClick={async () => {
              if (!window.aliangAPI?.launchWhiteboardPrompter) {
                flashNotice("请在桌面版使用白板联动");
                return;
              }
              const res = await window.aliangAPI.launchWhiteboardPrompter({
                title: "隐身提词时间线",
                outlineText: text,
                stealth: true,
                mode: "timeline",
                layout: wbLayout,
              });
              flashNotice(res.ok ? "已唤起隐身时间线白板并复制大纲" : String(res.error || "白板未安装"));
            }}
          >
            <Network size={11} />
            <span>白板提词</span>
          </button>
          <button
            className="btn-ghost"
            style={{ height: 24, padding: "0 4px", fontSize: 12, whiteSpace: "nowrap" }}
            title={mode === "outline" ? "暂停/继续（快捷键 P）" : "滚动/暂停（快捷键 空格 / P）"}
            onClick={handleTogglePause}
          >
            {(mode === "outline" ? outlinePaused : !playing) ? <Play size={11} /> : <Pause size={11} />}
            <span>{mode === "outline" ? (outlinePaused ? "继续" : "暂停") : playing ? "暂停" : "滚动"}</span>
          </button>
          <button
            className="btn-ghost"
            style={{ height: 24, width: 24, padding: 0 }}
            onClick={handleRestart}
            title="一键重来（快捷键 R）"
            aria-label="一键重来"
          >
            <RotateCcw size={12} />
          </button>
          <button
            className="btn-ghost"
            style={{
              height: 24,
              padding: "0 4px",
              fontSize: 12,
              whiteSpace: "nowrap",
              color: mirror ? "var(--accent)" : undefined,
            }}
            title="切换文字水平镜像（配合分光镜）"
            onClick={() => setMirror(!mirror)}
          >
            镜像
          </button>
          <button
            className="btn-ghost"
            style={{ height: 24, width: 24, padding: 0 }}
            title="锁定鼠标穿透"
            aria-label="锁定鼠标穿透"
            onClick={() => {
              const next = !clickThrough;
              setClickThrough(next);
              window.aliangAPI?.setTeleprompterClickThrough(next);
            }}
          >
            {clickThrough ? <Lock size={12} /> : <Unlock size={12} />}
          </button>
          <button
            className="btn-ghost"
            style={{ width: 24, height: 24, padding: 0 }}
            aria-label="关闭提词器"
            onClick={() => void window.aliangAPI?.toggleTeleprompter(false)}
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          style={{
            position: "absolute",
            top: 40,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 25,
            background: "var(--bg-panel)",
            border: "1px solid var(--al-accent-soft)",
            color: "var(--text-primary)",
            padding: "4px 10px",
            borderRadius: "var(--al-r-control)",
            fontSize: 12,
            fontWeight: 600,
            whiteSpace: "nowrap",
            boxShadow: "0 6px 18px rgba(0, 0, 0, 0.5)",
            pointerEvents: "none",
          }}
        >
          {notice}
        </div>
      )}

      {/* Main Content Area */}
      {editing ? (
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
          <div
            style={{
              padding: "4px 12px",
              fontSize: 12,
              color: "var(--text-secondary)",
              background: "var(--al-accent-soft)",
              borderBottom: "1px solid var(--al-border-hairline)",
            }}
          >
            直接粘贴 Markdown 大纲（`## 标题` / `- 要点` / `**关键词**` / `【框架词】`），点右上角「完成」即自动生成高对比度要点卡。
          </div>
          <textarea
            aria-label="Markdown 大纲与提词稿编辑器"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setActiveIndex(0);
            }}
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              padding: 12,
              fontSize: 14,
              lineHeight: 1.6,
              color: "var(--text-primary)",
              resize: "none",
              outline: "none",
              userSelect: "text",
            }}
          />
        </div>
      ) : mode === "outline" ? (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            padding: "10px 14px 8px",
            gap: 8,
            transform: mirror ? "scaleX(-1)" : undefined,
          }}
        >
          {/* Progress header + segmented bar */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
              <span
                className="tabular-nums"
                data-testid="outline-progress"
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--al-text-on-accent)",
                  background: "var(--accent)",
                  padding: "4px 8px",
                  borderRadius: "var(--al-r-control)",
                }}
              >
                {safeIndex + 1} / {cards.length}
              </span>
              {currentCard.section && (
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--text-primary)",
                    background: "var(--al-accent-soft)",
                    border: "1px solid var(--al-accent-soft)",
                    padding: "4px 8px",
                    borderRadius: "var(--al-r-control)",
                  }}
                >
                  {currentCard.section}
                </span>
              )}
              {outlinePaused && (
                <span
                  data-testid="outline-paused-badge"
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--text-primary)",
                    background: "var(--al-accent-soft)",
                    border: "1px solid var(--al-accent-soft)",
                    padding: "4px 8px",
                    borderRadius: "var(--al-r-control)",
                  }}
                >
                  已暂停
                </span>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 4, flex: 1 }}>
              {cards.map((card, i) => (
                <button
                  key={card.id}
                  aria-label={`跳到第 ${i + 1} 张要点卡：${card.headline}`}
                  onClick={() => {
                    setActiveIndex(i);
                    setOutlinePaused(false);
                  }}
                  style={{
                    flex: 1,
                    height: 5,
                    borderRadius: 999,
                    background:
                      i === safeIndex
                        ? "var(--accent)"
                        : i < safeIndex
                          ? "var(--al-accent-soft)"
                          : "var(--al-border-strong)",
                    transition: "background 0.15s ease",
                  }}
                />
              ))}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
              <button
                className="btn-ghost"
                aria-label="上一要点"
                disabled={safeIndex === 0}
                onClick={goPrevCard}
                style={{ height: 22, width: 24, padding: 0, opacity: safeIndex === 0 ? 0.35 : 1 }}
              >
                <ChevronLeft size={14} />
              </button>
              <button
                className="btn-ghost"
                aria-label="下一要点"
                disabled={safeIndex >= cards.length - 1}
                onClick={goNextCard}
                style={{ height: 22, width: 24, padding: 0, opacity: safeIndex >= cards.length - 1 ? 0.35 : 1 }}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          {/* Highlighted Active Outline Card (Content Layer — solid/crisp surface, no nested glass) */}
          <div
            data-testid="active-outline-card"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: "auto",
              padding: "12px 16px",
              borderRadius: "var(--al-r-card)",
              background: "var(--al-bg-card)",
              border: "1px solid var(--al-border-card)",
              borderLeft: "4px solid var(--accent)",
              boxShadow: "var(--al-shadow-sm)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <div
              data-testid="active-outline-headline"
              style={{
                fontSize,
                lineHeight: 1.32,
                fontWeight: 600,
                color: "var(--text-primary)",
                letterSpacing: "0.01em",
              }}
            >
              {currentCard.headline}
            </div>

            {currentCard.keywords.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {currentCard.keywords.map((kw) => (
                  <span
                    key={kw}
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: "var(--al-text-on-accent)",
                      background: "var(--accent)",
                      padding: "4px 8px",
                      borderRadius: "var(--al-r-control)",
                    }}
                  >
                    {kw}
                  </span>
                ))}
              </div>
            )}

            {currentCard.bullets.length > 0 && (
              <ul
                style={{
                  listStyle: "none",
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  marginTop: 4,
                }}
              >
                {currentCard.bullets.map((bullet, idx) => (
                  <li
                    key={`${currentCard.id}-b-${idx}`}
                    style={{
                      fontSize: 14,
                      lineHeight: 1.45,
                      color: "var(--text-primary)",
                      fontWeight: 500,
                      display: "flex",
                      alignItems: "baseline",
                      gap: 8,
                    }}
                  >
                    <span style={{ color: "var(--accent)", fontWeight: 600 }}>•</span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Next Card Peek */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              fontSize: 12,
              color: "var(--text-secondary)",
              padding: "0 4px",
              flexShrink: 0,
            }}
          >
            <span
              data-testid="next-outline-peek"
              style={{
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {nextCard
                ? `下一要点：${nextCard.section ? `【${nextCard.section}】` : ""}${nextCard.headline}`
                : "已是最后一条要点 · 按 R 一键重来"}
            </span>
            <span style={{ fontSize: 12, color: "var(--text-secondary)", flexShrink: 0 }}>
              空格/↓ 下一页 · ↑ 上一页 · P 暂停 · R 重来
            </span>
          </div>
        </div>
      ) : (
        <div
          ref={scrollerRef}
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "24px 24px 80px",
            transform: mirror ? "scaleX(-1)" : undefined,
          }}
        >
          <div
            style={{
              fontSize,
              lineHeight: 1.65,
              fontWeight: 600,
              color: "var(--text-primary)",
              whiteSpace: "pre-wrap",
              textAlign: "center",
            }}
          >
            {text}
          </div>
        </div>
      )}

      {/* Quick sliders footer */}
      <div
        style={{
          height: 30,
          padding: "0 12px",
          display: "flex",
          alignItems: "center",
          gap: 14,
          background: "transparent",
          borderTop: "1px solid var(--al-border-hairline)",
          fontSize: 12,
          color: "var(--text-secondary)",
          flexShrink: 0,
        }}
      >
        <label style={{ display: "flex", alignItems: "center", gap: 4, flex: 1 }}>
          <span style={{ whiteSpace: "nowrap" }}>字号 {fontSize}</span>
          <input
            type="range"
            className="studio-slider"
            min={20}
            max={52}
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
          />
        </label>
        {mode === "scroll" && (
          <label style={{ display: "flex", alignItems: "center", gap: 4, flex: 1 }}>
            <span style={{ whiteSpace: "nowrap" }}>速度 {speed}</span>
            <input
              type="range"
              className="studio-slider"
              min={12}
              max={120}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            />
          </label>
        )}
        <label style={{ display: "flex", alignItems: "center", gap: 4, flex: 1 }}>
          <span style={{ whiteSpace: "nowrap" }}>背景 {Math.round(opacity * 100)}%</span>
          <input
            type="range"
            className="studio-slider"
            min={35}
            max={98}
            value={Math.round(opacity * 100)}
            onChange={(e) => setOpacity(Number(e.target.value) / 100)}
          />
        </label>
      </div>
    </div>
  );
};
