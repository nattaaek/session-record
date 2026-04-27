import { useEffect, useMemo, useRef, useState } from "react";
import type { EggEvent, EventPayload, FullSnapshotEvent } from "./replayTypes";
import { Replayer } from "./Replayer";

function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

export function ReplayPlayer(props: { sessionId: string; eventsJson: string }) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const replayerRef = useRef<Replayer | null>(null);
  const frameHostRef = useRef<HTMLDivElement | null>(null);

  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [err, setErr] = useState<string>("");
  const [playing, setPlaying] = useState(false);
  const [cursorMs, setCursorMs] = useState(0);
  const [recordedViewport, setRecordedViewport] = useState<{ w: number; h: number } | null>(null);
  const [scale, setScale] = useState(1);

  const payload = useMemo<EventPayload | null>(() => {
    if (!props.eventsJson) return null;
    try {
      return Replayer.parsePayload(props.eventsJson);
    } catch (e) {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.eventsJson, props.sessionId]);

  const timeline = useMemo(() => {
    const events = payload?.events ?? [];
    const first = events[0]?.t ?? 0;
    const last = events.length ? events[events.length - 1].t : first;
    return {
      events,
      t0: first,
      durationMs: Math.max(0, last - first),
    };
  }, [payload]);

  // init/reset when session changes or events load
  useEffect(() => {
    setErr("");
    setPlaying(false);
    // Default to end of timeline so the user immediately sees "what happened"
    // (e.g. typed input), without having to press Play.
    setCursorMs(timeline.durationMs);

    if (!props.eventsJson) {
      setStatus("loading");
      return;
    }

    if (!payload) {
      setStatus("error");
      setErr("Failed to parse events payload.");
      return;
    }

    setStatus("loading");
    // Wait for iframe to mount (it is always rendered)
    if (!iframeRef.current) return;
    replayerRef.current = new Replayer(iframeRef.current);

    const full = timeline.events.find((e) => e.type === "full") as FullSnapshotEvent | undefined;
    if (!full) {
      setStatus("error");
      setErr("No full snapshot found in events.");
      return;
    }

    try {
      setRecordedViewport({ w: full.viewport.w, h: full.viewport.h });
      replayerRef.current.loadFullSnapshot(full);
      setStatus("ready");
    } catch (e) {
      setStatus("error");
      setErr(String(e));
    }
  }, [props.sessionId, props.eventsJson, payload, timeline.events]);

  // compute scale-to-fit while preserving recorded viewport
  useEffect(() => {
    const host = frameHostRef.current;
    const vp = recordedViewport;
    if (!host || !vp) return;

    const ro = new ResizeObserver(() => {
      const rect = host.getBoundingClientRect();
      const sx = rect.width / vp.w;
      const sy = rect.height / vp.h;
      setScale(Math.max(0.1, Math.min(1, Math.min(sx, sy))));
    });
    ro.observe(host);
    return () => ro.disconnect();
  }, [recordedViewport]);

  // playback loop
  useEffect(() => {
    if (status !== "ready") return;
    if (!playing) return;
    const start = performance.now();
    const startCursor = cursorMs;

    let raf = 0;
    const tick = () => {
      const elapsed = performance.now() - start;
      const nextCursor = clamp(startCursor + elapsed, 0, timeline.durationMs);
      setCursorMs(nextCursor);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, status, cursorMs, timeline.durationMs]);

  // apply events up to cursor (simple: rebuild from full each seek)
  useEffect(() => {
    if (status !== "ready") return;
    const replayer = replayerRef.current;
    if (!replayer) return;

    const full = timeline.events.find((e) => e.type === "full") as FullSnapshotEvent | undefined;
    if (!full) return;

    replayer.loadFullSnapshot(full);
    const cutoff = timeline.t0 + cursorMs;
    for (const ev of timeline.events) {
      if (ev.type === "full") continue;
      if (ev.t <= cutoff) replayer.apply(ev as EggEvent);
      else break;
    }
  }, [cursorMs, status, timeline.events, timeline.t0]);

  return (
    <div className="playerShell">
      <div className="playerTop">
        <div className="label">Session</div>
        <div className="mono">{props.sessionId}</div>
      </div>

      <div className="playerControls">
        <button onClick={() => setPlaying((p) => !p)} disabled={status !== "ready"}>
          {playing ? "Pause" : "Play"}
        </button>
        <button onClick={() => setCursorMs(0)} disabled={status !== "ready"}>
          Start
        </button>
        <button onClick={() => setCursorMs(timeline.durationMs)} disabled={status !== "ready"}>
          End
        </button>
        <input
          className="range"
          type="range"
          min={0}
          max={Math.max(1, Math.floor(timeline.durationMs))}
          value={Math.floor(cursorMs)}
          onChange={(e) => setCursorMs(Number(e.target.value))}
        />
        <div className="mono">
          {Math.floor(cursorMs)}ms / {Math.floor(timeline.durationMs)}ms
        </div>
        {recordedViewport ? (
          <div className="mono">
            vp: {recordedViewport.w}×{recordedViewport.h} (scale {Math.round(scale * 100)}%)
          </div>
        ) : null}
      </div>

      {status === "loading" ? <div className="muted">Loading events…</div> : null}
      {status === "error" ? (
        <div className="error">
          <div className="label">Player error</div>
          <pre>{err}</pre>
        </div>
      ) : null}

      <div className="playerFrame" ref={frameHostRef}>
        <div
          className="playerStage"
          style={{
            width: recordedViewport ? recordedViewport.w : "100%",
            height: recordedViewport ? recordedViewport.h : "100%",
            transform: `scale(${scale})`,
          }}
        >
          <iframe
            ref={iframeRef}
            title="replay"
            sandbox="allow-same-origin"
            style={{
              width: recordedViewport ? recordedViewport.w : "100%",
              height: recordedViewport ? recordedViewport.h : "100%",
            }}
          />
        </div>
      </div>
    </div>
  );
}

