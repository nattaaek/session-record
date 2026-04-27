import { useEffect, useMemo, useState } from "react";
import "./App.css";
import { ApiClient, type SessionSummary } from "./api";
import { ReplayPlayer } from "./player/ReplayPlayer";

function App() {
  const [apiBaseUrl, setApiBaseUrl] = useState(() => localStorage.getItem("egg_api") ?? "http://localhost:5259");
  const [projectId, setProjectId] = useState(() => localStorage.getItem("egg_project") ?? "");
  const [apiKey, setApiKey] = useState(() => localStorage.getItem("egg_key") ?? "");

  const api = useMemo(() => new ApiClient(apiBaseUrl), [apiBaseUrl]);

  const [projectName, setProjectName] = useState("My Project");
  const [keyName, setKeyName] = useState("Default key");
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>("");
  const [eventsJson, setEventsJson] = useState<string>("");
  const [error, setError] = useState<string>("");

  useEffect(() => {
    localStorage.setItem("egg_api", apiBaseUrl);
  }, [apiBaseUrl]);
  useEffect(() => {
    localStorage.setItem("egg_project", projectId);
  }, [projectId]);
  useEffect(() => {
    localStorage.setItem("egg_key", apiKey);
  }, [apiKey]);

  async function refreshSessions() {
    setError("");
    if (!projectId) return;
    try {
      const list = await api.listSessions(projectId);
      setSessions(list);
    } catch (e) {
      setError(String(e));
    }
  }

  useEffect(() => {
    void refreshSessions();
    const t = window.setInterval(() => void refreshSessions(), 3000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, apiBaseUrl]);

  async function onCreateProject() {
    setError("");
    try {
      const id = await api.createProject(projectName);
      setProjectId(id);
      setSelectedSessionId("");
      setEventsJson("");
    } catch (e) {
      setError(String(e));
    }
  }

  async function onCreateKey() {
    setError("");
    try {
      if (!projectId) throw new Error("Create a project first.");
      const key = await api.createApiKey(projectId, keyName);
      setApiKey(key);
    } catch (e) {
      setError(String(e));
    }
  }

  async function onLoadSession(sessionId: string) {
    setSelectedSessionId(sessionId);
    setEventsJson("");
    setError("");
    try {
      const payload = await api.getSessionEvents(sessionId);
      setEventsJson(payload);
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div className="layout">
      <header className="topbar">
        <div className="brand">Egglytics</div>
        <div className="muted">Session replay (local MVP)</div>
      </header>

      <aside className="sidebar">
        <div className="card">
          <div className="label">API base URL</div>
          <input value={apiBaseUrl} onChange={(e) => setApiBaseUrl(e.target.value)} placeholder="http://localhost:5000" />
          <div className="hint">Run the API and set its URL here.</div>
        </div>

        <div className="card">
          <div className="label">Project</div>
          <input value={projectName} onChange={(e) => setProjectName(e.target.value)} placeholder="Project name" />
          <button onClick={onCreateProject}>Create project</button>
          <div className="hint">
            Current project ID:
            <div className="mono">{projectId || "—"}</div>
          </div>
        </div>

        <div className="card">
          <div className="label">Recorder API key (x-egglytics-key)</div>
          <input value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="Key name" />
          <button onClick={onCreateKey} disabled={!projectId}>
            Create key
          </button>
          <div className="hint">
            Current key:
            <div className="mono">{apiKey || "—"}</div>
          </div>
        </div>

        <div className="card">
          <div className="label">Sessions</div>
          <button onClick={refreshSessions} disabled={!projectId}>
            Refresh
          </button>
          <div className="sessions">
            {sessions.map((s) => (
              <button
                key={s.id}
                className={selectedSessionId === s.id ? "session active" : "session"}
                onClick={() => void onLoadSession(s.id)}
              >
                <div className="sessionUrl">{s.url || "—"}</div>
                <div className="sessionMeta">
                  <span className="mono">{new Date(s.startedAt).toLocaleString()}</span>
                  {s.userId ? <span className="pill">{s.userId}</span> : null}
                </div>
              </button>
            ))}
            {!sessions.length ? <div className="hint">No sessions yet. Run the demo site and interact.</div> : null}
          </div>
        </div>

        {error ? (
          <div className="error">
            <div className="label">Error</div>
            <pre>{error}</pre>
          </div>
        ) : null}
      </aside>

      <main className="main">
        {!selectedSessionId ? (
          <div className="empty">
            <h1>Replay</h1>
            <p className="muted">
              Select a session from the left. The player will rebuild a sandboxed DOM and apply recorded events over time.
            </p>
            <div className="callout">
              <div className="label">Demo workflow</div>
              <ol>
                <li>Start Docker (Postgres + MinIO)</li>
                <li>Start the API</li>
                <li>Start the demo site and paste your API key into it</li>
                <li>Interact with the demo site</li>
                <li>Come back here and select a session</li>
              </ol>
            </div>
          </div>
        ) : (
          <ReplayPlayer key={selectedSessionId} sessionId={selectedSessionId} eventsJson={eventsJson} />
        )}
      </main>
    </div>
  );
}

export default App;
