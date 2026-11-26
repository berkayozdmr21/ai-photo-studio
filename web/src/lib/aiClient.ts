/** SOZLESME.md ile birebir yapay zekâ istemcisi. */

export interface AiHata { kod: string; mesaj: string; ayrinti?: unknown }

export class AiError extends Error {
  kod: string
  /** Sunucuya hiç ulaşılamadı (kapalı / ağ / CORS) */
  offline: boolean
  constructor(kod: string, mesaj: string, offline = false) {
    super(mesaj)
    this.kod = kod
    this.offline = offline
  }
}

export type JobKind = 'duzenle' | 'nesne-sil' | 'arka-plan-kaldir' | 'segmentle' | 'yukselt'
export type JobState = 'bekliyor' | 'calisiyor' | 'bitti' | 'hata'

export interface JobStatus {
  is_id: string
  tur: string
  durum: JobState
  ilerleme: number
  asama: string
  sonuc: JobResult | null
  hata: AiHata | null
}
export interface JobResult {
  gorsel_url: string
  genislik: number
  yukseklik: number
  kucultuldu: boolean
  model: string
  yedek: boolean
  sure_ms: number
  maske_url: string | null
}
export interface Health { durum: string; surum: string; cihaz: string; gpu: string | null; vram_gb: number | null; cpu_cekirdek: number; kuyruk: number; calisan_is: number }
export interface ModelInfo { kimlik: string; gorev: string; ad: string; lisans: string; durum: string; boyut_mb: number; yedek: string; not: string }

export const DEFAULT_AI_URL = 'http://127.0.0.1:8787'
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024
export const POLL_INTERVAL_MS = 1000
export const POLL_TIMEOUT_MS = 5 * 60 * 1000

export const OFFLINE_MESSAGE = 'Yapay zekâ servisi kapalı. Elle araçlar çalışmaya devam ediyor; servisi başlatıp tekrar dene.'

export function normalizeBase(url: string): string {
  return (url || DEFAULT_AI_URL).trim().replace(/\/+$/, '')
}

export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>
export const realSleep: Sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(new AiError('IPTAL', 'İptal edildi')) }, { once: true })
  })

export async function parseError(res: Response): Promise<AiError> {
  let kod = 'ISLEM_HATASI'
  let mesaj = `Sunucu hatası (${res.status})`
  try {
    const j = await res.json()
    const h = j?.hata ?? j?.detail?.hata
    if (h && typeof h === 'object') { kod = h.kod ?? kod; mesaj = h.mesaj ?? mesaj }
    else if (typeof j?.detail === 'string') { mesaj = j.detail }
    else if (Array.isArray(j?.detail)) { kod = 'GECERSIZ_ISTEK'; mesaj = 'İstek geçersiz: ' + j.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join('; ') }
  } catch { /* gövde JSON değil */ }
  return new AiError(kod, mesaj)
}

export interface AiClient {
  base: string
  health(signal?: AbortSignal): Promise<Health>
  models(): Promise<ModelInfo[]>
  start(kind: JobKind, form: FormData): Promise<{ is_id: string; durum_url: string }>
  status(id: string): Promise<JobStatus>
  fetchBlob(url: string): Promise<Blob>
  run(kind: JobKind, form: FormData, opts?: RunOptions): Promise<{ sonuc: JobResult; id: string }>
}

export interface RunOptions {
  signal?: AbortSignal
  onStatus?: (s: JobStatus) => void
  sleep?: Sleep
  intervalMs?: number
  timeoutMs?: number
}

export function createAiClient(baseUrl: string, fetchImpl: typeof fetch = (...a) => fetch(...a)): AiClient {
  const base = normalizeBase(baseUrl)
  const abs = (u: string) => (u.startsWith('http') ? u : base + u)

  async function call(url: string, init?: RequestInit): Promise<Response> {
    let res: Response
    try {
      res = await fetchImpl(abs(url), init)
    } catch (e) {
      if (init?.signal?.aborted) throw new AiError('IPTAL', 'İptal edildi')
      throw new AiError('SUNUCU_KAPALI', OFFLINE_MESSAGE, true)
    }
    if (!res.ok) throw await parseError(res)
    return res
  }

  const client: AiClient = {
    base,
    async health(signal) {
      return (await call('/api/saglik', { signal })).json()
    },
    async models() {
      const j = await (await call('/api/ai/modeller')).json()
      return j.modeller ?? []
    },
    async start(kind, form) {
      return (await call(`/api/ai/${kind}`, { method: 'POST', body: form })).json()
    },
    async status(id) {
      return (await call(`/api/is/${id}`)).json()
    },
    async fetchBlob(url) {
      return (await call(url)).blob()
    },
    async run(kind, form, opts = {}) {
      const sleep = opts.sleep ?? realSleep
      const interval = opts.intervalMs ?? POLL_INTERVAL_MS
      const timeout = opts.timeoutMs ?? POLL_TIMEOUT_MS
      const started = await client.start(kind, form)
      let waited = 0
      for (;;) {
        if (opts.signal?.aborted) throw new AiError('IPTAL', 'İptal edildi')
        const s = await client.status(started.is_id)
        opts.onStatus?.(s)
        if (s.durum === 'bitti' && s.sonuc) return { sonuc: s.sonuc, id: started.is_id }
        if (s.durum === 'hata') {
          const h = s.hata
          throw new AiError(h?.kod ?? 'ISLEM_HATASI', h?.mesaj ?? 'İşlem başarısız oldu.')
        }
        if (waited >= timeout) throw new AiError('ZAMAN_ASIMI', 'İşlem çok uzun sürdü, vazgeçildi. İlk kullanımda model indirmesi uzun sürebilir; tekrar dene.')
        await sleep(interval, opts.signal)
        waited += interval
      }
    },
  }
  return client
}

/** İlerleme (0..1) → arayüzdeki 4 aşamadan hangisi (0..3) */
export function stageIndex(progress: number, state: JobState): number {
  if (state === 'bitti') return 3
  if (progress < 0.15) return 0
  if (progress < 0.4) return 1
  if (progress < 0.9) return 2
  return 3
}

export const STAGE_NAMES = ['Anlama', 'Maske', 'Düzenleme', 'Bitiş'] as const

export function friendlyError(e: unknown): { baslik: string; mesaj: string; offline: boolean } {
  if (e instanceof AiError) {
    return { baslik: e.offline ? 'Yapay zekâ servisi kapalı' : 'Bu işlemi uygulayamadım', mesaj: e.message, offline: e.offline }
  }
  return { baslik: 'Bu işlemi uygulayamadım', mesaj: e instanceof Error ? e.message : 'Bilinmeyen hata', offline: false }
}
