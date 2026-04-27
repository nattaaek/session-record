export type SessionSummary = {
  id: string;
  startedAt: string;
  url: string | null;
  userId: string | null;
  viewportWidth: number | null;
  viewportHeight: number | null;
};

export class ApiClient {
  private readonly baseUrl: string;
  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private url(path: string) {
    return `${this.baseUrl.replace(/\/$/, "")}${path}`;
  }

  async createProject(name: string): Promise<string> {
    const res = await fetch(this.url("/api/projects"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error(`createProject failed: ${res.status} ${await res.text()}`);
    const data = (await res.json()) as { projectId: string };
    return data.projectId;
  }

  async createApiKey(projectId: string, name: string): Promise<string> {
    const res = await fetch(this.url(`/api/projects/${projectId}/keys`), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error(`createApiKey failed: ${res.status} ${await res.text()}`);
    const data = (await res.json()) as { apiKey: string };
    return data.apiKey;
  }

  async listSessions(projectId: string): Promise<SessionSummary[]> {
    const res = await fetch(this.url(`/api/projects/${projectId}/sessions`));
    if (!res.ok) throw new Error(`listSessions failed: ${res.status} ${await res.text()}`);
    return (await res.json()) as SessionSummary[];
  }

  async getSessionEvents(sessionId: string): Promise<string> {
    const res = await fetch(this.url(`/api/sessions/${sessionId}/events`));
    if (!res.ok) throw new Error(`getSessionEvents failed: ${res.status} ${await res.text()}`);
    return await res.text();
  }
}

