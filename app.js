'use strict';

/* =========================================================
   GridSplit Pro
   ========================================================= */

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const intVal = (el, fallback, min = 0) => {
    const n = parseInt(el.value, 10);
    return Number.isFinite(n) ? Math.max(min, n) : fallback;
};

const el = {
    dropZone: $('dropZone'), fileInput: $('fileInput'), fileInfo: $('fileInfo'),
    modeBtns: document.querySelectorAll('.mode-btn'),
    gridParams: $('gridParams'), pixelParams: $('pixelParams'), autoParams: $('autoParams'),
    cols: $('inputCols'), rows: $('inputRows'), cw: $('cellWidth'), ch: $('cellHeight'),
    ox: $('offsetX'), oy: $('offsetY'), sx: $('spacingX'), sy: $('spacingY'),
    autoTol: $('autoTol'), autoMin: $('autoMin'), autoGap: $('autoGap'), autoPad: $('autoPad'),
    cellStats: $('cellStats'),
    bgEnabled: $('bgEnabled'), bgColor: $('bgColor'), bgTol: $('bgTol'), bgTolVal: $('bgTolVal'),
    btnPickBg: $('btnPickBg'), btnAutoBg: $('btnAutoBg'),
    prefix: $('prefixInput'), naming: $('namingSelect'), format: $('formatSelect'), scale: $('scaleSelect'),
    optTrim: $('optTrim'), optSkipEmpty: $('optSkipEmpty'), optOnlySelected: $('optOnlySelected'),
    optAtlas: $('optAtlas'), exportPad: $('exportPad'),
    btnExport: $('btnExportAll'), btnExportSheet: $('btnExportSheet'),
    progress: $('progressContainer'), progressFill: $('progressFill'), progressText: $('progressText'),
    btnReset: $('btnReset'),
    imageMeta: $('imageMeta'), wrapper: $('boardWrapper'), board: $('gridBoard'),
    placeholder: $('boardPlaceholder'), src: $('sourceCanvas'), overlay: $('overlayCanvas'),
    dropOverlay: $('dropOverlay'),
    zoomLabel: $('zoomLabel'),
    statusCoords: $('statusCoords'), statusCells: $('statusCells'), statusSel: $('statusSel'),
    sidePanel: $('sidePanel'), preview: $('cellPreviewCanvas'), inspectorInfo: $('inspectorInfo'),
    btnDownloadCell: $('btnDownloadCell'), btnCopyCell: $('btnCopyCell'), btnToggleExclude: $('btnToggleExclude'),
    animCanvas: $('animCanvas'), animFrameLabel: $('animFrameLabel'), animPlay: $('btnAnimPlay'),
    animFps: $('animFps'), animFpsVal: $('animFpsVal'),
    helpModal: $('helpModal'), toasts: $('toastContainer'),
};

const srcCtx = el.src.getContext('2d', { willReadFrequently: true });
const ovCtx = el.overlay.getContext('2d');

const BG_MODES = ['checker', 'dark', 'light', 'green'];

const state = {
    fileName: '',
    imgW: 0, imgH: 0,
    origData: null,          // ImageData (kaynak, işlenmemiş)
    mode: 'grid',
    zoom: 1, panX: 0, panY: 0,
    cells: [],
    selected: new Set(),
    excluded: new Set(),
    active: -1,              // son tıklanan kare
    hover: -1,
    showGrid: true, showLabels: true,
    bgIdx: 0,
    pickingBg: false,
    spaceDown: false,
    hasAlpha: false,
};

/* ---------------------------------------------------------
   Ayarların saklanması (localStorage)
   --------------------------------------------------------- */
const PERSIST_KEY = 'gridsplit.settings.v2';
const persistFields = [
    'cols', 'rows', 'cw', 'ch', 'ox', 'oy', 'sx', 'sy', 'autoTol', 'autoMin', 'autoGap', 'autoPad',
    'prefix', 'naming', 'format', 'scale', 'optTrim', 'optSkipEmpty', 'optAtlas', 'exportPad',
];

function saveSettings() {
    try {
        const data = { mode: state.mode, showGrid: state.showGrid, showLabels: state.showLabels, bgIdx: state.bgIdx };
        persistFields.forEach((k) => {
            data[k] = el[k].type === 'checkbox' ? el[k].checked : el[k].value;
        });
        localStorage.setItem(PERSIST_KEY, JSON.stringify(data));
    } catch (_) { /* gizli mod vb. */ }
}

function loadSettings() {
    try {
        const raw = localStorage.getItem(PERSIST_KEY);
        if (!raw) return;
        const data = JSON.parse(raw);
        persistFields.forEach((k) => {
            if (!(k in data)) return;
            if (el[k].type === 'checkbox') el[k].checked = !!data[k];
            else el[k].value = data[k];
        });
        if (['grid', 'pixel', 'auto'].includes(data.mode)) state.mode = data.mode;
        if (typeof data.showGrid === 'boolean') state.showGrid = data.showGrid;
        if (typeof data.showLabels === 'boolean') state.showLabels = data.showLabels;
        if (Number.isInteger(data.bgIdx)) state.bgIdx = clamp(data.bgIdx, 0, BG_MODES.length - 1);
    } catch (_) { /* bozuk veri yok sayılır */ }
}

function resetSettings() {
    try { localStorage.removeItem(PERSIST_KEY); } catch (_) {}
    location.reload();
}

/* ---------------------------------------------------------
   Bildirimler
   --------------------------------------------------------- */
function toast(msg, type = 'info', ms = 3200) {
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    const icon = { info: 'fa-circle-info', success: 'fa-circle-check', error: 'fa-triangle-exclamation' }[type] || 'fa-circle-info';
    t.innerHTML = `<i class="fa-solid ${icon}"></i><span></span>`;
    t.querySelector('span').textContent = msg;
    el.toasts.appendChild(t);
    setTimeout(() => {
        t.classList.add('out');
        setTimeout(() => t.remove(), 300);
    }, ms);
}

/* ---------------------------------------------------------
   Görsel yükleme
   --------------------------------------------------------- */
function loadFile(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
        toast('Lütfen bir görsel dosyası seçin.', 'error');
        return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
        URL.revokeObjectURL(url);
        setImage(img, file.name || 'yapistirilan.png');
    };
    img.onerror = () => {
        URL.revokeObjectURL(url);
        toast('Görsel okunamadı.', 'error');
    };
    img.src = url;
}

function setImage(img, name) {
    const w = img.naturalWidth, h = img.naturalHeight;
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    octx.drawImage(img, 0, 0);

    state.fileName = name;
    state.imgW = w; state.imgH = h;
    state.origData = octx.getImageData(0, 0, w, h);
    state.hasAlpha = detectAlpha(state.origData.data);
    state.selected.clear();
    state.excluded.clear();
    state.active = -1;
    state.hover = -1;

    el.src.width = el.overlay.width = w;
    el.src.height = el.overlay.height = h;
    el.board.style.width = w + 'px';
    el.board.style.height = h + 'px';
    el.board.style.display = 'block';
    el.placeholder.style.display = 'none';

    el.imageMeta.innerHTML = '';
    const span = document.createElement('span');
    span.className = 'meta-item';
    span.innerHTML = '<i class="fa-regular fa-image"></i> <strong></strong> <em></em>';
    span.querySelector('strong').textContent = name;
    span.querySelector('em').textContent = `${w} × ${h} px${state.hasAlpha ? ' • şeffaf' : ''}`;
    el.imageMeta.appendChild(span);
    el.fileInfo.textContent = `${name} yüklendi. Değiştirmek için tekrar sürükleyin.`;

    // Şeffaf olmayan görselde, köşe rengini otomatik öner
    if (!state.hasAlpha) {
        const d = state.origData.data;
        el.bgColor.value = rgbToHex(d[0], d[1], d[2]);
    }

    el.btnExport.disabled = false;
    el.btnExportSheet.disabled = false;

    applyBgKey();
    recalc(true);
    fitZoom();
    toast(`${name} yüklendi (${w}×${h})`, 'success');
}

function detectAlpha(data) {
    for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
    return false;
}

/* ---------------------------------------------------------
   Arka plan renk anahtarı
   --------------------------------------------------------- */
function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

let keyRaf = 0;
function scheduleBgKey() {
    cancelAnimationFrame(keyRaf);
    keyRaf = requestAnimationFrame(() => { applyBgKey(); recalc(true); });
}

function applyBgKey() {
    if (!state.origData) return;
    const { origData: o, imgW: w, imgH: h } = state;
    let out = o;
    if (el.bgEnabled.checked) {
        const [kr, kg, kb] = hexToRgb(el.bgColor.value);
        const tol = intVal(el.bgTol, 16);
        const t2 = tol * tol;
        const src = o.data;
        const dst = new Uint8ClampedArray(src);
        for (let i = 0; i < dst.length; i += 4) {
            const dr = dst[i] - kr, dg = dst[i + 1] - kg, db = dst[i + 2] - kb;
            if (dr * dr + dg * dg + db * db <= t2) dst[i + 3] = 0;
        }
        out = new ImageData(dst, w, h);
    }
    srcCtx.putImageData(out, 0, 0);
}

/* ---------------------------------------------------------
   Kare hesaplama
   --------------------------------------------------------- */
let calcTimer = 0;
function recalc(immediate = false) {
    clearTimeout(calcTimer);
    const run = () => { calculateCells(); afterCellsChanged(); };
    if (immediate || state.mode !== 'auto') run();
    else calcTimer = setTimeout(run, 180);
}

function calculateCells() {
    if (!state.origData) return;
    const w = state.imgW, h = state.imgH;
    let cells = [];
    let note = '';

    if (state.mode === 'auto') {
        cells = detectSprites();
        if (!cells.length) note = 'Nesne bulunamadı. Hassasiyeti düşürmeyi veya arka planı temizlemeyi deneyin.';
    } else {
        const ox = intVal(el.ox, 0), oy = intVal(el.oy, 0);
        const sx = intVal(el.sx, 0), sy = intVal(el.sy, 0);
        let cols, rows, cwF, chF;
        if (state.mode === 'grid') {
            cols = intVal(el.cols, 1, 1);
            rows = intVal(el.rows, 1, 1);
            const availW = w - ox - (cols - 1) * sx;
            const availH = h - oy - (rows - 1) * sy;
            if (availW < cols || availH < rows) {
                note = 'Ofset/boşluk görsele sığmıyor.';
                cols = rows = 0;
            }
            cwF = availW / cols; chF = availH / rows;
            // Tam sayı sınırlar: tüm pikseller kapsanır, kareler kaymaz
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const x0 = ox + Math.round(c * cwF) + c * sx;
                    const x1 = ox + Math.round((c + 1) * cwF) + c * sx;
                    const y0 = oy + Math.round(r * chF) + r * sy;
                    const y1 = oy + Math.round((r + 1) * chF) + r * sy;
                    cells.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, col: c, row: r });
                }
            }
            if (cols && (!Number.isInteger(cwF) || !Number.isInteger(chF))) {
                note = `Kare boyutu tam sayı değil (${round2(cwF)}×${round2(chF)}). Kareler 1px farklı olabilir.`;
            }
        } else {
            const cw = intVal(el.cw, 32, 1), ch = intVal(el.ch, 32, 1);
            cols = Math.floor((w - ox + sx) / (cw + sx));
            rows = Math.floor((h - oy + sy) / (ch + sy));
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const x = ox + c * (cw + sx), y = oy + r * (ch + sy);
                    if (x + cw <= w && y + ch <= h) cells.push({ x, y, w: cw, h: ch, col: c, row: r });
                }
            }
            if (!cells.length) note = 'Kare boyutu görselden büyük.';
        }
    }

    cells.forEach((c, i) => { c.index = i; });

    // Kare sayısı değiştiyse seçim/dışlama geçersiz olur
    if (cells.length !== state.cells.length) {
        state.selected.clear(); state.excluded.clear(); state.active = -1; state.hover = -1;
    }
    state.cells = cells;
    state.note = note;
}

const round2 = (v) => Math.round(v * 100) / 100;

function afterCellsChanged() {
    const n = state.cells.length;
    const ex = state.excluded.size;
    let txt = n ? `${n} kare` : 'Kare yok';
    if (n && state.mode !== 'auto') {
        const c = state.cells[0];
        txt += ` • ${c.w}×${c.h} px`;
    }
    el.cellStats.textContent = txt;
    el.cellStats.classList.toggle('warn', !!state.note);
    el.cellStats.title = state.note || '';
    if (state.note) el.cellStats.textContent += ` — ${state.note}`;
    el.statusCells.textContent = `${n} kare${ex ? ` (${ex} dışlandı)` : ''}`;
    updateSelectionUI();
    drawOverlay();
    resetAnim();
}

/* ---- Otomatik sprite algılama (bağlı bileşenler) ---- */
function detectSprites() {
    const w = state.imgW, h = state.imgH;
    const data = srcCtx.getImageData(0, 0, w, h).data;
    const tol = intVal(el.autoTol, 24);
    const minSize = intVal(el.autoMin, 8, 1);
    const gap = intVal(el.autoGap, 0);
    const pad = intVal(el.autoPad, 0);

    const fg = new Uint8Array(w * h);
    let hasAlpha = false;
    for (let i = 3; i < data.length; i += 4) if (data[i] < 250) { hasAlpha = true; break; }

    if (hasAlpha) {
        const thr = Math.min(250, Math.max(1, tol));
        for (let i = 0, p = 0; i < data.length; i += 4, p++) fg[p] = data[i + 3] > thr ? 1 : 0;
    } else {
        const br = data[0], bg = data[1], bb = data[2];
        const t2 = tol * tol;
        for (let i = 0, p = 0; i < data.length; i += 4, p++) {
            const dr = data[i] - br, dg = data[i + 1] - bg, db = data[i + 2] - bb;
            fg[p] = dr * dr + dg * dg + db * db > t2 ? 1 : 0;
        }
    }

    // Etiketleme
    let boxes = [];
    const stack = [];
    for (let start = 0; start < fg.length; start++) {
        if (fg[start] !== 1) continue;
        let minX = w, minY = h, maxX = 0, maxY = 0, area = 0;
        stack.push(start);
        fg[start] = 2;
        while (stack.length) {
            const p = stack.pop();
            const x = p % w, y = (p / w) | 0;
            area++;
            if (x < minX) minX = x; if (x > maxX) maxX = x;
            if (y < minY) minY = y; if (y > maxY) maxY = y;
            for (let dy = -1; dy <= 1; dy++) {
                const ny = y + dy;
                if (ny < 0 || ny >= h) continue;
                for (let dx = -1; dx <= 1; dx++) {
                    const nx = x + dx;
                    if (nx < 0 || nx >= w) continue;
                    const q = ny * w + nx;
                    if (fg[q] === 1) { fg[q] = 2; stack.push(q); }
                }
            }
        }
        boxes.push({ x0: minX, y0: minY, x1: maxX + 1, y1: maxY + 1, area });
    }

    // Çok küçük gürültüyü erken ele
    boxes = boxes.filter((b) => b.area >= 2);

    // Yakın kutuları birleştir
    let merged = true;
    while (merged && boxes.length > 1) {
        merged = false;
        outer:
        for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
                const a = boxes[i], b = boxes[j];
                if (a.x0 - gap < b.x1 && b.x0 - gap < a.x1 && a.y0 - gap < b.y1 && b.y0 - gap < a.y1) {
                    a.x0 = Math.min(a.x0, b.x0); a.y0 = Math.min(a.y0, b.y0);
                    a.x1 = Math.max(a.x1, b.x1); a.y1 = Math.max(a.y1, b.y1);
                    a.area += b.area;
                    boxes.splice(j, 1);
                    merged = true;
                    break outer;
                }
            }
        }
    }

    boxes = boxes.filter((b) => (b.x1 - b.x0) >= minSize && (b.y1 - b.y0) >= minSize);
    if (boxes.length > 5000) return [];

    // Satır / sütun sıralaması
    boxes.sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
    const rowsArr = [];
    boxes.forEach((b) => {
        const cy = (b.y0 + b.y1) / 2, bh = b.y1 - b.y0;
        const row = rowsArr[rowsArr.length - 1];
        if (row && Math.abs(cy - row.cy) <= Math.max(row.h, bh) * 0.5) {
            row.items.push(b);
            row.cy = row.items.reduce((s, i) => s + (i.y0 + i.y1) / 2, 0) / row.items.length;
            row.h = Math.max(row.h, bh);
        } else {
            rowsArr.push({ items: [b], cy, h: bh });
        }
    });

    const cells = [];
    rowsArr.forEach((row, r) => {
        row.items.sort((a, b) => a.x0 - b.x0).forEach((b, c) => {
            const x0 = Math.max(0, b.x0 - pad), y0 = Math.max(0, b.y0 - pad);
            const x1 = Math.min(w, b.x1 + pad), y1 = Math.min(h, b.y1 + pad);
            cells.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, col: c, row: r });
        });
    });
    return cells;
}

/* ---------------------------------------------------------
   Görünüm: zoom / pan
   --------------------------------------------------------- */
let viewRaf = 0;
function applyView() {
    const { panX, panY, zoom } = state;
    el.board.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    el.src.classList.toggle('pixelated', zoom >= 1.5);
    el.zoomLabel.textContent = Math.round(zoom * 100) + '%';
    cancelAnimationFrame(viewRaf);
    viewRaf = requestAnimationFrame(drawOverlay);
}

function zoomAt(newZoom, cx, cy) {
    if (!state.imgW) return;
    newZoom = clamp(newZoom, 0.02, 40);
    const k = newZoom / state.zoom;
    state.panX = cx - (cx - state.panX) * k;
    state.panY = cy - (cy - state.panY) * k;
    state.zoom = newZoom;
    applyView();
}

function zoomCenter(factor) {
    const r = el.wrapper.getBoundingClientRect();
    zoomAt(state.zoom * factor, r.width / 2, r.height / 2);
}

function fitZoom() {
    if (!state.imgW) return;
    const r = el.wrapper.getBoundingClientRect();
    const margin = 48;
    const z = Math.min((r.width - margin) / state.imgW, (r.height - margin) / state.imgH, 8);
    state.zoom = clamp(z, 0.02, 40);
    centerView();
}

function actualSize() {
    if (!state.imgW) return;
    const r = el.wrapper.getBoundingClientRect();
    zoomAt(1, r.width / 2, r.height / 2);
}

function centerView() {
    const r = el.wrapper.getBoundingClientRect();
    state.panX = (r.width - state.imgW * state.zoom) / 2;
    state.panY = (r.height - state.imgH * state.zoom) / 2;
    applyView();
}

function imageCoords(clientX, clientY) {
    const r = el.board.getBoundingClientRect();
    return { x: (clientX - r.left) / state.zoom, y: (clientY - r.top) / state.zoom };
}

/* ---------------------------------------------------------
   Overlay çizimi
   --------------------------------------------------------- */
function drawOverlay() {
    const w = el.overlay.width, h = el.overlay.height;
    ovCtx.clearRect(0, 0, w, h);
    if (!state.imgW) return;
    const z = state.zoom;
    const px = 1 / z;

    ovCtx.lineWidth = px;
    ovCtx.setLineDash([4 * px, 4 * px]);
    ovCtx.font = `600 ${Math.max(10, 11) * px}px Inter, sans-serif`;
    ovCtx.textBaseline = 'top';

    for (const cell of state.cells) {
        const ex = state.excluded.has(cell.index);
        const sel = state.selected.has(cell.index);
        const hov = state.hover === cell.index;

        if (ex) {
            ovCtx.fillStyle = 'rgba(2, 6, 23, 0.6)';
            ovCtx.fillRect(cell.x, cell.y, cell.w, cell.h);
        }
        if (hov && !sel) {
            ovCtx.fillStyle = 'rgba(255, 255, 255, 0.10)';
            ovCtx.fillRect(cell.x, cell.y, cell.w, cell.h);
        }
        if (state.showGrid || sel || hov) {
            ovCtx.strokeStyle = ex ? 'rgba(239, 68, 68, 0.75)' : 'rgba(6, 182, 212, 0.85)';
            ovCtx.lineWidth = px;
            ovCtx.setLineDash(ex ? [2 * px, 3 * px] : [4 * px, 4 * px]);
            ovCtx.strokeRect(cell.x + px / 2, cell.y + px / 2, cell.w - px, cell.h - px);
        }
        if (sel) {
            ovCtx.fillStyle = 'rgba(236, 72, 153, 0.22)';
            ovCtx.fillRect(cell.x, cell.y, cell.w, cell.h);
            ovCtx.strokeStyle = 'rgba(236, 72, 153, 1)';
            ovCtx.lineWidth = 2 * px;
            ovCtx.setLineDash([]);
            ovCtx.strokeRect(cell.x + px, cell.y + px, cell.w - 2 * px, cell.h - 2 * px);
        }
        if (state.showLabels && cell.w * z >= 26 && cell.h * z >= 18) {
            const label = String(cell.index + 1);
            const tx = cell.x + 4 * px, ty = cell.y + 3 * px;
            const tw = ovCtx.measureText(label).width;
            ovCtx.fillStyle = 'rgba(2, 6, 23, 0.7)';
            ovCtx.fillRect(tx - 2 * px, ty - 1 * px, tw + 4 * px, 15 * px);
            ovCtx.fillStyle = ex ? '#fca5a5' : '#e2e8f0';
            ovCtx.fillText(label, tx, ty);
        }
    }
}

/* ---------------------------------------------------------
   Seçim
   --------------------------------------------------------- */
function cellAt(x, y) {
    for (let i = state.cells.length - 1; i >= 0; i--) {
        const c = state.cells[i];
        if (x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h) return c;
    }
    return null;
}

function selectCell(cell, ev) {
    if (!cell) {
        if (!ev || !(ev.ctrlKey || ev.metaKey || ev.shiftKey)) { state.selected.clear(); state.active = -1; }
    } else if (ev && ev.shiftKey && state.active >= 0) {
        const a = Math.min(state.active, cell.index), b = Math.max(state.active, cell.index);
        for (let i = a; i <= b; i++) state.selected.add(i);
    } else if (ev && (ev.ctrlKey || ev.metaKey)) {
        if (state.selected.has(cell.index)) state.selected.delete(cell.index);
        else state.selected.add(cell.index);
        state.active = cell.index;
    } else {
        state.selected.clear();
        state.selected.add(cell.index);
        state.active = cell.index;
    }
    updateSelectionUI();
    drawOverlay();
}

function updateSelectionUI() {
    el.statusSel.textContent = `${state.selected.size} seçili`;
    const cell = state.cells[state.active];
    const has = !!cell && state.selected.has(state.active);
    el.btnDownloadCell.disabled = !has;
    el.btnCopyCell.disabled = !has;
    el.btnToggleExclude.disabled = state.selected.size === 0;

    const pctx = el.preview.getContext('2d');
    if (!has) {
        el.preview.width = el.preview.height = 1;
        pctx.clearRect(0, 0, 1, 1);
        el.inspectorInfo.innerHTML = '<p class="muted">Bir kare seçmek için görsele tıklayın.</p>';
    } else {
        el.preview.width = cell.w;
        el.preview.height = cell.h;
        pctx.clearRect(0, 0, cell.w, cell.h);
        pctx.drawImage(el.src, cell.x, cell.y, cell.w, cell.h, 0, 0, cell.w, cell.h);
        const ex = state.excluded.has(cell.index);
        el.inspectorInfo.innerHTML = `
            <p><strong>Kare:</strong> #${cell.index + 1} (sütun ${cell.col + 1}, satır ${cell.row + 1})${ex ? ' <span class="tag danger">dışlandı</span>' : ''}</p>
            <p><strong>Konum:</strong> X ${cell.x}, Y ${cell.y}</p>
            <p><strong>Boyut:</strong> ${cell.w} × ${cell.h} px</p>`;
    }
    const exBtn = el.btnToggleExclude.querySelector('i');
    const allEx = state.selected.size > 0 && [...state.selected].every((i) => state.excluded.has(i));
    exBtn.className = allEx ? 'fa-solid fa-eye' : 'fa-solid fa-eye-slash';
    resetAnim(true);
}

function toggleExcludeSelected() {
    if (!state.selected.size) return;
    const allEx = [...state.selected].every((i) => state.excluded.has(i));
    state.selected.forEach((i) => (allEx ? state.excluded.delete(i) : state.excluded.add(i)));
    afterCellsChanged();
}

function moveSelection(dx, dy) {
    if (!state.cells.length) return;
    const cur = state.cells[state.active] || state.cells[0];
    if (state.active < 0) { selectCell(cur); return; }
    let target = null;
    if (dx) {
        target = state.cells[cur.index + dx] || null;
    } else {
        const cx = cur.x + cur.w / 2;
        let best = Infinity;
        for (const c of state.cells) {
            if (dy > 0 ? c.y <= cur.y : c.y >= cur.y) continue;
            const dist = Math.abs(c.y - cur.y) * 4 + Math.abs(c.x + c.w / 2 - cx);
            if (dist < best) { best = dist; target = c; }
        }
    }
    if (target) selectCell(target);
}

/* ---------------------------------------------------------
   Pointer etkileşimi
   --------------------------------------------------------- */
const drag = { active: false, moved: false, sx: 0, sy: 0, px: 0, py: 0, button: 0 };

el.wrapper.addEventListener('pointerdown', (e) => {
    if (!state.imgW || (e.button !== 0 && e.button !== 1)) return;
    drag.active = true; drag.moved = false; drag.button = e.button;
    drag.sx = e.clientX; drag.sy = e.clientY; drag.px = state.panX; drag.py = state.panY;
    el.wrapper.setPointerCapture(e.pointerId);
    if (e.button === 1) e.preventDefault();
});

el.wrapper.addEventListener('pointermove', (e) => {
    if (!state.imgW) return;
    if (drag.active) {
        const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
        if (!drag.moved && Math.hypot(dx, dy) > 4) {
            drag.moved = true;
            el.wrapper.classList.add('panning');
        }
        if (drag.moved) {
            state.panX = drag.px + dx;
            state.panY = drag.py + dy;
            applyView();
            return;
        }
    }
    const { x, y } = imageCoords(e.clientX, e.clientY);
    const inside = x >= 0 && y >= 0 && x < state.imgW && y < state.imgH;
    el.statusCoords.textContent = inside ? `X: ${Math.floor(x)}, Y: ${Math.floor(y)}` : 'X: –, Y: –';
    const c = inside ? cellAt(x, y) : null;
    const idx = c ? c.index : -1;
    if (idx !== state.hover) { state.hover = idx; drawOverlay(); }
    el.wrapper.style.cursor = state.pickingBg ? 'crosshair' : (c ? 'pointer' : 'grab');
});

el.wrapper.addEventListener('pointerup', (e) => {
    if (!drag.active) return;
    drag.active = false;
    el.wrapper.classList.remove('panning');
    if (drag.moved || drag.button !== 0) return;
    const { x, y } = imageCoords(e.clientX, e.clientY);
    const inside = x >= 0 && y >= 0 && x < state.imgW && y < state.imgH;
    if (state.pickingBg) {
        if (inside) pickBgAt(Math.floor(x), Math.floor(y));
        return;
    }
    selectCell(inside ? cellAt(x, y) : null, e);
});

el.wrapper.addEventListener('pointerleave', () => {
    if (state.hover !== -1) { state.hover = -1; drawOverlay(); }
});

el.wrapper.addEventListener('dblclick', (e) => {
    if (!state.imgW) return;
    const { x, y } = imageCoords(e.clientX, e.clientY);
    const c = cellAt(x, y);
    if (c) { selectCell(c); toggleExcludeSelected(); }
});

el.wrapper.addEventListener('wheel', (e) => {
    if (!state.imgW) return;
    e.preventDefault();
    const r = el.wrapper.getBoundingClientRect();
    const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    zoomAt(state.zoom * factor, e.clientX - r.left, e.clientY - r.top);
}, { passive: false });

window.addEventListener('resize', () => { if (state.imgW) applyView(); });

/* ---- Arka plan rengi seçici ---- */
function pickBgAt(x, y) {
    const d = state.origData.data;
    const i = (y * state.imgW + x) * 4;
    el.bgColor.value = rgbToHex(d[i], d[i + 1], d[i + 2]);
    el.bgEnabled.checked = true;
    setPicking(false);
    scheduleBgKey();
}

function setPicking(on) {
    state.pickingBg = on;
    el.btnPickBg.classList.toggle('active', on);
    el.wrapper.style.cursor = on ? 'crosshair' : '';
    if (on) toast('Görselde temizlenecek renge tıklayın.', 'info', 2200);
}

/* ---------------------------------------------------------
   Kare render / dışa aktarma
   --------------------------------------------------------- */
function exportOptions() {
    return {
        format: el.format.value,
        scale: clamp(parseInt(el.scale.value, 10) || 1, 1, 16),
        trim: el.optTrim.checked,
        skipEmpty: el.optSkipEmpty.checked,
        pad: intVal(el.exportPad, 0),
    };
}

const extOf = (format) => ({ 'image/jpeg': 'jpg', 'image/webp': 'webp' }[format] || 'png');

function safePrefix() {
    return (el.prefix.value || 'sprite_').replace(/[\\/:*?"<>|]/g, '_');
}

function cellName(cell, total) {
    const prefix = safePrefix();
    switch (el.naming.value) {
        case 'pad': return prefix + String(cell.index + 1).padStart(String(total).length, '0');
        case 'rowcol': return `${prefix}r${cell.row + 1}_c${cell.col + 1}`;
        default: return prefix + (cell.index + 1);
    }
}

/** Kareyi seçeneklere göre çizer. Boş ve atlanacaksa null döner. */
function renderCell(cell, opts) {
    let { x, y, w, h } = cell;
    let trimOff = { x: 0, y: 0 };
    let hasContent = true;

    if (opts.trim || opts.skipEmpty) {
        const d = srcCtx.getImageData(x, y, w, h).data;
        let minX = w, minY = h, maxX = -1, maxY = -1;
        for (let py = 0; py < h; py++) {
            for (let px = 0; px < w; px++) {
                if (d[(py * w + px) * 4 + 3] > 0) {
                    if (px < minX) minX = px; if (px > maxX) maxX = px;
                    if (py < minY) minY = py; if (py > maxY) maxY = py;
                }
            }
        }
        if (maxX < 0) {
            hasContent = false;
        } else if (opts.trim) {
            x += minX; y += minY;
            trimOff = { x: minX, y: minY };
            w = maxX - minX + 1; h = maxY - minY + 1;
        }
    }
    if (opts.skipEmpty && !hasContent) return null;

    const s = opts.scale, p = opts.pad;
    const canvas = document.createElement('canvas');
    canvas.width = (w + p * 2) * s;
    canvas.height = (h + p * 2) * s;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (opts.format === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(el.src, x, y, w, h, p * s, p * s, w * s, h * s);
    return { canvas, w, h, trimOff };
}

const toBlob = (canvas, format) => new Promise((res) => canvas.toBlob(res, format, 0.92));

function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function getExportCells() {
    let list = state.cells.filter((c) => !state.excluded.has(c.index));
    if (el.optOnlySelected.checked && state.selected.size) list = list.filter((c) => state.selected.has(c.index));
    return list;
}

async function downloadActiveCell() {
    const cell = state.cells[state.active];
    if (!cell) return;
    const opts = exportOptions();
    opts.skipEmpty = false;
    const r = renderCell(cell, opts);
    const blob = await toBlob(r.canvas, opts.format);
    triggerDownload(blob, `${cellName(cell, state.cells.length)}.${extOf(opts.format)}`);
}

async function copyActiveCell() {
    const cell = state.cells[state.active];
    if (!cell) return;
    try {
        const opts = { ...exportOptions(), format: 'image/png', skipEmpty: false };
        const r = renderCell(cell, opts);
        const blob = await toBlob(r.canvas, 'image/png');
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        toast('Kare panoya kopyalandı.', 'success');
    } catch (_) {
        toast('Panoya kopyalanamadı (tarayıcı izni gerekebilir).', 'error');
    }
}

function setBusy(busy) {
    el.btnExport.disabled = busy || !state.imgW;
    el.btnExportSheet.disabled = busy || !state.imgW;
    el.btnExport.querySelector('.btn-text').classList.toggle('hidden', busy);
    el.btnExport.querySelector('.btn-loading').classList.toggle('hidden', !busy);
    el.progress.classList.toggle('hidden', !busy);
    if (!busy) el.progressFill.style.width = '0%';
}

function setProgress(i, total, label) {
    const pct = Math.round((i / total) * 100);
    el.progressFill.style.width = pct + '%';
    el.progressText.textContent = label || `%${pct} (${i}/${total})`;
}

const nextFrame = () => new Promise((r) => setTimeout(r, 0));

async function exportZip() {
    if (!state.imgW) return;
    if (typeof JSZip === 'undefined') {
        toast('JSZip yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin.', 'error', 5000);
        return;
    }
    const list = getExportCells();
    if (!list.length) { toast('Aktarılacak kare yok.', 'error'); return; }

    const opts = exportOptions();
    const ext = extOf(opts.format);
    setBusy(true);
    try {
        const zip = new JSZip();
        const frames = [];
        const used = new Set();
        for (let i = 0; i < list.length; i++) {
            const cell = list[i];
            const r = renderCell(cell, opts);
            if (r) {
                let base = cellName(cell, state.cells.length);
                while (used.has(base)) base += '_';
                used.add(base);
                const blob = await toBlob(r.canvas, opts.format);
                zip.file(`${base}.${ext}`, blob);
                frames.push({
                    filename: `${base}.${ext}`,
                    index: cell.index + 1, col: cell.col + 1, row: cell.row + 1,
                    frame: { x: cell.x, y: cell.y, w: cell.w, h: cell.h },
                    trimmed: opts.trim,
                    spriteSourceSize: { x: r.trimOff.x, y: r.trimOff.y, w: r.w, h: r.h },
                    sourceSize: { w: cell.w, h: cell.h },
                });
            }
            setProgress(i + 1, list.length);
            if (i % 4 === 0) await nextFrame();
        }
        if (!frames.length) { toast('Tüm kareler boş olduğundan dosya üretilmedi.', 'error'); return; }

        if (el.optAtlas.checked) {
            const atlas = {
                meta: { app: 'GridSplit Pro', image: state.fileName, size: { w: state.imgW, h: state.imgH }, mode: state.mode, scale: opts.scale },
                frames,
            };
            zip.file('atlas.json', JSON.stringify(atlas, null, 2));
        }
        setProgress(list.length, list.length, 'ZIP paketi oluşturuluyor...');
        const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } },
            (m) => { el.progressFill.style.width = m.percent.toFixed(0) + '%'; });
        const name = (safePrefix().replace(/[_\-\s]+$/, '') || 'sprites') + '_pack.zip';
        triggerDownload(blob, name);
        toast(`${frames.length} kare ZIP olarak indirildi.`, 'success');
    } catch (err) {
        console.error(err);
        toast('ZIP oluşturulurken hata oluştu.', 'error');
    } finally {
        setBusy(false);
    }
}

/** Seçili kareleri eşit hücreli, düzenli tek bir sprite sheet'e paketler. */
async function exportSheet() {
    if (!state.imgW) return;
    const list = getExportCells();
    if (!list.length) { toast('Aktarılacak kare yok.', 'error'); return; }

    const opts = exportOptions();
    const rendered = [];
    for (const c of list) {
        const r = renderCell(c, opts);
        if (r) rendered.push(r);
    }
    if (!rendered.length) { toast('Tüm kareler boş.', 'error'); return; }

    const cellW = Math.max(...rendered.map((r) => r.canvas.width));
    const cellH = Math.max(...rendered.map((r) => r.canvas.height));
    const cols = Math.ceil(Math.sqrt(rendered.length));
    const rows = Math.ceil(rendered.length / cols);
    if (cols * cellW > 16384 || rows * cellH > 16384) {
        toast('Sprite sheet çok büyük olurdu. Ölçeği düşürün.', 'error');
        return;
    }
    const sheet = document.createElement('canvas');
    sheet.width = cols * cellW; sheet.height = rows * cellH;
    const ctx = sheet.getContext('2d');
    if (opts.format === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, sheet.width, sheet.height); }
    rendered.forEach((r, i) => {
        const cx = (i % cols) * cellW + Math.floor((cellW - r.canvas.width) / 2);
        const cy = Math.floor(i / cols) * cellH + Math.floor((cellH - r.canvas.height) / 2);
        ctx.drawImage(r.canvas, cx, cy);
    });
    const blob = await toBlob(sheet, opts.format);
    const base = safePrefix().replace(/[_\-\s]+$/, '') || 'sprites';
    triggerDownload(blob, `${base}_sheet_${cols}x${rows}.${extOf(opts.format)}`);
    toast(`Sprite sheet hazır: ${cols}×${rows} (hücre ${cellW}×${cellH}px)`, 'success');
}

/* ---------------------------------------------------------
   Animasyon önizleme
   --------------------------------------------------------- */
const anim = { playing: false, frame: 0, last: 0, raf: 0, frames: [] };

function animFrames() {
    if (state.selected.size >= 2) {
        return state.cells.filter((c) => state.selected.has(c.index));
    }
    return state.cells.filter((c) => !state.excluded.has(c.index));
}

function resetAnim(keepFrame = false) {
    anim.frames = animFrames();
    if (!keepFrame || anim.frame >= anim.frames.length) anim.frame = 0;
    const n = anim.frames.length;
    el.animPlay.disabled = n < 1;
    if (!n && anim.playing) toggleAnim(false);
    if (n) {
        const mw = Math.max(...anim.frames.map((c) => c.w));
        const mh = Math.max(...anim.frames.map((c) => c.h));
        if (el.animCanvas.width !== mw || el.animCanvas.height !== mh) {
            el.animCanvas.width = mw; el.animCanvas.height = mh;
        }
    }
    drawAnimFrame();
}

function drawAnimFrame() {
    const n = anim.frames.length;
    const c = el.animCanvas, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    el.animFrameLabel.textContent = n ? `${anim.frame + 1}/${n}` : '0/0';
    if (!n) return;
    const f = anim.frames[anim.frame];
    ctx.drawImage(el.src, f.x, f.y, f.w, f.h,
        Math.floor((c.width - f.w) / 2), Math.floor((c.height - f.h) / 2), f.w, f.h);
}

function animLoop(t) {
    if (!anim.playing) return;
    const interval = 1000 / intVal(el.animFps, 8, 1);
    if (t - anim.last >= interval) {
        anim.last = t;
        if (anim.frames.length) {
            anim.frame = (anim.frame + 1) % anim.frames.length;
            drawAnimFrame();
        }
    }
    anim.raf = requestAnimationFrame(animLoop);
}

function toggleAnim(force) {
    anim.playing = typeof force === 'boolean' ? force : !anim.playing;
    el.animPlay.innerHTML = `<i class="fa-solid ${anim.playing ? 'fa-pause' : 'fa-play'}"></i>`;
    cancelAnimationFrame(anim.raf);
    if (anim.playing) { anim.last = 0; anim.raf = requestAnimationFrame(animLoop); }
}

/* ---------------------------------------------------------
   Mod ve UI
   --------------------------------------------------------- */
function setMode(mode) {
    if (mode === state.mode && state.origData) { /* yine de arayüzü eşitle */ }
    // Grid → Piksel geçişinde mevcut kare boyutunu taşı
    if (state.mode === 'grid' && mode === 'pixel' && state.cells.length) {
        el.cw.value = state.cells[0].w;
        el.ch.value = state.cells[0].h;
    }
    state.mode = mode;
    el.modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    el.gridParams.classList.toggle('hidden', mode !== 'grid');
    el.pixelParams.classList.toggle('hidden', mode !== 'pixel');
    el.autoParams.classList.toggle('hidden', mode !== 'auto');
    if (state.origData) {
        state.selected.clear(); state.excluded.clear(); state.active = -1;
        recalc(true);
    }
    saveSettings();
}

function setShowGrid(v) {
    state.showGrid = v;
    $('btnToggleGrid').classList.toggle('on', v);
    drawOverlay(); saveSettings();
}
function setShowLabels(v) {
    state.showLabels = v;
    $('btnToggleLabels').classList.toggle('on', v);
    drawOverlay(); saveSettings();
}
function setBg(idx) {
    state.bgIdx = (idx + BG_MODES.length) % BG_MODES.length;
    el.board.dataset.bg = BG_MODES[state.bgIdx];
    saveSettings();
}
function togglePanel() {
    el.sidePanel.classList.toggle('collapsed');
    $('btnTogglePanel').classList.toggle('on', !el.sidePanel.classList.contains('collapsed'));
}

function initAccordions() {
    document.querySelectorAll('.accordion').forEach((acc) => {
        const trig = acc.querySelector('.accordion-trigger');
        const content = acc.querySelector('.accordion-content');
        trig.addEventListener('click', () => {
            trig.classList.toggle('open');
            content.classList.toggle('hidden');
        });
    });
}

function initEvents() {
    // Dosya seçimi
    el.dropZone.addEventListener('click', () => el.fileInput.click());
    el.dropZone.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.fileInput.click(); }
    });
    el.fileInput.addEventListener('change', () => {
        loadFile(el.fileInput.files[0]);
        el.fileInput.value = '';
    });

    // Sayfanın her yerine sürükle-bırak
    let dragDepth = 0;
    const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    window.addEventListener('dragenter', (e) => {
        if (!hasFiles(e)) return;
        dragDepth++;
        el.dropOverlay.classList.remove('hidden');
        el.dropZone.classList.add('dragover');
    });
    window.addEventListener('dragleave', (e) => {
        if (!hasFiles(e)) return;
        dragDepth = Math.max(0, dragDepth - 1);
        if (!dragDepth) {
            el.dropOverlay.classList.add('hidden');
            el.dropZone.classList.remove('dragover');
        }
    });
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        dragDepth = 0;
        el.dropOverlay.classList.add('hidden');
        el.dropZone.classList.remove('dragover');
        loadFile(e.dataTransfer.files[0]);
    });

    // Panodan yapıştır
    window.addEventListener('paste', (e) => {
        const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
        if (item) { e.preventDefault(); loadFile(item.getAsFile()); }
    });

    // Modlar
    el.modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

    // Parametre girdileri
    ['cols', 'rows', 'cw', 'ch', 'ox', 'oy', 'sx', 'sy', 'autoTol', 'autoMin', 'autoGap', 'autoPad'].forEach((k) => {
        el[k].addEventListener('input', () => { recalc(); saveSettings(); });
    });

    // Hazır değerler
    document.querySelectorAll('#gridPresets .chip[data-cols]').forEach((b) => b.addEventListener('click', () => {
        el.cols.value = b.dataset.cols; el.rows.value = b.dataset.rows; recalc(true); saveSettings();
    }));
    $('btnSwapGrid').addEventListener('click', () => {
        [el.cols.value, el.rows.value] = [el.rows.value, el.cols.value]; recalc(true); saveSettings();
    });
    document.querySelectorAll('#pixelPresets .chip').forEach((b) => b.addEventListener('click', () => {
        el.cw.value = el.ch.value = b.dataset.size; recalc(true); saveSettings();
    }));

    // Arka plan temizleme
    ['bgEnabled', 'bgColor'].forEach((k) => el[k].addEventListener('input', scheduleBgKey));
    el.bgTol.addEventListener('input', () => { el.bgTolVal.textContent = el.bgTol.value; scheduleBgKey(); });
    el.btnPickBg.addEventListener('click', () => setPicking(!state.pickingBg));
    el.btnAutoBg.addEventListener('click', () => {
        if (!state.origData) return;
        const d = state.origData.data;
        el.bgColor.value = rgbToHex(d[0], d[1], d[2]);
        el.bgEnabled.checked = true;
        scheduleBgKey();
    });

    // Dışa aktarma ayarları
    ['prefix', 'naming', 'format', 'scale', 'optTrim', 'optSkipEmpty', 'optAtlas', 'exportPad'].forEach((k) => {
        el[k].addEventListener('input', saveSettings);
        el[k].addEventListener('change', saveSettings);
    });
    el.btnExport.addEventListener('click', exportZip);
    el.btnExportSheet.addEventListener('click', exportSheet);
    el.btnReset.addEventListener('click', resetSettings);

    // Araç çubuğu
    $('btnZoomIn').addEventListener('click', () => zoomCenter(1.25));
    $('btnZoomOut').addEventListener('click', () => zoomCenter(1 / 1.25));
    $('btnZoomFit').addEventListener('click', fitZoom);
    el.zoomLabel.addEventListener('click', actualSize);
    $('btnToggleGrid').addEventListener('click', () => setShowGrid(!state.showGrid));
    $('btnToggleLabels').addEventListener('click', () => setShowLabels(!state.showLabels));
    $('btnBgCycle').addEventListener('click', () => setBg(state.bgIdx + 1));
    $('btnTogglePanel').addEventListener('click', togglePanel);
    $('btnHelp').addEventListener('click', () => el.helpModal.classList.remove('hidden'));
    $('btnCloseHelp').addEventListener('click', () => el.helpModal.classList.add('hidden'));
    el.helpModal.addEventListener('click', (e) => { if (e.target === el.helpModal) el.helpModal.classList.add('hidden'); });

    // Panel
    el.btnDownloadCell.addEventListener('click', downloadActiveCell);
    el.btnCopyCell.addEventListener('click', copyActiveCell);
    el.btnToggleExclude.addEventListener('click', toggleExcludeSelected);
    el.animPlay.addEventListener('click', () => toggleAnim());
    el.animFps.addEventListener('input', () => { el.animFpsVal.textContent = el.animFps.value; });

    // Klavye
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', (e) => {
        if (e.code === 'Space') { state.spaceDown = false; }
    });
}

function onKeyDown(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = tag === 'input' || tag === 'select' || tag === 'textarea';
    const mod = e.ctrlKey || e.metaKey;

    if (e.key === 'Escape') {
        if (!el.helpModal.classList.contains('hidden')) { el.helpModal.classList.add('hidden'); return; }
        if (state.pickingBg) { setPicking(false); return; }
        if (!typing) selectCell(null);
        return;
    }
    if (mod && e.key === 'Enter') { e.preventDefault(); exportZip(); return; }
    if (typing && !(e.target.type === 'range' || e.target.type === 'checkbox')) return;
    if (mod && e.key.toLowerCase() === 'a') {
        if (!state.cells.length) return;
        e.preventDefault();
        state.cells.forEach((c) => state.selected.add(c.index));
        if (state.active < 0) state.active = 0;
        updateSelectionUI(); drawOverlay();
        return;
    }
    if (mod || e.altKey) return;

    switch (e.key) {
        case 'ArrowLeft': e.preventDefault(); moveSelection(-1, 0); break;
        case 'ArrowRight': e.preventDefault(); moveSelection(1, 0); break;
        case 'ArrowUp': e.preventDefault(); moveSelection(0, -1); break;
        case 'ArrowDown': e.preventDefault(); moveSelection(0, 1); break;
        case 'Delete': case 'x': case 'X': toggleExcludeSelected(); break;
        case 'g': case 'G': setShowGrid(!state.showGrid); break;
        case 'n': case 'N': setShowLabels(!state.showLabels); break;
        case 'b': case 'B': setBg(state.bgIdx + 1); break;
        case 'p': case 'P': togglePanel(); break;
        case 'f': case 'F': fitZoom(); break;
        case '1': actualSize(); break;
        case '+': case '=': zoomCenter(1.25); break;
        case '-': case '_': zoomCenter(1 / 1.25); break;
        case 'k': case 'K': toggleAnim(); break;
        case '?': el.helpModal.classList.remove('hidden'); break;
        default: break;
    }
}

/* ---------------------------------------------------------
   Başlat
   --------------------------------------------------------- */
function init() {
    loadSettings();
    initAccordions();
    initEvents();
    el.bgTolVal.textContent = el.bgTol.value;
    el.animFpsVal.textContent = el.animFps.value;
    $('btnToggleGrid').classList.toggle('on', state.showGrid);
    $('btnToggleLabels').classList.toggle('on', state.showLabels);
    $('btnTogglePanel').classList.add('on');
    setBg(state.bgIdx);
    setMode(state.mode);
}

document.addEventListener('DOMContentLoaded', init);
