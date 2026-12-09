"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildQueue, freshMemory, grade, makeQuiz, matchTiles, nextLabel, schedule, shuffle, type Card, type Deck, type Grade, type Memory, type QType, type Question, type Tile, type Verdict } from "@gizmobit/tools/src/study/study-lib";

type Mem = Record<string, Memory>;
const GRADES: [Grade, string, string][] = [["again", "Again", "1"], ["hard", "Hard", "2"], ["good", "Good", "3"], ["easy", "Easy", "4"]];
const isTyping = (t: EventTarget | null) => /INPUT|TEXTAREA|SELECT/.test((t as HTMLElement | null)?.tagName ?? "");

/* ---------- flashcards with spaced repetition ---------- */
export function Flashcards({ deck, mem, onMem, newLimit, onExit }: { deck: Deck; mem: Mem; onMem: (id: string, m: Memory) => void; newLimit: number; onExit: () => void }) {
  const [cram, setCram] = useState(false), [flip, setFlip] = useState(false), [hint, setHint] = useState(false), [done, setDone] = useState(0), [again, setAgain] = useState<Card[]>([]), [now] = useState(() => Date.now());
  const [first] = useState(() => buildQueue(deck.cards, mem, now, newLimit)), [queue, setQueue] = useState<Card[]>(() => [...first.due, ...first.fresh]), [total] = useState(queue.length);
  const start = (all: boolean) => { setCram(all); setQueue(all ? shuffle(deck.cards) : [...first.due, ...first.fresh]); setDone(0); setFlip(false); setHint(false); setAgain([]); };
  const card = queue[0];
  const rate = useCallback((g: Grade) => {
    if (!card || !flip) return; const m = mem[card.id] ?? freshMemory(Date.now()), t = Date.now();
    if (!cram) onMem(card.id, schedule(m, g, t));
    setQueue((q) => { const rest = q.slice(1); return g === "again" ? [...rest.slice(0, 4), card, ...rest.slice(4)] : rest; });   // a missed card comes back after a few others
    if (g !== "again") setDone((n) => n + 1); else setAgain((a) => (a.some((c) => c.id === card.id) ? a : [...a, card]));
    setFlip(false); setHint(false);
  }, [card, flip, mem, cram, onMem]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (isTyping(e.target) || e.metaKey || e.ctrlKey) return; if (e.key === " " || e.key === "Enter") { e.preventDefault(); setFlip((f) => !f); } else if (flip && /^[1-4]$/.test(e.key)) rate(GRADES[Number(e.key) - 1]![0]); else if (e.key === "h") setHint(true); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  }, [flip, rate]);

  if (!deck.cards.length) return <Empty onExit={onExit} text="This deck has no cards yet." />;
  if (!card) return (
    <div className="stu-center"><h2>{total ? "Session complete" : "Nothing due right now"}</h2>
      <p className="muted">{total ? `You reviewed ${done} card${done === 1 ? "" : "s"}${again.length ? `, and ${again.length} came back for another go` : ""}. Spaced repetition will show them again when you are about to forget.` : "Every card is scheduled for later. Come back tomorrow, or practise everything now: it will not change your schedule."}</p>
      <div className="row-flex"><button className="btn btn-primary" onClick={() => start(true)}>Practise all cards</button><button className="btn btn-secondary" onClick={onExit}>Back to decks</button></div></div>
  );
  const m = mem[card.id] ?? freshMemory(Date.now()), pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="stu-study">
      <div className="stu-top"><button className="btn btn-ghost btn-sm" onClick={onExit}>← Decks</button><span className="muted">{cram ? "Practice (does not change your schedule)" : `${queue.length} left`}</span><div className="progress stu-prog" aria-label={`${pct}% done`}><i style={{ width: `${pct}%` }} /></div></div>
      <button className="stu-card" data-flip={flip} onClick={() => setFlip((f) => !f)} aria-label={flip ? "Showing the answer. Press to show the question." : "Showing the question. Press to show the answer."} aria-live="polite">
        <span className="stu-face stu-front" aria-hidden={flip}><small>{mem[card.id]?.last ? "Review" : "New"}</small><span className="stu-text">{card.front}</span>{hint && card.hint && <em className="stu-hint">Hint: {card.hint}</em>}</span>
        <span className="stu-face stu-back" aria-hidden={!flip}><small>Answer</small><span className="stu-text">{card.back}</span><em className="stu-q">{card.front}</em></span>
      </button>
      <div className="stu-actions">
        {!flip ? <><button className="btn btn-primary" onClick={() => setFlip(true)}>Show answer <kbd className="kbd">Space</kbd></button>{card.hint && !hint && <button className="btn btn-ghost" onClick={() => setHint(true)}>Hint <kbd className="kbd">H</kbd></button>}</>
          : GRADES.map(([g, label, key]) => <button key={g} className="btn btn-secondary stu-grade" data-g={g} onClick={() => rate(g)}><b>{label}</b><small>{nextLabel(m, g, Date.now())}</small><kbd className="kbd">{key}</kbd></button>)}
      </div>
    </div>
  );
}
const Empty = ({ onExit, text }: { onExit: () => void; text: string }) => <div className="stu-center"><p className="muted">{text}</p><button className="btn btn-secondary" onClick={onExit}>Back</button></div>;

/* ---------- quiz ---------- */
interface Answer { q: Question; given: string; verdict: Verdict; accepted: boolean }
export function Quiz({ deck, onExit }: { deck: Deck; onExit: () => void }) {
  const [phase, setPhase] = useState<"setup" | "run" | "done">("setup"), [count, setCount] = useState(Math.min(10, deck.cards.length)), [types, setTypes] = useState<QType[]>(["choice", "type"]), [direction, setDirection] = useState<"front" | "back" | "both">("front");
  const [qs, setQs] = useState<Question[]>([]), [i, setI] = useState(0), [answers, setAnswers] = useState<Answer[]>([]), [shown, setShown] = useState<Answer | null>(null), [text, setText] = useState(""), input = useRef<HTMLInputElement>(null), nextBtn = useRef<HTMLButtonElement>(null);
  const begin = (only?: string[]) => { const list = makeQuiz(deck.cards, { count: only ? only.length : count, types, direction, onlyIds: only }); if (!list.length) return; setQs(list); setI(0); setAnswers([]); setShown(null); setText(""); setPhase("run"); };
  const q = qs[i];
  const submit = (given: string | boolean) => { if (!q || shown) return; const v = grade(q, given), a: Answer = { q, given: String(given), verdict: v, accepted: v === "correct" }; setShown(a); if (v !== "close") setAnswers((x) => [...x, a]); };
  const accept = (ok: boolean) => { if (!shown) return; const a = { ...shown, accepted: ok, verdict: ok ? "correct" as Verdict : "wrong" as Verdict }; setShown(a); setAnswers((x) => [...x, a]); };
  const next = () => { if (shown?.verdict === "close") return; setShown(null); setText(""); if (i + 1 >= qs.length) setPhase("done"); else setI(i + 1); };
  useEffect(() => { if (phase === "run" && !shown) setTimeout(() => input.current?.focus(), 0); if (shown && shown.verdict !== "close") setTimeout(() => nextBtn.current?.focus(), 0); }, [phase, i, shown]);
  useEffect(() => {
    if (phase !== "run" || !q) return;
    const k = (e: KeyboardEvent) => { if (isTyping(e.target) || e.metaKey || e.ctrlKey) return; if (shown) { if (e.key === "Enter" && shown.verdict !== "close") next(); return; } if (q.type === "choice" && /^[1-4]$/.test(e.key)) { const o = q.options![Number(e.key) - 1]; if (o !== undefined) submit(o); } else if (q.type === "tf" && (e.key === "t" || e.key === "f")) submit(e.key === "t"); };
    addEventListener("keydown", k); return () => removeEventListener("keydown", k);
  });
  const score = answers.filter((a) => a.verdict === "correct").length;

  if (phase === "setup") return (
    <div className="stu-center stu-setup"><h2>Quiz: {deck.name}</h2>
      {deck.cards.length < 2 ? <p className="muted">Add at least two cards to make a quiz.</p> : <>
        <div className="doc-field"><span>Questions</span><div className="seg" role="group" aria-label="Number of questions">{[5, 10, 20, deck.cards.length].filter((n, k, a) => n <= deck.cards.length && a.indexOf(n) === k).map((n) => <button key={n} aria-pressed={count === n} onClick={() => setCount(n)}>{n === deck.cards.length ? `All ${n}` : n}</button>)}</div></div>
        <fieldset className="stu-types"><legend>Question types</legend>{([["choice", "Multiple choice"], ["type", "Type the answer"], ["tf", "True or false"]] as [QType, string][]).map(([t, n]) => <label key={t} className="checkrow"><input type="checkbox" checked={types.includes(t)} onChange={(e) => setTypes((a) => (e.target.checked ? [...a, t] : a.filter((x) => x !== t)))} />{n}</label>)}</fieldset>
        <div className="doc-field"><span>Show</span><div className="seg" role="group" aria-label="Direction">{([["front", "Term, answer definition"], ["back", "Definition, answer term"], ["both", "Mixed"]] as const).map(([d, n]) => <button key={d} aria-pressed={direction === d} onClick={() => setDirection(d)}>{n}</button>)}</div></div>
        <div className="row-flex"><button className="btn btn-primary" disabled={!types.length} onClick={() => begin()}>Start quiz</button><button className="btn btn-ghost" onClick={onExit}>Back</button></div></>}
    </div>);

  if (phase === "done") {
    const missed = answers.filter((a) => a.verdict !== "correct"), pct = Math.round((score / Math.max(1, answers.length)) * 100);
    return (
      <div className="stu-center stu-results"><h2>{pct >= 90 ? "Excellent" : pct >= 70 ? "Good work" : pct >= 50 ? "Getting there" : "Keep practising"}</h2><p className="stu-score">{score} / {answers.length} <small>({pct}%)</small></p>
        {missed.length > 0 && <div className="stu-missed"><h3>To review</h3><ul>{missed.map((a, k) => <li key={k}><b>{a.q.prompt}</b><span>{a.q.answer}</span>{a.given && a.q.type === "type" && <em>You wrote: {a.given || "nothing"}</em>}</li>)}</ul></div>}
        <div className="row-flex">{missed.length > 0 && <button className="btn btn-primary" onClick={() => begin([...new Set(missed.map((a) => a.q.cardId))])}>Retry the {missed.length} missed</button>}<button className={`btn ${missed.length ? "btn-secondary" : "btn-primary"}`} onClick={() => begin()}>New quiz</button><button className="btn btn-ghost" onClick={() => setPhase("setup")}>Change settings</button><button className="btn btn-ghost" onClick={onExit}>Done</button></div></div>);
  }
  if (!q) return null;
  const right = shown?.verdict === "correct", close = shown?.verdict === "close";
  return (
    <div className="stu-study stu-quiz">
      <div className="stu-top"><button className="btn btn-ghost btn-sm" onClick={() => setPhase("setup")}>← Quit</button><span className="muted">{i + 1} of {qs.length}</span><div className="progress stu-prog"><i style={{ width: `${Math.round((i / qs.length) * 100)}%` }} /></div></div>
      <div className="stu-q-card"><small>{q.type === "tf" ? "True or false?" : q.type === "choice" ? "Choose the answer" : "Type the answer"}</small>
        <p className="stu-text">{q.prompt}</p>{q.type === "tf" && <p className="stu-claim">is it <b>{q.statement}</b>?</p>}{q.hint && q.type === "type" && !shown && <em className="stu-hint">Hint: {q.hint}</em>}</div>
      {q.type === "choice" && <div className="stu-options" role="group" aria-label="Choices">{q.options!.map((o, k) => <button key={o} className="stu-opt" data-state={shown ? (norm2(o) === norm2(q.answer) ? "right" : shown.given === o ? "wrong" : "idle") : "idle"} disabled={!!shown} onClick={() => submit(o)}><kbd className="kbd">{k + 1}</kbd>{o}</button>)}</div>}
      {q.type === "tf" && <div className="stu-options stu-tf" role="group" aria-label="True or false">{[true, false].map((v) => <button key={String(v)} className="stu-opt" data-state={shown ? (v === q.truth ? "right" : shown.given === String(v) ? "wrong" : "idle") : "idle"} disabled={!!shown} onClick={() => submit(v)}><kbd className="kbd">{v ? "T" : "F"}</kbd>{v ? "True" : "False"}</button>)}</div>}
      {q.type === "type" && <form className="stu-type" onSubmit={(e) => { e.preventDefault(); if (!shown) submit(text); }}><input ref={input} className="input" value={text} onChange={(e) => setText(e.target.value)} disabled={!!shown} placeholder="Your answer" aria-label="Your answer" autoComplete="off" autoCapitalize="off" spellCheck={false} />{!shown && <button className="btn btn-primary" type="submit">Check</button>}</form>}
      {shown && <div className="stu-feedback" data-v={shown.verdict} role="status">
        {right ? <b>Correct</b> : close ? <><b>Almost.</b> The answer is <b>{q.answer}</b>. Count it as correct? <span className="row-flex"><button className="btn btn-secondary btn-sm" onClick={() => accept(true)}>Yes, I knew it</button><button className="btn btn-secondary btn-sm" onClick={() => accept(false)}>No</button></span></> : <><b>Not quite.</b> The answer is <b>{q.answer}</b>.</>}
        {!close && <button ref={nextBtn} className="btn btn-primary btn-sm" onClick={next}>{i + 1 >= qs.length ? "See results" : "Next"} <kbd className="kbd">Enter</kbd></button>}</div>}
      <p className="muted stu-score-live">{score} correct so far</p>
    </div>
  );
}
const norm2 = (s: string) => s.trim().toLowerCase();

/* ---------- matching game ---------- */
export function Match({ deck, best, onBest, onExit }: { deck: Deck; best?: number; onBest: (ms: number) => void; onExit: () => void }) {
  const [pairs, setPairs] = useState(Math.min(6, Math.max(2, deck.cards.length))), [tiles, setTiles] = useState<Tile[]>([]), [gone, setGone] = useState<string[]>([]), [pick, setPick] = useState<Tile | null>(null), [bad, setBad] = useState<string[]>([]), [t0, setT0] = useState(0), [ms, setMs] = useState(0), [misses, setMisses] = useState(0), [won, setWon] = useState<null | { ms: number; record: boolean }>(null);
  const begin = (n = pairs) => { setTiles(matchTiles(deck.cards, n)); setGone([]); setPick(null); setBad([]); setMisses(0); setWon(null); setT0(0); setMs(0); };
  useEffect(() => { if (deck.cards.length >= 2) begin(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!t0 || won) return; const t = setInterval(() => setMs(Date.now() - t0), 200); return () => clearInterval(t); }, [t0, won]);
  const click = (t: Tile) => {
    if (gone.includes(t.cardId) || bad.length || pick?.id === t.id) return; if (!t0) setT0(Date.now());
    if (!pick) { setPick(t); return; }
    if (pick.cardId === t.cardId && pick.side !== t.side) {
      const g = [...gone, t.cardId]; setGone(g); setPick(null);
      if (g.length === tiles.length / 2) { const total = Date.now() - (t0 || Date.now()), record = !best || total < best; setMs(total); setWon({ ms: total, record }); if (record) onBest(total); }
    } else { setBad([pick.id, t.id]); setMisses((m) => m + 1); setTimeout(() => { setBad([]); setPick(null); }, 650); }
  };
  const fmt = (n: number) => `${(n / 1000).toFixed(1)}s`;
  if (deck.cards.length < 2) return <Empty onExit={onExit} text="Add at least two cards to play Match." />;
  return (
    <div className="stu-study stu-match">
      <div className="stu-top"><button className="btn btn-ghost btn-sm" onClick={onExit}>← Decks</button><span className="stu-time mono" aria-live="off">{fmt(ms)}</span><span className="muted">{misses} miss{misses === 1 ? "" : "es"}{best ? ` · best ${fmt(best)}` : ""}</span><span className="ocr-sp" />
        <label className="ocr-field"><span>Pairs</span><select className="select" value={pairs} onChange={(e) => { const n = +e.target.value; setPairs(n); begin(n); }}>{[4, 6, 8, 10].filter((n) => n <= deck.cards.length).concat(deck.cards.length < 4 ? [deck.cards.length] : []).map((n) => <option key={n} value={n}>{n}</option>)}</select></label></div>
      {won ? <div className="stu-center"><h2>{won.record ? "New best time" : "Matched"}: {fmt(won.ms)}</h2><p className="muted">{misses} wrong guess{misses === 1 ? "" : "es"}.</p><div className="row-flex"><button className="btn btn-primary" onClick={() => begin()}>Play again</button><button className="btn btn-ghost" onClick={onExit}>Done</button></div></div>
        : <div className="stu-grid" role="group" aria-label="Match each term with its definition">{tiles.map((t) => <button key={t.id} className="stu-tile" data-state={gone.includes(t.cardId) ? "gone" : bad.includes(t.id) ? "bad" : pick?.id === t.id ? "on" : "idle"} disabled={gone.includes(t.cardId)} aria-pressed={pick?.id === t.id} onClick={() => click(t)}>{t.text}</button>)}</div>}
    </div>
  );
}
