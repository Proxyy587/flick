"use client";
import type { Annot, FontFamily } from "@gizmobit/tools/src/pdf-edit";
import { SIcon } from "../studio/icons";
import { HIGHLIGHT_COLORS, INK_COLORS, type Defaults, type Tool } from "./model";

export function ColorField({ value, onChange, label, presets = INK_COLORS, none }: { value: string | null; onChange: (c: string | null) => void; label: string; presets?: string[]; none?: boolean }) {
  return (
    <div className="pp-color" role="group" aria-label={label}>
      <span className="pp-lab">{label}</span>
      {none && <button type="button" className="pp-sw none" aria-label={`${label}: none`} aria-pressed={value === null} onClick={() => onChange(null)} />}
      {presets.map((c) => <button type="button" key={c} className="pp-sw" aria-label={`${label} ${c}`} aria-pressed={value === c} style={{ background: c }} onClick={() => onChange(c)} />)}
      <label className="pp-sw custom" aria-label={`${label}: custom`} style={{ background: value && !presets.includes(value) ? value : undefined }} data-active={!!value && !presets.includes(value)}>
        <input type="color" value={value ?? "#000000"} onChange={(e) => onChange(e.target.value)} />
      </label>
    </div>
  );
}
const Num = ({ label, value, min, max, step = 1, onChange, unit }: { label: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void; unit?: string }) => (
  <label className="pp-num"><span className="pp-lab">{label}</span><input type="number" className="input num" value={Number.isFinite(value) ? +value.toFixed(2) : ""} min={min} max={max} step={step} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n))); }} />{unit && <small>{unit}</small>}</label>
);

type Patch = Record<string, unknown>;
interface BarProps {
  tool: Tool; defaults: Defaults; setDefaults: (fn: (d: Defaults) => Defaults) => void; selected: Annot | null;
  patch: (p: Patch) => void; actions: { duplicate(): void; front(): void; back(): void; remove(): void };
}

/** Options for the selected object, or for the next object when a tool is active. */
export function PropsBar({ tool, defaults, setDefaults, selected, patch, actions }: BarProps) {
  if (tool === "redact" && !selected) return <div className="pp pp-idle">Drag over what to hide. On saving, each page with a redaction becomes a picture, so the covered text is removed for good (the page can no longer be searched).</div>;
  if (selected?.kind === "cover" && selected.redact) return <div className="pp"><span className="pp-idle">Redaction: the text under this box is removed when you save.</span><span className="grow" /><div className="pp-grp"><button type="button" className="icon-btn danger" aria-label="Delete" title="Delete (Del)" onClick={actions.remove}><SIcon name="trash" /></button></div></div>;
  const kind = selected?.kind ?? (tool === "text" || tool === "edit" ? "text" : tool === "pen" ? "ink" : tool === "arrow" ? "line" : tool === "image" || tool === "sign" || tool === "select" ? null : tool);
  if (!kind) return <div className="pp pp-idle">{tool === "select" ? "Click an object to change it. Choose a tool above to add something." : "Click the page to place it."}</div>;
  const setGroup = (group: keyof Defaults, p: Patch) => setDefaults((d) => ({ ...d, [group]: { ...(d[group] as object), ...p } }));
  const val = <T,>(sel: (a: Annot) => T, def: T): T => (selected ? sel(selected) : def);
  const apply = (group: keyof Defaults, p: Patch) => { if (selected) patch(p); else setGroup(group, p); };
  const showHint = !selected && kind !== "text";
  return (
    <div className="pp" role="toolbar" aria-label="Object options">
      {kind === "text" && (() => {
        const t = selected?.kind === "text" ? selected : null, d = defaults.text;
        const v = { font: t?.font ?? d.font, size: t?.size ?? d.size, bold: t?.bold ?? d.bold, italic: t?.italic ?? d.italic, underline: t?.underline ?? d.underline, align: t?.align ?? d.align, color: t?.color ?? d.color };
        return <>
          <label className="pp-sel"><span className="pp-lab">Font</span><select className="select" value={v.font} onChange={(e) => apply("text", { font: e.target.value as FontFamily })} aria-label="Font"><option value="sans">Sans (Helvetica)</option><option value="serif">Serif (Times)</option><option value="mono">Mono (Courier)</option></select></label>
          <Num label="Size" value={v.size} min={4} max={200} step={1} onChange={(n) => apply("text", { size: n })} unit="pt" />
          <div className="pp-grp" role="group" aria-label="Style">
            <button type="button" className="icon-btn" aria-pressed={v.bold} aria-label="Bold" title="Bold" onClick={() => apply("text", { bold: !v.bold })}><SIcon name="bold" /></button>
            <button type="button" className="icon-btn" aria-pressed={v.italic} aria-label="Italic" title="Italic" onClick={() => apply("text", { italic: !v.italic })}><SIcon name="italic" /></button>
            <button type="button" className="icon-btn" aria-pressed={v.underline} aria-label="Underline" title="Underline" onClick={() => apply("text", { underline: !v.underline })}><SIcon name="underline" /></button>
          </div>
          <div className="pp-grp" role="group" aria-label="Alignment">
            {(["left", "center", "right"] as const).map((al) => <button type="button" key={al} className="icon-btn" aria-pressed={v.align === al} aria-label={`Align ${al}`} title={`Align ${al}`} onClick={() => apply("text", { align: al })}><SIcon name={al === "left" ? "alignL" : al === "center" ? "alignC" : "alignR"} /></button>)}
          </div>
          <ColorField label="Colour" value={v.color} onChange={(c) => apply("text", { color: c ?? "#000000" })} />
        </>;
      })()}
      {kind === "cover" && <ColorField label="Fill" presets={["#ffffff", "#f4f1ec", "#000000", "#e5252a", "#ffe600"]} value={val((a) => (a.kind === "cover" ? a.color : "#ffffff"), defaults.cover.color)} onChange={(c) => apply("cover", { color: c ?? "#ffffff" })} />}
      {(kind === "highlight" || kind === "underline" || kind === "strike") && <ColorField label="Colour" presets={kind === "highlight" ? HIGHLIGHT_COLORS : INK_COLORS} value={val((a) => ("color" in a ? (a as { color: string }).color : "#ffe600"), defaults[kind].color)} onChange={(c) => apply(kind, { color: c ?? "#ffe600" })} />}
      {kind === "ink" && (() => { const a = selected?.kind === "ink" ? selected : null, d = defaults.pen; return <>
        <ColorField label="Colour" value={a?.color ?? d.color} onChange={(c) => apply("pen", { color: c ?? "#000000" })} />
        <Num label="Width" value={a?.width ?? d.width} min={0.5} max={30} step={0.5} onChange={(n) => apply("pen", { width: n })} unit="pt" />
        <Num label="Opacity" value={Math.round((a?.opacity ?? d.opacity) * 100)} min={5} max={100} step={5} onChange={(n) => apply("pen", { opacity: n / 100 })} unit="%" /></>; })()}
      {(kind === "rect" || kind === "ellipse") && (() => { const a = selected && (selected.kind === "rect" || selected.kind === "ellipse") ? selected : null, d = defaults.shape; const stroke = a ? a.stroke : d.stroke, fill = a ? a.fill : d.fill; return <>
        <ColorField label="Line" none value={stroke} onChange={(c) => apply("shape", { stroke: c })} />
        <ColorField label="Fill" none value={fill} onChange={(c) => apply("shape", { fill: c })} />
        <Num label="Width" value={a?.width ?? d.width} min={0.5} max={30} step={0.5} onChange={(n) => apply("shape", { width: n })} unit="pt" />
        <Num label="Opacity" value={Math.round((a?.opacity ?? d.opacity) * 100)} min={5} max={100} step={5} onChange={(n) => apply("shape", { opacity: n / 100 })} unit="%" /></>; })()}
      {kind === "line" && (() => { const a = selected?.kind === "line" ? selected : null, d = defaults.line; return <>
        <ColorField label="Colour" value={a?.color ?? d.color} onChange={(c) => apply("line", { color: c ?? "#000000" })} />
        <Num label="Width" value={a?.width ?? d.width} min={0.5} max={30} step={0.5} onChange={(n) => apply("line", { width: n })} unit="pt" />
        {a && <button type="button" className="btn btn-ghost btn-sm" aria-pressed={a.arrow} onClick={() => patch({ arrow: !a.arrow })}>{a.arrow ? "Remove arrow head" : "Add arrow head"}</button>}</>; })()}
      {kind === "image" && selected?.kind === "image" && <Num label="Opacity" value={Math.round((selected.opacity ?? 1) * 100)} min={5} max={100} step={5} onChange={(n) => patch({ opacity: n / 100 })} unit="%" />}
      <span className="grow" />
      {showHint && <span className="pp-hint">Applies to the next one you draw</span>}
      {selected && <div className="pp-grp" role="group" aria-label="Arrange">
        <button type="button" className="icon-btn" aria-label="Bring to front" title="Bring to front" onClick={actions.front}><SIcon name="front" /></button>
        <button type="button" className="icon-btn" aria-label="Send to back" title="Send to back" onClick={actions.back}><SIcon name="back" /></button>
        <button type="button" className="icon-btn" aria-label="Duplicate" title="Duplicate (Ctrl/⌘ D)" onClick={actions.duplicate}><SIcon name="copy" /></button>
        <button type="button" className="icon-btn danger" aria-label="Delete" title="Delete (Del)" onClick={actions.remove}><SIcon name="trash" /></button>
      </div>}
    </div>
  );
}
