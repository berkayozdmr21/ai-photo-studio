/// <reference lib="webworker" />
import { runOp } from './pixel'
import type { PixelOp } from './pixel'

self.onmessage = (e: MessageEvent<{ id: number; op: PixelOp; buffer: ArrayBuffer; w: number; h: number }>) => {
  const { id, op, buffer, w, h } = e.data
  runOp(op, new Uint8ClampedArray(buffer), w, h)
  ;(self as unknown as Worker).postMessage({ id, buffer }, [buffer])
}
