'use strict';

/* =========================================================
   GridSplit Pro v3
   ========================================================= */

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const intVal = (e, fallback, min = 0) => {
    const n = parseInt(e.value, 10);
    return Number.isFinite(n) ? Math.max(min, n) : fallback;
};
const round2 = (v) => Math.round(v * 100) / 100;

const IDS = [
    'dropZone', 'fileInput', 'fileInfo', 'gridParams', 'pixelParams', 'autoParams',
    'cellStats', 'btnPickBg', 'btnAutoBg', 'bgTolVal', 'bgSoftVal',
    'edgeChokeVal', 'edgeThrVal', 'edgeFeatherVal',
    'btnReset', 'imageMeta', 'placeholder:boardPlaceholder', 'dropOverlay', 'zoomLabel',
    'statusCoords', 'statusCells', 'statusSel', 'sidePanel',
    'inspectorInfo', 'btnDownloadCell', 'btnCopyCell', 'btnToggleExclude',
    'animFrameLabel', 'helpModal', 'toasts:toastContainer',
    'wrapper:boardWrapper', 'board:gridBoard', 'src:sourceCanvas', 'overlay:overlayCanvas',
    'preview:cellPreviewCanvas', 'previewStage', 'pivotDot', 'pivotText', 'pivotGrid',
    'animCanvas', 'animPlay:btnAnimPlay', 'animFps', 'animFpsVal',
    'btnExport:btnExportAll', 'btnExportSheet', 'btnExportImage',
    'progress:progressContainer', 'progressFill', 'progressText',
    'cols:inputCols', 'rows:inputRows', 'cw:cellWidth', 'ch:cellHeight',
    'ox:offsetX', 'oy:offsetY', 'sx:spacingX', 'sy:spacingY',
    'autoTol', 'autoMin', 'autoGap', 'autoPad',
    'bgEnabled', 'bgColor', 'bgTol', 'bgSoft',
    'edgeChoke', 'edgeThr', 'edgeFeather', 'edgeDefringe',
    'prefix:prefixInput', 'naming:namingSelect', 'format:formatSelect', 'scale:scaleSelect',
    'optTrim', 'optSkipEmpty', 'optOnlySelected', 'optPngs', 'engine:engineSelect',
    'exportPad', 'extrude:exportExtrude',
    'cellName:cellNameInput', 'cellX', 'cellY', 'cellW', 'cellH',
    'btnMoveLeft', 'btnMoveRight', 'btnSortReading', 'btnDeleteCells',
    'batchPattern', 'btnBatchName', 'btnClearNames',
    'animSourceLabel', 'btnAnimClear', 'btnExportGif', 'btnExportApng',
    'animList', 'animNewName', 'btnAnimCreate', 'animNameCells',
    'film:filmstrip', 'filmItems',
    'btnUndo', 'btnRedo', 'btnEditMode', 'btnToggleFilm',
    'btnSaveProject', 'btnOpenProject', 'projectInput', 'btnOpenPacker',
];
const el = {};
IDS.forEach((s) => {
    const [k, id] = s.includes(':') ? s.split(':') : [s, s];
    el[k] = $(id);
});
el.modeBtns = document.querySelectorAll('.mode-btn');

const srcCtx = el.src.getContext('2d', { willReadFrequently: true });
const ovCtx = el.overlay.getContext('2d');

const BG_MODES = ['checker', 'dark', 'light', 'green'];
const LAYOUT_FIELDS = ['cols', 'rows', 'cw', 'ch', 'ox', 'oy', 'sx', 'sy', 'autoTol', 'autoMin', 'autoGap', 'autoPad'];
const PROCESS_FIELDS = ['bgEnabled', 'bgColor', 'bgTol', 'bgSoft', 'edgeChoke', 'edgeThr', 'edgeFeather', 'edgeDefringe'];
const SNAP_FIELDS = [...LAYOUT_FIELDS, ...PROCESS_FIELDS];
const PERSIST_FIELDS = [
    ...LAYOUT_FIELDS, 'prefix', 'naming', 'format', 'scale', 'optTrim', 'optSkipEmpty', 'optPngs', 'engine', 'exportPad', 'extrude',
];
const PROCESS_DEFAULTS = { bgEnabled: false, bgTol: 16, bgSoft: 0, edgeChoke: 0, edgeThr: 0, edgeFeather: 0, edgeDefringe: false };

const state = {
    fileName: '',
    imgW: 0, imgH: 0,
    origData: null,
    mode: 'grid',
    zoom: 1, panX: 0, panY: 0,
    cells: [],
    byId: new Map(),
    nextId: 1,
    selected: new Set(),
    excluded: new Set(),
    active: -1,
    hover: -1,
    animations: [],
    currentAnim: null,
    nextAnimId: 1,
    manual: false,
    editMode: false,
    showFilm: true,
    showGrid: true, showLabels: true,
    bgIdx: 0,
    pickingBg: false,
    hasAlpha: false,
    draft: null,
    note: '',
    processKey: '',
};

const newId = () => state.nextId++;
const cellOf = (id) => state.byId.get(id) || null;
const pivotOf = (c) => c.pivot || { x: 0.5, y: 0.5 };

function reindex() {
    state.cells.forEach((c, i) => { c.index = i; });
    state.byId = new Map(state.cells.map((c) => [c.id, c]));
}

/** Silinmiş karelere işaret eden kimlikleri temizler. */
function pruneState() {
    [...state.selected].forEach((id) => { if (!state.byId.has(id)) state.selected.delete(id); });
    [...state.excluded].forEach((id) => { if (!state.byId.has(id)) state.excluded.delete(id); });
    if (!state.byId.has(state.active)) state.active = -1;
    if (!state.byId.has(state.hover)) state.hover = -1;
    state.animations.forEach((a) => { a.frames = a.frames.filter((id) => state.byId.has(id)); });
    if (state.currentAnim && !state.animations.some((a) => a.id === state.currentAnim)) state.currentAnim = null;
}

/* ---------------------------------------------------------
   Ayarların saklanması
   --------------------------------------------------------- */
const PERSIST_KEY = 'gridsplit.settings.v3';

function saveSettings() {
    try {
        const data = { mode: state.mode, showGrid: state.showGrid, showLabels: state.showLabels, bgIdx: state.bgIdx, showFilm: state.showFilm };
        PERSIST_FIELDS.forEach((k) => { data[k] = el[k].type === 'checkbox' ? el[k].checked : el[k].value; });
        localStorage.setItem(PERSIST_KEY, JSON.stringify(data));
    } catch (_) { /* gizli mod vb. */ }
}

function loadSettings() {
    try {
        const raw = localStorage.getItem(PERSIST_KEY);
        if (!raw) return;
        const data = JSON.parse(raw);
        PERSIST_FIELDS.forEach((k) => {
            if (!(k in data)) return;
            if (el[k].type === 'checkbox') el[k].checked = !!data[k];
            else el[k].value = data[k];
        });
        if (['grid', 'pixel', 'auto'].includes(data.mode)) state.mode = data.mode;
        ['showGrid', 'showLabels', 'showFilm'].forEach((k) => { if (typeof data[k] === 'boolean') state[k] = data[k]; });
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
   Geri al / yinele
   --------------------------------------------------------- */
const hist = { stack: [], idx: -1, timer: 0, lock: false };

function snapshot() {
    const fields = {};
    SNAP_FIELDS.forEach((k) => { fields[k] = el[k].type === 'checkbox' ? el[k].checked : el[k].value; });
    return {
        mode: state.mode,
        fields,
        cells: state.cells.map((c) => ({ ...c, pivot: c.pivot ? { ...c.pivot } : null })),
        excluded: [...state.excluded],
        animations: state.animations.map((a) => ({ ...a, frames: [...a.frames] })),
        manual: state.manual,
        nextId: state.nextId,
        nextAnimId: state.nextAnimId,
    };
}

function commit(immediate = false) {
    if (!state.origData || hist.lock) return;
    clearTimeout(hist.timer);
    const run = () => {
        hist.timer = 0;
        const s = JSON.stringify(snapshot());
        if (hist.stack[hist.idx] === s) return;
        hist.stack.length = hist.idx + 1;
        hist.stack.push(s);
        if (hist.stack.length > 100) hist.stack.shift();
        hist.idx = hist.stack.length - 1;
        updateHistoryUI();
    };
    if (immediate) run(); else hist.timer = setTimeout(run, 350);
}

function flushCommit() {
    if (hist.timer) commit(true);
}

function resetHistory() {
    clearTimeout(hist.timer);
    hist.timer = 0; hist.stack = []; hist.idx = -1;
    updateHistoryUI();
}

function updateHistoryUI() {
    el.btnUndo.disabled = hist.idx <= 0;
    el.btnRedo.disabled = hist.idx >= hist.stack.length - 1;
}

function undo() {
    flushCommit();
    if (hist.idx <= 0) return;
    hist.idx--;
    restore(JSON.parse(hist.stack[hist.idx]));
    updateHistoryUI();
}

function redo() {
    flushCommit();
    if (hist.idx >= hist.stack.length - 1) return;
    hist.idx++;
    restore(JSON.parse(hist.stack[hist.idx]));
    updateHistoryUI();
}

function restore(s) {
    hist.lock = true;
    try {
        Object.entries(s.fields).forEach(([k, v]) => {
            if (!el[k]) return;
            if (el[k].type === 'checkbox') el[k].checked = !!v; else el[k].value = v;
        });
        syncRangeLabels();
        updateModeUI(s.mode);
        applyPipeline();
        state.cells = s.cells.map((c) => ({ ...c }));
        state.nextId = Math.max(state.nextId, s.nextId || 1);
        state.nextAnimId = Math.max(state.nextAnimId, s.nextAnimId || 1);
        state.excluded = new Set(s.excluded);
        state.animations = s.animations.map((a) => ({ ...a, frames: [...a.frames] }));
        state.manual = !!s.manual;
        reindex();
        pruneState();
        afterCellsChanged();
    } finally {
        hist.lock = false;
    }
}

/** Değişiklik sonrası arayüzü yeniler ve geçmişe işler. */
function changed(debounce = false) {
    afterCellsChanged();
    commit(!debounce);
}

/* ---------------------------------------------------------
   Görsel yükleme
   --------------------------------------------------------- */
const isProjectFile = (f) => /\.json$/i.test(f.name) || f.type === 'application/json';

function handleFiles(files) {
    files = [...files];
    if (!files.length) return;
    const proj = files.find(isProjectFile);
    if (proj) { loadProjectFile(proj); return; }
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (!imgs.length) { toast('Lütfen bir görsel dosyası seçin.', 'error'); return; }
    if (imgs.length > 1) { Packer.open(imgs); return; }
    loadFile(imgs[0]);
}

function loadFile(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
        URL.revokeObjectURL(url);
        setImageSource(img, img.naturalWidth, img.naturalHeight, file.name || 'yapistirilan.png');
    };
    img.onerror = () => {
        URL.revokeObjectURL(url);
        toast('Görsel okunamadı.', 'error');
    };
    img.src = url;
}

function detectAlpha(data) {
    for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
    return false;
}

/**
 * opts.snapshot : proje geri yükleme
 * opts.cells    : hazır kareler (paketleyici)
 */
function setImageSource(drawable, w, h, name, opts = {}) {
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const octx = off.getContext('2d', { willReadFrequently: true });
    octx.drawImage(drawable, 0, 0);

    state.fileName = name;
    state.imgW = w; state.imgH = h;
    state.origData = octx.getImageData(0, 0, w, h);
    state.hasAlpha = detectAlpha(state.origData.data);
    state.cells = []; state.byId = new Map();
    state.selected.clear(); state.excluded.clear();
    state.animations = []; state.currentAnim = null;
    state.active = -1; state.hover = -1;
    state.manual = false; state.draft = null;
    state.processKey = '';
    resetHistory();

    el.src.width = el.overlay.width = w;
    el.src.height = el.overlay.height = h;
    el.board.style.width = w + 'px';
    el.board.style.height = h + 'px';
    el.board.style.display = 'block';
    el.placeholder.style.display = 'none';
    if (state.showFilm) el.film.classList.remove('hidden');

    el.imageMeta.innerHTML = '';
    const span = document.createElement('span');
    span.className = 'meta-item';
    span.innerHTML = '<i class="fa-regular fa-image"></i> <strong></strong> <em></em>';
    span.querySelector('strong').textContent = name;
    span.querySelector('em').textContent = `${w} × ${h} px${state.hasAlpha ? ' • şeffaf' : ''}`;
    el.imageMeta.appendChild(span);
    el.fileInfo.textContent = `${name} yüklendi. Değiştirmek için tekrar sürükleyin.`;

    ['btnExport', 'btnExportSheet', 'btnExportImage', 'btnSaveProject'].forEach((k) => { el[k].disabled = false; });

    if (opts.snapshot) {
        restore(opts.snapshot);
    } else {
        Object.entries(PROCESS_DEFAULTS).forEach(([k, v]) => {
            if (el[k].type === 'checkbox') el[k].checked = v; else el[k].value = v;
        });
        if (!state.hasAlpha) {
            const d = state.origData.data;
            el.bgColor.value = rgbToHex(d[0], d[1], d[2]);
        }
        syncRangeLabels();
        applyPipeline();
        if (opts.cells) {
            state.cells = opts.cells.map((c) => ({ ...c, id: newId() }));
            state.manual = true;
            reindex();
            afterCellsChanged();
        } else {
            recalc(true);
        }
    }
    commit(true);
    fitZoom();
    toast(`${name} yüklendi (${w}×${h})`, 'success');
}

function loadPackedAtlas(canvas, cells, name) {
    setImageSource(canvas, canvas.width, canvas.height, name, { cells });
}

/* ---------------------------------------------------------
   Proje kaydet / aç
   --------------------------------------------------------- */
function saveProject() {
    if (!state.origData) return;
    flushCommit();
    const cv = document.createElement('canvas');
    cv.width = state.imgW; cv.height = state.imgH;
    cv.getContext('2d').putImageData(state.origData, 0, 0);
    const proj = {
        app: 'GridSplit Pro', version: 3,
        fileName: state.fileName,
        image: cv.toDataURL('image/png'),
        state: snapshot(),
    };
    const base = (state.fileName || 'proje').replace(/\.[^.]+$/, '');
    triggerDownload(new Blob([JSON.stringify(proj)], { type: 'application/json' }), `${base}.gridsplit.json`);
    toast('Proje kaydedildi.', 'success');
}

function loadProjectFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const proj = JSON.parse(reader.result);
            if (proj.app !== 'GridSplit Pro' || typeof proj.image !== 'string' || !proj.image.startsWith('data:image/') || !proj.state) {
                throw new Error('geçersiz');
            }
            const img = new Image();
            img.onload = () => setImageSource(img, img.naturalWidth, img.naturalHeight, proj.fileName || 'proje.png', { snapshot: proj.state });
            img.onerror = () => toast('Proje görseli okunamadı.', 'error');
            img.src = proj.image;
        } catch (_) {
            toast('Geçerli bir GridSplit proje dosyası değil.', 'error');
        }
    };
    reader.readAsText(file);
}

/* ---------------------------------------------------------
   Görsel işleme hattı: renk anahtarı → eşik → daraltma → defringe → yumuşatma
   --------------------------------------------------------- */
function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');

function processParams() {
    return {
        key: el.bgEnabled.checked,
        color: el.bgColor.value,
        tol: intVal(el.bgTol, 16),
        soft: intVal(el.bgSoft, 0),
        thr: intVal(el.edgeThr, 0),
        choke: intVal(el.edgeChoke, 0),
        feather: intVal(el.edgeFeather, 0),
        defringe: el.edgeDefringe.checked,
    };
}

let pipeRaf = 0;
function schedulePipeline() {
    cancelAnimationFrame(pipeRaf);
    pipeRaf = requestAnimationFrame(() => {
        if (!state.origData) return;
        applyPipeline();
        if (state.mode === 'auto' && !state.manual) recalc(true);
        else changed(true);
    });
}

function applyPipeline() {
    if (!state.origData) return;
    const p = processParams();
    const key = JSON.stringify(p);
    if (key === state.processKey) return;
    state.processKey = key;

    const { origData: o, imgW: w, imgH: h } = state;
    const any = p.key || p.thr || p.choke || p.feather || p.defringe;
    if (!any) { srcCtx.putImageData(o, 0, 0); return; }

    const d = new Uint8ClampedArray(o.data);
    const n = w * h;

    if (p.key) {
        const [kr, kg, kb] = hexToRgb(p.color);
        const t2 = p.tol * p.tol;
        const outer = p.tol + p.soft;
        const o2 = outer * outer;
        for (let i = 0; i < d.length; i += 4) {
            const dr = d[i] - kr, dg = d[i + 1] - kg, db = d[i + 2] - kb;
            const dist2 = dr * dr + dg * dg + db * db;
            if (dist2 <= t2) d[i + 3] = 0;
            else if (p.soft > 0 && dist2 < o2) {
                const f = (Math.sqrt(dist2) - p.tol) / p.soft;
                d[i + 3] = Math.min(d[i + 3], Math.round(255 * f));
            }
        }
    }
    if (p.thr) {
        for (let i = 3; i < d.length; i += 4) d[i] = d[i] < p.thr ? 0 : 255;
    }
    if (p.choke) {
        let a = new Uint8Array(n);
        for (let i = 0; i < n; i++) a[i] = d[i * 4 + 3];
        for (let it = 0; it < p.choke; it++) {
            const b = new Uint8Array(a);
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    const i = y * w + x;
                    let m = a[i];
                    if (x > 0 && a[i - 1] < m) m = a[i - 1];
                    if (x < w - 1 && a[i + 1] < m) m = a[i + 1];
                    if (y > 0 && a[i - w] < m) m = a[i - w];
                    if (y < h - 1 && a[i + w] < m) m = a[i + w];
                    b[i] = m;
                }
            }
            a = b;
        }
        for (let i = 0; i < n; i++) d[i * 4 + 3] = a[i];
    }
    if (p.defringe) {
        const src = new Uint8ClampedArray(d);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const i = (y * w + x) * 4;
                const al = src[i + 3];
                if (al === 0 || al === 255) continue;
                let r = 0, g = 0, b = 0, c = 0;
                for (let dy = -1; dy <= 1; dy++) {
                    const yy = y + dy;
                    if (yy < 0 || yy >= h) continue;
                    for (let dx = -1; dx <= 1; dx++) {
                        const xx = x + dx;
                        if (xx < 0 || xx >= w) continue;
                        const j = (yy * w + xx) * 4;
                        if (src[j + 3] === 255) { r += src[j]; g += src[j + 1]; b += src[j + 2]; c++; }
                    }
                }
                if (c) { d[i] = r / c; d[i + 1] = g / c; d[i + 2] = b / c; }
            }
        }
    }
    if (p.feather) {
        const r = p.feather;
        const a = new Float32Array(n), t = new Float32Array(n);
        for (let i = 0; i < n; i++) a[i] = d[i * 4 + 3];
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let s = 0, c = 0;
                for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < w) { s += a[y * w + xx]; c++; } }
                t[y * w + x] = s / c;
            }
        }
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let s = 0, c = 0;
                for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < h) { s += t[yy * w + x]; c++; } }
                d[(y * w + x) * 4 + 3] = Math.round(s / c);
            }
        }
    }
    srcCtx.putImageData(new ImageData(d, w, h), 0, 0);
}

/* ---------------------------------------------------------
   Kare hesaplama
   --------------------------------------------------------- */
let calcTimer = 0;
function recalc(immediate = false) {
    clearTimeout(calcTimer);
    const run = () => {
        const wasManual = state.manual;
        calculateCells();
        if (wasManual) toast('Elle yapılan kare düzenlemeleri sıfırlandı (Ctrl+Z ile geri alabilirsiniz).', 'info', 3600);
        changed(true);
    };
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
        if (state.mode === 'grid') {
            let cols = intVal(el.cols, 1, 1);
            let rows = intVal(el.rows, 1, 1);
            const availW = w - ox - (cols - 1) * sx;
            const availH = h - oy - (rows - 1) * sy;
            if (availW < cols || availH < rows) {
                note = 'Ofset/boşluk görsele sığmıyor.';
                cols = rows = 0;
            }
            const cwF = availW / (cols || 1), chF = availH / (rows || 1);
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
            const cols = Math.floor((w - ox + sx) / (cw + sx));
            const rows = Math.floor((h - oy + sy) / (ch + sy));
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const x = ox + c * (cw + sx), y = oy + r * (ch + sy);
                    if (x + cw <= w && y + ch <= h) cells.push({ x, y, w: cw, h: ch, col: c, row: r });
                }
            }
            if (!cells.length) note = 'Kare boyutu görselden büyük.';
        }
    }

    // Kimlik, ad ve pivot bilgisini konuma göre taşı
    const old = state.cells;
    cells.forEach((c, i) => {
        const o = old[i];
        if (o) { c.id = o.id; c.name = o.name; c.pivot = o.pivot; } else c.id = newId();
    });
    state.cells = cells;
    state.manual = false;
    state.note = note;
    reindex();
    pruneState();
}

/** Karelere satır/sütun atayıp okuma sırasına dizer. */
function readingOrder(list) {
    const sorted = [...list].sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2));
    const rowsArr = [];
    sorted.forEach((b) => {
        const cy = b.y + b.h / 2;
        const row = rowsArr[rowsArr.length - 1];
        if (row && Math.abs(cy - row.cy) <= Math.max(row.h, b.h) * 0.5) {
            row.items.push(b);
            row.cy = row.items.reduce((s, i) => s + i.y + i.h / 2, 0) / row.items.length;
            row.h = Math.max(row.h, b.h);
        } else {
            rowsArr.push({ items: [b], cy, h: b.h });
        }
    });
    const out = [];
    rowsArr.forEach((row, r) => {
        row.items.sort((a, b) => a.x - b.x).forEach((b, c) => { b.row = r; b.col = c; out.push(b); });
    });
    return out;
}

function afterCellsChanged() {
    const n = state.cells.length;
    const ex = state.excluded.size;
    let txt = n ? `${n} kare` : 'Kare yok';
    if (n && state.mode !== 'auto' && !state.manual) txt += ` • ${state.cells[0].w}×${state.cells[0].h} px`;
    if (state.manual) txt += ' • elle düzenlendi';
    if (state.note && !state.manual) txt += ` — ${state.note}`;
    el.cellStats.textContent = txt;
    el.cellStats.classList.toggle('warn', !!state.note && !state.manual);
    el.statusCells.textContent = `${n} kare${ex ? ` (${ex} dışlandı)` : ''}`;
    updateSelectionUI();
    drawOverlay();
    renderAnimList();
    buildFilmstripSoon();
}

/* ---- Otomatik sprite algılama ---- */
function detectSprites() {
    const w = state.imgW, h = state.imgH;
    const data = srcCtx.getImageData(0, 0, w, h).data;
    const tol = intVal(el.autoTol, 24);
    const minSize = intVal(el.autoMin, 8, 1);
    const gap = intVal(el.autoGap, 0);
    const pad = intVal(el.autoPad, 0);

    const fg = new Uint8Array(w * h);
    const hasAlpha = detectAlpha(data);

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
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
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

    boxes = boxes.filter((b) => b.area >= 2);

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

    const cells = boxes.map((b) => {
        const x0 = Math.max(0, b.x0 - pad), y0 = Math.max(0, b.y0 - pad);
        const x1 = Math.min(w, b.x1 + pad), y1 = Math.min(h, b.y1 + pad);
        return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, col: 0, row: 0 };
    });
    return readingOrder(cells);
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
const HANDLES = [['nw', 'n', 'ne'], ['w', null, 'e'], ['sw', 's', 'se']];
const HANDLE_CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };

function drawOverlay() {
    const w = el.overlay.width, h = el.overlay.height;
    ovCtx.clearRect(0, 0, w, h);
    if (!state.imgW) return;
    const z = state.zoom;
    const px = 1 / z;

    ovCtx.font = `600 ${11 * px}px Inter, sans-serif`;
    ovCtx.textBaseline = 'top';

    for (const cell of state.cells) {
        const ex = state.excluded.has(cell.id);
        const sel = state.selected.has(cell.id);
        const hov = state.hover === cell.id;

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

            // pivot artısı
            const p = pivotOf(cell);
            const cx = cell.x + p.x * cell.w, cy = cell.y + p.y * cell.h, L = 5 * px;
            ovCtx.strokeStyle = '#facc15';
            ovCtx.lineWidth = 1.5 * px;
            ovCtx.beginPath();
            ovCtx.moveTo(cx - L, cy); ovCtx.lineTo(cx + L, cy);
            ovCtx.moveTo(cx, cy - L); ovCtx.lineTo(cx, cy + L);
            ovCtx.stroke();
        }
        if (state.showLabels && cell.w * z >= 26 && cell.h * z >= 18) {
            const label = cell.name && cell.w * z >= 60 ? cell.name : String(cell.index + 1);
            const tx = cell.x + 4 * px, ty = cell.y + 3 * px;
            const tw = Math.min(ovCtx.measureText(label).width, cell.w - 8 * px);
            ovCtx.fillStyle = 'rgba(2, 6, 23, 0.7)';
            ovCtx.fillRect(tx - 2 * px, ty - 1 * px, tw + 4 * px, 15 * px);
            ovCtx.fillStyle = ex ? '#fca5a5' : '#e2e8f0';
            ovCtx.fillText(label, tx, ty, Math.max(1, cell.w - 8 * px));
        }
    }

    if (state.editMode) {
        const ac = cellOf(state.active);
        if (ac && state.selected.has(ac.id)) {
            const xs = [ac.x, ac.x + ac.w / 2, ac.x + ac.w];
            const ys = [ac.y, ac.y + ac.h / 2, ac.y + ac.h];
            const s = 6 * px;
            ovCtx.setLineDash([]);
            ovCtx.lineWidth = px;
            for (let iy = 0; iy < 3; iy++) {
                for (let ix = 0; ix < 3; ix++) {
                    if (!HANDLES[iy][ix]) continue;
                    ovCtx.fillStyle = '#fff';
                    ovCtx.strokeStyle = '#ec4899';
                    ovCtx.fillRect(xs[ix] - s / 2, ys[iy] - s / 2, s, s);
                    ovCtx.strokeRect(xs[ix] - s / 2, ys[iy] - s / 2, s, s);
                }
            }
        }
    }
    if (state.draft) {
        const d = state.draft;
        ovCtx.fillStyle = 'rgba(34, 197, 94, 0.2)';
        ovCtx.strokeStyle = '#22c55e';
        ovCtx.lineWidth = 1.5 * px;
        ovCtx.setLineDash([]);
        ovCtx.fillRect(d.x, d.y, d.w, d.h);
        ovCtx.strokeRect(d.x, d.y, d.w, d.h);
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
    const mod = ev && (ev.ctrlKey || ev.metaKey);
    if (!cell) {
        if (!ev || !(mod || ev.shiftKey)) { state.selected.clear(); state.active = -1; }
    } else if (ev && ev.shiftKey && cellOf(state.active)) {
        const ai = cellOf(state.active).index;
        const a = Math.min(ai, cell.index), b = Math.max(ai, cell.index);
        for (let i = a; i <= b; i++) state.selected.add(state.cells[i].id);
    } else if (mod) {
        if (state.selected.has(cell.id)) state.selected.delete(cell.id); else state.selected.add(cell.id);
        state.active = cell.id;
    } else {
        state.selected.clear();
        state.selected.add(cell.id);
        state.active = cell.id;
    }
    updateSelectionUI();
    drawOverlay();
}

function selectedCells() {
    return state.cells.filter((c) => state.selected.has(c.id));
}

function updateSelectionUI() {
    const n = state.selected.size;
    el.statusSel.textContent = `${n} seçili`;
    el.btnToggleExclude.disabled = n === 0;
    el.btnDeleteCells.disabled = n === 0;
    el.btnBatchName.disabled = n === 0;
    el.btnAnimCreate.disabled = n === 0;
    const allEx = n > 0 && [...state.selected].every((id) => state.excluded.has(id));
    el.btnToggleExclude.querySelector('i').className = allEx ? 'fa-solid fa-eye' : 'fa-solid fa-eye-slash';
    refreshInspector();
    updateFilmSelection();
    resetAnim(true);
}

function refreshInspector(keepInputs = false) {
    const cell = cellOf(state.active);
    const has = !!cell && state.selected.has(cell.id);
    el.btnDownloadCell.disabled = !has;
    el.btnCopyCell.disabled = !has;
    el.btnMoveLeft.disabled = !has;
    el.btnMoveRight.disabled = !has;
    ['cellName', 'cellX', 'cellY', 'cellW', 'cellH'].forEach((k) => { el[k].disabled = !has; });
    const pctx = el.preview.getContext('2d');

    if (!has) {
        el.preview.width = el.preview.height = 1;
        el.preview.style.width = el.preview.style.height = '1px';
        pctx.clearRect(0, 0, 1, 1);
        el.pivotDot.style.display = 'none';
        el.inspectorInfo.innerHTML = '<p class="muted">Bir kare seçmek için görsele tıklayın.</p>';
        if (!keepInputs) ['cellName', 'cellX', 'cellY', 'cellW', 'cellH'].forEach((k) => { el[k].value = ''; });
        el.pivotText.textContent = '–';
        return;
    }
    el.preview.width = cell.w;
    el.preview.height = cell.h;
    let s = Math.min(250 / cell.w, 140 / cell.h);
    if (s >= 1) s = Math.floor(s);
    el.preview.style.width = cell.w * s + 'px';
    el.preview.style.height = cell.h * s + 'px';
    pctx.clearRect(0, 0, cell.w, cell.h);
    pctx.drawImage(el.src, cell.x, cell.y, cell.w, cell.h, 0, 0, cell.w, cell.h);

    const p = pivotOf(cell);
    el.pivotDot.style.display = 'block';
    el.pivotDot.style.left = p.x * cell.w * s + 'px';
    el.pivotDot.style.top = p.y * cell.h * s + 'px';
    el.pivotText.textContent = `${round2(p.x)}, ${round2(p.y)}`;

    const ex = state.excluded.has(cell.id);
    el.inspectorInfo.innerHTML = `<p><strong>Kare:</strong> #${cell.index + 1} (sütun ${cell.col + 1}, satır ${cell.row + 1})${ex ? ' <span class="tag danger">dışlandı</span>' : ''}</p>`;
    if (!keepInputs) {
        el.cellName.value = cell.name || '';
        el.cellX.value = cell.x; el.cellY.value = cell.y;
        el.cellW.value = cell.w; el.cellH.value = cell.h;
    }
}

function toggleExcludeSelected() {
    if (!state.selected.size) return;
    const allEx = [...state.selected].every((id) => state.excluded.has(id));
    state.selected.forEach((id) => (allEx ? state.excluded.delete(id) : state.excluded.add(id)));
    changed();
}

function moveSelection(dx, dy) {
    if (!state.cells.length) return;
    const cur = cellOf(state.active);
    if (!cur) { selectCell(state.cells[0]); return; }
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
    if (target) { selectCell(target); scrollFilmTo(target.id); }
}

/* ---- Kare düzenleme ---- */
function markManual() { state.manual = true; }

/** Hafif güncelleme (sürükleme sırasında). */
function touchCells(keepInputs = true) {
    markManual();
    drawOverlay();
    refreshInspector(keepInputs);
    buildFilmstripSoon();
}

function nudgeSelection(dx, dy) {
    const list = selectedCells();
    if (!list.length) return;
    list.forEach((c) => {
        c.x = clamp(c.x + dx, 0, state.imgW - c.w);
        c.y = clamp(c.y + dy, 0, state.imgH - c.h);
    });
    touchCells(false);
    commit();
    afterCellsChanged();
}

function applyCellFields() {
    const c = cellOf(state.active);
    if (!c) return;
    const x = clamp(intVal(el.cellX, c.x), 0, state.imgW - 1);
    const y = clamp(intVal(el.cellY, c.y), 0, state.imgH - 1);
    c.x = x; c.y = y;
    c.w = clamp(intVal(el.cellW, c.w, 1), 1, state.imgW - x);
    c.h = clamp(intVal(el.cellH, c.h, 1), 1, state.imgH - y);
    touchCells(true);
    commit();
}

function deleteSelected() {
    if (!state.selected.size) return;
    const n = state.selected.size;
    state.cells = state.cells.filter((c) => !state.selected.has(c.id));
    state.selected.clear(); state.active = -1;
    markManual();
    reindex(); pruneState();
    changed();
    toast(`${n} kare silindi (Ctrl+Z ile geri alınabilir).`, 'info');
}

function moveCell(id, toIndex) {
    const c = cellOf(id);
    if (!c) return;
    toIndex = clamp(toIndex, 0, state.cells.length - 1);
    if (toIndex === c.index) return;
    state.cells.splice(c.index, 1);
    state.cells.splice(toIndex, 0, c);
    markManual();
    reindex();
    changed();
}

function sortReading() {
    if (!state.cells.length) return;
    state.cells = readingOrder(state.cells);
    markManual();
    reindex();
    changed();
    toast('Kareler okuma sırasına dizildi.', 'success', 2000);
}

function setPivotForSelection(fx, fy) {
    const list = selectedCells();
    if (!list.length) return;
    list.forEach((c) => { c.pivot = { x: fx, y: fy }; });
    changed();
}

function batchName() {
    const list = selectedCells();
    if (!list.length) return;
    let pat = el.batchPattern.value.trim() || 'sprite_{n}';
    if (!pat.includes('{n}')) pat += '_{n}';
    list.forEach((c, i) => { c.name = pat.replace('{n}', i + 1); });
    changed();
    toast(`${list.length} kare adlandırıldı.`, 'success', 2000);
}

/* ---------------------------------------------------------
   Pointer etkileşimi
   --------------------------------------------------------- */
const drag = { active: false, moved: false, mode: 'pan', sx: 0, sy: 0, px: 0, py: 0, button: 0, handle: null, orig: null, origs: [], x0: 0, y0: 0 };

function handleHit(cell, x, y) {
    const t = 7 / state.zoom;
    const xs = [cell.x, cell.x + cell.w / 2, cell.x + cell.w];
    const ys = [cell.y, cell.y + cell.h / 2, cell.y + cell.h];
    for (let iy = 0; iy < 3; iy++) {
        for (let ix = 0; ix < 3; ix++) {
            if (HANDLES[iy][ix] && Math.abs(x - xs[ix]) <= t && Math.abs(y - ys[iy]) <= t) return HANDLES[iy][ix];
        }
    }
    return null;
}

el.wrapper.addEventListener('pointerdown', (e) => {
    if (!state.imgW || (e.button !== 0 && e.button !== 1)) return;
    drag.active = true; drag.moved = false; drag.button = e.button; drag.mode = 'pan';
    drag.sx = e.clientX; drag.sy = e.clientY; drag.px = state.panX; drag.py = state.panY;
    const { x, y } = imageCoords(e.clientX, e.clientY);

    if (state.editMode && e.button === 0 && !state.pickingBg) {
        const ac = cellOf(state.active);
        const hnd = ac && state.selected.has(ac.id) ? handleHit(ac, x, y) : null;
        const c = cellAt(x, y);
        if (hnd) {
            drag.mode = 'resize'; drag.handle = hnd; drag.orig = { x: ac.x, y: ac.y, w: ac.w, h: ac.h };
        } else if (c && state.selected.has(c.id)) {
            drag.mode = 'move';
            drag.origs = selectedCells().map((s) => ({ c: s, x: s.x, y: s.y }));
        } else if (e.shiftKey && !c) {
            drag.mode = 'create'; drag.x0 = x; drag.y0 = y;
        }
    }
    el.wrapper.setPointerCapture(e.pointerId);
    if (e.button === 1) e.preventDefault();
});

el.wrapper.addEventListener('pointermove', (e) => {
    if (!state.imgW) return;
    if (drag.active) {
        const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
        if (!drag.moved && Math.hypot(dx, dy) > 4) {
            drag.moved = true;
            if (drag.mode === 'pan') el.wrapper.classList.add('panning');
        }
        if (drag.moved) {
            const idx = Math.round(dx / state.zoom), idy = Math.round(dy / state.zoom);
            if (drag.mode === 'pan') {
                state.panX = drag.px + dx; state.panY = drag.py + dy;
                applyView();
            } else if (drag.mode === 'move') {
                drag.origs.forEach((o) => {
                    o.c.x = clamp(o.x + idx, 0, state.imgW - o.c.w);
                    o.c.y = clamp(o.y + idy, 0, state.imgH - o.c.h);
                });
                touchCells(false);
            } else if (drag.mode === 'resize') {
                resizeActive(idx, idy);
                touchCells(false);
            } else if (drag.mode === 'create') {
                const { x, y } = imageCoords(e.clientX, e.clientY);
                const x0 = clamp(Math.round(Math.min(drag.x0, x)), 0, state.imgW);
                const y0 = clamp(Math.round(Math.min(drag.y0, y)), 0, state.imgH);
                const x1 = clamp(Math.round(Math.max(drag.x0, x)), 0, state.imgW);
                const y1 = clamp(Math.round(Math.max(drag.y0, y)), 0, state.imgH);
                state.draft = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
                drawOverlay();
            }
            return;
        }
    }
    const { x, y } = imageCoords(e.clientX, e.clientY);
    const inside = x >= 0 && y >= 0 && x < state.imgW && y < state.imgH;
    el.statusCoords.textContent = inside ? `X: ${Math.floor(x)}, Y: ${Math.floor(y)}` : 'X: –, Y: –';
    const c = inside ? cellAt(x, y) : null;
    const id = c ? c.id : -1;
    if (id !== state.hover) { state.hover = id; drawOverlay(); }

    let cursor = c ? 'pointer' : 'grab';
    if (state.pickingBg) cursor = 'crosshair';
    else if (state.editMode) {
        const ac = cellOf(state.active);
        const hnd = ac && state.selected.has(ac.id) ? handleHit(ac, x, y) : null;
        if (hnd) cursor = HANDLE_CURSOR[hnd];
        else if (c && state.selected.has(c.id)) cursor = 'move';
        else if (e.shiftKey && !c) cursor = 'crosshair';
    }
    el.wrapper.style.cursor = cursor;
});

function resizeActive(dx, dy) {
    const c = cellOf(state.active);
    if (!c) return;
    const o = drag.orig, hd = drag.handle;
    let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h;
    if (hd.includes('w')) x0 = clamp(o.x + dx, 0, x1 - 1);
    if (hd.includes('e')) x1 = clamp(x1 + dx, x0 + 1, state.imgW);
    if (hd.includes('n')) y0 = clamp(o.y + dy, 0, y1 - 1);
    if (hd.includes('s')) y1 = clamp(y1 + dy, y0 + 1, state.imgH);
    c.x = x0; c.y = y0; c.w = x1 - x0; c.h = y1 - y0;
}

el.wrapper.addEventListener('pointerup', (e) => {
    if (!drag.active) return;
    drag.active = false;
    el.wrapper.classList.remove('panning');

    if (drag.moved && drag.mode !== 'pan') {
        if (drag.mode === 'create') {
            const d = state.draft;
            state.draft = null;
            if (d && d.w >= 2 && d.h >= 2) {
                const cell = { id: newId(), x: d.x, y: d.y, w: d.w, h: d.h, col: 0, row: 0, name: undefined, pivot: null };
                state.cells.push(cell);
                markManual();
                reindex();
                state.selected.clear(); state.selected.add(cell.id); state.active = cell.id;
                changed();
            } else {
                drawOverlay();
            }
        } else {
            changed();
        }
        return;
    }
    if (drag.moved || drag.button !== 0) return;
    state.draft = null;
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
    schedulePipeline();
}

function setPicking(on) {
    state.pickingBg = on;
    el.btnPickBg.classList.toggle('active', on);
    el.wrapper.style.cursor = on ? 'crosshair' : '';
    if (on) toast('Görselde temizlenecek renge tıklayın.', 'info', 2200);
}

/* ---------------------------------------------------------
   Kare filmstrip (sürükle-bırak sıralama)
   --------------------------------------------------------- */
const FILM_LIMIT = 400;
let filmRaf = 0;
function buildFilmstripSoon() {
    cancelAnimationFrame(filmRaf);
    filmRaf = requestAnimationFrame(buildFilmstrip);
}

function buildFilmstrip() {
    const strip = el.filmItems;
    strip.textContent = '';
    if (!state.imgW || !state.showFilm) { el.film.classList.add('hidden'); return; }
    el.film.classList.remove('hidden');
    if (state.cells.length > FILM_LIMIT) {
        const p = document.createElement('p');
        p.className = 'muted small film-note';
        p.textContent = `Kare şeridi ${FILM_LIMIT}'den fazla karede gizlenir (${state.cells.length} kare).`;
        strip.appendChild(p);
        return;
    }
    const frag = document.createDocumentFragment();
    const T = 44;
    state.cells.forEach((c) => {
        const item = document.createElement('div');
        item.className = 'film-item';
        item.draggable = true;
        item.dataset.id = c.id;
        item.title = c.name || `#${c.index + 1}`;
        const cv = document.createElement('canvas');
        const s = Math.min(T / c.w, T / c.h);
        cv.width = Math.max(1, Math.round(c.w * s));
        cv.height = Math.max(1, Math.round(c.h * s));
        const cx = cv.getContext('2d');
        cx.imageSmoothingEnabled = s < 1;
        cx.drawImage(el.src, c.x, c.y, c.w, c.h, 0, 0, cv.width, cv.height);
        const lab = document.createElement('span');
        lab.textContent = c.name || (c.index + 1);
        item.append(cv, lab);
        frag.appendChild(item);
    });
    strip.appendChild(frag);
    updateFilmSelection();
}

function updateFilmSelection() {
    if (!el.filmItems.firstChild) return;
    for (const item of el.filmItems.children) {
        const id = Number(item.dataset.id);
        if (!item.dataset.id) continue;
        item.classList.toggle('sel', state.selected.has(id));
        item.classList.toggle('active', state.active === id);
        item.classList.toggle('ex', state.excluded.has(id));
    }
}

function scrollFilmTo(id) {
    const item = el.filmItems.querySelector(`[data-id="${id}"]`);
    if (item) item.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

let filmDragId = null;
el.filmItems.addEventListener('click', (e) => {
    const item = e.target.closest('.film-item');
    if (!item) return;
    selectCell(cellOf(Number(item.dataset.id)), e);
});
el.filmItems.addEventListener('dragstart', (e) => {
    const item = e.target.closest('.film-item');
    if (!item) return;
    filmDragId = Number(item.dataset.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-gridsplit-cell', String(filmDragId));
});
el.filmItems.addEventListener('dragover', (e) => {
    if (filmDragId === null) return;
    e.preventDefault();
    const item = e.target.closest('.film-item');
    el.filmItems.querySelectorAll('.drop-target').forEach((n) => n.classList.remove('drop-target'));
    if (item) item.classList.add('drop-target');
});
el.filmItems.addEventListener('dragleave', (e) => {
    if (!el.filmItems.contains(e.relatedTarget)) el.filmItems.querySelectorAll('.drop-target').forEach((n) => n.classList.remove('drop-target'));
});
el.filmItems.addEventListener('drop', (e) => {
    if (filmDragId === null) return;
    e.preventDefault();
    e.stopPropagation();
    const item = e.target.closest('.film-item');
    const id = filmDragId;
    filmDragId = null;
    el.filmItems.querySelectorAll('.drop-target').forEach((n) => n.classList.remove('drop-target'));
    if (item) moveCell(id, cellOf(Number(item.dataset.id)).index);
});
el.filmItems.addEventListener('dragend', () => { filmDragId = null; });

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
const baseName = () => safePrefix().replace(/[_\-\s]+$/, '') || 'sprites';

function cellName(cell, total) {
    const prefix = safePrefix();
    switch (el.naming.value) {
        case 'pad': return prefix + String(cell.index + 1).padStart(String(total).length, '0');
        case 'rowcol': return `${prefix}r${cell.row + 1}_c${cell.col + 1}`;
        default: return prefix + (cell.index + 1);
    }
}

function cellFileBase(cell) {
    if (cell.name) {
        const n = cell.name.replace(/[\\/:*?"<>|]/g, '_').trim();
        if (n) return n;
    }
    return cellName(cell, state.cells.length);
}

function uniqueNames(list) {
    const used = new Set();
    const map = new Map();
    list.forEach((c) => {
        const b = cellFileBase(c);
        let n = b, i = 2;
        while (used.has(n)) n = `${b}_${i++}`;
        used.add(n);
        map.set(c.id, n);
    });
    return map;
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
                    if (px < minX) minX = px;
                    if (px > maxX) maxX = px;
                    if (py < minY) minY = py;
                    if (py > maxY) maxY = py;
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

/** Kenar pikselini dışa doğru çoğaltarak çizer (tile bleeding önlemi). */
function drawExtruded(ctx, src, sx, sy, sw, sh, dx, dy, dw, dh, e) {
    ctx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
    if (!e) return;
    ctx.drawImage(src, sx, sy, 1, sh, dx - e, dy, e, dh);
    ctx.drawImage(src, sx + sw - 1, sy, 1, sh, dx + dw, dy, e, dh);
    ctx.drawImage(src, sx, sy, sw, 1, dx, dy - e, dw, e);
    ctx.drawImage(src, sx, sy + sh - 1, sw, 1, dx, dy + dh, dw, e);
    ctx.drawImage(src, sx, sy, 1, 1, dx - e, dy - e, e, e);
    ctx.drawImage(src, sx + sw - 1, sy, 1, 1, dx + dw, dy - e, e, e);
    ctx.drawImage(src, sx, sy + sh - 1, 1, 1, dx - e, dy + dh, e, e);
    ctx.drawImage(src, sx + sw - 1, sy + sh - 1, 1, 1, dx + dw, dy + dh, e, e);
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
    let list = state.cells.filter((c) => !state.excluded.has(c.id));
    if (el.optOnlySelected.checked && state.selected.size) list = list.filter((c) => state.selected.has(c.id));
    return list;
}

/** Dışa aktarılan karelere göre animasyon listesi (kare adlarıyla). */
function exportAnimations(names) {
    return state.animations
        .map((a) => ({
            name: a.name, fps: a.fps, loop: a.loop,
            frames: a.frames.filter((id) => names.has(id)).map((id) => names.get(id)),
        }))
        .filter((a) => a.frames.length);
}

async function downloadActiveCell() {
    const cell = cellOf(state.active);
    if (!cell) return;
    const opts = { ...exportOptions(), skipEmpty: false };
    const r = renderCell(cell, opts);
    const blob = await toBlob(r.canvas, opts.format);
    triggerDownload(blob, `${cellFileBase(cell)}.${extOf(opts.format)}`);
}

async function copyActiveCell() {
    const cell = cellOf(state.active);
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

function requireZip() {
    if (typeof JSZip === 'undefined') {
        toast('JSZip yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin.', 'error', 5000);
        return false;
    }
    return true;
}

function addEngineFiles(zip, engine, ctx) {
    Engines.build(engine, ctx).forEach((f) => zip.file(f.name, f.data));
}

async function finishZip(zip, fileBase) {
    const blob = await zip.generateAsync(
        { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } },
        (m) => { el.progressFill.style.width = m.percent.toFixed(0) + '%'; },
    );
    triggerDownload(blob, `${fileBase}_pack.zip`);
}

async function exportZip() {
    if (!state.imgW || !requireZip()) return;
    const list = getExportCells();
    if (!list.length) { toast('Aktarılacak kare yok.', 'error'); return; }

    const opts = exportOptions();
    const ext = extOf(opts.format);
    const engine = el.engine.value;
    const wantPngs = el.optPngs.checked || engine === 'none';
    const base = baseName();
    const names = uniqueNames(list);
    setBusy(true);
    try {
        const zip = new JSZip();
        const frames = [];
        const kept = new Map();
        for (let i = 0; i < list.length; i++) {
            const cell = list[i];
            const r = renderCell(cell, opts);
            if (r) {
                const name = names.get(cell.id);
                kept.set(cell.id, name);
                if (wantPngs) zip.file(`${name}.${ext}`, await toBlob(r.canvas, opts.format));
                const f = {
                    name, x: cell.x, y: cell.y, w: cell.w, h: cell.h, pivot: pivotOf(cell),
                };
                if (engine === 'json') {
                    f.filename = wantPngs ? `${name}.${ext}` : undefined;
                    f.index = cell.index + 1; f.col = cell.col + 1; f.row = cell.row + 1;
                    f.trimmed = opts.trim;
                    f.spriteSourceSize = { x: r.trimOff.x, y: r.trimOff.y, w: r.w, h: r.h };
                    f.sourceSize = { w: cell.w, h: cell.h };
                }
                frames.push(f);
            }
            setProgress(i + 1, list.length);
            if (i % 4 === 0) await nextFrame();
        }
        if (!frames.length) { toast('Tüm kareler boş olduğundan dosya üretilmedi.', 'error'); return; }

        if (engine !== 'none') {
            const sheetName = `${base}_sheet.png`;
            const ctx = {
                base, image: Engines.needsSheet(engine) ? sheetName : state.fileName,
                w: state.imgW, h: state.imgH, frames,
                animations: exportAnimations(kept),
                meta: { mode: state.mode, scale: opts.scale, trimmed: opts.trim },
            };
            if (Engines.needsSheet(engine)) zip.file(sheetName, await toBlob(el.src, 'image/png'));
            addEngineFiles(zip, engine, ctx);
        }
        setProgress(list.length, list.length, 'ZIP paketi oluşturuluyor...');
        await finishZip(zip, base);
        toast(`${frames.length} kare ZIP olarak indirildi.`, 'success');
    } catch (err) {
        console.error(err);
        toast('ZIP oluşturulurken hata oluştu.', 'error');
    } finally {
        setBusy(false);
    }
}

/** Kareleri düzenli tek bir sprite sheet'e paketler (extrude destekli). */
async function exportSheet() {
    if (!state.imgW) return;
    const list = getExportCells();
    if (!list.length) { toast('Aktarılacak kare yok.', 'error'); return; }
    const engine = el.engine.value;
    if (engine !== 'none' && !requireZip()) return;

    const opts = exportOptions();
    const names = uniqueNames(list);
    const rendered = [];
    for (const c of list) {
        const r = renderCell(c, opts);
        if (r) rendered.push({ cell: c, r, name: names.get(c.id) });
    }
    if (!rendered.length) { toast('Tüm kareler boş.', 'error'); return; }

    const e = intVal(el.extrude, 0);
    const slotW = Math.max(...rendered.map((q) => q.r.canvas.width)) + e * 2;
    const slotH = Math.max(...rendered.map((q) => q.r.canvas.height)) + e * 2;
    const cols = Math.ceil(Math.sqrt(rendered.length));
    const rows = Math.ceil(rendered.length / cols);
    if (cols * slotW > 16384 || rows * slotH > 16384) {
        toast('Sprite sheet çok büyük olurdu. Ölçeği düşürün.', 'error');
        return;
    }
    const sheet = document.createElement('canvas');
    sheet.width = cols * slotW; sheet.height = rows * slotH;
    const ctx = sheet.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (opts.format === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, sheet.width, sheet.height); }

    const frames = [];
    const kept = new Map();
    rendered.forEach((q, i) => {
        const cv = q.r.canvas;
        const x = (i % cols) * slotW + Math.floor((slotW - cv.width) / 2);
        const y = Math.floor(i / cols) * slotH + Math.floor((slotH - cv.height) / 2);
        drawExtruded(ctx, cv, 0, 0, cv.width, cv.height, x, y, cv.width, cv.height, e);
        frames.push({ name: q.name, x, y, w: cv.width, h: cv.height, pivot: pivotOf(q.cell) });
        kept.set(q.cell.id, q.name);
    });

    const base = baseName();
    const sheetFormat = engine === 'none' ? opts.format : 'image/png';
    const sheetName = `${base}_sheet_${cols}x${rows}.${extOf(sheetFormat)}`;
    const blob = await toBlob(sheet, sheetFormat);
    if (engine === 'none') {
        triggerDownload(blob, sheetName);
    } else {
        const zip = new JSZip();
        zip.file(sheetName, blob);
        addEngineFiles(zip, engine, {
            base, image: sheetName, w: sheet.width, h: sheet.height, frames,
            animations: exportAnimations(kept),
            meta: { scale: opts.scale, extrude: e },
        });
        await finishZip(zip, `${base}_sheet`);
    }
    toast(`Sprite sheet hazır: ${cols}×${rows} (hücre ${slotW}×${slotH}px${e ? `, extrude ${e}px` : ''})`, 'success');
}

async function exportProcessedImage() {
    if (!state.imgW) return;
    const blob = await toBlob(el.src, 'image/png');
    const base = (state.fileName || 'gorsel').replace(/\.[^.]+$/, '');
    triggerDownload(blob, `${base}_islenmis.png`);
}

/* ---------------------------------------------------------
   Animasyon: kaynak, önizleme, etiketler
   --------------------------------------------------------- */
const anim = { playing: false, frame: 0, last: 0, raf: 0, frames: [], layout: null };
const animById = (id) => state.animations.find((a) => a.id === id) || null;

function animFrames() {
    const a = animById(state.currentAnim);
    if (a) return a.frames.map(cellOf).filter(Boolean);
    if (state.selected.size >= 2) return selectedCells();
    return state.cells.filter((c) => !state.excluded.has(c.id));
}

/** Kareleri pivotlarına göre hizalayan ortak tuval boyutu. */
function animLayout(frames) {
    let L = 0, R = 0, T = 0, B = 0;
    frames.forEach((c) => {
        const p = pivotOf(c);
        L = Math.max(L, p.x * c.w); R = Math.max(R, (1 - p.x) * c.w);
        T = Math.max(T, p.y * c.h); B = Math.max(B, (1 - p.y) * c.h);
    });
    L = Math.ceil(L); R = Math.ceil(R); T = Math.ceil(T); B = Math.ceil(B);
    return { w: Math.max(1, L + R), h: Math.max(1, T + B), L, T };
}

function currentAnimFps() {
    const a = animById(state.currentAnim);
    return a ? a.fps : intVal(el.animFps, 8, 1);
}

function resetAnim(keepFrame = false) {
    anim.frames = animFrames();
    if (!keepFrame || anim.frame >= anim.frames.length) anim.frame = 0;
    const n = anim.frames.length;
    el.animPlay.disabled = n < 1;
    el.btnExportGif.disabled = n < 1;
    el.btnExportApng.disabled = n < 1;
    if (!n && anim.playing) toggleAnim(false);
    anim.layout = n ? animLayout(anim.frames) : null;
    if (n && (el.animCanvas.width !== anim.layout.w || el.animCanvas.height !== anim.layout.h)) {
        el.animCanvas.width = anim.layout.w;
        el.animCanvas.height = anim.layout.h;
    }
    const a = animById(state.currentAnim);
    el.animSourceLabel.textContent = a ? `Kaynak: “${a.name}” etiketi` : (state.selected.size >= 2 ? 'Kaynak: seçili kareler' : 'Kaynak: tüm kareler');
    el.btnAnimClear.classList.toggle('hidden', !a);
    drawAnimFrame();
}

function placeFrame(ctx, c, layout, scale = 1) {
    const p = pivotOf(c);
    const dx = Math.round(layout.L - p.x * c.w), dy = Math.round(layout.T - p.y * c.h);
    ctx.drawImage(el.src, c.x, c.y, c.w, c.h, dx * scale, dy * scale, c.w * scale, c.h * scale);
}

function drawAnimFrame() {
    const n = anim.frames.length;
    const c = el.animCanvas, ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    el.animFrameLabel.textContent = n ? `${anim.frame + 1}/${n}` : '0/0';
    if (!n) return;
    ctx.imageSmoothingEnabled = false;
    placeFrame(ctx, anim.frames[anim.frame], anim.layout);
}

function animLoop(t) {
    if (!anim.playing) return;
    if (t - anim.last >= 1000 / currentAnimFps()) {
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

function setCurrentAnim(id) {
    state.currentAnim = id;
    const a = animById(id);
    if (a) { el.animFps.value = a.fps; el.animFpsVal.textContent = a.fps; }
    resetAnim();
    renderAnimList();
    if (a && !anim.playing) toggleAnim(true);
}

function renderAnimList() {
    const box = el.animList;
    box.textContent = '';
    if (!state.animations.length) {
        box.innerHTML = '<p class="muted small">Henüz etiket yok. Kareleri seçip aşağıdan oluşturun.</p>';
        return;
    }
    state.animations.forEach((a) => {
        const row = document.createElement('div');
        row.className = 'anim-row' + (a.id === state.currentAnim ? ' current' : '');

        const name = document.createElement('input');
        name.type = 'text'; name.value = a.name; name.title = 'Etiket adı';
        name.addEventListener('change', () => { a.name = name.value.trim() || a.name; changed(); });

        const fps = document.createElement('input');
        fps.type = 'number'; fps.min = 1; fps.max = 60; fps.value = a.fps; fps.title = 'FPS';
        fps.addEventListener('change', () => {
            a.fps = clamp(parseInt(fps.value, 10) || 8, 1, 60);
            if (a.id === state.currentAnim) { el.animFps.value = Math.min(30, a.fps); el.animFpsVal.textContent = a.fps; }
            commit();
        });

        const loop = document.createElement('label');
        loop.className = 'check mini'; loop.title = 'Döngü';
        const lc = document.createElement('input');
        lc.type = 'checkbox'; lc.checked = a.loop;
        lc.addEventListener('change', () => { a.loop = lc.checked; commit(); });
        loop.append(lc, document.createTextNode('↻'));

        const count = document.createElement('span');
        count.className = 'muted small'; count.textContent = `${a.frames.length}k`;
        count.title = `${a.frames.length} kare`;

        const mk = (icon, title, fn) => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'icon-btn'; b.title = title;
            b.innerHTML = `<i class="fa-solid ${icon}"></i>`;
            b.addEventListener('click', fn);
            return b;
        };
        const play = mk(a.id === state.currentAnim ? 'fa-eye' : 'fa-play', 'Önizle', () => setCurrentAnim(a.id === state.currentAnim ? null : a.id));
        const assign = mk('fa-arrow-down-to-line', 'Kareleri seçimle değiştir', () => {
            if (!state.selected.size) { toast('Önce kareleri seçin.', 'error'); return; }
            a.frames = selectedCells().map((c) => c.id);
            changed();
        });
        const pick = mk('fa-object-group', 'Karelerini seç', () => {
            state.selected = new Set(a.frames);
            state.active = a.frames[0] ?? -1;
            updateSelectionUI(); drawOverlay();
        });
        const del = mk('fa-trash', 'Etiketi sil', () => {
            state.animations = state.animations.filter((x) => x.id !== a.id);
            if (state.currentAnim === a.id) state.currentAnim = null;
            changed();
        });
        row.append(name, fps, loop, count, play, pick, assign, del);
        box.appendChild(row);
    });
}

function createAnimation() {
    const list = selectedCells();
    if (!list.length) { toast('Önce kareleri seçin.', 'error'); return; }
    const name = el.animNewName.value.trim() || `anim${state.nextAnimId}`;
    const a = { id: state.nextAnimId++, name, frames: list.map((c) => c.id), fps: intVal(el.animFps, 8, 1), loop: true };
    state.animations.push(a);
    if (el.animNameCells.checked) list.forEach((c, i) => { c.name = `${name}_${i + 1}`; });
    el.animNewName.value = '';
    state.currentAnim = a.id;
    changed();
    toast(`“${name}” etiketi oluşturuldu (${list.length} kare).`, 'success', 2200);
}

/** GIF / APNG dışa aktarımı: pivot hizalı, seçili ölçekte. */
async function exportAnimation(kind) {
    const frames = animFrames();
    if (!frames.length) return;
    const layout = animLayout(frames);
    const s = clamp(parseInt(el.scale.value, 10) || 1, 1, 16);
    if (layout.w * s > 4096 || layout.h * s > 4096) { toast('Animasyon çok büyük, ölçeği düşürün.', 'error'); return; }
    const canvases = frames.map((c) => {
        const cv = document.createElement('canvas');
        cv.width = layout.w * s; cv.height = layout.h * s;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingEnabled = false;
        placeFrame(ctx, c, layout, s);
        return cv;
    });
    const a = animById(state.currentAnim);
    const fps = currentAnimFps();
    const loop = a ? a.loop : true;
    const base = (a ? a.name : baseName()).replace(/[\\/:*?"<>|]/g, '_');
    const btn = kind === 'gif' ? el.btnExportGif : el.btnExportApng;
    btn.disabled = true;
    try {
        await nextFrame();
        const blob = kind === 'gif' ? AnimExport.encodeGif(canvases, fps, loop) : await AnimExport.encodeApng(canvases, fps, loop);
        triggerDownload(blob, `${base}.${kind === 'gif' ? 'gif' : 'png'}`);
        toast(`${kind.toUpperCase()} indirildi (${frames.length} kare, ${fps} FPS).`, 'success');
    } catch (err) {
        console.error(err);
        toast(`${kind.toUpperCase()} oluşturulamadı: ${err.message}`, 'error', 5000);
    } finally {
        btn.disabled = false;
    }
}

/* ---------------------------------------------------------
   Mod ve UI
   --------------------------------------------------------- */
function updateModeUI(mode) {
    state.mode = mode;
    el.modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    el.gridParams.classList.toggle('hidden', mode !== 'grid');
    el.pixelParams.classList.toggle('hidden', mode !== 'pixel');
    el.autoParams.classList.toggle('hidden', mode !== 'auto');
}

function setMode(mode) {
    // Grid → Piksel geçişinde mevcut kare boyutunu taşı
    if (state.mode === 'grid' && mode === 'pixel' && state.cells.length && !state.manual) {
        el.cw.value = state.cells[0].w;
        el.ch.value = state.cells[0].h;
    }
    updateModeUI(mode);
    if (state.origData) {
        state.cells = [];
        reindex();
        state.selected.clear(); state.excluded.clear(); state.active = -1;
        state.animations = []; state.currentAnim = null;
        recalc(true);
    }
    saveSettings();
}

function setShowGrid(v) { state.showGrid = v; $('btnToggleGrid').classList.toggle('on', v); drawOverlay(); saveSettings(); }
function setShowLabels(v) { state.showLabels = v; $('btnToggleLabels').classList.toggle('on', v); drawOverlay(); saveSettings(); }
function setBg(idx) {
    state.bgIdx = (idx + BG_MODES.length) % BG_MODES.length;
    el.board.dataset.bg = BG_MODES[state.bgIdx];
    saveSettings();
}
function setEditMode(v) {
    state.editMode = v;
    el.btnEditMode.classList.toggle('on', v);
    el.wrapper.classList.toggle('editing', v);
    drawOverlay();
    if (v) toast('Düzenleme modu: kareyi sürükle/köşeden boyutlandır, Shift+sürükle ile yeni kare çiz.', 'info', 3500);
}
function setShowFilm(v) {
    state.showFilm = v;
    el.btnToggleFilm.classList.toggle('on', v);
    if (v && state.imgW) el.film.classList.remove('hidden'); else el.film.classList.add('hidden');
    buildFilmstripSoon();
    saveSettings();
}
function togglePanel() {
    el.sidePanel.classList.toggle('collapsed');
    $('btnTogglePanel').classList.toggle('on', !el.sidePanel.classList.contains('collapsed'));
}

function syncRangeLabels() {
    el.bgTolVal.textContent = el.bgTol.value;
    el.bgSoftVal.textContent = el.bgSoft.value;
    el.edgeChokeVal.textContent = el.edgeChoke.value;
    el.edgeThrVal.textContent = el.edgeThr.value;
    el.edgeFeatherVal.textContent = el.edgeFeather.value;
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
        handleFiles(el.fileInput.files);
        el.fileInput.value = '';
    });
    el.btnOpenProject.addEventListener('click', () => el.projectInput.click());
    el.projectInput.addEventListener('change', () => {
        if (el.projectInput.files[0]) loadProjectFile(el.projectInput.files[0]);
        el.projectInput.value = '';
    });
    el.btnSaveProject.addEventListener('click', saveProject);
    el.btnOpenPacker.addEventListener('click', () => Packer.open());

    // Sayfanın her yerine sürükle-bırak (yalnızca dosyalar)
    let dragDepth = 0;
    const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    window.addEventListener('dragenter', (e) => {
        if (!hasFiles(e) || Packer.isOpen()) return;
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
        if (Packer.isOpen()) return;
        handleFiles(e.dataTransfer.files);
    });

    window.addEventListener('paste', (e) => {
        if (Packer.isOpen()) return;
        const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
        if (item) { e.preventDefault(); loadFile(item.getAsFile()); }
    });

    el.modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

    LAYOUT_FIELDS.forEach((k) => {
        el[k].addEventListener('input', () => { recalc(); saveSettings(); });
    });

    document.querySelectorAll('#gridPresets .chip[data-cols]').forEach((b) => b.addEventListener('click', () => {
        el.cols.value = b.dataset.cols; el.rows.value = b.dataset.rows; recalc(true); saveSettings();
    }));
    $('btnSwapGrid').addEventListener('click', () => {
        [el.cols.value, el.rows.value] = [el.rows.value, el.cols.value]; recalc(true); saveSettings();
    });
    document.querySelectorAll('#pixelPresets .chip').forEach((b) => b.addEventListener('click', () => {
        el.cw.value = el.ch.value = b.dataset.size; recalc(true); saveSettings();
    }));

    // Arka plan / kenar işleme
    PROCESS_FIELDS.forEach((k) => el[k].addEventListener('input', () => { syncRangeLabels(); schedulePipeline(); }));
    el.btnPickBg.addEventListener('click', () => setPicking(!state.pickingBg));
    el.btnAutoBg.addEventListener('click', () => {
        if (!state.origData) return;
        const d = state.origData.data;
        el.bgColor.value = rgbToHex(d[0], d[1], d[2]);
        el.bgEnabled.checked = true;
        schedulePipeline();
    });

    // Dışa aktarma ayarları
    ['prefix', 'naming', 'format', 'scale', 'optTrim', 'optSkipEmpty', 'optPngs', 'engine', 'exportPad', 'extrude'].forEach((k) => {
        el[k].addEventListener('input', saveSettings);
        el[k].addEventListener('change', saveSettings);
    });
    el.btnExport.addEventListener('click', exportZip);
    el.btnExportSheet.addEventListener('click', exportSheet);
    el.btnExportImage.addEventListener('click', exportProcessedImage);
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
    el.btnUndo.addEventListener('click', undo);
    el.btnRedo.addEventListener('click', redo);
    el.btnEditMode.addEventListener('click', () => setEditMode(!state.editMode));
    el.btnToggleFilm.addEventListener('click', () => setShowFilm(!state.showFilm));

    // Panel: kare
    el.btnDownloadCell.addEventListener('click', downloadActiveCell);
    el.btnCopyCell.addEventListener('click', copyActiveCell);
    el.btnToggleExclude.addEventListener('click', toggleExcludeSelected);
    el.btnMoveLeft.addEventListener('click', () => { const c = cellOf(state.active); if (c) moveCell(c.id, c.index - 1); });
    el.btnMoveRight.addEventListener('click', () => { const c = cellOf(state.active); if (c) moveCell(c.id, c.index + 1); });
    el.btnSortReading.addEventListener('click', sortReading);
    el.btnDeleteCells.addEventListener('click', deleteSelected);
    ['cellX', 'cellY', 'cellW', 'cellH'].forEach((k) => el[k].addEventListener('input', applyCellFields));
    el.cellName.addEventListener('input', () => {
        const c = cellOf(state.active);
        if (!c) return;
        c.name = el.cellName.value.trim() || undefined;
        drawOverlay(); buildFilmstripSoon(); commit();
    });
    el.pivotGrid.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) setPivotForSelection(parseFloat(b.dataset.px), parseFloat(b.dataset.py));
    });
    el.previewStage.addEventListener('click', (e) => {
        const c = cellOf(state.active);
        if (!c) return;
        const r = el.preview.getBoundingClientRect();
        const fx = clamp(Math.round(((e.clientX - r.left) / r.width) * c.w), 0, c.w) / c.w;
        const fy = clamp(Math.round(((e.clientY - r.top) / r.height) * c.h), 0, c.h) / c.h;
        setPivotForSelection(fx, fy);
    });
    el.btnBatchName.addEventListener('click', batchName);
    el.btnClearNames.addEventListener('click', () => {
        selectedCells().forEach((c) => { c.name = undefined; });
        changed();
    });

    // Panel: animasyon
    el.animPlay.addEventListener('click', () => toggleAnim());
    el.animFps.addEventListener('input', () => {
        el.animFpsVal.textContent = el.animFps.value;
        const a = animById(state.currentAnim);
        if (a) { a.fps = intVal(el.animFps, 8, 1); renderAnimList(); commit(); }
    });
    el.btnAnimClear.addEventListener('click', () => setCurrentAnim(null));
    el.btnAnimCreate.addEventListener('click', createAnimation);
    el.animNewName.addEventListener('keydown', (e) => { if (e.key === 'Enter') createAnimation(); });
    el.btnExportGif.addEventListener('click', () => exportAnimation('gif'));
    el.btnExportApng.addEventListener('click', () => exportAnimation('apng'));

    window.addEventListener('keydown', onKeyDown);
}

function onKeyDown(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    const typing = (tag === 'input' && !['range', 'checkbox'].includes(e.target.type)) || tag === 'select' || tag === 'textarea';
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    if (e.key === 'Escape') {
        if (Packer.isOpen()) { Packer.close(); return; }
        if (!el.helpModal.classList.contains('hidden')) { el.helpModal.classList.add('hidden'); return; }
        if (state.pickingBg) { setPicking(false); return; }
        if (!typing) selectCell(null);
        return;
    }
    if (Packer.isOpen()) return;
    if (mod && e.key === 'Enter') { e.preventDefault(); exportZip(); return; }
    if (mod && key === 's') { e.preventDefault(); saveProject(); return; }
    if (typing) return;
    if (mod && key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && key === 'y') { e.preventDefault(); redo(); return; }
    if (mod && key === 'a') {
        if (!state.cells.length) return;
        e.preventDefault();
        state.cells.forEach((c) => state.selected.add(c.id));
        if (state.active < 0) state.active = state.cells[0].id;
        updateSelectionUI(); drawOverlay();
        return;
    }
    if (mod || e.altKey) return;

    const step = e.shiftKey ? 10 : 1;
    const arrow = (dx, dy) => {
        e.preventDefault();
        if (state.editMode && state.selected.size) nudgeSelection(dx * step, dy * step);
        else moveSelection(dx, dy);
    };
    switch (e.key) {
        case 'ArrowLeft': arrow(-1, 0); break;
        case 'ArrowRight': arrow(1, 0); break;
        case 'ArrowUp': arrow(0, -1); break;
        case 'ArrowDown': arrow(0, 1); break;
        case 'Delete':
            if (e.shiftKey) deleteSelected(); else toggleExcludeSelected();
            break;
        case 'x': case 'X': toggleExcludeSelected(); break;
        case 'g': case 'G': setShowGrid(!state.showGrid); break;
        case 'n': case 'N': setShowLabels(!state.showLabels); break;
        case 'b': case 'B': setBg(state.bgIdx + 1); break;
        case 'p': case 'P': togglePanel(); break;
        case 'e': case 'E': setEditMode(!state.editMode); break;
        case 't': case 'T': setShowFilm(!state.showFilm); break;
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
    syncRangeLabels();
    el.animFpsVal.textContent = el.animFps.value;
    $('btnToggleGrid').classList.toggle('on', state.showGrid);
    $('btnToggleLabels').classList.toggle('on', state.showLabels);
    $('btnTogglePanel').classList.add('on');
    el.btnToggleFilm.classList.toggle('on', state.showFilm);
    setBg(state.bgIdx);
    updateModeUI(state.mode);
    updateHistoryUI();
}

document.addEventListener('DOMContentLoaded', init);
