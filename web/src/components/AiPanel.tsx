import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { EXAMPLE_COMMANDS } from '../lib/aiRouter'
import { STAGE_NAMES } from '../lib/aiClient'
import { isMobileLike } from '../lib/image'
import { runCommand, runRemoveBackground, runRemoveObject, runUpscale } from '../state/aiJobs'
import { Icon, Slider } from './ui'

export function AiPanel() {
  const s = useStore()
  const [text, setText] = useState('')
  const [more, setMore] = useState(() => !isMobileLike())
  const [settings, setSettings] = useState(false)
  const [url, setUrl] = useState(s.server.url)
  const ai = s.ai
  const running = ai.state === 'running'

  useEffect(() => { void s.checkServer() }, [s, s.server.url])
  useEffect(() => {
    const onFocus = () => { if (s.server.state !== 'online') void s.checkServer() }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [s])

  const submit = (e: React.FormEvent) => { e.preventDefault(); void runCommand(s, text) }
  const badge = s.server.state === 'online' ? `Hazır${s.server.device ? ` · ${s.server.device.toUpperCase()}` : ''}` : s.server.state === 'offline' ? 'Kapalı' : 'Denetleniyor'

  return (
    <section className="ai" aria-labelledby="aih">
      <div className="ai-head">
        <h2 id="aih">Yaz, o yapsın</h2>
        <small className="desk-only">Ne istediğini kendi cümlenle anlat</small>
        <span className="grow" />
        <button className="srv" data-state={s.server.state} onClick={() => setSettings(!settings)} aria-expanded={settings} aria-label={`Yapay zekâ servisi: ${badge}. Ayarlar`}>
          <i aria-hidden="true" />{badge}
        </button>
        <button className="btn btn-ghost btn-sm mobile-only" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Gizle' : 'Maske & hızlı işlem'}</button>
      </div>

      {settings && (
        <form className="srv-form" onSubmit={(e) => { e.preventDefault(); s.setServerUrl(url) }}>
          <label htmlFor="srv-url">Servis adresi</label>
          <input id="srv-url" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoCapitalize="off" spellCheck={false} />
          <button className="btn btn-sm" type="submit">Kaydet ve dene</button>
          <button className="btn btn-sm btn-ghost" type="button" onClick={() => void s.checkServer()}>Yeniden denetle</button>
        </form>
      )}

      <form className="ai-box" onSubmit={submit}>
        <label className="sr" htmlFor="prompt">Yapay zekâya komut</label>
        <textarea
          id="prompt" rows={1} value={text} maxLength={500}
          placeholder={s.maskHas ? 'İşaretli yerde ne olsun? Örn: yerine çimen koy' : 'Örn: Arkadaki direği sil ve gökyüzünü daha sıcak yap'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void runCommand(s, text) } e.stopPropagation() }}
        />
        <button className="btn btn-primary" type="submit" disabled={running}><Icon name="i-send" /><span className="desk-only">Uygula</span><span className="sr mobile-only">Uygula</span></button>
      </form>

      <div className="ai-chips" role="group" aria-label="Örnek komutlar">
        {EXAMPLE_COMMANDS.map((c) => <button key={c} type="button" className="chip" onClick={() => { setText(c) }}>{c}</button>)}
      </div>

      {more && (
        <div className="ai-tools" role="group" aria-label="Maske ve hızlı işlemler">
          <button className="btn btn-sm" aria-pressed={s.maskMode} onClick={() => { s.maskMode = !s.maskMode; s.pickMode = false; if (s.maskMode) s.ensureMask(); s.notify() }}>
            <Icon name="i-mask" />Maske çiz
          </button>
          <button className="btn btn-sm" aria-pressed={s.pickMode} onClick={() => { s.pickMode = !s.pickMode; if (s.pickMode) s.maskMode = false; s.notify() }}>
            <Icon name="i-target" />Dokunarak seç
          </button>
          {s.maskMode && (<>
            <button className="btn btn-sm" aria-pressed={s.maskErase} onClick={() => { s.maskErase = !s.maskErase; s.notify() }}>{s.maskErase ? 'Maske silgisi' : 'Maske fırçası'}</button>
            <Slider className="inline" label="Boyut" min={4} max={250} value={s.opts.maskSize} onInput={(v) => { s.opts = { ...s.opts, maskSize: v }; s.notify() }} />
          </>)}
          <button className="btn btn-sm" disabled={!s.maskHas} onClick={() => s.clearMask()}>Maskeyi temizle</button>
          <span className="sep" />
          <button className="btn btn-sm" disabled={running || !s.maskHas} onClick={() => void runRemoveObject(s)}><Icon name="i-trash" />Maskeli yeri sil</button>
          <button className="btn btn-sm" disabled={running} onClick={() => void runRemoveBackground(s)}>Arka planı kaldır</button>
          <button className="btn btn-sm" disabled={running} onClick={() => void runUpscale(s, 2)}>Yükselt 2×</button>
          {s.pickMode && <p className="hint" role="status">Fotoğrafta seçmek istediğin nesneye dokun.</p>}
          {s.maskMode && <p className="hint" role="status">Silmek ya da değiştirmek istediğin yeri boya, sonra komut yaz ya da “Maskeli yeri sil”e bas.</p>}
        </div>
      )}

      {running && (
        <div className="progress on" role="status" aria-live="polite">
          <b>{ai.asama || 'Hazırlanıyor'}…</b>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ai.progress * 100)} aria-label="İlerleme"><i style={{ width: `${Math.max(4, Math.round(ai.progress * 100))}%` }} /></div>
          <div className="stages">
            {STAGE_NAMES.map((n, i) => <span key={n} className={i < ai.stage ? 'done' : i === ai.stage ? 'now' : ''}>{i < ai.stage ? '✓ ' : ''}{n}</span>)}
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => s.cancelAiJob()}>İptal et</button>
        </div>
      )}

      {ai.state === 'preview' && ai.result && (
        <div className="result on" role="status">
          <Icon name="i-check" />
          <p>
            <b>Hazır.</b> Önce/sonra çubuğunu sürükleyerek bak; beğenmezsen vazgeç.
            {ai.info?.yedek && <span className="badge" title="Asıl model kurulu değil; basit yedek yöntem kullanıldı">hızlı mod</span>}
            {ai.info && <small className="muted"> {ai.info.model} · {(ai.info.sure_ms / 1000).toFixed(1)} sn{ai.info.kucultuldu ? ' · işlemede küçültüldü' : ''}</small>}
          </p>
          <button className="btn btn-primary" onClick={() => s.applyAiResult()}>Beğendim, katman ekle</button>
          <button className="btn" onClick={() => s.discardAiResult()}>Vazgeç</button>
        </div>
      )}

      {ai.state === 'error' && ai.error && (
        <div className="banner on" role="alert">
          <Icon name="i-alert" />
          <div>
            <b>{ai.error.baslik}</b>
            {ai.error.mesaj} Fotoğrafın değişmedi.
            {ai.error.offline && <> Servisi başlatmak için README’deki “Nasıl çalıştırılır” adımlarına bak. Elle araçlar çalışmaya devam ediyor.</>}
            <div className="banner-actions">
              {s.lastAiRun && <button className="btn btn-sm" onClick={() => s.lastAiRun?.()}><Icon name="i-retry" />Tekrar dene</button>}
              <button className="btn btn-sm btn-ghost" onClick={() => s.resetAi()}>Kapat</button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
