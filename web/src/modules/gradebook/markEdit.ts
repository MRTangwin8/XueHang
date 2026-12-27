import type { Cell } from './api'

export type MarkChange = { score: number | null } | { excused: boolean }

export class MarkEdit {
  value: number | null = null
  updatedAt: string | null = null
  pending?: MarkChange
  latest?: Cell

  refresh(cell: Cell) {
    if (this.pending) this.latest = cell
    else this.accept(cell)
  }

  accept(cell: Cell) {
    this.value = cell.score ?? null
    this.updatedAt = cell.updatedAt ?? null
    this.pending = this.latest = undefined
  }

  conflict(change: MarkChange) {
    this.pending = change
    this.latest = undefined
  }

  retry() {
    if (!this.pending || !this.latest) return
    const fields = 'score' in this.pending ? { score: this.value ?? null, excused: false } : this.pending
    return { ...fields, updatedAt: this.latest.updatedAt ?? null }
  }
}
