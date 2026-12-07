"use client";
import { useState } from "react";
import type { Diagnostic } from "@gizmobit/tools/src/latex/log";
import { SIcon } from "../studio/icons";

export function LogPanel({ diagnostics, log, message, open, onToggle, onJump, status, tool, ms, hasPdf }: {
  diagnostics: Diagnostic[]; log: string; message?: string; open: boolean; onToggle: () => void; onJump: (file: string | null, line: number | null) => void; status: string | null; tool?: string; ms?: number; hasPdf: boolean;
}) {
  const [tab, setTab] = useState<"issues" | "raw">("issues");
  const errors = diagnostics.filter((d) => d.severity === "error"), warns = diagnostics.filter((d) => d.severity === "warning");
  return (
    <section className="lx-log" data-open={open} aria-label="Compile output">
      <button className="lx-log-head" onClick={onToggle} aria-expanded={open}>
        <span style={{ display: "inline-block", transform: open ? "rotate(90deg)" : "none" }}><SIcon name="chevron" size={14} /></span>
        {status ? <span className="lx-stat" role="status"><i className="lx-spin" />{status}</span>
          : <span className="lx-stat" role="status">{errors.length > 0 ? <b className="bad">{errors.length} error{errors.length === 1 ? "" : "s"}</b> : hasPdf ? <b className="good"><SIcon name="check" size={14} />Compiled</b> : <span>Not compiled yet</span>}
            {warns.length > 0 && <span className="warn">{warns.length} warning{warns.length === 1 ? "" : "s"}</span>}
            {tool && ms ? <span className="faint">{tool} · {(ms / 1000).toFixed(1)} s</span> : null}</span>}
      </button>
      {open && (
        <div className="lx-log-body">
          <div className="lx-tabs sm" role="tablist"><button role="tab" aria-selected={tab === "issues"} onClick={() => setTab("issues")}>Problems</button><button role="tab" aria-selected={tab === "raw"} onClick={() => setTab("raw")}>Raw log</button></div>
          {tab === "issues" ? (
            <ul className="lx-issues">
              {message && <li className="err"><SIcon name="warn" size={15} /><span>{message}</span></li>}
              {diagnostics.length === 0 && !message && <li className="ok">{hasPdf ? "No problems found." : "Compile to see errors and warnings here."}</li>}
              {[...errors, ...warns].map((d, i) => (
                <li key={i} className={d.severity === "error" ? "err" : "warn"}><button onClick={() => onJump(d.file, d.line)} title="Show in the source"><SIcon name={d.severity === "error" ? "close" : "warn"} size={15} /><span className="msg">{d.message}</span><span className="where">{d.file ?? ""}{d.line ? `:${d.line}` : ""}</span></button>{d.context && <code>{d.context}</code>}</li>
              ))}
            </ul>
          ) : <pre className="lx-raw" tabIndex={0}>{log || "No log yet."}</pre>}
        </div>
      )}
    </section>
  );
}
