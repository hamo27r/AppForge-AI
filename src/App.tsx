import { useState } from "react";
import {
  Activity, ArrowUpRight, Bot, Boxes, Braces, Check, ChevronDown,
  CircleHelp, Clock3, Code2, Command, Cpu, FileCode2, Folder,
  GitBranch, Globe2, Layers3, Plus, Search, Settings2, ShieldCheck,
  Sparkles, TerminalSquare, WandSparkles, Workflow, X
} from "lucide-react";

type Job = { id: string; name: string; detail: string; status: "Running" | "Queued" | "Completed"; progress: number };

const initialJobs: Job[] = [
  { id: "AF-001", name: "Workspace foundation", detail: "Preparing project structure", status: "Running", progress: 68 },
  { id: "AF-002", name: "Mobile starter", detail: "Waiting for a worker", status: "Queued", progress: 0 },
];

const nav = [
  { label: "Overview", icon: Layers3 },
  { label: "My projects", icon: Folder },
  { label: "AI builder", icon: Sparkles },
  { label: "Code studio", icon: Code2 },
  { label: "Background jobs", icon: Workflow },
];

function App() {
  const [active, setActive] = useState("Overview");
  const [prompt, setPrompt] = useState("");
  const [jobs, setJobs] = useState(initialJobs);
  const [showJobs, setShowJobs] = useState(true);
  const [mode, setMode] = useState("Auto");
  const [notice, setNotice] = useState("The workspace shell is ready. Connect a model provider to generate and edit real project code.");

  function queueDraft() {
    if (!prompt.trim()) return;
    const job: Job = { id: `AF-${String(jobs.length + 1).padStart(3, "0")}`, name: "New build request", detail: prompt.trim(), status: "Queued", progress: 0 };
    setJobs(current => [job, ...current]);
    setPrompt("");
    setShowJobs(true);
    setNotice("Request added to the local preview queue. Server-backed background execution is the next integration milestone.");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="AppForge AI home">
          <span className="brand-mark"><Command size={20} strokeWidth={2.5} /></span>
          <span>appforge<span className="brand-ai">.ai</span><small>BUILD SYSTEM / 01</small></span>
        </a>
        <button className="workspace-switch"><span className="workspace-avatar">A</span><span><b>Personal workspace</b><small>Free workspace</small></span><ChevronDown size={15}/></button>
        <div className="nav-caption">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {nav.map(item => {
            const Icon = item.icon;
            return <button key={item.label} className={active === item.label ? "nav-item active" : "nav-item"} onClick={() => setActive(item.label)}><Icon size={17}/><span>{item.label}</span>{item.label === "Background jobs" && <i>{jobs.length}</i>}</button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="usage-card"><div className="usage-top"><span>BUILD CAPACITY</span><Activity size={14}/></div><strong>Ready for setup</strong><div className="usage-track"><span/></div><small>Connect a model and runtime to start building.</small></div>
          <button className="nav-item"><Settings2 size={17}/>Settings</button>
          <button className="nav-item"><CircleHelp size={17}/>Help & docs</button>
          <div className="profile"><div className="profile-avatar">H</div><span><b>Workspace owner</b><small>Personal account</small></span><ChevronDown size={15}/></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><b>/</b><strong>{active}</strong></div>
          <div className="top-actions"><span className="system-status"><i/> SYSTEM READY</span><button className="icon-button" aria-label="Search"><Search size={17}/></button><button className="icon-button" aria-label="Settings"><Settings2 size={17}/></button><button className="new-project" onClick={() => setActive("AI builder")}><Plus size={16}/> New project</button></div>
        </header>

        <div className="content">
          <section className="welcome-row">
            <div><div className="eyebrow"><span/> YOUR SOFTWARE WORKSHOP</div><h1>Make something<br/><em>remarkable.</em></h1><p>From a first idea to a running product. One workspace, every tool, full control.</p></div>
            <div className="hero-stamp"><div className="stamp-orbit orbit-one"/><div className="stamp-orbit orbit-two"/><div className="stamp-core"><Braces size={32}/></div><span>IDEAS → SOFTWARE</span></div>
          </section>

          <section className="builder-panel">
            <div className="panel-heading"><div className="panel-icon"><WandSparkles size={18}/></div><div><h2>Start with an idea</h2><p>Describe what you want to build. Refine the plan before code changes are applied.</p></div><span className="beta-tag">AI BUILDER</span></div>
            <div className="prompt-wrap"><textarea value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="I want to build a cross-platform habit tracker with accounts, reminders, and a clean dashboard…" rows={3}/><div className="prompt-footer"><div className="mode-select"><span>BUILD MODE</span><select value={mode} onChange={e => setMode(e.target.value)} aria-label="Build mode"><option>Auto</option><option>Guided</option><option>Manual</option></select><ChevronDown size={13}/></div><button className="build-button" onClick={queueDraft} disabled={!prompt.trim()}><Sparkles size={16}/> Create build request <ArrowUpRight size={15}/></button></div></div>
            <div className="prompt-hints"><span>TRY:</span><button onClick={() => setPrompt("Create a responsive portfolio website with a project gallery and contact form.")}>Portfolio website</button><button onClick={() => setPrompt("Create an Android and iOS task manager with offline-first sync.")}>Mobile task manager</button><button onClick={() => setPrompt("Create an AI assistant dashboard with chat, files, and usage analytics.")}>AI dashboard</button></div>
          </section>

          <div className="section-title"><div><span className="eyebrow">CONTROL CENTER</span><h2>Your build environment</h2></div><button className="text-action" onClick={() => setShowJobs(v => !v)}>{showJobs ? "Hide activity" : "Show activity"} <ArrowUpRight size={14}/></button></div>
          <section className="feature-grid">
            <article className="feature-card feature-primary"><div className="feature-top"><span className="feature-icon"><Boxes size={18}/></span><span className="card-kicker">PROJECTS</span></div><h3>One home for<br/>every product.</h3><p>Keep web, mobile, desktop and AI projects organized in one place.</p><button onClick={() => setActive("My projects")}>Explore projects <ArrowUpRight size={14}/></button><div className="card-art"><div/><div/><div/></div></article>
            <article className="feature-card"><div className="feature-top"><span className="feature-icon"><FileCode2 size={18}/></span><span className="card-kicker">CODE STUDIO</span></div><h3>Code stays<br/>in your hands.</h3><p>File explorer, editor, diffs and reviewable AI changes.</p><button onClick={() => setActive("Code studio")}>Open code studio <ArrowUpRight size={14}/></button><div className="code-art"><span>const</span> project = <b>forge()</b><br/><i>await</i> build.run()</div></article>
            <article className="feature-card"><div className="feature-top"><span className="feature-icon"><Cpu size={18}/></span><span className="card-kicker">MODEL ROUTER</span></div><h3>Choose the<br/>right intelligence.</h3><p>Bring multiple providers and route tasks by capability, speed and cost.</p><button onClick={() => setNotice("Model routing is planned. No provider is connected yet.")}>Model settings <ArrowUpRight size={14}/></button><div className="model-art"><span>AI</span><span>LLM</span><span>LOCAL</span></div></article>
          </section>

          {showJobs && <section className="jobs-panel"><div className="jobs-heading"><div><span className="eyebrow">KEEP WORK MOVING</span><h2>Background activity</h2></div><span className="queue-count"><i/>{jobs.length} ITEMS IN PREVIEW</span></div><div className="job-list">{jobs.map(job => <div className="job-row" key={job.id}><div className="job-symbol">{job.status === "Completed" ? <Check size={16}/> : job.status === "Running" ? <Activity size={16}/> : <Clock3 size={16}/>}</div><div className="job-info"><b>{job.name}</b><small>{job.detail}</small></div><div className="job-progress"><div><span style={{width: `${job.progress}%`}}/></div><small>{job.status === "Running" ? `${job.progress}%` : job.status}</small></div><span className={job.status === "Running" ? "job-state running" : "job-state"}>{job.status}</span></div>)}</div><p className="jobs-note"><ShieldCheck size={14}/> This preview queue is browser-local. Persistent server workers that continue after closing the app are being built next.</p></section>}

          <div className="bottom-strip"><div><GitBranch size={15}/><span>main</span><b>·</b><span>AppForge-AI</span></div><div><Globe2 size={15}/> Multi-platform by design <span className="strip-dot">•</span><TerminalSquare size={15}/> Code-first control</div></div>
        </div>
      </main>
      {notice && <div className="notice" role="status"><Bot size={16}/><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={14}/></button></div>}
    </div>
  );
}

export default App;
