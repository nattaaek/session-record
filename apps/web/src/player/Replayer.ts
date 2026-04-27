import type { EggEvent, EventPayload, FullSnapshotEvent, SerializedNode } from "./replayTypes";

type NodeMap = Map<number, Node>;

export class Replayer {
  private readonly nodesById: NodeMap = new Map();
  private iframeDoc: Document | null = null;
  private cursorEl: HTMLDivElement | null = null;
  private clickEl: HTMLDivElement | null = null;

  private readonly iframe: HTMLIFrameElement;
  constructor(iframe: HTMLIFrameElement) {
    this.iframe = iframe;
  }

  loadFullSnapshot(ev: FullSnapshotEvent) {
    const doc = this.iframe.contentDocument;
    if (!doc) throw new Error("iframe document not ready");
    this.iframeDoc = doc;

    doc.open();
    doc.write("<!doctype html><html><head><meta charset='utf-8' /></head><body></body></html>");
    doc.close();

    this.nodesById.clear();

    const nodesById = new Map<number, SerializedNode>();
    for (const n of ev.nodes) nodesById.set(n.id, n);

    let rootSer = nodesById.get(ev.rootId);
    if (!rootSer) throw new Error("Missing root node");

    // Our recorder may set rootId to the Document node. In an iframe document,
    // we must replace the existing <html> instead of appending a second root element.
    if (rootSer.nodeType === "document") {
      const firstChildId = rootSer.childIds[0];
      const child = firstChildId ? nodesById.get(firstChildId) : undefined;
      if (child) rootSer = child;
    }

    // Build under doc (documentElement exists).
    const built = this.buildNodeTree(rootSer, nodesById, doc);
    if (built && built.nodeType === Node.ELEMENT_NODE) {
      // Replace documentElement with built html if we recorded one.
      const html = built as HTMLElement;
      if (html.tagName.toLowerCase() === "html") {
        doc.replaceChild(html, doc.documentElement);
      } else {
        doc.body.appendChild(built);
      }
    }

    doc.defaultView?.scrollTo(ev.scroll.x, ev.scroll.y);

    this.installCursor(doc);
  }

  apply(ev: EggEvent) {
    if (ev.type === "mut") {
      this.applyMutations(ev);
      return;
    }
    if (ev.type === "input") {
      const node = this.nodesById.get(ev.id);
      if (node && node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        const tag = el.tagName.toLowerCase();

        if (tag === "input") {
          const input = el as HTMLInputElement;
          if (typeof ev.checked === "boolean") input.checked = ev.checked;
          if (typeof ev.value === "string") {
            input.value = ev.value;
            input.setAttribute("value", ev.value);
          }
        } else if (tag === "textarea") {
          const ta = el as HTMLTextAreaElement;
          if (typeof ev.value === "string") ta.value = ev.value;
        } else if (tag === "select") {
          const sel = el as HTMLSelectElement;
          if (typeof ev.value === "string") sel.value = ev.value;
        } else if (el.getAttribute("contenteditable") === "true") {
          if (typeof ev.value === "string") el.textContent = ev.value;
        }
      }
      return;
    }
    if (ev.type === "scroll") {
      if (!this.iframeDoc) return;
      if (ev.id === 0) {
        this.iframeDoc.defaultView?.scrollTo(ev.x, ev.y);
        return;
      }
      const node = this.nodesById.get(ev.id);
      if (node && node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        el.scrollLeft = ev.x;
        el.scrollTop = ev.y;
      }
      return;
    }
    if (ev.type === "viewport") {
      // We don't resize iframe automatically; keep for future.
      return;
    }
    if (ev.type === "mm") {
      this.moveCursor(ev.x, ev.y, false);
      return;
    }
    if (ev.type === "click") {
      this.moveCursor(ev.x, ev.y, true);
      this.pulseClick(ev.x, ev.y);

      const node = this.nodesById.get(ev.id);
      if (node && node.nodeType === Node.ELEMENT_NODE) this.flashElement(node as HTMLElement);
      return;
    }
    if (ev.type === "location") {
      // informational only in MVP
      return;
    }
  }

  static parsePayload(json: string): EventPayload {
    return JSON.parse(json) as EventPayload;
  }

  private installCursor(doc: Document) {
    const el = doc.createElement("div");
    el.style.position = "fixed";
    el.style.left = "0px";
    el.style.top = "0px";
    el.style.width = "10px";
    el.style.height = "10px";
    el.style.borderRadius = "999px";
    el.style.background = "rgba(255,0,0,0.85)";
    el.style.transform = "translate(-9999px,-9999px)";
    el.style.zIndex = "2147483647";
    el.style.pointerEvents = "none";
    doc.body.appendChild(el);
    this.cursorEl = el;

    const click = doc.createElement("div");
    click.style.position = "fixed";
    click.style.left = "0px";
    click.style.top = "0px";
    click.style.width = "18px";
    click.style.height = "18px";
    click.style.borderRadius = "999px";
    click.style.border = "2px solid rgba(255,0,0,0.9)";
    click.style.background = "rgba(255,0,0,0.10)";
    click.style.transform = "translate(-9999px,-9999px)";
    click.style.zIndex = "2147483647";
    click.style.pointerEvents = "none";
    doc.body.appendChild(click);
    this.clickEl = click;
  }

  private moveCursor(x: number, y: number, pulse: boolean) {
    if (!this.cursorEl) return;
    this.cursorEl.style.transform = `translate(${x}px, ${y}px)`;
    if (pulse) {
      this.cursorEl.animate(
        [{ transform: `translate(${x}px, ${y}px) scale(1)` }, { transform: `translate(${x}px, ${y}px) scale(1.8)` }, { transform: `translate(${x}px, ${y}px) scale(1)` }],
        { duration: 200 }
      );
    }
  }

  private pulseClick(x: number, y: number) {
    if (!this.clickEl) return;
    this.clickEl.style.transform = `translate(${x - 9}px, ${y - 9}px)`;
    this.clickEl.animate(
      [
        { transform: `translate(${x - 9}px, ${y - 9}px) scale(0.6)`, opacity: 1 },
        { transform: `translate(${x - 9}px, ${y - 9}px) scale(1.6)`, opacity: 0 },
      ],
      { duration: 350, easing: "ease-out" }
    );
  }

  private flashElement(el: HTMLElement) {
    const prev = el.style.outline;
    const prevOffset = el.style.outlineOffset;
    el.style.outline = "2px solid rgba(255,0,0,0.9)";
    el.style.outlineOffset = "2px";
    setTimeout(() => {
      el.style.outline = prev;
      el.style.outlineOffset = prevOffset;
    }, 250);
  }

  private buildNodeTree(ser: SerializedNode, nodesById: Map<number, SerializedNode>, doc: Document): Node | null {
    if (ser.nodeType === "document") {
      // document wrapper; build its children
      for (const cid of ser.childIds) {
        const child = nodesById.get(cid);
        if (!child) continue;
        const built = this.buildNodeTree(child, nodesById, doc);
        if (built) doc.appendChild(built);
      }
      return null;
    }

    if (ser.nodeType === "element") {
      const el = doc.createElement(ser.tag);
      for (const [k, v] of Object.entries(ser.attrs ?? {})) {
        try {
          el.setAttribute(k, v);
        } catch {
          // ignore invalid attributes
        }
      }
      this.nodesById.set(ser.id, el);
      for (const cid of ser.childIds) {
        const childSer = nodesById.get(cid);
        if (!childSer) continue;
        const child = this.buildNodeTree(childSer, nodesById, doc);
        if (child) el.appendChild(child);
      }
      return el;
    }

    if (ser.nodeType === "text") {
      const tn = doc.createTextNode(ser.text ?? "");
      this.nodesById.set(ser.id, tn);
      return tn;
    }

    if (ser.nodeType === "comment") {
      const cn = doc.createComment(ser.text ?? "");
      this.nodesById.set(ser.id, cn);
      return cn;
    }

    return null;
  }

  private applyMutations(ev: Extract<EggEvent, { type: "mut" }>) {
    if (!this.iframeDoc) return;
    const doc = this.iframeDoc;

    // removes
    for (const r of ev.removes) {
      const node = this.nodesById.get(r.id);
      if (node?.parentNode) node.parentNode.removeChild(node);
      this.nodesById.delete(r.id);
    }

    // attrs
    for (const a of ev.attrs) {
      const node = this.nodesById.get(a.id);
      if (node instanceof Element) {
        if (a.value === null) node.removeAttribute(a.name);
        else {
          try {
            node.setAttribute(a.name, a.value);
          } catch {
            // ignore
          }
        }
      }
    }

    // texts
    for (const t of ev.texts) {
      const node = this.nodesById.get(t.id);
      if (node && node.nodeType === Node.TEXT_NODE) node.textContent = t.text;
    }

    // adds
    for (const add of ev.adds) {
      const parent = this.nodesById.get(add.parentId);
      if (!parent) continue;

      const nodesById = new Map<number, SerializedNode>();
      for (const n of add.nodes) nodesById.set(n.id, n);

      // Determine "roots" in this add batch: nodes that are not referenced as a child of any other node in the batch.
      const referenced = new Set<number>();
      for (const n of add.nodes) {
        if (n.nodeType === "document") continue;
        // @ts-expect-error union narrowing
        for (const cid of (n.childIds ?? []) as number[]) referenced.add(cid);
      }
      const roots = add.nodes.filter((n) => !referenced.has(n.id) && n.nodeType !== "document");

      const builtRoots: Node[] = [];
      for (const r of roots) {
        const built = this.buildNodeTree(r, nodesById, doc);
        if (built) builtRoots.push(built);
      }

      const nextSibling = add.nextSiblingId ? this.nodesById.get(add.nextSiblingId) ?? null : null;
      for (const n of builtRoots) {
        parent.insertBefore(n, nextSibling);
      }
    }
  }
}

