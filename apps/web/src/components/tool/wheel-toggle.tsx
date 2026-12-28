"use client";
import { useEffect, useState } from "react";
import type { ToolDefinition } from "@flick/core";
import { useApp } from "../app";
import { wheelPrefsStore } from "@/lib/store";
import { allMoves, arrange, wheelFor } from "@/lib/actions";
import { homeKind, MAX_MOVES } from "@/lib/wheel-moves";
import { desktop } from "@/lib/platform";

/** Desktop only: put this tool on the wheel (or take it off) without going to Settings. */
export function WheelToggle({ tool }: { tool: ToolDefinition }) {
  const { toast } = useApp(), prefs = wheelPrefsStore.use(), [host, setHost] = useState(false);
  useEffect(() => setHost(!!desktop()), []);
  const kind = homeKind(tool); if (!host || !kind) return null;
  const added = prefs.added?.[kind] ?? [], on = added.includes(tool.id), name = kind === "other" ? "any-file" : kind.length < 4 || kind === "json" ? kind.toUpperCase() : kind;
  if (!on && allMoves([...wheelFor(kind, 1).actions, ...wheelFor(kind, 2).actions]).some((x) => x.tool === tool.id)) return null;   // already a built-in move
  const full = !on && arrange(wheelFor(kind, 1), prefs).actions.length >= MAX_MOVES;
  const flip = () => { wheelPrefsStore.set({ ...prefs, added: { ...prefs.added, [kind]: on ? added.filter((x) => x !== tool.id) : [...added, tool.id] } }); toast(on ? `Removed from the ${name} wheel` : `Added to the ${name} wheel`); };
  return <button type="button" className="btn btn-secondary btn-sm" aria-pressed={on} disabled={full} title={full ? "That wheel is full. Switch a move off in Settings first." : `The wheel that opens on ${name} files`} onClick={flip}>{on ? "On the wheel" : "Add to wheel"}</button>;
}
