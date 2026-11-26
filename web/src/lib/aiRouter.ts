import type { JobKind } from './aiClient'

export interface Route { kind: JobKind; scale?: 2 | 4; quality?: 'hizli' | 'yuksek' }

/** Küçük harf + Türkçe karakterleri ASCII'ye indir (eşleştirme için). */
export function ascii(s: string): string {
  return s.toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o')
    .replace(/ş/g, 's').replace(/ü/g, 'u').replace(/[âàá]/g, 'a').replace(/[îí]/g, 'i').replace(/û/g, 'u')
}

/** Serbest komutu sözleşmedeki uca eşler. Maske varsa arka plan kaldırma yerine maskeli düzenleme yapılır. */
export function routeCommand(text: string, hasMask: boolean): Route {
  const t = ascii(text)
  const bg = /(arka\s*plan|zemin|background)/.test(t) && /(kaldir|sil|cikar|temizle|yok et|seffaf)/.test(t)
  if (bg && !hasMask) return { kind: 'arka-plan-kaldir', quality: /(yuksek|kaliteli|detayli)/.test(t) ? 'yuksek' : 'hizli' }
  const up = /(cozunurl|yukselt|buyut|upscale|netlestir)/.test(t)
  if (up && !hasMask) return { kind: 'yukselt', scale: /(4\s*kat|x4|4x|dort)/.test(t) ? 4 : 2 }
  return { kind: 'duzenle' }
}

export const EXAMPLE_COMMANDS = [
  'Arkadaki direği sil',
  'Gökyüzünü daha sıcak yap',
  'Arka planı kaldır',
  'Çözünürlüğü 2 katına çıkar',
  'Siyah-beyaz yap',
]

export function validatePrompt(text: string): string | null {
  const t = text.trim()
  if (!t) return 'Önce ne istediğini yaz.'
  if (t.length < 3) return 'Komut en az 3 karakter olmalı.'
  if (t.length > 500) return 'Komut en çok 500 karakter olabilir.'
  return null
}
