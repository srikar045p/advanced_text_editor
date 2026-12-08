/**
 * Editor-managed undo / redo history.
 *
 * The browser's own undo only records its editing commands. Changes the editor makes itself
 * (list styles, link edits, markup repairs) are invisible to it, and mixing the two can corrupt
 * the browser's stack (e.g. Undo after a styled list deleted the text in 1.2.1). So the editor
 * keeps its own history of snapshots: content + selection, taken before each change.
 */

/** Position of a node inside the editor: child indexes from the root, plus an offset. */
interface Point { path: number[]; offset: number }
export interface Snapshot { html: string; start: Point | null; end: Point | null }

function pathTo(root: Node, node: Node): number[] | null {
  const path: number[] = [];
  for (let n: Node | null = node; n && n !== root; n = n.parentNode) {
    const parent: Node | null = n.parentNode;
    if (!parent) return null;
    path.unshift(Array.prototype.indexOf.call(parent.childNodes, n));
  }
  return path;
}

function nodeAt(root: Node, path: number[]): Node | null {
  let n: Node | null = root;
  for (const i of path) {
    n = n && n.childNodes[i] ? n.childNodes[i] : null;
    if (!n) return null;
  }
  return n;
}

function maxOffset(node: Node): number {
  return node.nodeType === Node.TEXT_NODE ? (node as Text).length : node.childNodes.length;
}

/** Content and selection of `root` right now (selection only if it is inside root). */
export function takeSnapshot(root: HTMLElement, range: Range | null): Snapshot {
  let start: Point | null = null;
  let end: Point | null = null;
  if (range && root.contains(range.startContainer) && root.contains(range.endContainer)) {
    const sp = pathTo(root, range.startContainer);
    const ep = pathTo(root, range.endContainer);
    if (sp && ep) {
      start = { path: sp, offset: range.startOffset };
      end = { path: ep, offset: range.endOffset };
    }
  }
  return { html: root.innerHTML, start, end };
}

/** Puts a snapshot back: content, then the selection (caret at the end if it can't be found). */
export function applySnapshot(root: HTMLElement, snap: Snapshot): void {
  root.innerHTML = snap.html;
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  const s = snap.start && nodeAt(root, snap.start.path);
  const e = snap.end && nodeAt(root, snap.end.path);
  try {
    if (s && e && snap.start && snap.end) {
      range.setStart(s, Math.min(snap.start.offset, maxOffset(s)));
      range.setEnd(e, Math.min(snap.end.offset, maxOffset(e)));
    } else {
      range.selectNodeContents(root);
      range.collapse(false);
    }
    sel.removeAllRanges();
    sel.addRange(range);
  } catch { /* selection restore is best-effort */ }
}

export type StepKind = 'typing' | 'deleting' | 'action';

/**
 * Undo / redo stacks. A "step" is opened by record(); typing and deleting keep one step open
 * until a pause, a word boundary, another kind of change or a caret move closes it.
 */
export class UndoHistory {
  private past: Snapshot[] = [];
  private future: Snapshot[] = [];
  private openKind: StepKind | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * limit: most steps. maxChars: most characters kept across all undo steps (default 20
   * million ≈ 40 MB): each step stores the whole content, so with embedded images 100 steps
   * could take hundreds of MB; past this budget the oldest steps are dropped (one is always kept).
   */
  constructor(private readonly limit = 100, private readonly pauseMs = 500, private readonly maxChars = 20_000_000) {}

  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }

  /**
   * Call BEFORE a change with the state before it. For typing/deleting, consecutive calls of
   * the same kind join the open step instead of creating new ones.
   */
  record(before: Snapshot, kind: StepKind = 'action'): void {
    if (kind !== 'action' && this.openKind === kind) {
      this.touch();
      return;
    }
    this.close();
    const top = this.past[this.past.length - 1];
    if (!top || top.html !== before.html || kind !== 'action') this.past.push(before);
    else this.past[this.past.length - 1] = before; // same content: keep the newest selection
    if (this.past.length > this.limit) this.past.shift();
    let total = this.past.reduce((n, snap) => n + snap.html.length, 0);
    while (total > this.maxChars && this.past.length > 1) total -= this.past.shift()!.html.length;
    this.future = [];
    if (kind !== 'action') {
      this.openKind = kind;
      this.touch();
    }
  }

  /** The step just recorded changed nothing (e.g. bold on a caret): forget it. */
  dropIfUnchanged(currentHtml: string): void {
    const top = this.past[this.past.length - 1];
    if (top && top.html === currentHtml && this.openKind === null) this.past.pop();
  }

  /** Ends the open typing/deleting step (pause, word boundary, caret moved, other change). */
  close(): void {
    this.openKind = null;
    if (this.closeTimer) { clearTimeout(this.closeTimer); this.closeTimer = null; }
  }

  undo(current: Snapshot): Snapshot | null {
    this.close();
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(current);
    return prev;
  }

  redo(current: Snapshot): Snapshot | null {
    this.close();
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(current);
    return next;
  }

  clear(): void {
    this.close();
    this.past = [];
    this.future = [];
  }

  private touch(): void {
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(() => this.close(), this.pauseMs);
  }
}
