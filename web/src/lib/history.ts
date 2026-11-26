/** Genel geri al/ileri al yığını. Durumlar "sonraki durum" olarak saklanır; 0. giriş başlangıçtır. */
export interface HistoryEntry<S> { label: string; state: S }

export class History<S> {
  private entries: HistoryEntry<S>[] = []
  private index = -1
  constructor(private limit = 30, private onDrop?: (s: S) => void) {}

  reset(state: S, label = 'Açıldı'): void {
    if (this.onDrop) this.entries.forEach((e) => this.onDrop!(e.state))
    this.entries = [{ label, state }]
    this.index = 0
  }

  push(state: S, label: string): void {
    // ileri kalan girişleri at
    const dropped = this.entries.splice(this.index + 1)
    if (this.onDrop) dropped.forEach((e) => this.onDrop!(e.state))
    this.entries.push({ label, state })
    this.index = this.entries.length - 1
    while (this.entries.length > this.limit) {
      const [first] = this.entries.splice(0, 1)
      this.index--
      if (this.onDrop) this.onDrop(first.state)
    }
  }

  get canUndo() { return this.index > 0 }
  get canRedo() { return this.index >= 0 && this.index < this.entries.length - 1 }
  get length() { return this.entries.length }
  get position() { return this.index }
  get current(): HistoryEntry<S> | undefined { return this.entries[this.index] }
  get first(): HistoryEntry<S> | undefined { return this.entries[0] }
  get labels(): string[] { return this.entries.map((e) => e.label) }
  /** Geri alınacak adımın etiketi */
  get undoLabel(): string | undefined { return this.canUndo ? this.entries[this.index].label : undefined }
  get redoLabel(): string | undefined { return this.canRedo ? this.entries[this.index + 1].label : undefined }

  undo(): HistoryEntry<S> | undefined {
    if (!this.canUndo) return undefined
    this.index--
    return this.entries[this.index]
  }
  redo(): HistoryEntry<S> | undefined {
    if (!this.canRedo) return undefined
    this.index++
    return this.entries[this.index]
  }
  jump(i: number): HistoryEntry<S> | undefined {
    if (i < 0 || i >= this.entries.length) return undefined
    this.index = i
    return this.entries[i]
  }
}
