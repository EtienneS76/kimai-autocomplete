import { relaunch } from "@tauri-apps/plugin-process";
import type { Update } from "@tauri-apps/plugin-updater";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatVersion, progressPercent } from "../lib/updates";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Mise à jour : notes de version, puis téléchargement (signature vérifiée par le plugin) et redémarrage. */
export default function UpdateModal({ update, onClose }: { update: Update; onClose: () => void }) {
  const [state, setState] = useState<{ step: "idle" | "downloading" | "installing" | "error"; percent: number; error?: string }>({
    step: "idle",
    percent: 0,
  });
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLElement>("button.primary")?.focus());
  }, []);
  const busy = state.step === "downloading" || state.step === "installing";

  const install = async () => {
    let downloaded = 0;
    let total: number | undefined;
    setState({ step: "downloading", percent: 0 });
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? undefined;
        else if (event.event === "Progress") {
          downloaded += event.data.chunkLength;
          setState({ step: "downloading", percent: progressPercent(downloaded, total) });
        } else if (event.event === "Finished") setState({ step: "installing", percent: 100 });
      });
      await relaunch();
    } catch (e) {
      setState({ step: "error", percent: 0, error: errorText(e) });
    }
  };

  return createPortal(
    <div className="modal-overlay picker-overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div
        ref={dialog}
        className="modal update-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-title"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !busy) {
            e.preventDefault();
            onClose();
          }
        }}
      >
        <header className="modal-head send-head">
          <div className="contrib-head-text">
            <h2 id="update-title">Une nouvelle version est disponible</h2>
            <span className="contrib-sub">
              {formatVersion(update.currentVersion)} → {formatVersion(update.version)}
            </span>
          </div>
        </header>
        <div className="update-body">
          {update.body?.trim() ? <pre className="update-notes">{update.body.trim()}</pre> : <p className="hint">Pas de notes de version.</p>}
          {busy && (
            <div className="update-progress" role="status" aria-live="polite">
              <div className="update-bar">
                <span style={{ width: `${state.step === "installing" ? 100 : state.percent}%` }} />
              </div>
              <span>{state.step === "installing" ? "Installation…" : `Téléchargement… ${state.percent ? `${state.percent} %` : ""}`}</span>
            </div>
          )}
          {state.step === "error" && <p className="error">La mise à jour a échoué : {state.error}</p>}
        </div>
        <footer className="send-foot">
          <button onClick={onClose} disabled={busy}>
            Plus tard
          </button>
          <button className="primary" onClick={() => void install()} disabled={busy}>
            {state.step === "error" ? "Réessayer" : "Installer et redémarrer"}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
