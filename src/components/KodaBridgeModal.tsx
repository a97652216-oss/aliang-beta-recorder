import React, { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, Send, ScrollText, X } from "lucide-react";
import { useStudioStore } from "../store/useStudioStore";
import { IonBadge } from "./IonBadge";

interface KodaStatus {
  workbenchOnline: boolean;
  workbenchUrl: string;
  timelineName: string;
  worksRoot: string;
  episodeTitle: string;
  episodeDir: string;
  scriptText: string;
}

export const KodaBridgeModal: React.FC = () => {
  const {
    project,
    enginePort,
    showKodaModal,
    setShowKodaModal,
    updateTeleprompter,
    mutateProject,
    setToast,
  } = useStudioStore();

  const [workbenchUrl, setWorkbenchUrl] = useState("http://localhost:5198");
  const [worksRoot, setWorksRoot] = useState("");
  const [status, setStatus] = useState<KodaStatus | null>(null);
  const [busy, setBusy] = useState(false);

  const probe = async (wb = workbenchUrl, root = worksRoot) => {
    setBusy(true);
    try {
      const qs = new URLSearchParams({ workbenchUrl: wb });
      if (root) qs.set("worksRoot", root);
      const res = await fetch(`http://127.0.0.1:${enginePort}/api/koda/discover?${qs.toString()}`).then((r) => r.json());
      if (res.ok) {
        setStatus(res);
        if (res.worksRoot && !root) setWorksRoot(res.worksRoot);
      }
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (showKodaModal) void probe();
  }, [showKodaModal]);

  if (!showKodaModal) return null;

  const pullScriptToTeleprompter = () => {
    if (!status?.scriptText || !project) return;
    updateTeleprompter({ text: status.scriptText });
    mutateProject((d) => {
      d.kodaLink = {
        worksRoot: status.worksRoot,
        workbenchUrl: status.workbenchUrl,
        episodeTitle: status.episodeTitle,
      };
    });
    window.aliangAPI?.syncTeleprompter({ ...project.teleprompter, text: status.scriptText });
    setToast("已将 Koda 本期配音稿同步到提词器");
  };

  const pushToKoda = async () => {
    if (!project) return;
    setBusy(true);
    try {
      // First create a fast rendered MP4 via headless exporter (or reuse latest export) so Koda gets a playable file
      const expRes = await fetch(`http://127.0.0.1:${enginePort}/api/export/headless`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project }),
      }).then((r) => r.json());

      const pushRes = await fetch(`http://127.0.0.1:${enginePort}/api/koda/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project,
          workbenchUrl,
          worksRoot: status?.worksRoot || worksRoot,
          episodeDir: status?.episodeDir || "",
          exportedVideoPath: expRes.path || null,
        }),
      }).then((r) => r.json());

      if (pushRes.ok) {
        setToast(
          pushRes.rpcPushed
            ? "已直接推入 Koda 剪辑工作台时间轴（含字幕）！"
            : `已复制到 Koda 本期「02 素材/录屏演示」（${pushRes.copiedFiles?.length || 0} 个文件）`,
        );
      } else {
        setToast(pushRes.rpcError || "推送失败，请确认 Koda 剪辑台已打开");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => setShowKodaModal(false)}>
      <div className="modal-card al-floating al-on-glass" onClick={(e) => e.stopPropagation()} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="ctrl-row">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <IonBadge id="at-circle" variant="soft" />
            <strong style={{ fontSize: 15 }}>联动 Koda 剪辑工作台（可选插件式互通）</strong>
          </div>
          <button className="btn-ghost" style={{ width: 28, height: 28, padding: 0 }} onClick={() => setShowKodaModal(false)}>
            <X size={14} />
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>Koda 剪辑台地址</div>
            <input className="studio-input" style={{ width: "100%" }} value={workbenchUrl} onChange={(e) => setWorkbenchUrl(e.target.value)} />
          </div>
          <div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>Koda 作品库目录</div>
            <div style={{ display: "flex", gap: 4 }}>
              <input className="studio-input" style={{ flex: 1 }} value={worksRoot} onChange={(e) => setWorksRoot(e.target.value)} placeholder="自动探测中…" />
              {window.aliangAPI && (
                <button
                  className="btn-ghost"
                  onClick={async () => {
                    const folder = await window.aliangAPI?.pickFolder();
                    if (folder) {
                      setWorksRoot(folder);
                      void probe(workbenchUrl, folder);
                    }
                  }}
                >
                  选目录
                </button>
              )}
            </div>
          </div>
        </div>

        <div style={{ background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", borderRadius: "var(--al-r-control)", padding: 12, display: "flex", flexDirection: "column", gap: 4 }}>
          <div className="ctrl-row">
            <span className="ctrl-label">Koda 剪辑工作台状态</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: status?.workbenchOnline ? "#22c55e" : "#f59e0b" }}>
              <CheckCircle2 size={13} />
              {status?.workbenchOnline ? `在线（${status.timelineName || "已连接"}）` : "离线（仍可通过文件夹素材同步）"}
            </span>
          </div>
          <div className="ctrl-row">
            <span className="ctrl-label">当前侦测期数</span>
            <span className="ctrl-sub">{status?.episodeTitle || "未探测到本期指针"}</span>
          </div>
          <div className="ctrl-row">
            <span className="ctrl-label">本期配音稿</span>
            <span className="ctrl-sub">{status?.scriptText ? `已读取 ${status.scriptText.length} 字` : "暂无配音稿"}</span>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <button className="btn-ghost" onClick={() => void probe()} disabled={busy}>
            <RefreshCw size={13} />
            <span>重新探测</span>
          </button>

          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn-ghost" disabled={!status?.scriptText || !project} onClick={pullScriptToTeleprompter}>
              <ScrollText size={13} />
              <span>拉取文稿到提词器</span>
            </button>
            <button className="btn-primary" disabled={!project || busy} onClick={pushToKoda}>
              <Send size={13} />
              <span>{busy ? "推送中…" : "推送录屏与字幕到 Koda"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
