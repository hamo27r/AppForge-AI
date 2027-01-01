import { useEffect, useState } from "react";
import InteractionLibrary from "./interaction-library";
import {
  Activity, ArrowUpRight, Bot, Boxes, Braces, Check, ChevronDown, Pause, Play, Ban, RotateCcw,
  CircleHelp, Clock3, Code2, Command, Cpu, FileCode2, Folder,
  GitBranch, Globe2, Layers3, Plus, Search, Settings2, ShieldCheck,
  Save, Sparkles, TerminalSquare, WandSparkles, Workflow, X
} from "lucide-react";

type JobArtifact = { name: string; url: string };
type Job = { id: string; rawId: string; name: string; detail: string; status: "Running" | "Queued" | "Paused" | "Awaiting approval" | "Completed" | "Failed" | "Cancelled" | "Rejected"; plan?: { steps: string[]; risks?: string[] }; progress: number; logs: string[]; attempts: number; projectId?: string; artifacts: JobArtifact[]; canRestore?: boolean };
type ApiJob = { id: string; prompt: string; status: "queued" | "running" | "paused" | "awaiting_approval" | "completed" | "failed" | "cancelled" | "rejected"; plan?: { steps: string[]; risks?: string[] }; resultPath?: string; error?: string; logs?: string[]; attempts?: number; projectId?: string; artifacts?: JobArtifact[]; checkpointPath?: string; rolledBackAt?: string };
type Project = { id: string; name: string; platform: string; createdAt: string; updatedAt: string };
type ProjectMemory = { summary: string; platform: string; stack: string[]; conventions: string[]; decisions: string[]; knownIssues: string[]; updatedAt?: string };
type AgentHealth = Record<string, { configured: boolean; model: string | null; configurationSource?: "profile" | "role-specific" | "shared" | "missing"; profile?: string | null }>;
type ProviderProfile = { name: string; model: string | null; configured: boolean };
type ProviderMetrics = { sampleSize: number; agents: Array<{ role: string; model: string; calls: number; successes: number; errors: number; averageDurationMs: number }>; recent: Array<{ at: string; role: string; model: string; durationMs: number; outcome: "success" | "error" }> };
const API = "http://127.0.0.1:4174";
function toJob(job: ApiJob): Job {
  return { id: job.id.slice(0, 8).toUpperCase(), rawId: job.id, name: "Project build request", detail: job.error || job.resultPath || job.prompt, status: job.status === "queued" ? "Queued" : job.status === "running" ? "Running" : job.status === "paused" ? "Paused" : job.status === "awaiting_approval" ? "Awaiting approval" : job.status === "completed" ? "Completed" : job.status === "cancelled" ? "Cancelled" : job.status === "rejected" ? "Rejected" : "Failed", plan: job.plan, progress: job.status === "completed" ? 100 : job.status === "running" ? 55 : 0, logs: job.logs || [], attempts: job.attempts || 0, projectId: job.projectId, artifacts: job.artifacts || [], canRestore: Boolean(job.checkpointPath && !job.rolledBackAt && (job.status === "completed" || job.status === "failed")) };
}

const nav = [
  { label: "Overview", icon: Layers3 },
  { label: "My projects", icon: Folder },
  { label: "AI builder", icon: Sparkles },
  { label: "Code studio", icon: Code2 },
  { label: "Background jobs", icon: Workflow },
  { label: "Interaction library", icon: WandSparkles },
];

function App() {
  const [active, setActive] = useState("Overview");
  const [prompt, setPrompt] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState("README.md");
  const [fileContent, setFileContent] = useState("");
  const [projectMemory, setProjectMemory] = useState<ProjectMemory>({ summary: "", platform: "", stack: [], conventions: [], decisions: [], knownIssues: [] });
  const [memorySaving, setMemorySaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [providerReady, setProviderReady] = useState(false);
  const [agentHealth, setAgentHealth] = useState<AgentHealth>({});
  const [providerMetrics, setProviderMetrics] = useState<ProviderMetrics>({ sampleSize: 0, agents: [], recent: [] });
  const [providerProfiles, setProviderProfiles] = useState<ProviderProfile[]>([]);
  const [profileSaving, setProfileSaving] = useState<string | null>(null);
  const [showJobs, setShowJobs] = useState(true);
  const [mode, setMode] = useState("Auto");
  const [notice, setNotice] = useState("The workspace shell is ready. Connect a model provider to generate and edit real project code.");

  useEffect(() => {
    let active = true;
    const refresh = () => fetch(`${API}/api/jobs`).then(response => response.json()).then(data => {
      if (active && Array.isArray(data.jobs)) setJobs(data.jobs.map(toJob));
    }).catch(() => {
      if (active) setNotice("Background worker is offline. Start it with npm run dev:server.");
    });
    void refresh();
    const refreshHealth = () => fetch(API + "/api/health").then(response => response.json()).then(data => {
      if (active) { setProviderReady(Boolean(data.aiProviderConfigured)); setAgentHealth(data.agents || {}); setProviderMetrics(data.providerMetrics || { sampleSize: 0, agents: [], recent: [] }); setProviderProfiles(data.providerProfiles || []); }
    }).catch(() => { if (active) setProviderReady(false); });
    void refreshHealth();
    const refreshProjects = () => fetch(`${API}/api/projects`).then(response => response.json()).then(data => {
      if (active && Array.isArray(data.projects)) setProjects(data.projects);
    }).catch(() => undefined);
    void refreshProjects();
    const timer = window.setInterval(() => { void refresh(); void refreshProjects(); void refreshHealth(); }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);


  async function assignProviderProfile(role: string, profile: string) {
    setProfileSaving(role);
    try {
      const response = await fetch(`${API}/api/provider-profiles/assignment`, {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ role, profile: profile || null })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not update provider assignment");
      setProviderProfiles(data.profiles || []);
      setAgentHealth(data.agents || {});
      setProviderReady(Object.values(data.agents || {}).length > 0 && Object.values(data.agents || {}).every(agent => Boolean((agent as { configured?: boolean }).configured)));
      setNotice(`${role} provider assignment saved on this worker.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not update provider assignment");
    } finally { setProfileSaving(null); }
  }

  async function controlJob(job: Job, action: "pause" | "resume" | "cancel" | "retry") {
    try {
      const response = await fetch(`${API}/api/jobs/${job.rawId}/${action}`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Could not ${action} job`);
      setJobs(current => current.map(item => item.rawId === job.rawId ? toJob(data.job) : item));
      setNotice(`Job ${action} request accepted.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Job action failed"); }
  }

  async function approveJob(job: Job) {
    try {
      const response = await fetch(`${API}/api/jobs/${job.rawId}/approve`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not approve plan");
      setJobs(current => current.map(item => item.rawId === job.rawId ? toJob(data.job) : item));
      setNotice("Plan approved. Implementation has been queued in the background.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Approval failed"); }
  }

  async function rejectJob(job: Job) {
    try {
      const response = await fetch(`${API}/api/jobs/${job.rawId}/reject`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not reject plan");
      setJobs(current => current.map(item => item.rawId === job.rawId ? toJob(data.job) : item));
      setNotice("Plan rejected. No project files were changed.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Rejection failed"); }
  }

  async function restoreCheckpoint(job: Job) {
    if (!window.confirm("Restore this project to the state before this AI change? New files from that change will be removed.")) return;
    try {
      const response = await fetch(`${API}/api/jobs/${job.rawId}/rollback`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not restore checkpoint");
      setJobs(current => current.map(item => item.rawId === job.rawId ? toJob(data.job) : item));
      setNotice("Project files restored from the saved checkpoint.");
      const projectToRefresh = selectedProject;
      if (projectToRefresh && projectToRefresh.id === job.projectId) await openProject(projectToRefresh);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Checkpoint restore failed"); }
  }

  async function createProject() {
    const name = window.prompt("Project name");
    if (!name?.trim()) return;
    try {
      const response = await fetch(`${API}/api/projects`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.trim(), platform: "Web / Mobile / Desktop" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create project");
      setProjects(current => [data.project, ...current]);
      setNotice("Project workspace created. Open it in Code Studio to edit its files.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Project creation failed"); }
  }

  async function openProject(project: Project) {
    try {
      const response = await fetch(`${API}/api/projects/${project.id}/files`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load project files");
      setSelectedProject(project);
      setFiles(data.files);
      const memoryResponse = await fetch(`${API}/api/projects/${project.id}/memory`);
      const memoryData = await memoryResponse.json();
      if (!memoryResponse.ok) throw new Error(memoryData.error || "Could not load project memory");
      setProjectMemory(memoryData.memory || { summary: "", platform: project.platform, stack: [], conventions: [], decisions: [], knownIssues: [] });
      const first = data.files[0] || "README.md";
      setSelectedFile(first);
      await loadProjectFile(project, first);
      setActive("Code studio");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not open project"); }
  }

  async function loadProjectFile(project: Project, path: string) {
    const response = await fetch(`${API}/api/projects/${project.id}/file?path=${encodeURIComponent(path)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not read file");
    setSelectedFile(path);
    setFileContent(data.content);
  }


  async function createProjectFile() {
    if (!selectedProject) return;
    const path = window.prompt("New file path (example: src/App.tsx)");
    if (!path?.trim()) return;
    try {
      const response = await fetch(`${API}/api/projects/${selectedProject.id}/file?path=${encodeURIComponent(path.trim())}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create file");
      const next = [...new Set([...files, path.trim()])].sort();
      setFiles(next);
      setSelectedFile(path.trim());
      setFileContent("");
      setNotice(`Created ${path.trim()}`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not create file"); }
  }

  async function queueProjectBuild() {
    if (!selectedProject) return;
    try {
      const response = await fetch(`${API}/api/projects/${selectedProject.id}/build`, { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not queue project build");
      setJobs(current => [toJob(data.job), ...current]);
      setShowJobs(true);
      setNotice("Build queued. The isolated worker will run it in the background and record its logs.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not queue build"); }
  }

  async function saveProjectMemory() {
    if (!selectedProject) return;
    setMemorySaving(true);
    try {
      const response = await fetch(`${API}/api/projects/${selectedProject.id}/memory`, {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify(projectMemory)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save project memory");
      setProjectMemory(data.memory);
      setNotice("Project memory saved. It is stored separately for this project.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not save project memory"); }
    finally { setMemorySaving(false); }
  }

  async function saveProjectFile() {
    if (!selectedProject) return;
    setSaving(true);
    try {
      const response = await fetch(`${API}/api/projects/${selectedProject.id}/file?path=${encodeURIComponent(selectedFile)}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: fileContent }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save file");
      setNotice(`Saved ${selectedFile}`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Save failed"); }
    finally { setSaving(false); }
  }

  async function saveManualBrief() {
    if (!selectedProject) {
      setNotice("Manual mode needs an open project. Create or open a project first, then save your brief here.");
      setActive("My projects");
      return;
    }
    const request = prompt.trim();
    if (!request) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const path = `APPFORGE_TASK_${stamp}.md`;
    const content = `# Manual build brief\n\n${request}\n\nThis brief was saved in Manual mode. No AI generation was started.\n`;
    try {
      const response = await fetch(`${API}/api/projects/${selectedProject.id}/file?path=${encodeURIComponent(path)}`, {
        method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ content })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save manual brief");
      setFiles(current => [...new Set([...current, path])].sort());
      setSelectedFile(path);
      setFileContent(content);
      setPrompt("");
      setActive("Code studio");
      setNotice("Manual brief saved in Code Studio. No AI generation or background build was started.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save manual brief");
    }
  }

  async function queueDraft() {
    if (mode === "Manual") {
      await saveManualBrief();
      return;
    }
    const request = prompt.trim();
    if (!request) return;
    try {
      const response = await fetch(`${API}/api/jobs`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: request, projectId: selectedProject?.id, mode }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not queue request");
      setJobs(current => [toJob(data.job), ...current]);
      setPrompt("");
      setShowJobs(true);
      setNotice(mode === "Guided" ? "Planning queued. AppForge will show the plan and wait for your approval before changing any files." : providerReady ? "Request queued. The AI worker will generate source files in a project workspace." : "Request queued, but generation needs server-side AI configuration. Set APPFORGE_AI_API_KEY and APPFORGE_AI_MODEL on the worker host.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Background worker is unavailable.");
    }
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
          <button className={active === "Settings" ? "nav-item active" : "nav-item"} onClick={() => setActive("Settings")}><Settings2 size={17}/>Settings</button>
          <button className="nav-item"><CircleHelp size={17}/>Help & docs</button>
          <div className="profile"><div className="profile-avatar">H</div><span><b>Workspace owner</b><small>Personal account</small></span><ChevronDown size={15}/></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><b>/</b><strong>{active}</strong></div>
          <div className="top-actions"><span className={providerReady ? "system-status" : "system-status setup-needed"}><i/> {providerReady ? "AI MODEL CONNECTED" : "AI SETUP REQUIRED"}</span><button className="icon-button" aria-label="Search"><Search size={17}/></button><button className="icon-button" aria-label="Settings" onClick={() => setActive("Settings")}><Settings2 size={17}/></button><button className="new-project" onClick={createProject}><Plus size={16}/> New project</button></div>
        </header>

        <div className="content">
          <section className="welcome-row">
            <div><div className="eyebrow"><span/> YOUR SOFTWARE WORKSHOP</div><h1>Make something<br/><em>remarkable.</em></h1><p>From a first idea to a running product. One workspace, every tool, full control.</p></div>
            <div className="hero-stamp"><div className="stamp-orbit orbit-one"/><div className="stamp-orbit orbit-two"/><div className="stamp-core"><Braces size={32}/></div><span>IDEAS → SOFTWARE</span></div>
          </section>

          <section className="builder-panel">
            <div className="panel-heading"><div className="panel-icon"><WandSparkles size={18}/></div><div><h2>Start with an idea</h2><p>Describe what you want to build. Refine the plan before code changes are applied.</p></div><span className="beta-tag">{providerReady ? "MODEL READY" : "MODEL NOT CONFIGURED"}</span></div>
            <div className="prompt-wrap"><textarea value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="I want to build a cross-platform habit tracker with accounts, reminders, and a clean dashboard…" rows={3}/><div className="prompt-footer"><div className="mode-select"><span>BUILD MODE</span><select value={mode} onChange={e => setMode(e.target.value)} aria-label="Build mode"><option>Auto</option><option>Guided</option><option>Manual</option></select><ChevronDown size={13}/></div><button className="build-button" onClick={queueDraft} disabled={!prompt.trim()}><Sparkles size={16}/> {mode === "Manual" ? "Save brief to Code Studio" : mode === "Guided" ? "Create plan for approval" : "Create build request"} <ArrowUpRight size={15}/></button></div></div>
            <div className="prompt-hints"><span>TRY:</span><button onClick={() => setPrompt("Create a responsive portfolio website with a project gallery and contact form.")}>Portfolio website</button><button onClick={() => setPrompt("Create an Android and iOS task manager with offline-first sync.")}>Mobile task manager</button><button onClick={() => setPrompt("Create an AI assistant dashboard with chat, files, and usage analytics.")}>AI dashboard</button></div>
          </section>

          {active === "Interaction library" && <InteractionLibrary onAddToPrompt={text => { setPrompt(current => current.trim() ? `${current.trim()}\\n\\n${text}` : text); setActive("AI builder"); setNotice("Selected interaction patterns were added to your build brief. Review the brief before submitting."); }} />}
          {active === "Settings" && <section className="workspace-panel provider-settings">
            <div className="workspace-panel-head"><div><span className="eyebrow">MODEL ROUTER</span><h2>AI provider settings</h2><p>Provider credentials stay on the worker host. This panel reports readiness and real request performance without exposing secrets.</p></div><span className={providerReady ? "job-state running" : "job-state"}>{providerReady ? "CONNECTED" : "SETUP REQUIRED"}</span></div>
            <div className="agent-grid">{["planner", "implementer", "reviewer", "repair"].map(role => {
              const agent = agentHealth[role];
              const metric = providerMetrics.agents.find(item => item.role.toLowerCase() === role);
              return <article className="agent-card" key={role}><div className="agent-card-top"><b>{role}</b><span className={agent?.configured ? "job-state running" : "job-state"}>{agent?.configured ? "READY" : "NOT CONFIGURED"}</span></div><strong>{agent?.model || "No model configured"}</strong><small>{agent?.configurationSource === "profile" ? `Using provider profile: ${agent.profile || "unnamed"}` : agent?.configurationSource === "role-specific" ? "Using role-specific provider credentials/settings" : agent?.configurationSource === "shared" ? "Using shared provider credentials/settings" : "Provider credentials or model are missing"}</small><label className="profile-assignment">ROUTE THIS AGENT<select aria-label={`Provider profile for ${role}`} value={agent?.profile || ""} disabled={profileSaving === role} onChange={event => void assignProviderProfile(role, event.target.value)}><option value="">Environment default</option>{providerProfiles.filter(profile => profile.configured).map(profile => <option key={profile.name} value={profile.name}>{profile.name} · {profile.model}</option>)}</select>{profileSaving === role && <small>Saving assignment…</small>}</label><small>{metric ? `${metric.calls} calls · ${metric.successes} succeeded · ${metric.errors} errors` : "No measured calls yet"}</small><small>{metric ? `Average response: ${(metric.averageDurationMs / 1000).toFixed(1)}s` : "Performance data will appear after real requests."}</small></article>;
            })}</div>
            <div className="provider-metrics-head"><div><span className="eyebrow">OBSERVED PERFORMANCE</span><h3>Provider activity</h3></div><span className="job-state">{providerMetrics.sampleSize} recorded calls</span></div>
            {providerMetrics.agents.length ? <div className="provider-table-wrap"><table className="provider-table"><thead><tr><th>Agent</th><th>Model</th><th>Calls</th><th>Success</th><th>Errors</th><th>Avg. time</th></tr></thead><tbody>{providerMetrics.agents.map(item => <tr key={item.role + item.model}><td>{item.role}</td><td>{item.model}</td><td>{item.calls}</td><td>{item.successes}</td><td>{item.errors}</td><td>{(item.averageDurationMs / 1000).toFixed(1)}s</td></tr>)}</tbody></table></div> : <div className="empty-state"><Activity size={22}/><b>No provider measurements yet</b><span>Metrics are collected automatically when Planner, Implementer, Reviewer or Repair makes real requests.</span></div>}
            <div className="provider-config-note"><b>Configure providers securely</b><p>Set APPFORGE_AI_BASE_URL, APPFORGE_AI_API_KEY and APPFORGE_AI_MODEL on the worker host, or use the APPFORGE_AI_PLANNER_*, APPFORGE_AI_IMPLEMENTER_*, APPFORGE_AI_REVIEWER_* and APPFORGE_AI_REPAIR_* overrides. Restart the worker after changing environment variables. Never paste API keys into project prompts or source files.</p></div>
          </section>}
          {active === "My projects" && <section className="workspace-panel"><div className="workspace-panel-head"><div><span className="eyebrow">YOUR WORKSPACE</span><h2>My projects</h2><p>Each project gets its own persistent file workspace.</p></div><button className="build-button" onClick={createProject}><Plus size={15}/> Create project</button></div>{projects.length ? <div className="project-grid">{projects.map(project => <button className="project-tile" key={project.id} onClick={() => void openProject(project)}><span className="project-tile-icon"><Folder size={19}/></span><b>{project.name}</b><small>{project.platform}</small><span className="project-open">Open workspace <ArrowUpRight size={13}/></span></button>)}</div> : <div className="empty-state"><Folder size={24}/><b>No projects yet</b><span>Create a project to get a file workspace and start editing.</span></div>}</section>}

          {active === "Code studio" && <section className="workspace-panel"><div className="workspace-panel-head"><div><span className="eyebrow">SOURCE CONTROL</span><h2>Code studio</h2><p>{selectedProject ? selectedProject.name : "Choose a project to browse and edit its files."}</p></div>{selectedProject && <><button className="build-button" onClick={queueProjectBuild}><Play size={15}/> Build project</button><button className="build-button" onClick={saveProjectFile} disabled={saving}><Save size={15}/>{saving ? "Saving…" : "Save file"}</button></>}</div>{selectedProject ? <><div className="editor-layout"><aside className="file-list"><div className="file-list-head"><b>FILES</b><button onClick={createProjectFile} aria-label="Create file"><Plus size={14}/></button></div>{files.map(file => <button key={file} className={file === selectedFile ? "file-item selected" : "file-item"} onClick={() => void loadProjectFile(selectedProject,file)}><FileCode2 size={14}/>{file}</button>)}</aside><div className="editor-main"><div className="editor-toolbar"><span><span className="editor-live-dot"/> {selectedFile}</span><span>TEXT EDITOR</span></div><textarea className="code-editor" aria-label={`Contents of ${selectedFile}`} spellCheck={false} value={fileContent} onChange={event => setFileContent(event.target.value)}/></div></div><section className="memory-panel"><div className="memory-head"><div><span className="eyebrow">PROJECT CONTEXT</span><h3>Project memory</h3><p>Keep decisions and conventions available between build sessions.</p></div><button className="build-button" onClick={saveProjectMemory} disabled={memorySaving}><Save size={14}/>{memorySaving ? "Saving…" : "Save memory"}</button></div><label>Project summary<textarea value={projectMemory.summary} onChange={event => setProjectMemory(current => ({ ...current, summary: event.target.value }))} placeholder="What is this project, who is it for, and what should it do?" rows={3}/></label><div className="memory-fields"><label>Platform<input value={projectMemory.platform} onChange={event => setProjectMemory(current => ({ ...current, platform: event.target.value }))} placeholder="Web, Android, iOS…"/></label><label>Technology stack<textarea value={projectMemory.stack.join("\n")} onChange={event => setProjectMemory(current => ({ ...current, stack: event.target.value.split("\n").map(item => item.trim()).filter(Boolean) }))} placeholder="One item per line" rows={3}/></label><label>Conventions<textarea value={projectMemory.conventions.join("\n")} onChange={event => setProjectMemory(current => ({ ...current, conventions: event.target.value.split("\n").map(item => item.trim()).filter(Boolean) }))} placeholder="One rule per line" rows={3}/></label><label>Key decisions<textarea value={projectMemory.decisions.join("\n")} onChange={event => setProjectMemory(current => ({ ...current, decisions: event.target.value.split("\n").map(item => item.trim()).filter(Boolean) }))} placeholder="One decision per line" rows={3}/></label><label>Known issues<textarea value={projectMemory.knownIssues.join("\n")} onChange={event => setProjectMemory(current => ({ ...current, knownIssues: event.target.value.split("\n").map(item => item.trim()).filter(Boolean) }))} placeholder="One issue per line" rows={3}/></label></div>{projectMemory.updatedAt && <small className="memory-updated">Last saved: {new Date(projectMemory.updatedAt).toLocaleString()}</small>}</section></> : <div className="empty-state"><Code2 size={24}/><b>No project selected</b><span>Open a project from My projects to edit its files.</span><button className="text-action" onClick={() => setActive("My projects")}>Browse projects <ArrowUpRight size={14}/></button></div>}</section>}

                    <div className="section-title"><div><span className="eyebrow">CONTROL CENTER</span><h2>Your build environment</h2></div><button className="text-action" onClick={() => setShowJobs(v => !v)}>{showJobs ? "Hide activity" : "Show activity"} <ArrowUpRight size={14}/></button></div>
          <section className="feature-grid">
            <article className="feature-card feature-primary"><div className="feature-top"><span className="feature-icon"><Boxes size={18}/></span><span className="card-kicker">PROJECTS</span></div><h3>One home for<br/>every product.</h3><p>Keep web, mobile, desktop and AI projects organized in one place.</p><button onClick={() => setActive("My projects")}>Explore projects <ArrowUpRight size={14}/></button><div className="card-art"><div/><div/><div/></div></article>
            <article className="feature-card"><div className="feature-top"><span className="feature-icon"><FileCode2 size={18}/></span><span className="card-kicker">CODE STUDIO</span></div><h3>Code stays<br/>in your hands.</h3><p>File explorer, editor, diffs and reviewable AI changes.</p><button onClick={() => setActive("Code studio")}>Open code studio <ArrowUpRight size={14}/></button><div className="code-art"><span>const</span> project = <b>forge()</b><br/><i>await</i> build.run()</div></article>
            <article className="feature-card"><div className="feature-top"><span className="feature-icon"><Cpu size={18}/></span><span className="card-kicker">MODEL ROUTER</span></div><h3>Choose the<br/>right intelligence.</h3><p>Bring multiple providers and route tasks by capability, speed and cost.</p><button onClick={() => setActive("Settings")}>View model performance <ArrowUpRight size={14}/></button><div className="model-art"><span>AI</span><span>LLM</span><span>LOCAL</span></div></article>
          </section>

          {showJobs && <section className="jobs-panel"><div className="jobs-heading"><div><span className="eyebrow">KEEP WORK MOVING</span><h2>Background activity</h2></div><span className="queue-count"><i/>{jobs.length} SAVED JOBS</span></div><div className="job-list">{jobs.map(job => <div className="job-row" key={job.id}><div className="job-symbol">{job.status === "Completed" ? <Check size={16}/> : job.status === "Running" ? <Activity size={16}/> : <Clock3 size={16}/>}</div><div className="job-info"><b>{job.name}</b><small>{job.detail}</small><small>Attempt {job.attempts} · {job.logs.length} log entries</small></div><div className="job-progress"><div><span style={{width: `${job.progress}%`}}/></div><small>{job.status === "Running" ? `${job.progress}%` : job.status}</small></div><span className={job.status === "Running" ? "job-state running" : job.status === "Failed" || job.status === "Cancelled" || job.status === "Rejected" ? "job-state failed" : "job-state"}>{job.status}</span><div className="job-controls">{(job.status === "Running" || job.status === "Queued") && <button title="Pause" onClick={() => void controlJob(job,"pause")}><Pause size={13}/></button>}{job.status === "Paused" && <button title="Resume" onClick={() => void controlJob(job,"resume")}><Play size={13}/></button>}{job.status === "Awaiting approval" && <><button title="Approve implementation plan" onClick={() => void approveJob(job)}><Check size={13}/> Approve plan</button><button title="Reject implementation plan" onClick={() => void rejectJob(job)}><X size={13}/> Reject</button></>}{(job.status === "Running" || job.status === "Queued" || job.status === "Paused" || job.status === "Awaiting approval") && <button title="Cancel" onClick={() => void controlJob(job,"cancel")}><Ban size={13}/></button>}{(job.status === "Failed" || job.status === "Cancelled") && <button title="Retry" onClick={() => void controlJob(job,"retry")}><RotateCcw size={13}/></button>}{job.canRestore && <button title="Restore previous files" onClick={() => void restoreCheckpoint(job)}><RotateCcw size={13}/></button>}</div><div className="job-extra">{job.plan && <details className="job-logs" open><summary>Implementation plan · {job.status === "Awaiting approval" ? "awaiting your approval" : job.status.toLowerCase()}</summary><ol>{job.plan.steps.map((step,index) => <li key={index}>{step}</li>)}</ol>{Boolean(job.plan.risks?.length) && <><b>Risks to review</b><ul>{job.plan.risks?.map((risk,index) => <li key={index}>{risk}</li>)}</ul></>}</details>}{job.projectId && <button className="text-action" onClick={() => { const project = projects.find(item => item.id === job.projectId); if (project) void openProject(project); }}>Open generated project <ArrowUpRight size={13}/></button>}{job.artifacts.map(artifact => <a key={artifact.url} className="text-action artifact-download" href={`${API}${artifact.url}`} download><ArrowUpRight size={13}/> Download {artifact.name}</a>)}<details className="job-logs"><summary>Execution logs</summary><pre>{job.logs.join("\n") || "No logs yet."}</pre></details></div></div>)}</div><p className="jobs-note"><ShieldCheck size={14}/> Jobs are stored on the worker host and continue after the browser closes while that host remains online. Generated source files are saved into project workspaces; generated code is not executed by the API server.</p></section>}

          <div className="bottom-strip"><div><GitBranch size={15}/><span>main</span><b>·</b><span>AppForge-AI</span></div><div><Globe2 size={15}/> Multi-platform by design <span className="strip-dot">•</span><TerminalSquare size={15}/> Code-first control</div></div>
        </div>
      </main>
      {notice && <div className="notice" role="status"><Bot size={16}/><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={14}/></button></div>}
    </div>
  );
}

export default App;
