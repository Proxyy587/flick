"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { PixelIcon } from "./pixel";
import { RAN_EVENT, onAnswer, onRun, openSupport, supportStore } from "@/lib/support";

const ASKS = [
  { title: "Enjoying Flick?", text: "It's free, open source and nothing leaves your device. A coffee keeps it going." },
  { title: "Flick is made by one person.", text: "If it saved you time, a coffee helps me keep building it." },
  { title: "That was quick, right?", text: "Flick costs nothing and runs on your device. If it helped, a coffee is a lovely thank you." },
];
const SHOW_AFTER_MS = 1600, GIVE_UP_MS = 15_000;

/** A quiet card, bottom right. Shown rarely (see lib/support.ts), dismissible, and gone for good after a click. */
export function SupportNudge() {
  const [ask, setAsk] = useState<(typeof ASKS)[number] | null>(null);
  const timers = useRef<number[]>([]);
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };

  const answer = useCallback((how: "support" | "later") => {
    clear(); setAsk(null);
    supportStore.set(onAnswer(supportStore.get(), how, Date.now(), Math.random));
    if (how === "support") void openSupport();
  }, []);

  useEffect(() => {
    const onRan = () => {
      const r = onRun(supportStore.get(), Date.now(), Math.random);
      supportStore.set(r.state);
      if (!r.show) return;
      clear();
      timers.current.push(window.setTimeout(() => {
        setAsk(ASKS[Math.floor(Math.random() * ASKS.length)]!);
        timers.current.push(window.setTimeout(() => answer("later"), GIVE_UP_MS));   // ignored = same as "not now"
      }, SHOW_AFTER_MS));
    };
    window.addEventListener(RAN_EVENT, onRan);
    return () => { window.removeEventListener(RAN_EVENT, onRan); clear(); };
  }, [answer]);

  if (!ask) return null;
  return (
    <div className="nudge" role="status" aria-live="polite">
      <span className="nudge-ico"><PixelIcon name="coffee" size={22} /></span>
      <div className="nudge-body">
        <b>{ask.title}</b>
        <p>{ask.text}</p>
        <div className="nudge-act">
          <button className="btn btn-primary" onClick={() => answer("support")}>Buy me a coffee</button>
          <button className="btn btn-ghost" onClick={() => answer("later")}>Not now</button>
        </div>
      </div>
      <button className="icon-btn nudge-x" aria-label="Close" onClick={() => answer("later")}><PixelIcon name="x" size={16} /></button>
    </div>
  );
}
