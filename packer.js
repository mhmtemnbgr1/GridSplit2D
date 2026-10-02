'use strict';

/* =========================================================
   Sprite Paketleyici (MaxRects, en iyi kısa kenar uyumu)
   Ayrı görselleri tek atlas'a dizer ve düzenleyicide açar.
   ========================================================= */
const Packer = (() => {
    const q = (id) => $(id);
    const ui = {
        modal: q('packerModal'), drop: q('packerDrop'), input: q('packerInput'), list: q('packerList'),
        pad: q('packPad'), extrude: q('packExtrude'), max: q('packMax'), sort: q('packSort'), pot: q('packPot'),
        stats: q('packerStats'), run: q('btnPackerRun'), clear: q('btnPackerClear'), close: q('btnClosePacker'),
    };
    const items = [];
    let uid = 1;

    const isOpen = () => !ui.modal.classList.contains('hidden');

    function open(files) {
        ui.modal.classList.remove('hidden');
        if (files && files.length) addFiles(files);
        else render();
    }
    function close() { ui.modal.classList.add('hidden'); }

    function loadImage(file) {
        return new Promise((resolve) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
                URL.revokeObjectURL(url);
                const c = document.createElement('canvas');
                c.width = img.naturalWidth; c.height = img.naturalHeight;
                c.getContext('2d').drawImage(img, 0, 0);
                resolve(c);
            };
            img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
            img.src = url;
        });
    }

    async function addFiles(files) {
        let failed = 0;
        for (const f of [...files]) {
            if (!f.type.startsWith('image/')) { failed++; continue; }
            const canvas = await loadImage(f);
            if (!canvas) { failed++; continue; }
            items.push({ id: uid++, name: f.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_'), canvas });
        }
        if (failed) toast(`${failed} dosya okunamadı.`, 'error');
        render();
    }

    function render() {
        ui.list.textContent = '';
        ui.run.disabled = items.length === 0;
        if (!items.length) {
            ui.list.innerHTML = '<p class="muted small">Henüz görsel eklenmedi.</p>';
            ui.stats.textContent = '—';
            return;
        }
        items.forEach((it) => {
            const row = document.createElement('div');
            row.className = 'packer-item';
            const th = document.createElement('canvas');
            const s = Math.min(32 / it.canvas.width, 32 / it.canvas.height);
            th.width = Math.max(1, Math.round(it.canvas.width * s));
            th.height = Math.max(1, Math.round(it.canvas.height * s));
            const tctx = th.getContext('2d');
            tctx.imageSmoothingEnabled = s < 1;
            tctx.drawImage(it.canvas, 0, 0, th.width, th.height);
            const name = document.createElement('input');
            name.type = 'text'; name.value = it.name;
            name.addEventListener('input', () => { it.name = name.value; });
            const size = document.createElement('span');
            size.className = 'muted small';
            size.textContent = `${it.canvas.width}×${it.canvas.height}`;
            const del = document.createElement('button');
            del.type = 'button'; del.className = 'icon-btn'; del.title = 'Kaldır';
            del.innerHTML = '<i class="fa-solid fa-xmark"></i>';
            del.addEventListener('click', () => { items.splice(items.indexOf(it), 1); render(); });
            row.append(th, name, size, del);
            ui.list.appendChild(row);
        });
        const area = items.reduce((s, i) => s + i.canvas.width * i.canvas.height, 0);
        ui.stats.textContent = `${items.length} görsel • toplam ${area.toLocaleString('tr-TR')} px²`;
    }

    /* ---- MaxRects ---- */
    function packInto(sizes, W, H) {
        let free = [{ x: 0, y: 0, w: W, h: H }];
        const out = [];
        for (const s of sizes) {
            let best = null, bShort = Infinity, bLong = Infinity;
            for (const f of free) {
                if (f.w >= s.w && f.h >= s.h) {
                    const short = Math.min(f.w - s.w, f.h - s.h);
                    const long = Math.max(f.w - s.w, f.h - s.h);
                    if (short < bShort || (short === bShort && long < bLong)) { best = f; bShort = short; bLong = long; }
                }
            }
            if (!best) return null;
            const place = { x: best.x, y: best.y, w: s.w, h: s.h };
            out.push(place);

            const next = [];
            for (const f of free) {
                if (place.x >= f.x + f.w || place.x + place.w <= f.x || place.y >= f.y + f.h || place.y + place.h <= f.y) {
                    next.push(f);
                    continue;
                }
                if (place.x > f.x) next.push({ x: f.x, y: f.y, w: place.x - f.x, h: f.h });
                if (place.x + place.w < f.x + f.w) next.push({ x: place.x + place.w, y: f.y, w: f.x + f.w - place.x - place.w, h: f.h });
                if (place.y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: place.y - f.y });
                if (place.y + place.h < f.y + f.h) next.push({ x: f.x, y: place.y + place.h, w: f.w, h: f.y + f.h - place.y - place.h });
            }
            free = next.filter((a, i) => !next.some((b, j) => i !== j
                && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
                && (a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h || i > j)));
        }
        return out;
    }

    const nextPot = (v) => { let p = 1; while (p < v) p <<= 1; return p; };

    function findLayout(sizes, maxSize, pot) {
        const maxW = Math.max(...sizes.map((s) => s.w)), maxH = Math.max(...sizes.map((s) => s.h));
        if (maxW > maxSize || maxH > maxSize) return null;
        const area = sizes.reduce((s, i) => s + i.w * i.h, 0);

        const cands = [];
        if (pot) {
            for (let w = nextPot(maxW); w <= maxSize; w <<= 1) {
                for (let h = nextPot(maxH); h <= maxSize; h <<= 1) {
                    if (w * h >= area) cands.push([w, h]);
                }
            }
            cands.sort((a, b) => a[0] * a[1] - b[0] * b[1] || Math.abs(a[0] - a[1]) - Math.abs(b[0] - b[1]));
        } else {
            let side = Math.max(maxW, maxH, Math.ceil(Math.sqrt(area / 0.9)));
            while (side <= maxSize) {
                cands.push([Math.max(maxW, side), Math.max(maxH, side)]);
                if (side === maxSize) break;
                side = Math.min(maxSize, Math.ceil(side * 1.04) + 1);
            }
        }
        for (const [W, H] of cands) {
            const placed = packInto(sizes, W, H);
            if (placed) return { W, H, placed };
        }
        return null;
    }

    function run() {
        if (!items.length) return;
        const pad = intVal(ui.pad, 0), ext = intVal(ui.extrude, 0);
        const maxSize = parseInt(ui.max.value, 10);
        const pot = ui.pot.checked;

        let order = [...items];
        if (ui.sort.value === 'name') order.sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true }));
        else if (ui.sort.value === 'area') order.sort((a, b) => b.canvas.width * b.canvas.height - a.canvas.width * a.canvas.height);
        else order.sort((a, b) => b.canvas.height - a.canvas.height || b.canvas.width - a.canvas.width);

        const sizes = order.map((it) => ({ w: it.canvas.width + ext * 2 + pad, h: it.canvas.height + ext * 2 + pad }));
        const layout = findLayout(sizes, maxSize, pot);
        if (!layout) {
            ui.stats.textContent = `Sığmadı: ${maxSize}×${maxSize} içine paketlenemedi. Maks. boyutu artırın veya boşluğu azaltın.`;
            ui.stats.classList.add('warn');
            toast('Görseller seçilen boyuta sığmadı.', 'error');
            return;
        }
        ui.stats.classList.remove('warn');

        let W = layout.W, H = layout.H;
        if (!pot) {
            W = Math.max(...layout.placed.map((p) => p.x + p.w - pad));
            H = Math.max(...layout.placed.map((p) => p.y + p.h - pad));
        }
        const atlas = document.createElement('canvas');
        atlas.width = W; atlas.height = H;
        const ctx = atlas.getContext('2d');
        ctx.imageSmoothingEnabled = false;

        const cells = [];
        order.forEach((it, i) => {
            const p = layout.placed[i];
            const x = p.x + ext, y = p.y + ext;
            drawExtruded(ctx, it.canvas, 0, 0, it.canvas.width, it.canvas.height, x, y, it.canvas.width, it.canvas.height, ext);
            cells.push({ x, y, w: it.canvas.width, h: it.canvas.height, col: i, row: 0, name: it.name || undefined, pivot: null });
        });

        const used = layout.placed.reduce((s, p, i) => s + order[i].canvas.width * order[i].canvas.height, 0);
        const fill = Math.round((used / (W * H)) * 100);
        ui.stats.textContent = `Atlas ${W}×${H} • doluluk %${fill}`;
        close();
        loadPackedAtlas(atlas, cells, 'atlas.png');
        toast(`${items.length} görsel ${W}×${H} atlas'a paketlendi (%${fill} dolu).`, 'success', 4000);
    }

    /* ---- olaylar ---- */
    ui.drop.addEventListener('click', () => ui.input.click());
    ui.drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ui.input.click(); } });
    ui.input.addEventListener('change', () => { addFiles(ui.input.files); ui.input.value = ''; });
    ui.drop.addEventListener('dragover', (e) => { e.preventDefault(); ui.drop.classList.add('dragover'); });
    ui.drop.addEventListener('dragleave', () => ui.drop.classList.remove('dragover'));
    ui.drop.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        ui.drop.classList.remove('dragover');
        addFiles(e.dataTransfer.files);
    });
    ui.modal.addEventListener('dragover', (e) => e.preventDefault());
    ui.modal.addEventListener('drop', (e) => { e.preventDefault(); addFiles(e.dataTransfer.files); });
    ui.clear.addEventListener('click', () => { items.length = 0; render(); });
    ui.close.addEventListener('click', close);
    ui.modal.addEventListener('click', (e) => { if (e.target === ui.modal) close(); });
    ui.run.addEventListener('click', run);

    return { open, close, isOpen, addFiles };
})();
