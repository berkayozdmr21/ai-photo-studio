/* Prototip etkileşimleri — yalnızca tasarım gösterimi; gerçek işleme yok. */
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var TOOLS = [
    ['select', 'Seç', 'V', 'i-select', 'Boyut'], ['brush', 'Fırça', 'B', 'i-brush', 'Boyut'],
    ['eraser', 'Silgi', 'E', 'i-eraser', 'Boyut'], ['crop', 'Kırp', 'C', 'i-crop', 'En-boy'],
    ['text', 'Metin', 'T', 'i-text', 'Punto'], ['shape', 'Şekil', 'U', 'i-shape', 'Kalınlık'],
    ['dropper', 'Damlalık', 'I', 'i-dropper', 'Örnek'], ['clone', 'Klonlama', 'S', 'i-clone', 'Boyut'],
    ['blur', 'Bulanıklık', 'R', 'i-blur', 'Güç'], ['hand', 'Kaydır', 'H', 'i-hand', 'Boyut']
  ];
  var CHIPS = ['Arkadaki direği sil', 'Gökyüzünü daha sıcak yap', 'Arka planı kaldır', 'Çözünürlüğü 2 katına çıkar', 'Siyah-beyaz yap'];
  var FX = [['Orijinal', ''], ['Kâğıt', 'sepia(.35) contrast(1.05)'], ['Mürekkep', 'grayscale(1) contrast(1.25)'], ['Sıcak', 'saturate(1.2) sepia(.2)'], ['Soluk', 'saturate(.6) brightness(1.1)'], ['Keskin', 'contrast(1.25) saturate(1.1)']];
  var state = { tool: 'select', b: 100, c: 100, s: 100, w: 0, bl: 0, fx: '', poleGone: false };
  var hist = [JSON.stringify(state)], at = 0, timer;

  var qs = new URLSearchParams(location.search);
  $('#before').innerHTML = SCENE({ id: 'a' });
  $('#after').innerHTML = SCENE({ id: 'b', removePole: true });

  function toast(m) { var t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(function () { t.classList.remove('on'); }, 2200); }

  /* Araç çubuğu */
  var tl = $('#tools');
  TOOLS.forEach(function (t) {
    var b = document.createElement('button');
    b.className = 'tool'; b.dataset.id = t[0]; b.setAttribute('aria-pressed', t[0] === 'select');
    b.setAttribute('aria-label', t[1] + ' (' + t[2] + ')');
    b.innerHTML = '<svg class="ic"><use href="#' + t[3] + '"/></svg><kbd>' + t[2] + '</kbd><span class="tip">' + t[1] + ' · ' + t[2] + '</span>';
    b.onclick = function () { setTool(t[0]); };
    tl.appendChild(b);
  });
  function setTool(id) {
    state.tool = id;
    tl.querySelectorAll('.tool').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.id === id); });
    var t = TOOLS.filter(function (x) { return x[0] === id; })[0];
    var h = '<strong>' + t[1] + '</strong>';
    if (id === 'crop') h += '<span class="chip">Serbest</span><span class="chip">1:1</span><span class="chip">4:3</span><span class="chip">16:9</span>';
    else if (id === 'text') h += '<label>Punto <input type="range" min="12" max="120" value="48" aria-label="Punto"><span class="val">48</span></label>';
    else if (id === 'dropper') h += '<span class="swatches"><span class="sw" style="background:#E6552F"></span><span class="sw" style="background:#F2B47A"></span><span class="sw" style="background:#3E2A1C"></span></span>';
    else h += '<label>' + t[4] + ' <input type="range" min="1" max="100" value="24" aria-label="' + t[4] + '"><span class="val">24</span></label>';
    if (id === 'brush' || id === 'shape') h += '<span class="swatches" role="group" aria-label="Renk"><button class="sw" aria-pressed="true" aria-label="Mürekkep" style="background:#1B1A17"></button><button class="sw" aria-label="Kızıl" style="background:#D2401C"></button><button class="sw" aria-label="Hardal" style="background:#D9A21B"></button><button class="sw" aria-label="Yeşil" style="background:#2F6B3F"></button></span>';
    $('#opt').innerHTML = h;
    $('#opt').querySelectorAll('input[type=range]').forEach(function (r) { r.oninput = function () { r.nextElementSibling.textContent = r.value; }; });
    $('#opt').querySelectorAll('.sw[aria-label]').forEach(function (s) { s.onclick = function () { $('#opt').querySelectorAll('.sw').forEach(function (x) { x.setAttribute('aria-pressed', 'false'); }); s.setAttribute('aria-pressed', 'true'); }; });
  }
  setTool('select');
  document.addEventListener('keydown', function (e) {
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? go(1) : go(-1); return; }
    var t = TOOLS.filter(function (x) { return x[2].toLowerCase() === e.key.toLowerCase(); })[0];
    if (t && !e.ctrlKey && !e.metaKey) setTool(t[0]);
  });

  /* Görüntü durumu + geçmiş */
  function render() {
    var f = 'brightness(' + state.b + '%) contrast(' + state.c + '%) saturate(' + state.s + '%) sepia(' + state.w + '%) blur(' + state.bl + 'px) ' + state.fx;
    [$('#before'), $('#after')].forEach(function (el) { el.style.filter = f; });
    $('#before').innerHTML = SCENE({ id: 'a', removePole: state.poleGone });
    document.querySelectorAll('#p-adj input').forEach(function (r) { r.nextElementSibling.textContent = r.value; });
    $('#undo').disabled = at === 0; $('#redo').disabled = at === hist.length - 1;
    $('#hist').textContent = 'Geçmiş: ' + (at + 1) + ' / ' + hist.length + ' adım';
    layers();
  }
  function commit(label) { hist = hist.slice(0, at + 1); hist.push(JSON.stringify(state)); at++; if (label) toast(label); render(); }
  function go(d) { var n = at + d; if (n < 0 || n >= hist.length) return; at = n; state = JSON.parse(hist[at]); sync(); render(); toast(d < 0 ? 'Geri alındı' : 'İleri alındı'); }
  function sync() { var m = { 'a-b': 'b', 'a-c': 'c', 'a-s': 's', 'a-w': 'w', 'a-bl': 'bl' }; for (var k in m) $('#' + k).value = state[m[k]]; fxMark(); }
  $('#undo').onclick = function () { go(-1); }; $('#redo').onclick = function () { go(1); };

  /* Ayarlar */
  var map = { 'a-b': 'b', 'a-c': 'c', 'a-s': 's', 'a-w': 'w', 'a-bl': 'bl' };
  Object.keys(map).forEach(function (id) {
    var el = $('#' + id);
    el.oninput = function () { state[map[id]] = +el.value; var f = 'brightness(' + state.b + '%) contrast(' + state.c + '%) saturate(' + state.s + '%) sepia(' + state.w + '%) blur(' + state.bl + 'px) ' + state.fx; $('#before').style.filter = f; el.nextElementSibling.textContent = el.value; };
    el.onchange = function () { commit(); };
  });
  $('#reset').onclick = function () { state.b = state.c = state.s = 100; state.w = state.bl = 0; sync(); commit('Ayarlar sıfırlandı'); };

  /* Filtreler */
  var fl = $('#fxList');
  FX.forEach(function (f, i) {
    var b = document.createElement('button'); b.className = 'filt'; b.dataset.f = f[1]; b.setAttribute('aria-pressed', i === 0);
    b.innerHTML = '<div style="filter:' + f[1] + '">' + SCENE({ id: 'f' + i }) .replace('class="pic"', 'style="position:static;display:block;aspect-ratio:4/3;width:100%;border-radius:3px"') + '</div>' + f[0];
    b.onclick = function () { state.fx = f[1]; fxMark(); commit(f[0] + ' uygulandı'); };
    fl.appendChild(b);
  });
  function fxMark() { fl.querySelectorAll('.filt').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.f === state.fx); }); }

  /* Katmanlar */
  function layers() {
    $('#layerList').innerHTML =
      row('Fotoğraf', 'Arka plan · kilitli', 'i-lock', true, SCENE({ id: 'l' }).replace('class="pic"', 'style="width:100%;height:100%"')) +
      (state.poleGone ? row('Yapay zekâ düzenlemesi', 'Direk silindi', 'i-eye', false, '') : '');
  }
  function row(n, s, ic, cur, th) { return '<div class="layer" ' + (cur ? 'aria-current="true"' : '') + '><div class="thumb" style="overflow:hidden;background:var(--accent-soft)">' + th + '</div><span class="n">' + n + '<small>' + s + '</small></span><button class="icon-btn" aria-label="Görünürlük"><svg class="ic"><use href="#' + ic + '"/></svg></button></div>'; }
  $('#addLayer').onclick = function () { toast('Yeni katman eklendi (prototip)'); };

  /* Sekmeler */
  document.querySelectorAll('#tabs button').forEach(function (b) {
    b.onclick = function () {
      document.querySelectorAll('#tabs button').forEach(function (x) { x.setAttribute('aria-selected', x === b); });
      document.querySelectorAll('.pane').forEach(function (p) { p.classList.toggle('on', p.id === 'p-' + b.dataset.p); });
    };
  });
  $('#drawer').onclick = function () { var o = $('#side').classList.toggle('open'); this.setAttribute('aria-expanded', o); };

  /* Yapay zekâ */
  var ch = $('#chips');
  CHIPS.forEach(function (c) { var b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = c; b.onclick = function () { $('#prompt').value = c; $('#prompt').focus(); }; ch.appendChild(b); });
  var failNext = false, running = 0;
  $('#failDemo').onclick = function () { failNext = true; $('#prompt').value = $('#prompt').value || CHIPS[0]; $('#form').requestSubmit(); };
  $('#form').onsubmit = function (e) {
    e.preventDefault();
    var p = $('#prompt').value.trim();
    if (!p) { $('#prompt').focus(); toast('Önce ne istediğini yaz'); return; }
    ['#err', '#res'].forEach(function (s) { $(s).classList.remove('on'); });
    $('#prog').classList.add('on'); $('#scan').classList.add('on');
    var stages = ['Komutu anlıyorum', 'Nesneyi işaretliyorum', 'Düzenliyorum', 'Son rötuş'], i = 0, kids = $('#stg').children;
    clearInterval(timer);
    function step() {
      for (var k = 0; k < kids.length; k++) kids[k].className = k < i ? 'done' : k === i ? 'now' : '';
      $('#pmsg').textContent = stages[i] + '…'; $('#pbar').style.width = (i + 1) * 25 - 10 + '%';
    }
    step();
    timer = setInterval(function () {
      i++;
      if (failNext && i === 2) { clearInterval(timer); failNext = false; $('#prog').classList.remove('on'); $('#scan').classList.remove('on'); $('#err').classList.add('on'); return; }
      if (i >= stages.length) {
        clearInterval(timer); $('#pbar').style.width = '100%';
        setTimeout(function () {
          $('#prog').classList.remove('on'); $('#scan').classList.remove('on'); $('#res').classList.add('on');
          if (/dire|sil/i.test(p)) state.poleGone = true; else state.s = Math.min(200, state.s + 20);
          sync(); commit(); setCompare(true);
        }, 350);
      } else step();
    }, 900);
  };
  $('#cancel').onclick = function () { clearInterval(timer); $('#prog').classList.remove('on'); $('#scan').classList.remove('on'); toast('İptal edildi, fotoğraf değişmedi'); };
  $('#retry').onclick = function () { $('#err').classList.remove('on'); $('#form').requestSubmit(); };
  $('#keep').onclick = function () { $('#res').classList.remove('on'); setCompare(false); toast('Değişiklik kaydedildi'); };
  $('#revert').onclick = function () { $('#res').classList.remove('on'); setCompare(false); go(-1); };

  /* Önce / sonra */
  function setCompare(on) {
    $('#cmp').setAttribute('aria-pressed', on);
    ['#after', '#div', '#tb', '#ta'].forEach(function (s) { $(s).hidden = !on; });
    if (on) { $('#before').innerHTML = SCENE({ id: 'a' }); $('#after').innerHTML = SCENE({ id: 'b', removePole: true }); $('#after').style.filter = $('#before').style.filter; }
    else render();
  }
  $('#cmp').onclick = function () { setCompare(this.getAttribute('aria-pressed') !== 'true'); };
  (function drag() {
    var d = $('#div'), s = $('#sheet'), on = false;
    function mv(x) { var r = s.getBoundingClientRect(), p = Math.max(0, Math.min(100, (x - r.left) / r.width * 100)); d.style.left = p + '%'; $('#after').style.clipPath = 'inset(0 0 0 ' + p + '%)'; }
    d.addEventListener('pointerdown', function (e) { on = true; d.setPointerCapture(e.pointerId); });
    d.addEventListener('pointermove', function (e) { if (on) mv(e.clientX); });
    d.addEventListener('pointerup', function () { on = false; });
  })();

  /* Yakınlaştırma */
  var z = 100;
  function zoom(d) { z = Math.max(25, Math.min(400, z + d)); $('#sheet').style.transform = 'scale(' + z / 100 + ')'; $('#zv').textContent = z + '%'; }
  $('#zi').onclick = function () { zoom(25); }; $('#zo').onclick = function () { zoom(-25); };

  /* İndir */
  var dlg = $('#dlg');
  $('#dl').onclick = function () { dlg.showModal(); };
  $('#dcancel').onclick = function () { dlg.close(); };
  $('#dgo').onclick = function () { dlg.close(); toast('İndirme başladı (prototip)'); };
  $('#q').oninput = function () { this.nextElementSibling.textContent = this.value; };
  document.querySelectorAll('#fmt button').forEach(function (b) { b.onclick = function () { document.querySelectorAll('#fmt button').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); }; });

  /* Tema */
  $('#theme').onclick = function () { var d = document.documentElement, n = d.dataset.theme === 'dark' ? 'light' : 'dark'; d.dataset.theme = n; this.firstElementChild.firstElementChild.setAttribute('href', n === 'dark' ? '#i-sun' : '#i-moon'); };
  render();
})();
