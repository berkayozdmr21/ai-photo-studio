import { useRef, useState } from 'react'
import { ACCEPT } from '../lib/image'
import { store } from '../state/store'
import { Icon } from './ui'
import { EXAMPLE_COMMANDS } from '../lib/aiRouter'

export function Welcome({ onToggleTheme, dark }: { onToggleTheme: () => void; dark: boolean }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const camRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const pick = (f?: File | null) => { if (f) void store.openFile(f) }

  return (
    <div className="hero">
      <a className="sr skip" href="#main">İçeriğe geç</a>
      <header className="nav">
        <div className="logo"><i />Atölye</div>
        <span className="spacer" />
        <button className="icon-btn" onClick={onToggleTheme} aria-label={dark ? 'Açık temaya geç' : 'Koyu temaya geç'}>
          <Icon name={dark ? 'i-sun' : 'i-moon'} />
        </button>
        <button className="btn" onClick={() => store.openBlank()}>Boş tuvalle başla</button>
      </header>

      <main id="main">
        <div className="hero-grid">
          <section>
            <h1>Fotoğrafını <em>elinle</em> düzenle. Ya da <em>yaz</em>, o yapsın.</h1>
            <p className="lead">Fırça, silgi, kırpma, katmanlar… hepsi burada. Takıldığın yerde ne istediğini bir cümleyle yaz: “arkadaki direği sil”. Sonucu önce görür, beğenmezsen geri alırsın.</p>
            <ol className="steps">
              <li><b>Yükle</b>Bilgisayardan veya telefondan</li>
              <li><b>Düzenle</b>Araçlarla ya da yazarak</li>
              <li><b>Önizle</b>Önce/sonra, tek tıkla geri al</li>
              <li><b>İndir</b>PNG, JPG veya WebP</li>
            </ol>
          </section>

          <section aria-labelledby="up">
            <div
              className={`drop${over ? ' over' : ''}`}
              onDragEnter={(e) => { e.preventDefault(); setOver(true) }}
              onDragOver={(e) => { e.preventDefault(); setOver(true) }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]) }}
            >
              <Icon name="i-upload" size={40} />
              <h2 id="up">Fotoğrafını buraya bırak</h2>
              <p id="upd">veya seçmek için dokun · JPG, PNG, WebP · en çok 25 MB</p>
              <div className="drop-actions">
                <button className="btn btn-primary btn-lg" onClick={() => fileRef.current?.click()} aria-describedby="upd">
                  <Icon name="i-image" />Fotoğraf seç
                </button>
                <button className="btn btn-lg" onClick={() => camRef.current?.click()}>
                  <Icon name="i-camera" />Kamera
                </button>
                <button className="btn btn-lg" onClick={() => store.openSample()}>Örnek fotoğrafla dene</button>
              </div>
              <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
              <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
            </div>
            <p className="privacy">Fotoğrafın yalnızca düzenleme için kullanılır. Basit işlemler cihazında kalır; yapay zekâ işlemleri için görsel, kendi bilgisayarında çalışan yapay zekâ servisine gönderilir ve işlem bitince silinir.</p>
            <div className="examples" aria-label="Örnek komutlar">
              {EXAMPLE_COMMANDS.slice(1, 4).map((c) => <span className="chip static" key={c}>“{c}”</span>)}
            </div>
          </section>
        </div>

        <section className="sample-row" aria-label="Neler yapabilirsin">
          <article className="card"><h3>Elle tam kontrol</h3><p>Solda on bir araç, sağda katman ve ayarlar. Hepsinin yanında kısayol harfi yazar.</p></article>
          <article className="card"><h3>Yazarak düzenle</h3><p>Komut kutusu hep altta. Ne yapılacağını yazarsın; ilerlemeyi adım adım izlersin. Fırçayla işaretleyip “bunu sil” de diyebilirsin.</p></article>
          <article className="card"><h3>Hiçbir şey kaybolmaz</h3><p>Her adım geçmişe kaydolur. İstediğin adıma dönersin; yapay zekâ sonuçları önce önizlenir, yeni katman olarak eklenir.</p></article>
        </section>
      </main>
    </div>
  )
}
