import { useEffect, useRef, useState } from 'react'
import { useStore } from '../state/store'
import { TOOLS } from '../lib/shortcuts'
import { canShareFile, canvasToBlob, downloadBlob, fileName, formatBytes, formatFallback, needsOpaqueBackground, shareFile } from '../lib/exportImage'
import type { ExportFormat } from '../lib/exportImage'
import { Icon, Segment } from './ui'

function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  useEffect(() => {
    const d = ref.current
    if (!d) return
    const fn = () => onClose()
    d.addEventListener('close', fn)
    return () => d.removeEventListener('close', fn)
  }, [onClose])
  return ref
}

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore()
  const ref = useDialog(open, onClose)
  const [fmt, setFmt] = useState<ExportFormat>('png')
  const [q, setQ] = useState(92)
  const [size, setSize] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [blobInfo, setBlobInfo] = useState<{ blob: Blob; name: string } | null>(null)

  // Tahmini boyut: seçenek değişince gecikmeli gerçek kodlama
  useEffect(() => {
    if (!open || !s.doc) return
    let dead = false
    setSize(null)
    const t = setTimeout(async () => {
      try {
        await s.flushAdjust(true)
        const merged = s.getMerged(needsOpaqueBackground(fmt) ? '#FFFFFF' : undefined)
        const blob = await canvasToBlob(merged, fmt, q)
        if (dead) return
        setSize(blob.size)
        setNote(formatFallback(fmt, blob) ? 'Bu tarayıcı seçilen biçimi desteklemiyor; PNG olarak indirilecek.' : '')
        setBlobInfo({ blob, name: fileName(s.doc!.name, formatFallback(fmt, blob) ? 'png' : fmt) })
      } catch { if (!dead) setNote('Boyut hesaplanamadı') }
    }, 250)
    return () => { dead = true; clearTimeout(t) }
  }, [open, fmt, q, s, s.signature])

  const go = async () => {
    if (!blobInfo) return
    setBusy(true)
    downloadBlob(blobInfo.blob, blobInfo.name)
    setBusy(false)
    s.toast('İndirme başladı')
    onClose()
  }
  const share = async () => { if (blobInfo && (await shareFile(blobInfo.blob, blobInfo.name))) onClose() }

  return (
    <dialog ref={ref} aria-labelledby="dh">
      <h2 id="dh">Fotoğrafı indir</h2>
      <b className="dlabel" id="fmt-l">Biçim</b>
      <div aria-labelledby="fmt-l">
        <Segment<ExportFormat> label="Biçim" value={fmt} onChange={setFmt} options={[{ id: 'png', label: 'PNG' }, { id: 'jpg', label: 'JPG' }, { id: 'webp', label: 'WebP' }]} />
      </div>
      <div className="field qf">
        <label htmlFor="q">Kalite</label>
        <input id="q" type="range" min={40} max={100} value={q} disabled={fmt === 'png'} onChange={(e) => setQ(Number(e.target.value))} />
        <output htmlFor="q">{fmt === 'png' ? '—' : q}</output>
      </div>
      {fmt === 'png' && <p className="hint">PNG kayıpsızdır; kalite ayarı JPG ve WebP içindir.</p>}
      {fmt === 'jpg' && <p className="hint">JPG saydamlığı desteklemez; saydam yerler beyaz olur.</p>}
      <p className="dinfo">Tahmini boyut: <span className="mono">{size === null ? 'hesaplanıyor…' : formatBytes(size)}</span> · {s.doc?.w}×{s.doc?.h} px</p>
      {note && <p className="hint" role="status">{note}</p>}
      <div className="row-end">
        <button className="btn" onClick={onClose}>Vazgeç</button>
        {blobInfo && canShareFile(blobInfo.blob, blobInfo.name) && <button className="btn" onClick={() => void share()}>Paylaş / Fotoğraflara kaydet</button>}
        <button className="btn btn-primary" disabled={!blobInfo || busy} onClick={() => void go()}><Icon name="i-download" />İndir</button>
      </div>
    </dialog>
  )
}

export function HelpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useDialog(open, onClose)
  const rows: [string, string][] = [
    ['Ctrl+Z / Ctrl+Shift+Z', 'Geri al / ileri al'],
    ['Ctrl+0 / Ctrl+1', 'Ekrana sığdır / %100'],
    ['+ / −  veya tekerlek', 'Yakınlaştır / uzaklaştır'],
    ['Boşluk + sürükle', 'Görünümü kaydır'],
    ['[  ]', 'Fırça boyutu'],
    ['X / D', 'Renkleri değiştir / varsayılan'],
    ['Ctrl+A / Ctrl+D', 'Tümünü seç / seçimi kaldır'],
    ['Delete', 'Seçili bölgeyi sil'],
    ['Ctrl+J', 'Katmanı çoğalt (seçim varsa katmana kopyala)'],
    ['Ctrl+Shift+N', 'Yeni katman'],
    ['Ctrl+E', 'İndir'],
    ['Enter / Esc', 'Onayla / vazgeç (kırpma, metin)'],
    ['Alt + tıkla', 'Klonlama kaynağı'],
    ['İki parmak', 'Telefonda yakınlaştır ve kaydır'],
  ]
  return (
    <dialog ref={ref} aria-labelledby="hh" className="wide">
      <h2 id="hh">Klavye kısayolları</h2>
      <h3 className="dsub">Araçlar</h3>
      <ul className="keys">
        {TOOLS.map((t) => <li key={t.id}><kbd>{t.key}</kbd>{t.label}</li>)}
      </ul>
      <h3 className="dsub">Genel</h3>
      <dl className="keylist">
        {rows.map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}
      </dl>
      <div className="row-end"><button className="btn btn-primary" onClick={onClose}>Tamam</button></div>
    </dialog>
  )
}
