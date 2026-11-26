/* assets/icons.svg ile aynı sprite; file:// altında <use href="#..."> çalışsın diye sayfaya gömülür. */
document.body.insertAdjacentHTML('afterbegin', `<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">
<defs><style>.i{fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:square;stroke-linejoin:miter}</style></defs>
<symbol id="i-select" viewBox="0 0 24 24"><path class="i" d="M5 3l14 9-6 1.5L10.5 20z"/></symbol>
<symbol id="i-brush" viewBox="0 0 24 24"><path class="i" d="M20 4l-9 9M9 13c-3 0-4 2-4 4s-1 3-2 3c3 1 8 1 8-3 0-2-1-4-2-4zM11 13l3 3 6-12z" /></symbol>
<symbol id="i-eraser" viewBox="0 0 24 24"><path class="i" d="M4 15l9-10 7 6-7 9H8zM8 20h12M9 9l7 6"/></symbol>
<symbol id="i-crop" viewBox="0 0 24 24"><path class="i" d="M7 2v15h15M2 7h15v15"/></symbol>
<symbol id="i-text" viewBox="0 0 24 24"><path class="i" d="M5 6V4h14v2M12 4v16M9 20h6"/></symbol>
<symbol id="i-shape" viewBox="0 0 24 24"><path class="i" d="M3 13h9v8H3zM15 3l6 10h-12z"/><circle class="i" cx="17" cy="17" r="4"/></symbol>
<symbol id="i-dropper" viewBox="0 0 24 24"><path class="i" d="M20 4l-3-1-4 4-1-1-2 2 6 6 2-2-1-1 4-4zM11 11L4 18v3h3l7-7"/></symbol>
<symbol id="i-clone" viewBox="0 0 24 24"><path class="i" d="M3 3h12v12H3zM9 9h12v12H9z"/></symbol>
<symbol id="i-blur" viewBox="0 0 24 24"><path class="i" d="M12 3c4 5 7 8 7 12a7 7 0 01-14 0c0-4 3-7 7-12zM9 15a3 3 0 003 3"/></symbol>
<symbol id="i-hand" viewBox="0 0 24 24"><path class="i" d="M8 12V5M12 11V3M16 11V5M20 12v4c0 3-2 6-6 6h-1c-3 0-4-1-6-4l-3-4 2-1 3 2V9"/></symbol>
<symbol id="i-undo" viewBox="0 0 24 24"><path class="i" d="M9 5L4 10l5 5M4 10h10a6 6 0 010 12h-3"/></symbol>
<symbol id="i-redo" viewBox="0 0 24 24"><path class="i" d="M15 5l5 5-5 5M20 10H10a6 6 0 000 12h3"/></symbol>
<symbol id="i-zoom-in" viewBox="0 0 24 24"><circle class="i" cx="10" cy="10" r="6.5"/><path class="i" d="M15 15l6 6M10 7v6M7 10h6"/></symbol>
<symbol id="i-zoom-out" viewBox="0 0 24 24"><circle class="i" cx="10" cy="10" r="6.5"/><path class="i" d="M15 15l6 6M7 10h6"/></symbol>
<symbol id="i-download" viewBox="0 0 24 24"><path class="i" d="M12 3v13M6 11l6 6 6-6M4 21h16"/></symbol>
<symbol id="i-upload" viewBox="0 0 24 24"><path class="i" d="M12 17V4M6 10l6-6 6 6M4 21h16"/></symbol>
<symbol id="i-prompt" viewBox="0 0 24 24"><path class="i" d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3M12 20h8"/></symbol>
<symbol id="i-layers" viewBox="0 0 24 24"><path class="i" d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5"/></symbol>
<symbol id="i-sliders" viewBox="0 0 24 24"><path class="i" d="M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M6 14v6"/></symbol>
<symbol id="i-filter" viewBox="0 0 24 24"><circle class="i" cx="9" cy="9" r="6"/><circle class="i" cx="15" cy="9" r="6"/><circle class="i" cx="12" cy="15" r="6"/></symbol>
<symbol id="i-eye" viewBox="0 0 24 24"><path class="i" d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle class="i" cx="12" cy="12" r="3"/></symbol>
<symbol id="i-lock" viewBox="0 0 24 24"><path class="i" d="M5 11h14v10H5zM8 11V7a4 4 0 018 0v4"/></symbol>
<symbol id="i-trash" viewBox="0 0 24 24"><path class="i" d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/></symbol>
<symbol id="i-plus" viewBox="0 0 24 24"><path class="i" d="M12 4v16M4 12h16"/></symbol>
<symbol id="i-close" viewBox="0 0 24 24"><path class="i" d="M5 5l14 14M19 5L5 19"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path class="i" d="M4 12l6 6L20 6"/></symbol>
<symbol id="i-alert" viewBox="0 0 24 24"><path class="i" d="M12 3l10 18H2zM12 10v5M12 18v.5"/></symbol>
<symbol id="i-sun" viewBox="0 0 24 24"><circle class="i" cx="12" cy="12" r="4"/><path class="i" d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></symbol>
<symbol id="i-moon" viewBox="0 0 24 24"><path class="i" d="M20 14A8 8 0 0110 4a8 8 0 1010 10z"/></symbol>
<symbol id="i-compare" viewBox="0 0 24 24"><path class="i" d="M3 4h18v16H3zM12 4v16M7 9l-2 3 2 3M17 9l2 3-2 3"/></symbol>
<symbol id="i-send" viewBox="0 0 24 24"><path class="i" d="M4 12h15M13 6l6 6-6 6"/></symbol>
<symbol id="i-image" viewBox="0 0 24 24"><path class="i" d="M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M15 9h.5"/></symbol>
<symbol id="i-menu" viewBox="0 0 24 24"><path class="i" d="M4 6h16M4 12h16M4 18h16"/></symbol>
<symbol id="i-retry" viewBox="0 0 24 24"><path class="i" d="M20 5v6h-6M20 11a8 8 0 10-2 7"/></symbol>
</svg>`);
