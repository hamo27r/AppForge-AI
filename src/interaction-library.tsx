import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Heart, Search, Sparkles, WandSparkles } from "lucide-react";

const patterns = [
  { id: "toggle-squash", name: "Toggle squash", group: "Feedback", description: "A compact press-and-release deformation makes a toggle feel tactile." },
  { id: "hold-confirm", name: "Hold to confirm", group: "Safety", description: "Require a deliberate press-and-hold before a sensitive action is accepted." },
  { id: "magnetic-button", name: "Magnetic button", group: "Pointer", description: "A button subtly follows the pointer, then springs back when it leaves." },
  { id: "tab-pill-glide", name: "Tab pill glide", group: "Navigation", description: "A sliding pill makes the active tab change feel continuous." },
  { id: "skeleton-handoff", name: "Skeleton handoff", group: "Loading", description: "A skeleton placeholder smoothly hands off to the loaded content." },
  { id: "button-to-progress", name: "Button to progress", group: "Feedback", description: "A primary action transforms into a progress state and completion result." },
  { id: "origin-aware-menu", name: "Origin-aware menu", group: "Navigation", description: "A menu expands from the control that opened it, preserving spatial context." },
  { id: "search-expand", name: "Search expand", group: "Input", description: "A compact search control expands into a focused search field." },
  { id: "velocity-tilt", name: "Velocity tilt", group: "Pointer", description: "A surface responds to pointer movement with a restrained directional tilt." },
  { id: "liquid-heart", name: "Liquid heart", group: "Feedback", description: "A heart icon morphs and pulses when the user likes an item." },
] as const;

type PatternId = typeof patterns[number]["id"];
type Props = { onAddToPrompt: (text: string) => void };

export default function InteractionLibrary({ onAddToPrompt }: Props) {
  const [selected, setSelected] = useState<PatternId[]>(patterns.map(item => item.id));
  const [enabled, setEnabled] = useState(false);
  const [tab, setTab] = useState("Overview");
  const [loaded, setLoaded] = useState(false);
  const [progress, setProgress] = useState<"idle" | "running" | "done">("idle");
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [liked, setLiked] = useState(false);
  const [hold, setHold] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const holdTimer = useRef<number | null>(null);
  const holdStart = useRef<number | null>(null);
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const timer = window.setTimeout(() => setLoaded(true), 1200);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => () => { if (holdTimer.current) window.clearInterval(holdTimer.current); }, []);

  function startHold() {
    if (holdTimer.current) window.clearInterval(holdTimer.current);
    holdStart.current = Date.now();
    setConfirmed(false);
    setHold(0);
    holdTimer.current = window.setInterval(() => {
      const value = Math.min(100, ((Date.now() - (holdStart.current || Date.now())) / 1300) * 100);
      setHold(value);
      if (value >= 100) {
        if (holdTimer.current) window.clearInterval(holdTimer.current);
        holdTimer.current = null;
        setConfirmed(true);
      }
    }, 24);
  }
  function stopHold() {
    if (holdTimer.current) window.clearInterval(holdTimer.current);
    holdTimer.current = null;
    if (!confirmed) setHold(0);
  }
  function moveMagnetic(event: React.MouseEvent<HTMLButtonElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    event.currentTarget.style.setProperty("--mag-x", `${x * 0.18}px`);
    event.currentTarget.style.setProperty("--mag-y", `${y * 0.18}px`);
  }
  function resetMagnetic(event: React.MouseEvent<HTMLButtonElement>) {
    event.currentTarget.style.setProperty("--mag-x", "0px");
    event.currentTarget.style.setProperty("--mag-y", "0px");
  }
  function moveTilt(event: React.MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    const next = { x: Math.max(-8, Math.min(8, x * 16)), y: Math.max(-8, Math.min(8, -y * 16)) };
    setTilt(next);
    const now = performance.now();
    const dx = event.clientX - pointer.current.x;
    const dy = event.clientY - pointer.current.y;
    const speed = Math.min(1, Math.hypot(dx, dy) / 45);
    event.currentTarget.style.setProperty("--tilt-speed", String(speed));
    pointer.current = { x: event.clientX, y: event.clientY };
    void now;
  }
  function resetTilt() { setTilt({ x: 0, y: 0 }); }
  function runProgress() {
    if (progress === "running") return;
    setProgress("running");
    window.setTimeout(() => setProgress("done"), 1700);
    window.setTimeout(() => setProgress("idle"), 3300);
  }
  const selectedNames = patterns.filter(item => selected.includes(item.id)).map(item => item.name);

  return <section className="workspace-panel interaction-lab">
    <div className="workspace-panel-head interaction-head"><div><span className="eyebrow">MOTION SYSTEM / COMPONENT KIT</span><h2>Interaction library</h2><p>Ten reusable interface patterns. Try each interaction, choose what belongs in your next build, then add the selection to its build brief.</p></div><span className="job-state running">{selected.length} / 10 SELECTED</span></div>
    <div className="interaction-toolbar"><div className="interaction-filter"><span>INCLUDED IN BUILD</span><button onClick={() => setSelected(selected.length === patterns.length ? [] : patterns.map(item => item.id))}>{selected.length === patterns.length ? "Clear all" : "Select all"}</button></div><p>These are opt-in design patterns; AppForge won't inject them into projects unless selected.</p></div>
    <div className="interaction-grid">
      <article className="interaction-card">
        <div className="interaction-card-head"><span>01 / FEEDBACK</span><label><input type="checkbox" checked={selected.includes("toggle-squash")} onChange={e => setSelected(v => e.target.checked ? [...v, "toggle-squash"] : v.filter(x => x !== "toggle-squash"))}/> Add</label></div>
        <h3>Toggle squash</h3><p>Press to toggle with a tactile squash.</p>
        <div className="demo-stage"><button className={enabled ? "demo-toggle is-on" : "demo-toggle"} onClick={() => setEnabled(v => !v)} aria-pressed={enabled}><span/></button><small>{enabled ? "Enabled" : "Disabled"}</small></div>
      </article>
      <article className="interaction-card">
        <div className="interaction-card-head"><span>02 / SAFETY</span><label><input type="checkbox" checked={selected.includes("hold-confirm")} onChange={e => setSelected(v => e.target.checked ? [...v, "hold-confirm"] : v.filter(x => x !== "hold-confirm"))}/> Add</label></div>
        <h3>Hold to confirm</h3><p>Hold the control until the ring completes.</p>
        <div className="demo-stage"><button className="hold-demo" onPointerDown={startHold} onPointerUp={stopHold} onPointerLeave={stopHold} onPointerCancel={stopHold}><span className="hold-progress" style={{ transform: `scaleX(${hold / 100})` }}/>{confirmed ? "Confirmed" : hold > 0 ? "Keep holding…" : "Hold to confirm"}</button><small>{confirmed ? "Confirmation received" : "1.3 second hold"}</small></div>
      </article>
      <article className="interaction-card">
        <div className="interaction-card-head"><span>03 / POINTER</span><label><input type="checkbox" checked={selected.includes("magnetic-button")} onChange={e => setSelected(v => e.target.checked ? [...v, "magnetic-button"] : v.filter(x => x !== "magnetic-button"))}/> Add</label></div>
        <h3>Magnetic button</h3><p>Move your pointer around the button.</p>
        <div className="demo-stage"><button className="magnetic-demo" onMouseMove={moveMagnetic} onMouseLeave={resetMagnetic}>Explore <ArrowUpRight size={14}/></button><small>Pointer attraction</small></div>
      </article>
      <article className="interaction-card">
        <div className="interaction-card-head"><span>04 / NAVIGATION</span><label><input type="checkbox" checked={selected.includes("tab-pill-glide")} onChange={e => setSelected(v => e.target.checked ? [...v, "tab-pill-glide"] : v.filter(x => x !== "tab-pill-glide"))}/> Add</label></div>
        <h3>Tab pill glide</h3><p>Switch tabs to move the active pill.</p>
        <div className="demo-stage"><div className="pill-tabs">{["Overview", "Activity", "Files"].map(item => <button key={item} className={tab === item ? "active" : ""} onClick={() => setTab(item)}>{item}</button>)}</div><small>{tab} selected</small></div>
      </article>
      <article className="interaction-card">
        <div className="interaction-card-head"><span>05 / LOADING</span><label><input type="checkbox" checked={selected.includes("skeleton-handoff")} onChange={e => setSelected(v => e.target.checked ? [...v, "skeleton-handoff"] : v.filter(x => x !== "skeleton-handoff"))}/> Add</label></div>
        <h3>Skeleton handoff</h3><p>A loading placeholder hands off to content.</p>
        <div className="demo-stage skeleton-stage"><div className={loaded ? "skeleton-content loaded" : "skeleton-content"}>{loaded ? <><b>Workspace ready</b><span>Your project data is loaded.</span></> : <><i/><i/><i/></>}</div><button className="mini-link" onClick={() => { setLoaded(false); window.setTimeout(() => setLoaded(true), 1200); }}>Replay</button></div>
      </article>
      <article className="interaction-card">
        <div className="interaction-card-head"><span>06 / FEEDBACK</span><label><input type="checkbox" checked={selected.includes("button-to-progress")} onChange={e => setSelected(v => e.target.checked ? [...v, "button-to-progress"] : v.filter(x => x !== "button-to-progress"))}/> Add</label></div>
        <h3>Button to progress</h3><p>Action morphs into progress, then success.</p>
        <div className="demo-stage"><button className={`progress-demo ${progress}`} onClick={runProgress} disabled={progress !== "idle"}>{progress === "idle" ? "Run task" : progress === "running" ? <><span className="progress-spinner"/> Working…</> : <><Check size={15}/> Complete</>}</button><small>Simulated task state</small></div>
      </article>
      <article className="interaction-card">
        <div className="interaction-card-head"><span>07 / NAVIGATION</span><label><input type="checkbox" checked={selected.includes("origin-aware-menu")} onChange={e => setSelected(v => e.target.checked ? [...v, "origin-aware-menu"] : v.filter(x => x !== "origin-aware-menu"))}/> Add</label></div>
        <h3>Origin-aware menu</h3><p>Open a menu from its trigger point.</p>
        <div className="demo-stage menu-stage"><button className="menu-trigger" onClick={() => setMenuOpen(v => !v)}>Options <span>⌄</span></button>{menuOpen && <div className="origin-menu"><button onClick={() => setMenuOpen(false)}>Edit project</button><button onClick={() => setMenuOpen(false)}>Duplicate</button><button onClick={() => setMenuOpen(false)}>Archive</button></div>}<small>Click the options trigger</small></div>
      </article>
      <article className="interaction-card">
        <div className="interaction-card-head"><span>08 / INPUT</span><label><input type="checkbox" checked={selected.includes("search-expand")} onChange={e => setSelected(v => e.target.checked ? [...v, "search-expand"] : v.filter(x => x !== "search-expand"))}/> Add</label></div>
        <h3>Search expand</h3><p>Expand the search field when activated.</p>
        <div className="demo-stage"><div className={searchOpen ? "expand-search open" : "expand-search"}><button onClick={() => setSearchOpen(v => !v)} aria-label="Toggle search"><Search size={16}/></button>{searchOpen && <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Search components…"/>}</div><small>{searchOpen ? "Search is active" : "Click the search icon"}</small></div>
      </article>
      <article className="interaction-card">
        <div className="interaction-card-head"><span>09 / POINTER</span><label><input type="checkbox" checked={selected.includes("velocity-tilt")} onChange={e => setSelected(v => e.target.checked ? [...v, "velocity-tilt"] : v.filter(x => x !== "velocity-tilt"))}/> Add</label></div>
        <h3>Velocity tilt</h3><p>Move across the tile to tilt its surface.</p>
        <div className="demo-stage"><div className="tilt-demo" onMouseMove={moveTilt} onMouseLeave={resetTilt} style={{ transform: `perspective(450px) rotateX(${tilt.y}deg) rotateY(${tilt.x}deg)` }}><Sparkles size={19}/><b>Dynamic surface</b><small>Pointer responsive</small></div></div>
      </article>
      <article className="interaction-card">
        <div className="interaction-card-head"><span>10 / FEEDBACK</span><label><input type="checkbox" checked={selected.includes("liquid-heart")} onChange={e => setSelected(v => e.target.checked ? [...v, "liquid-heart"] : v.filter(x => x !== "liquid-heart"))}/> Add</label></div>
        <h3>Liquid heart</h3><p>Tap to morph and pulse the heart.</p>
        <div className="demo-stage"><button className={liked ? "heart-demo liked" : "heart-demo"} onClick={() => setLiked(v => !v)} aria-pressed={liked}><Heart size={24} fill={liked ? "currentColor" : "none"}/></button><small>{liked ? "Added to favorites" : "Not favorited"}</small></div>
      </article>
    </div>
    <div className="interaction-footer"><div><b>{selected.length} patterns selected</b><span>{selectedNames.length ? selectedNames.join(" · ") : "Choose at least one pattern to add it to a build brief."}</span></div><button className="build-button" disabled={!selected.length} onClick={() => onAddToPrompt("Implement these AppForge interaction patterns in the application being built. Use accessible, reduced-motion-aware, responsive implementations and keep each pattern reusable/configurable: " + selectedNames.join(", ") + ". Include real interaction behavior, keyboard support where applicable, and avoid adding patterns that are not selected.")}><WandSparkles size={15}/> Add selected to build brief <ArrowUpRight size={14}/></button></div>
  </section>;
}
