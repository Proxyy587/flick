"use client";
import { PixelIcon } from "./pixel";
import { LogoMark } from "./logo";
import { PixelField } from "./landing-art";
import { Reveal } from "./reveal";
import { SegmentBar } from "./dither";
import { BRAND } from "@/lib/brand";
import { categories, counts, tools } from "@/lib/catalog";

const FORMATS = ["JPG", "PNG", "WEBP", "GIF", "PDF", "SVG", "JSON", "CSV", "YAML", "ZIP"] as const;
const FLOW = [["resize", "max 1600 px", 100], ["compress", "quality 70", 62], ["convert", "to jpg", 38]] as const;
const Cell = ({ n, label, tag, className, children }: { n: string; label: string; tag?: string; className?: string; children: React.ReactNode }) => (
  <div className={`spec-cell ${className ?? ""}`}><header className="spec-meta mono"><span>{n} · {label}</span>{tag && <b>{tag}</b>}</header>{children}</div>
);

/** A hairline spec sheet: numbered cells, mono labels, one big centre cell. Every figure here is real or computed from the catalog. */
export function SpecSheet() {
  const live = categories.filter((c) => counts[c]).length;
  return (
    <Reveal as="section" className="l-sec" id="privacy">
      <div className="spec" role="group" aria-label="Flick at a glance">
        <span className="spec-x" data-p="tl" /><span className="spec-x" data-p="tr" /><span className="spec-x" data-p="bl" /><span className="spec-x" data-p="br" />

        <Cell n="01" label="PRIVACY" tag="0 UPLOADS" className="c1">
          <h3>Nothing leaves your device.</h3><p>Files are read, changed and saved on this machine. There is no server to send them to.</p>
          <div className="spec-box spec-flow mono"><span className="chip-file">photo.jpg</span><i aria-hidden="true" /><span className="chip-dev">this device</span></div>
        </Cell>

        <Cell n="02" label="COMMAND LINE" tag="ARGV" className="c2">
          <h3>Drive it from a shell.</h3><p>The desktop app answers the same moves on the command line.</p>
          <pre className="spec-box mono"><span>$</span> gizmobit --action compress photo.jpg{"\n"}<em>✓ photo (2).jpg saved beside it</em></pre>
        </Cell>

        <div className="spec-cell spec-hero">
          <i className="spec-br" data-p="tl" /><i className="spec-br" data-p="tr" /><i className="spec-br" data-p="bl" /><i className="spec-br" data-p="br" />
          <span className="spec-pill mono"><i />{BRAND.name.toUpperCase()}</span>
          <span className="spec-logo"><LogoMark size={64} /></span>
          <h3 className="pixel">{BRAND.name}</h3><div className="spec-sub pixel">{tools.length} tools</div>
          <p>Free, local and open source. Flick a file, pick a move.</p>
          <small className="mono">MIT · MACOS · WINDOWS · LINUX · WEB</small>
          <PixelField />
        </div>

        <Cell n="03" label="CATALOG" tag="ALL TESTED" className="c3">
          <div className="spec-big"><span className="pixel">{tools.length}</span><em>tools</em></div>
          <SegmentBar value={live / categories.length} label={`${live} of ${categories.length} categories have tools`} />
          <footer className="spec-meta mono"><span>{live} of {categories.length} categories</span><b className="ok">● EVERY TOOL HAS TESTS</b></footer>
        </Cell>

        <Cell n="04" label="WORKFLOWS" tag="CHAINED" className="c4">
          <h3>Save a recipe, run it on a batch.</h3>
          <ul className="spec-box spec-rows mono">{FLOW.map(([n, d, v]) => <li key={n}><span>{n}</span><i><b style={{ width: `${v}%` }} /></i><small>{d}</small></li>)}</ul>
        </Cell>

        <Cell n="05" label="FORMATS" tag="DETECTED BY CONTENT" className="c5">
          <div className="spec-left"><div className="spec-big"><span className="pixel">{FORMATS.length}+</span><em>formats</em></div><p>A PNG renamed to .txt is still a PNG. Flick reads the bytes, then offers only the moves that fit.</p></div>
          <div className="spec-tiles">{FORMATS.map((f) => <span key={f} className="mono">{f}</span>)}</div>
        </Cell>

        <Cell n="06" label="SECURITY" tag="FAIL-CLOSED" className="c6">
          <h3>Hardened by default.</h3><p>Links from the web can’t run moves. Results never overwrite.</p>
          <ul className="spec-box spec-redact mono"><li><s>gizmobit://act?action=to-jpg</s><PixelIcon name="chevron" size={12} /><b>BLOCKED</b></li><li><s>photo.jpg</s><PixelIcon name="chevron" size={12} /><b>photo (2).jpg</b></li></ul>
        </Cell>

        <Cell n="07" label="BACKGROUND" tag="ALWAYS READY" className="c7">
          <h3>One key, from any app.</h3><p>Runs quietly in the tray. The shortcut is yours to change.</p>
          <div className="spec-keys"><kbd>⌘</kbd><kbd>⇧</kbd><kbd className="w">space</kbd></div>
        </Cell>
      </div>
    </Reveal>
  );
}
