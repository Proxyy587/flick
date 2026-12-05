"use client";
import { useEffect } from "react";
import { applyTheme } from "@/lib/store";
import { desktop } from "@/lib/platform";

/** The desktop floating window: nothing but the wheel and the editor sheet, drawn on a transparent background. All behaviour lives in ActionsHost. */
export function EditorSurface() {
  useEffect(() => {
    applyTheme(); const d = document.documentElement; d.dataset.surface = "editor"; d.dataset.ready = "1";
    void desktop()?.core.invoke("debug_report", { msg: "editor window mounted" });
  }, []);
  return <div className="editor-surface" aria-hidden="true" />;
}
