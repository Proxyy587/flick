"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { STARTER_DECKS, SHARE_LIMIT, cardsFromCsv, decodeDeck, deckStats, encodeDeck, newCard, parseCards, toCsv, toTsv, uid, type Card, type Deck, type Memory, type Sep } from "@gizmobit/tools/src/study/study-lib";
import { useApp } from "../app";
import { Section, useSaved } from "../docs/shared";
import { Flashcards, Match, Quiz } from "./modes";
import { platform } from "@/lib/platform";

interface Store { decks: Deck[]; mem: Record<string, Record<string, Memory>>; best: Record<string, number>; newPerDay: number }
const empty: Store = { decks: [], mem: {}, best: {}, newPerDay: 20 };
const isStore = (v: unknown): v is Store => !!v && typeof v === "object" && Array.isArray((v as Store).decks) && typeof (v as Store).mem === "object";
type View = { v: "decks" } | { v: "edit" | "flash" | "quiz" | "match"; id: string };
const stamp = () => Date.now();
const SEP_NAMES: [Sep | "auto", string][] = [["auto", "Detect"], ["\t", "Tab"], [" - ", "Dash ( - )"], [":", "Colon"], [",", "Comma"], [";", "Semicolon"], ["|", "Bar"]];
const save = (name: string, mime: string, text: string) => platform.saveFile(name, mime, new TextEncoder().encode(text));
const slug = (s: string) => s.trim().replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "-").slice(0, 50) || "deck";

export function StudyApp({ heading, blurb }: { heading?: string; blurb?: string }) {
  const { toast } = useApp();
  const [store, setStore, ready] = useSaved<Store>("gb:study:v1", empty, isStore);
  const [view, setView] = useState<View>({ v: "decks" }), [shared, setShared] = useState<{ name: string; cards: Card[] } | null>(null), [paste, setPaste] = useState(false), [now] = useState(() => Date.now());
  const fileIn = useRef<HTMLInputElement>(null);
  const deck = view.v === "decks" ? undefined : store.decks.find((d) => d.id === view.id);
  const upd = (id: string, f: (d: Deck) => Deck) => setStore((s) => ({ ...s, decks: s.decks.map((d) => (d.id === id ? { ...f(d), updated: stamp() } : d)) }));
  const add = (name: string, cards: Card[]) => { const d: Deck = { id: uid(), name: name.trim() || "Untitled deck", cards, updated: stamp() }; setStore((s) => ({ ...s, decks: [d, ...s.decks] })); return d; };

  useEffect(() => {   // a deck shared by link: #deck=...
    const m = /^#deck=(.+)$/.exec(location.hash); if (!m) return; const d = decodeDeck(m[1]!); if (d && d.cards.length) setShared(d); else toast("That deck link is damaged");
  }, [toast]);

  const stats = useMemo(() => Object.fromEntries(store.decks.map((d) => [d.id, deckStats(d.cards, store.mem[d.id] ?? {}, now)])), [store, now]);
  const setMem = (id: string) => (cid: string, m: Memory) => setStore((s) => ({ ...s, mem: { ...s.mem, [id]: { ...(s.mem[id] ?? {}), [cid]: m } } }));

  if (!ready) return <div className="st st-empty" aria-busy="true"><div className="st-hero"><div className="skeleton" style={{ height: 120 }} /></div></div>;

  if (view.v !== "decks" && deck) {
    const exit = () => setView({ v: "decks" });
    return (
      <div className="st stu"><div className="stu-wrap">
        {view.v === "edit" && <Editor deck={deck} upd={(f) => upd(deck.id, f)} onExit={exit} onDelete={() => { if (confirm(`Delete “${deck.name}” and its progress?`)) { setStore((s) => { const { [deck.id]: _m, ...mem } = s.mem; return { ...s, decks: s.decks.filter((d) => d.id !== deck.id), mem }; }); exit(); } }} onResetProgress={() => { if (confirm("Forget your progress on this deck? The cards stay.")) setStore((s) => ({ ...s, mem: { ...s.mem, [deck.id]: {} } })); }} toast={toast} />}
        {view.v === "flash" && <Flashcards deck={deck} mem={store.mem[deck.id] ?? {}} onMem={setMem(deck.id)} newLimit={store.newPerDay} onExit={exit} />}
        {view.v === "quiz" && <Quiz deck={deck} onExit={exit} />}
        {view.v === "match" && <Match deck={deck} best={store.best[deck.id]} onBest={(ms) => setStore((s) => ({ ...s, best: { ...s.best, [deck.id]: ms } }))} onExit={exit} />}
      </div></div>
    );
  }

  return (
    <div className="st stu"><div className="stu-wrap">
      <header className="stu-head"><div><h1 className="page-title">{heading ?? "Flashcards and Quiz Maker"}</h1><p className="muted">{blurb ?? "Make decks, learn them with spaced repetition, and test yourself with quizzes and a matching game. Everything stays in your browser: no account, no limits."}</p></div>
        <div className="row-flex"><button className="btn btn-primary" onClick={() => { const d = add("New deck", [newCard(), newCard(), newCard()]); setView({ v: "edit", id: d.id }); }}>+ New deck</button><button className="btn btn-secondary" onClick={() => setPaste(true)}>Import cards</button>
          <input ref={fileIn} type="file" hidden accept=".csv,.tsv,.txt,.json,text/*,application/json" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const t = await f.text(); try { if (/\.json$/i.test(f.name)) { const j = JSON.parse(t); if (j?.app === "flick-deck") { add(j.name, (j.cards as Card[]).map((c) => newCard(c.front, c.back, c.hint))); toast("Deck loaded"); return; } throw new Error("x"); } const r = /\.csv$/i.test(f.name) ? cardsFromCsv(t) : parseCards(t); if (!r.cards.length) throw new Error("none"); add(f.name.replace(/\.[^.]+$/, ""), r.cards); toast(`${r.cards.length} cards imported`); } catch { toast("No cards could be read from that file"); } }} />
          <button className="btn btn-ghost" onClick={() => fileIn.current?.click()}>Open file</button></div></header>

      {shared && <div className="notice"><div><b>“{shared.name}”</b> was shared with you: {shared.cards.length} cards.</div><div className="row-flex"><button className="btn btn-primary btn-sm" onClick={() => { const d = add(shared.name, shared.cards); setShared(null); history.replaceState(null, "", location.pathname); setView({ v: "flash", id: d.id }); }}>Add and study</button><button className="btn btn-ghost btn-sm" onClick={() => { setShared(null); history.replaceState(null, "", location.pathname); }}>Dismiss</button></div></div>}

      {store.decks.length === 0 ? (
        <section className="stu-empty"><h2>Start with a deck</h2><p className="muted">Pick one of these to try it, or make your own.</p>
          <div className="stu-starters">{STARTER_DECKS.map((s) => <button key={s.name} className="stu-starter" onClick={() => { const d = add(s.name, s.pairs.map(([a, b]) => newCard(a, b))); setView({ v: "flash", id: d.id }); }}><b>{s.name}</b><small>{s.pairs.length} cards</small></button>)}</div></section>
      ) : (
        <section aria-label="Your decks"><div className="stu-decks">{store.decks.map((d) => { const s = stats[d.id]!; return (
          <article key={d.id} className="stu-deck"><div><h2>{d.name}</h2><p className="muted">{d.cards.length} card{d.cards.length === 1 ? "" : "s"}{s.due + Math.min(s.fresh, store.newPerDay) > 0 && d.cards.length ? <> · <b className="stu-due">{s.due + Math.min(s.fresh, store.newPerDay)} to study</b></> : d.cards.length ? " · all caught up" : ""}</p></div>
            {d.cards.length > 0 && <div className="stu-bar" role="img" aria-label={`${s.mastered} mastered, ${s.learning} learning, ${s.fresh} new`}><i data-k="m" style={{ flex: s.mastered }} /><i data-k="l" style={{ flex: s.learning }} /><i data-k="n" style={{ flex: s.fresh }} /></div>}
            <div className="row-flex"><button className="btn btn-primary btn-sm" onClick={() => setView({ v: "flash", id: d.id })}>Study</button><button className="btn btn-secondary btn-sm" onClick={() => setView({ v: "quiz", id: d.id })}>Quiz</button><button className="btn btn-secondary btn-sm" onClick={() => setView({ v: "match", id: d.id })}>Match</button><button className="btn btn-ghost btn-sm" onClick={() => setView({ v: "edit", id: d.id })}>Edit</button></div></article>); })}</div>
          <Section title="Starter decks" open={false} hint="Add a ready-made deck."><div className="stu-starters">{STARTER_DECKS.map((s) => <button key={s.name} className="stu-starter" onClick={() => { add(s.name, s.pairs.map(([a, b]) => newCard(a, b))); toast(`“${s.name}” added`); }}><b>{s.name}</b><small>{s.pairs.length} cards</small></button>)}</div></Section>
          <Section title="Settings" open={false}><label className="doc-field"><span>New cards per day in Study</span><input className="input" type="number" min={0} max={200} value={store.newPerDay} onChange={(e) => setStore((s) => ({ ...s, newPerDay: Math.max(0, Math.min(200, Math.round(+e.target.value) || 0)) }))} /></label>
            <p className="muted doc-hint">Your decks and progress are saved in this browser only. Save a deck file from Edit to back it up or move it to another device.</p></Section></section>)}

      {paste && <PasteDialog onClose={() => setPaste(false)} onAdd={(name, cards) => { const d = add(name, cards); setPaste(false); setView({ v: "edit", id: d.id }); }} />}
    </div></div>
  );
}

function PasteDialog({ onClose, onAdd, into }: { onClose: () => void; onAdd: (name: string, cards: Card[]) => void; into?: string }) {
  const [name, setName] = useState("Imported deck"), [text, setText] = useState(""), [sep, setSep] = useState<Sep | "auto">("auto");
  const r = useMemo(() => parseCards(text, sep), [text, sep]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}><div className="dialog stu-dialog" role="dialog" aria-modal="true" aria-label={into ? "Add many cards" : "Import cards"}>
      <h2>{into ? "Add many cards" : "Import cards"}</h2><p className="muted">Paste one card per line: the term, a separator, then the definition. Works with exports from spreadsheets, Quizlet and Anki.</p>
      {!into && <label className="doc-field"><span>Deck name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>}
      <label className="doc-field"><span>Cards</span><textarea className="input doc-area" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={"cat - gato\ndog - perro\nwater - agua"} autoFocus /></label>
      <label className="ocr-field"><span>Separator</span><select className="select" value={sep} onChange={(e) => setSep(e.target.value as Sep | "auto")}>{SEP_NAMES.map(([v, n]) => <option key={n} value={v}>{n}</option>)}</select></label>
      <p className="muted" role="status">{text.trim() ? `${r.cards.length} card${r.cards.length === 1 ? "" : "s"} found${r.skipped ? `, ${r.skipped} line${r.skipped === 1 ? "" : "s"} skipped (no separator or empty side)` : ""}.` : "Nothing pasted yet."}</p>
      <div className="row-flex"><button className="btn btn-primary" disabled={!r.cards.length} onClick={() => onAdd(name, r.cards)}>{into ? `Add ${r.cards.length} cards` : "Create deck"}</button><button className="btn btn-ghost" onClick={onClose}>Cancel</button></div>
    </div></div>
  );
}

function Editor({ deck, upd, onExit, onDelete, onResetProgress, toast }: { deck: Deck; upd: (f: (d: Deck) => Deck) => void; onExit: () => void; onDelete: () => void; onResetProgress: () => void; toast: (m: string) => void }) {
  const [q, setQ] = useState(""), [many, setMany] = useState(false), last = useRef<HTMLInputElement>(null), [focusNew, setFocusNew] = useState(false);
  useEffect(() => { if (focusNew) { last.current?.focus(); setFocusNew(false); } }, [focusNew, deck.cards.length]);
  const setCard = (id: string, p: Partial<Card>) => upd((d) => ({ ...d, cards: d.cards.map((c) => (c.id === id ? { ...c, ...p } : c)) }));
  const shown = q.trim() ? deck.cards.filter((c) => (c.front + " " + c.back).toLowerCase().includes(q.trim().toLowerCase())) : deck.cards;
  const link = () => { const e = encodeDeck(deck); if (!e) { toast(`This deck is too big for a link (over ${Math.round(SHARE_LIMIT / 1000)} KB). Save a deck file instead.`); return; } const url = `${location.origin}${location.pathname}#deck=${e}`; void navigator.clipboard.writeText(url).then(() => toast("Link copied. Anyone who opens it can add this deck."), () => toast("Your browser blocked copying")); };
  const blanks = deck.cards.filter((c) => !c.front.trim() || !c.back.trim()).length;
  return (
    <div className="stu-edit">
      <div className="stu-top"><button className="btn btn-ghost btn-sm" onClick={() => { upd((d) => ({ ...d, cards: d.cards.filter((c) => c.front.trim() && c.back.trim()) })); onExit(); }}>← Decks</button><span className="muted">{blanks ? `${blanks} empty card${blanks === 1 ? "" : "s"} will be dropped when you leave` : "Saved automatically"}</span></div>
      <label className="doc-field"><span>Deck name</span><input className="input stu-name" value={deck.name} onChange={(e) => upd((d) => ({ ...d, name: e.target.value }))} /></label>
      <div className="doc-actions"><button className="btn btn-secondary btn-sm" onClick={() => setMany(true)}>Paste many cards</button><button className="btn btn-secondary btn-sm" onClick={() => upd((d) => ({ ...d, cards: d.cards.map((c) => ({ ...c, front: c.back, back: c.front })) }))} title="Swap every term and definition">Swap sides</button>
        <button className="btn btn-ghost btn-sm" onClick={() => void save(`${slug(deck.name)}.csv`, "text/csv", toCsv(deck.cards))}>Export CSV</button><button className="btn btn-ghost btn-sm" onClick={() => void save(`${slug(deck.name)}.txt`, "text/plain", toTsv(deck.cards))} title="Tab separated: opens in Anki and Quizlet">Export for Anki</button>
        <button className="btn btn-ghost btn-sm" onClick={() => void save(`${slug(deck.name)}.deck.json`, "application/json", JSON.stringify({ app: "flick-deck", version: 1, name: deck.name, cards: deck.cards }, null, 2))}>Save deck file</button><button className="btn btn-ghost btn-sm" onClick={link}>Copy share link</button></div>
      {deck.cards.length > 8 && <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search this deck" aria-label="Search this deck" />}
      <ol className="stu-cards">{shown.map((c, i) => (
        <li key={c.id} className="stu-row"><span className="stu-n">{deck.cards.indexOf(c) + 1}</span>
          <input ref={i === shown.length - 1 ? last : undefined} className="input" value={c.front} onChange={(e) => setCard(c.id, { front: e.target.value })} placeholder="Term" aria-label={`Term ${deck.cards.indexOf(c) + 1}`} />
          <input className="input" value={c.back} onChange={(e) => setCard(c.id, { back: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && c === deck.cards[deck.cards.length - 1]) { upd((d) => ({ ...d, cards: [...d.cards, newCard()] })); setFocusNew(true); } }} placeholder="Definition" aria-label={`Definition ${deck.cards.indexOf(c) + 1}`} />
          <input className="input stu-hintin" value={c.hint} onChange={(e) => setCard(c.id, { hint: e.target.value })} placeholder="Hint (optional)" aria-label={`Hint ${deck.cards.indexOf(c) + 1}`} />
          <button className="icon-btn danger" aria-label={`Delete card ${deck.cards.indexOf(c) + 1}`} onClick={() => upd((d) => ({ ...d, cards: d.cards.filter((x) => x.id !== c.id) }))}>×</button></li>))}</ol>
      {!shown.length && <p className="muted">{q ? "No cards match." : "No cards yet."}</p>}
      <div className="row-flex"><button className="btn btn-secondary" onClick={() => { upd((d) => ({ ...d, cards: [...d.cards, newCard()] })); setFocusNew(true); }}>+ Add a card</button><span className="muted doc-hint">Press Enter in the last definition to add the next card.</span></div>
      <details className="doc-review"><summary>Danger zone</summary><div className="row-flex" style={{ marginTop: 8 }}><button className="btn btn-secondary btn-sm" onClick={onResetProgress}>Forget my progress</button><button className="btn btn-secondary btn-sm" onClick={onDelete}>Delete this deck</button></div></details>
      {many && <PasteDialog into={deck.id} onClose={() => setMany(false)} onAdd={(_n, cards) => { upd((d) => ({ ...d, cards: [...d.cards.filter((c) => c.front.trim() || c.back.trim()), ...cards] })); setMany(false); toast(`${cards.length} cards added`); }} />}
    </div>
  );
}
