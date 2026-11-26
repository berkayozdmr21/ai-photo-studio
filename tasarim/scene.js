/* Örnek fotoğraf (SVG, sıcak gün batımı tonları) — prototip içindir. */
window.SCENE = function (opts) {
  opts = opts || {};
  var pole = opts.removePole ? '' :
    '<g id="pole"><rect x="560" y="170" width="10" height="200" fill="#2a2420"/><rect x="520" y="190" width="90" height="7" fill="#2a2420"/><path d="M520 197 Q 380 230 240 215" stroke="#2a2420" stroke-width="2" fill="none"/></g>';
  return '<svg class="pic" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">' +
    '<defs><linearGradient id="sk' + (opts.id || '') + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F2B47A"/><stop offset=".55" stop-color="#F7D9A8"/><stop offset="1" stop-color="#FBE9CC"/></linearGradient></defs>' +
    '<rect width="800" height="600" fill="url(#sk' + (opts.id || '') + ')"/>' +
    '<circle cx="250" cy="300" r="70" fill="#E6552F"/>' +
    '<path d="M0 360 Q 150 280 300 350 T 600 330 T 800 360 V600 H0Z" fill="#B5754A"/>' +
    '<path d="M0 430 Q 200 360 400 430 T 800 410 V600 H0Z" fill="#7C4B2E"/>' +
    '<path d="M0 500 Q 250 450 500 510 T 800 490 V600 H0Z" fill="#3E2A1C"/>' +
    '<g fill="#2a2420"><path d="M120 470l18-70 18 70z"/><path d="M150 480l14-52 14 52z"/><path d="M660 470l16-62 16 62z"/></g>' +
    pole + '</svg>';
};
