import { runOp } from './pixel'
import type { PixelOp } from './pixel'

/** Piksel işlemlerini Web Worker'da (varsa) çalıştırır; yoksa ana iş parçacığında. Girdi ImageData'ya dokunmaz. */
let worker: Worker | null = null
let seq = 0
const waiting = new Map<number, (b: ArrayBuffer) => void>()

function getWorker(): Worker | null {
  if (worker) return worker
  if (typeof Worker === 'undefined') return null
  try {
    worker = new Worker(new URL('./pixel.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; buffer: ArrayBuffer }>) => {
      const cb = waiting.get(e.data.id)
      if (cb) { waiting.delete(e.data.id); cb(e.data.buffer) }
    }
    worker.onerror = () => {
      // Worker çalışmazsa bekleyenleri ana iş parçacığına bırak
      worker = null
    }
  } catch {
    worker = null
  }
  return worker
}

export function runPixelOp(op: PixelOp, src: ImageData): Promise<ImageData> {
  const { width: w, height: h } = src
  const copy = new Uint8ClampedArray(src.data) // kaynağı bozma
  const wk = getWorker()
  if (!wk) {
    runOp(op, copy, w, h)
    return Promise.resolve(new ImageData(copy, w, h))
  }
  return new Promise((resolve, reject) => {
    const id = ++seq
    const timer = setTimeout(() => {
      waiting.delete(id)
      // zaman aşımı: yedek olarak ana iş parçacığı
      try { const c = new Uint8ClampedArray(src.data); runOp(op, c, w, h); resolve(new ImageData(c, w, h)) } catch (e) { reject(e) }
    }, 20000)
    waiting.set(id, (buf) => { clearTimeout(timer); resolve(new ImageData(new Uint8ClampedArray(buf), w, h)) })
    wk.postMessage({ id, op, buffer: copy.buffer, w, h }, [copy.buffer])
  })
}

/** "Son istek kazanır" zamanlayıcı: çalışırken gelen istekler tek bir bekleyene indirgenir. */
export class LatestOnly<T> {
  private busy = false
  private pending: T | null = null
  private hasPending = false
  constructor(private run: (arg: T) => Promise<void>) {}
  push(arg: T): void {
    if (this.busy) { this.pending = arg; this.hasPending = true; return }
    this.busy = true
    void this.run(arg).finally(() => {
      this.busy = false
      if (this.hasPending) {
        const next = this.pending as T
        this.pending = null; this.hasPending = false
        this.push(next)
      }
    })
  }
  get isBusy() { return this.busy }
}
