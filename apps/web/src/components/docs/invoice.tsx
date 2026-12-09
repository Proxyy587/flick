"use client";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { renderPdf, type Img } from "@gizmobit/tools/src/docs/pdf";
import { PAGE_SIZES, type PageSize } from "@gizmobit/tools/src/docs/layout";
import { CURRENCIES, DEFAULT_INVOICE_STYLE, addDays, computeInvoice, emptyInvoice, lineAmount, emptyItem, fmtMoney, layoutInvoice, nextNumber, sampleInvoice, type Invoice, type InvoiceStyle, type InvoiceTemplate, type LogoInfo, type Party, type TaxMode } from "@gizmobit/tools/src/docs/invoice";
import { useApp } from "../app";
import { Area, Card, DocPreview, Field, Section, Seg, Swatches, Text, download, move, safeName, setAt, useFonts, useSaved } from "./shared";

interface Logo { url: string; w: number; h: number; type: "png" | "jpg" }
interface Saved { inv: Invoice; st: InvoiceStyle; logo: Logo | null }
const isSaved = (v: unknown): v is Saved => !!v && typeof v === "object" && "inv" in v && Array.isArray((v as Saved).inv.items) && "st" in v;
const KEY = "gb:invoice:v1";
const today = () => { const d = new Date(), p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const ACCENTS = ["#2f54ff", "#0f766e", "#b45309", "#be123c", "#6d28d9", "#1c1b19"];
const TITLES = ["Invoice", "Tax Invoice", "Proforma Invoice", "Quotation", "Estimate", "Credit Note", "Receipt", "Bill"];
const TAX_IDS = ["GSTIN", "VAT no.", "ABN", "EIN", "Tax ID", "PAN"];
const heal = (s: Saved): Saved => ({ inv: { ...emptyInvoice(today()), ...s.inv, from: { ...emptyInvoice(today()).from, ...s.inv.from }, to: { ...emptyInvoice(today()).to, ...s.inv.to } }, st: { ...DEFAULT_INVOICE_STYLE, ...s.st }, logo: s.logo ?? null });
const dataBytes = (url: string) => Uint8Array.from(atob(url.split(",")[1] ?? ""), (c) => c.charCodeAt(0));

/** Shrinks a logo to a sensible size so it fits in browser storage and keeps the PDF small. */
async function prepLogo(f: File): Promise<Logo> {
  const bmp = await createImageBitmap(f), k = Math.min(1, 480 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d")!.drawImage(bmp, 0, 0, w, h); bmp.close();
  const png = f.type !== "image/jpeg"; return { url: c.toDataURL(png ? "image/png" : "image/jpeg", 0.9), w, h, type: png ? "png" : "jpg" };
}

export function InvoiceMaker({ heading, blurb }: { heading?: string; blurb?: string }) {
  const { toast } = useApp(), { fonts, failed } = useFonts();
  const [saved, setSaved, ready] = useSaved<Saved>(KEY, { inv: sampleInvoice(today()), st: DEFAULT_INVOICE_STYLE, logo: null }, isSaved);
  const { inv, st, logo } = useMemo(() => heal(saved), [saved]), [tab, setTab] = useState<"edit" | "preview">("edit"), [busy, setBusy] = useState(false), [missing, setMissing] = useState<string[]>([]), file = useRef<HTMLInputElement>(null), logoIn = useRef<HTMLInputElement>(null);
  const setI = (p: Partial<Invoice>) => setSaved((s) => ({ ...s, inv: { ...s.inv, ...p } })), setSt = (p: Partial<InvoiceStyle>) => setSaved((s) => ({ ...s, st: { ...s.st, ...p } }));
  const setParty = (k: "from" | "to", p: Partial<Party>) => setSaved((s) => ({ ...s, inv: { ...s.inv, [k]: { ...s.inv[k], ...p } } }));
  const dInv = useDeferredValue(inv), dSt = useDeferredValue(st), info: LogoInfo | undefined = logo ? { id: "logo", w: logo.w, h: logo.h } : undefined;
  const layout = useMemo(() => (fonts ? layoutInvoice(dInv, dSt, fonts.measure, info) : null), [fonts, dInv, dSt, info?.w, info?.h]);   // eslint-disable-line react-hooks/exhaustive-deps
  const c = useMemo(() => computeInvoice(inv), [inv]), money = (m: number) => fmtMoney(m, inv.currency);
  const images = useMemo(() => { const m: Record<string, { url: string }> = {}; if (logo) m.logo = { url: logo.url }; return m; }, [logo]);
  const gst = inv.taxLabel.trim().toUpperCase() === "GST", advice = [!inv.from.name.trim() && "Add your business name.", !inv.to.name.trim() && "Add who the invoice is for.", !inv.items.some((i) => i.desc.trim() && i.rate.trim()) && "Add at least one item with a price.", ...c.warnings].filter(Boolean) as string[];

  const pdf = async () => {
    if (!fonts || !layout) return; setBusy(true);
    try {
      const imgs: Record<string, Img> = logo ? { logo: { bytes: dataBytes(logo.url), type: logo.type } } : {};
      const out = await renderPdf(layout.pages, fonts, { title: `${inv.title || "Invoice"} ${inv.number}`.trim(), author: inv.from.name.trim() || undefined, subject: inv.to.name.trim() ? `For ${inv.to.name.trim()}` : undefined, images: imgs });
      setMissing(out.missing); await download(`${safeName(`${inv.title}-${inv.number}`, "invoice")}.pdf`, "application/pdf", out.bytes);
      if (out.missing.length) toast(`Some characters (${out.missing.slice(0, 5).join(" ")}) are not in the PDF fonts and show as “?”.`);
    } catch { toast("Could not make the PDF"); } finally { setBusy(false); }
  };
  const next = () => { if (!confirm("Start the next invoice? Your business details, logo and payment details are kept; the client and items are cleared.")) return; setSaved((s) => ({ ...s, inv: { ...emptyInvoice(today(), nextNumber(s.inv.number)), from: s.inv.from, taxIdLabel: s.inv.taxIdLabel, currency: s.inv.currency, taxMode: s.inv.taxMode, taxLabel: s.inv.taxLabel, taxRate: s.inv.taxRate, split: s.inv.split, showHsn: s.inv.showHsn, words: s.inv.words, payment: s.inv.payment, upiId: s.inv.upiId, terms: s.inv.terms, notes: s.inv.notes, title: s.inv.title } })); toast("New invoice ready"); };
  const exportJson = () => void download(`${safeName(inv.number, "invoice")}.json`, "application/json", JSON.stringify({ app: "flick-invoice", version: 1, invoice: inv, style: st, logo }, null, 2));
  const importJson = async (f?: File) => { if (!f) return; try { const j = JSON.parse(await f.text()); if (j?.app !== "flick-invoice" || !j.invoice) throw new Error("x"); setSaved(heal({ inv: j.invoice, st: { ...DEFAULT_INVOICE_STYLE, ...j.style }, logo: j.logo ?? null })); toast("Invoice loaded"); } catch { toast("That file is not a Flick invoice"); } };
  const pickLogo = async (f?: File) => { if (!f) return; if (!/^image\/(png|jpe?g|webp|gif)$/.test(f.type)) { toast("Use a PNG or JPG picture"); return; } try { setSaved((s) => ({ ...s, logo: null })); const l = await prepLogo(f); setSaved((s) => ({ ...s, logo: l })); } catch { toast("That picture could not be opened"); } };

  if (!ready || (!fonts && !failed)) return <div className="st st-empty" aria-busy="true"><div className="st-hero"><div className="skeleton" style={{ height: 28, width: "60%" }} /><div className="skeleton" style={{ height: 160 }} /></div></div>;
  if (failed || !fonts) return <div className="st st-empty"><div className="st-hero"><h1 className="page-title">{heading ?? "Invoice Generator"}</h1><div className="notice err"><div><div style={{ fontWeight: 500 }}>The fonts could not load</div><p className="muted">Check your connection and reload the page.</p></div></div></div></div>;

  const party = (k: "from" | "to", p: Party) => (<>
    <Field label={k === "from" ? "Business name" : "Client name"} wide><Text value={p.name} onChange={(v) => setParty(k, { name: v })} autoComplete={k === "from" ? "organization" : "off"} /></Field>
    <Field label="Address" wide><Area value={p.address} rows={3} onChange={(v) => setParty(k, { address: v })} /></Field>
    <Field label="Email"><Text value={p.email} onChange={(v) => setParty(k, { email: v })} type="email" /></Field><Field label="Phone"><Text value={p.phone} onChange={(v) => setParty(k, { phone: v })} type="tel" /></Field>
    <Field label={inv.taxIdLabel || "Tax ID"} wide><Text value={p.taxId} onChange={(v) => setParty(k, { taxId: v })} /></Field></>);

  return (
    <div className="st doc">
      <div className="st-bar doc-bar">
        <Seg<InvoiceTemplate> label="Template" value={st.template} onChange={(v) => setSt({ template: v })} options={[["clean", "Clean"], ["bold", "Bold"], ["minimal", "Minimal"]]} />
        <Swatches value={st.accent} onChange={(c2) => setSt({ accent: c2 })} colors={ACCENTS} label="Accent colour" />
        <span className="ocr-sp" />
        <div className="doc-tabs" role="tablist" aria-label="View"><button role="tab" aria-selected={tab === "edit"} onClick={() => setTab("edit")}>Edit</button><button role="tab" aria-selected={tab === "preview"} onClick={() => setTab("preview")}>Preview</button></div>
        <button className="btn btn-primary btn-sm" disabled={busy || !layout} onClick={() => void pdf()}>{busy ? "Making PDF…" : "Download PDF"}</button>
      </div>
      <div className="doc-body" data-tab={tab}>
        <div className="doc-form">
          {(heading || blurb) && <div className="doc-intro"><h1 className="page-title">{heading}</h1>{blurb && <p className="muted">{blurb}</p>}</div>}
          <div className="doc-actions">
            <button className="btn btn-secondary btn-sm" onClick={next}>New invoice</button>
            <button className="btn btn-secondary btn-sm" onClick={() => { if (confirm("Replace what you have written with the example?")) setSaved((s) => ({ ...s, inv: sampleInvoice(today()) })); }}>Load example</button>
            <button className="btn btn-ghost btn-sm" onClick={exportJson}>Save backup</button><button className="btn btn-ghost btn-sm" onClick={() => file.current?.click()}>Open backup</button>
            <input ref={file} type="file" hidden accept="application/json,.json" onChange={(e) => { void importJson(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          <p className="muted doc-hint">Saved in this browser as you type. Your business details come back next time. Nothing is uploaded.</p>

          <Section title="Invoice details">
            <div className="doc-grid">
              <Field label="Document type"><input className="input" list="inv-titles" value={inv.title} onChange={(e) => setI({ title: e.target.value })} /><datalist id="inv-titles">{TITLES.map((t) => <option key={t} value={t} />)}</datalist></Field>
              <Field label="Number"><Text value={inv.number} onChange={(v) => setI({ number: v })} /></Field>
              <Field label="Date"><Text type="date" value={inv.date} onChange={(v) => setI({ date: v })} /></Field>
              <Field label="Due date"><Text type="date" value={inv.due} onChange={(v) => setI({ due: v })} /></Field>
              <Field label="PO or reference" wide><Text value={inv.po} onChange={(v) => setI({ po: v })} /></Field>
            </div>
            <div className="doc-actions"><span className="muted doc-hint">Due:</span>{[[0, "On receipt"], [7, "7 days"], [15, "15 days"], [30, "30 days"]].map(([n, l]) => <button key={l} className="btn btn-ghost btn-sm" onClick={() => setI({ due: addDays(inv.date || today(), n as number) })}>{l}</button>)}<button className="btn btn-ghost btn-sm" onClick={() => setI({ due: "" })}>None</button></div>
          </Section>

          <Section title="Your business">
            <div className="doc-grid">{party("from", inv.from)}
              <Field label="Tax number label"><input className="input" list="inv-taxids" value={inv.taxIdLabel} onChange={(e) => setI({ taxIdLabel: e.target.value })} /><datalist id="inv-taxids">{TAX_IDS.map((t) => <option key={t} value={t} />)}</datalist></Field>
              <div className="doc-field"><span>Logo</span><div className="doc-logo">{logo ? <img src={logo.url} alt="Your logo" /> : <small className="muted">PNG or JPG</small>}
                <button className="btn btn-secondary btn-sm" onClick={() => logoIn.current?.click()}>{logo ? "Change" : "Add logo"}</button>{logo && <button className="btn btn-ghost btn-sm" onClick={() => setSaved((s) => ({ ...s, logo: null }))}>Remove</button>}
                <input ref={logoIn} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ""; }} /></div></div>
            </div>
          </Section>

          <Section title="Bill to"><div className="doc-grid">{party("to", inv.to)}</div></Section>

          <Section title="Items" hint="Each line is quantity × rate. Add a second line of detail if it helps.">
            {inv.items.map((it, i) => (
              <Card key={i} title={it.desc || `Item ${i + 1}`} onUp={i ? () => setI({ items: move(inv.items, i, -1) }) : undefined} onDown={i < inv.items.length - 1 ? () => setI({ items: move(inv.items, i, 1) }) : undefined} onRemove={() => setI({ items: inv.items.length > 1 ? inv.items.filter((_, k) => k !== i) : [emptyItem()] })}>
                <Field label="Description" wide><Text value={it.desc} onChange={(v) => setI({ items: setAt(inv.items, i, { desc: v }) })} /></Field>
                <Field label="More detail (optional)" wide><Text value={it.detail} onChange={(v) => setI({ items: setAt(inv.items, i, { detail: v }) })} /></Field>
                <Field label="Quantity"><Text inputMode="decimal" value={it.qty} onChange={(v) => setI({ items: setAt(inv.items, i, { qty: v }) })} /></Field>
                <Field label={`Rate (${inv.currency})`}><Text inputMode="decimal" value={it.rate} onChange={(v) => setI({ items: setAt(inv.items, i, { rate: v }) })} /></Field>
                {inv.showHsn && <Field label="HSN / SAC code"><Text value={it.hsn} onChange={(v) => setI({ items: setAt(inv.items, i, { hsn: v }) })} /></Field>}
                {inv.taxMode !== "none" && <Field label="Tax % for this item" hint={`Blank uses ${inv.taxRate || 0}%`}><Text inputMode="decimal" value={it.taxPct} onChange={(v) => setI({ items: setAt(inv.items, i, { taxPct: v }) })} /></Field>}
                <div className="doc-amt" data-wide="">Amount <b>{money(lineAmount(it, inv.currency))}</b></div>
              </Card>))}
            <button className="btn btn-secondary btn-sm" onClick={() => setI({ items: [...inv.items, emptyItem()] })}>+ Add an item</button>
          </Section>

          <Section title="Tax, discount and totals">
            <div className="doc-grid">
              <Field label="Currency"><select className="select" value={inv.currency} onChange={(e) => setI({ currency: e.target.value })}>{CURRENCIES.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}</select></Field>
              <Field label="Tax"><select className="select" value={inv.taxMode} onChange={(e) => setI({ taxMode: e.target.value as TaxMode })}><option value="none">No tax</option><option value="exclusive">Added on top</option><option value="inclusive">Already in the prices</option></select></Field>
              {inv.taxMode !== "none" && <><Field label="Tax name"><input className="input" list="inv-taxnames" value={inv.taxLabel} onChange={(e) => setI({ taxLabel: e.target.value })} /><datalist id="inv-taxnames">{["GST", "VAT", "Sales tax", "IGST", "Tax"].map((t) => <option key={t} value={t} />)}</datalist></Field>
                <Field label="Rate %"><Text inputMode="decimal" value={inv.taxRate} onChange={(v) => setI({ taxRate: v })} /></Field>
                {gst && <label className="checkrow doc-check"><input type="checkbox" checked={inv.split} onChange={(e) => setI({ split: e.target.checked })} />Split into CGST and SGST (same state)</label>}</>}
              <Field label="Discount"><div className="doc-inline"><Text inputMode="decimal" value={inv.discount} onChange={(v) => setI({ discount: v })} /><Seg<"percent" | "fixed"> label="Discount type" value={inv.discountType} onChange={(v) => setI({ discountType: v })} options={[["percent", "%"], ["fixed", inv.currency]]} /></div></Field>
              <Field label="Shipping or extra charge"><Text inputMode="decimal" value={inv.shipping} onChange={(v) => setI({ shipping: v })} /></Field>
              <Field label="Amount already paid" wide><Text inputMode="decimal" value={inv.paid} onChange={(v) => setI({ paid: v })} /></Field>
            </div>
            <dl className="doc-totals"><div><dt>Subtotal</dt><dd>{money(c.subtotal)}</dd></div>{c.discount > 0 && <div><dt>Discount</dt><dd>−{money(c.discount)}</dd></div>}{c.taxes.map((t, i) => <div key={i}><dt>{t.label} {t.rate}%</dt><dd>{money(t.amount)}</dd></div>)}{c.shipping > 0 && <div><dt>Shipping</dt><dd>{money(c.shipping)}</dd></div>}<div className="strong"><dt>Total</dt><dd>{money(c.total)}</dd></div>{c.paid > 0 && <div className="strong"><dt>Balance due</dt><dd>{money(c.due)}</dd></div>}</dl>
          </Section>

          <Section title="Payment and notes">
            <Field label="How to pay you (bank details, instructions)" wide><Area value={inv.payment} rows={4} onChange={(v) => setI({ payment: v })} /></Field>
            <Field label="UPI ID" hint={inv.currency === "INR" ? "Adds a “Scan to pay” QR code for the amount due." : "UPI QR codes are only added for rupee invoices."}><Text value={inv.upiId} onChange={(v) => setI({ upiId: v })} placeholder="name@bank" /></Field>
            <Field label="Notes" wide><Area value={inv.notes} rows={2} onChange={(v) => setI({ notes: v })} /></Field>
            <Field label="Terms" wide><Area value={inv.terms} rows={2} onChange={(v) => setI({ terms: v })} /></Field>
          </Section>

          <Section title="Options" open={false}>
            <label className="checkrow"><input type="checkbox" checked={inv.showHsn} onChange={(e) => setI({ showHsn: e.target.checked })} />Show an HSN / SAC code column</label>
            <label className="checkrow"><input type="checkbox" checked={inv.words} onChange={(e) => setI({ words: e.target.checked })} />Write the amount in words</label>
            <div className="doc-grid"><Field label="Stamp" group><Seg label="Stamp" value={inv.stamp} onChange={(v) => setI({ stamp: v })} options={[["", "None"], ["PAID", "Paid"], ["DRAFT", "Draft"], ["OVERDUE", "Overdue"]]} /></Field>
              <Field label="Paper" group><Seg<PageSize> label="Paper" value={st.page} onChange={(v) => setSt({ page: v })} options={(Object.keys(PAGE_SIZES) as PageSize[]).map((k) => [k, k === "a4" ? "A4" : "Letter"])} /></Field></div>
          </Section>
        </div>

        <aside className="doc-view" aria-label="Preview" tabIndex={0}>
          {missing.length > 0 && <div className="notice err"><div><b>These characters are not in the PDF fonts:</b> {missing.join(" ")}. They appear as “?”.</div></div>}
          {advice.length > 0 && <details className="doc-review" open><summary>Before you send ({advice.length})</summary><ul>{advice.map((x, i) => <li key={i} data-level="warn">{x}</li>)}</ul></details>}
          {layout && <DocPreview pages={layout.pages} images={images} label={`Preview of ${inv.title} ${inv.number}`} />}
          <p className="muted doc-hint doc-foot">{layout?.pages.length ?? 0} page{layout?.pages.length === 1 ? "" : "s"} · {c.total > 0 ? `${money(c.due > 0 && c.paid ? c.due : c.total)} ${c.paid && c.due > 0 ? "due" : "total"}` : "no total yet"}</p>
        </aside>
      </div>
    </div>
  );
}
