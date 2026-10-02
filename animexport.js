'use strict';

/* =========================================================
   GIF ve APNG kodlayıcıları (harici kütüphane yok)
   Girdi: aynı boyutlu canvas dizisi
   ========================================================= */
const AnimExport = (() => {
    /* ---------------- GIF ---------------- */
    function buildPalette(datas, maxColors) {
        let total = 0;
        datas.forEach((d) => { total += d.length / 4; });
        const stride = Math.max(1, Math.floor(total / 200000));
        const hist = new Map();
        datas.forEach((d) => {
            for (let i = 0; i < d.length; i += 4 * stride) {
                if (d[i + 3] < 128) continue;
                const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
                hist.set(k, (hist.get(k) || 0) + 1);
            }
        });
        const entries = [...hist];
        if (entries.length <= maxColors) {
            return entries.map(([k]) => [(k >> 16) & 255, (k >> 8) & 255, k & 255]);
        }
        return medianCut(entries, maxColors);
    }

    function medianCut(entries, maxColors) {
        const mkBox = (items) => {
            let mn = [255, 255, 255], mx = [0, 0, 0];
            items.forEach(([k]) => {
                const c = [(k >> 16) & 255, (k >> 8) & 255, k & 255];
                for (let i = 0; i < 3; i++) { if (c[i] < mn[i]) mn[i] = c[i]; if (c[i] > mx[i]) mx[i] = c[i]; }
            });
            const r = [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]];
            const ch = r[0] >= r[1] && r[0] >= r[2] ? 0 : (r[1] >= r[2] ? 1 : 2);
            return { items, ch, range: r[ch] };
        };
        const shift = [16, 8, 0];
        const boxes = [mkBox(entries)];
        while (boxes.length < maxColors) {
            let bi = -1, best = 0;
            boxes.forEach((b, i) => { if (b.items.length > 1 && b.range > best) { best = b.range; bi = i; } });
            if (bi < 0) break;
            const b = boxes[bi];
            const s = shift[b.ch];
            b.items.sort((p, q) => ((p[0] >> s) & 255) - ((q[0] >> s) & 255));
            let sum = 0;
            b.items.forEach((it) => { sum += it[1]; });
            let acc = 0, cut = 1;
            for (let i = 0; i < b.items.length - 1; i++) {
                acc += b.items[i][1];
                cut = i + 1;
                if (acc >= sum / 2) break;
            }
            boxes.splice(bi, 1, mkBox(b.items.slice(0, cut)), mkBox(b.items.slice(cut)));
        }
        return boxes.map((b) => {
            let r = 0, g = 0, bl = 0, n = 0;
            b.items.forEach(([k, c]) => {
                r += ((k >> 16) & 255) * c; g += ((k >> 8) & 255) * c; bl += (k & 255) * c; n += c;
            });
            return [Math.round(r / n), Math.round(g / n), Math.round(bl / n)];
        });
    }

    function lzw(minSize, px) {
        const clear = 1 << minSize, eoi = clear + 1;
        let next = eoi + 1, size = minSize + 1, maxcode = (1 << size) - 1;
        const out = [];
        let cur = 0, bits = 0;
        const emit = (code) => {
            cur |= code << bits;
            bits += size;
            while (bits >= 8) { out.push(cur & 255); cur >>>= 8; bits -= 8; }
            if (next > maxcode && size < 12) { size++; maxcode = (1 << size) - 1; }
        };
        let dict = new Map();
        emit(clear);
        let prefix = px[0];
        for (let i = 1; i < px.length; i++) {
            const k = px[i];
            const key = (prefix << 8) | k;
            const v = dict.get(key);
            if (v !== undefined) { prefix = v; continue; }
            emit(prefix);
            if (next < 4096) {
                dict.set(key, next++);
            } else {
                emit(clear);
                dict = new Map();
                next = eoi + 1; size = minSize + 1; maxcode = (1 << size) - 1;
            }
            prefix = k;
        }
        emit(prefix);
        emit(eoi);
        if (bits > 0) out.push(cur & 255);
        return out;
    }

    function encodeGif(canvases, fps, loop) {
        const w = canvases[0].width, h = canvases[0].height;
        const datas = canvases.map((c) => c.getContext('2d').getImageData(0, 0, w, h).data);
        const hasTrans = datas.some((d) => { for (let i = 3; i < d.length; i += 4) if (d[i] < 128) return true; return false; });
        const off = hasTrans ? 1 : 0;
        const pal = buildPalette(datas, 256 - off);

        const cache = new Map();
        const nearest = (r, g, b) => {
            const key = (r << 16) | (g << 8) | b;
            let v = cache.get(key);
            if (v !== undefined) return v;
            let best = 0, bd = Infinity;
            for (let i = 0; i < pal.length; i++) {
                const dr = pal[i][0] - r, dg = pal[i][1] - g, db = pal[i][2] - b;
                const d = dr * dr + dg * dg + db * db;
                if (d < bd) { bd = d; best = i; if (!d) break; }
            }
            v = best + off;
            cache.set(key, v);
            return v;
        };

        const bytes = [];
        const w16 = (v) => bytes.push(v & 255, (v >> 8) & 255);
        'GIF89a'.split('').forEach((ch) => bytes.push(ch.charCodeAt(0)));
        w16(w); w16(h);
        bytes.push(0xF7, 0, 0);
        for (let i = 0; i < 256; i++) {
            const c = i - off >= 0 && pal[i - off] ? pal[i - off] : [0, 0, 0];
            bytes.push(c[0], c[1], c[2]);
        }
        if (loop) {
            bytes.push(0x21, 0xFF, 0x0B);
            'NETSCAPE2.0'.split('').forEach((ch) => bytes.push(ch.charCodeAt(0)));
            bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);
        }
        const delay = Math.max(2, Math.round(100 / fps));
        datas.forEach((d) => {
            bytes.push(0x21, 0xF9, 0x04, (hasTrans ? 0x08 : 0x00) | (hasTrans ? 1 : 0), delay & 255, (delay >> 8) & 255, 0, 0);
            bytes.push(0x2C); w16(0); w16(0); w16(w); w16(h); bytes.push(0);
            const idx = new Uint8Array(w * h);
            for (let i = 0, p = 0; i < d.length; i += 4, p++) {
                idx[p] = d[i + 3] < 128 ? 0 : nearest(d[i], d[i + 1], d[i + 2]);
            }
            bytes.push(8);
            const data = lzw(8, idx);
            for (let i = 0; i < data.length; i += 255) {
                const n = Math.min(255, data.length - i);
                bytes.push(n);
                for (let j = 0; j < n; j++) bytes.push(data[i + j]);
            }
            bytes.push(0);
        });
        bytes.push(0x3B);
        return new Blob([new Uint8Array(bytes)], { type: 'image/gif' });
    }

    /* ---------------- APNG ---------------- */
    const crcTable = (() => {
        const t = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
            t[n] = c >>> 0;
        }
        return t;
    })();
    function crc32(buf) {
        let c = 0xFFFFFFFF;
        for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }

    function chunk(type, data) {
        const out = new Uint8Array(12 + data.length);
        const dv = new DataView(out.buffer);
        dv.setUint32(0, data.length);
        for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
        out.set(data, 8);
        dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
        return out;
    }

    function parsePng(buf) {
        const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        let pos = 8, ihdr = null;
        const idat = [];
        while (pos < buf.length) {
            const len = dv.getUint32(pos);
            const type = String.fromCharCode(buf[pos + 4], buf[pos + 5], buf[pos + 6], buf[pos + 7]);
            const data = buf.subarray(pos + 8, pos + 8 + len);
            if (type === 'IHDR') ihdr = data.slice();
            else if (type === 'IDAT') idat.push(data);
            pos += 12 + len;
        }
        let n = 0;
        idat.forEach((d) => { n += d.length; });
        const all = new Uint8Array(n);
        let o = 0;
        idat.forEach((d) => { all.set(d, o); o += d.length; });
        return { ihdr, idat: all };
    }

    const toBlob = (c) => new Promise((r) => c.toBlob(r, 'image/png'));

    async function encodeApng(canvases, fps, loop) {
        const w = canvases[0].width, h = canvases[0].height;
        const parts = [];
        const frames = [];
        for (const c of canvases) {
            const b = new Uint8Array(await (await toBlob(c)).arrayBuffer());
            frames.push(parsePng(b));
        }
        const ref = frames[0].ihdr;
        for (const f of frames) {
            if (f.ihdr.length !== ref.length || f.ihdr.some((v, i) => v !== ref[i])) {
                throw new Error('APNG kareleri farklı PNG biçiminde kodlandı.');
            }
        }
        parts.push(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]));
        parts.push(chunk('IHDR', ref));
        const ac = new DataView(new ArrayBuffer(8));
        ac.setUint32(0, frames.length);
        ac.setUint32(4, loop ? 0 : 1);
        parts.push(chunk('acTL', new Uint8Array(ac.buffer)));
        let seq = 0;
        const den = Math.max(1, Math.round(fps));
        frames.forEach((f, i) => {
            const fc = new DataView(new ArrayBuffer(26));
            fc.setUint32(0, seq++);
            fc.setUint32(4, w); fc.setUint32(8, h); fc.setUint32(12, 0); fc.setUint32(16, 0);
            fc.setUint16(20, 1); fc.setUint16(22, den);
            fc.setUint8(24, 1);   // dispose: arka plana
            fc.setUint8(25, 0);   // blend: source
            parts.push(chunk('fcTL', new Uint8Array(fc.buffer)));
            if (i === 0) {
                parts.push(chunk('IDAT', f.idat));
            } else {
                const d = new Uint8Array(4 + f.idat.length);
                new DataView(d.buffer).setUint32(0, seq++);
                d.set(f.idat, 4);
                parts.push(chunk('fdAT', d));
            }
        });
        parts.push(chunk('IEND', new Uint8Array(0)));
        return new Blob(parts, { type: 'image/png' });
    }

    return { encodeGif, encodeApng };
})();
