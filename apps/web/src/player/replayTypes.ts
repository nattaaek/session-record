export type SerializedNode =
  | { nodeType: "document"; id: number; childIds: number[] }
  | { nodeType: "element"; id: number; tag: string; attrs: Record<string, string>; childIds: number[] }
  | { nodeType: "text"; id: number; text: string }
  | { nodeType: "comment"; id: number; text: string };

export type FullSnapshotEvent = {
  type: "full";
  t: number;
  url: string;
  viewport: { w: number; h: number };
  scroll: { x: number; y: number };
  nodes: SerializedNode[];
  rootId: number;
};

export type MutationsEvent = {
  type: "mut";
  t: number;
  adds: { parentId: number; nextSiblingId: number | null; nodes: SerializedNode[] }[];
  removes: { id: number }[];
  attrs: { id: number; name: string; value: string | null }[];
  texts: { id: number; text: string }[];
};

export type InputEvent = { type: "input"; t: number; id: number; value: string | null; checked?: boolean | null };
export type ClickEvent = { type: "click"; t: number; id: number; x: number; y: number };
export type MouseMoveEvent = { type: "mm"; t: number; x: number; y: number };
export type ScrollEvent = { type: "scroll"; t: number; id: number; x: number; y: number };
export type ViewportEvent = { type: "viewport"; t: number; w: number; h: number };
export type LocationEvent = { type: "location"; t: number; url: string };

export type EggEvent =
  | FullSnapshotEvent
  | MutationsEvent
  | InputEvent
  | ClickEvent
  | MouseMoveEvent
  | ScrollEvent
  | ViewportEvent
  | LocationEvent;

export type EventPayload = { v: number; events: EggEvent[] };

