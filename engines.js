'use strict';

/* =========================================================
   Motor / veri çıktıları
   ctx = {
     image: 'sheet.png', w, h, base: 'sprites',
     frames: [{ name, x, y, w, h, pivot:{x,y}, ...extra }],
     animations: [{ name, frames:[frameName], fps, loop }],
     meta: {}
   }
   Dönüş: [{ name, data }]
   ========================================================= */
const Engines = (() => {
    const rnd = (v) => Math.round(v * 10000) / 10000;
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const pv = (f) => f.pivot || { x: 0.5, y: 0.5 };
    const anims = (ctx) => (ctx.animations || []).filter((a) => a.frames.length);
    const json = (o) => JSON.stringify(o, null, 2);

    function generic(ctx) {
        return [{
            name: `${ctx.base}_atlas.json`,
            data: json({
                meta: { app: 'GridSplit Pro', image: ctx.image, size: { w: ctx.w, h: ctx.h }, ...(ctx.meta || {}) },
                frames: ctx.frames.map((f) => ({ ...f, pivot: pv(f) })),
                animations: anims(ctx),
            }),
        }];
    }

    // Phaser 3: JSON Hash atlas + anims JSON
    function phaser(ctx) {
        const frames = {};
        ctx.frames.forEach((f) => {
            frames[f.name] = {
                frame: { x: f.x, y: f.y, w: f.w, h: f.h },
                rotated: false,
                trimmed: false,
                spriteSourceSize: { x: 0, y: 0, w: f.w, h: f.h },
                sourceSize: { w: f.w, h: f.h },
                pivot: pv(f),
            };
        });
        const out = [{
            name: `${ctx.base}_phaser.json`,
            data: json({
                frames,
                meta: { app: 'GridSplit Pro', version: '2', image: ctx.image, format: 'RGBA8888', size: { w: ctx.w, h: ctx.h }, scale: '1' },
            }),
        }];
        const a = anims(ctx);
        if (a.length) {
            out.push({
                name: `${ctx.base}_phaser_anims.json`,
                data: json({
                    anims: a.map((an) => ({
                        key: an.name,
                        type: 'frame',
                        frames: an.frames.map((n) => ({ key: ctx.base, frame: n })),
                        frameRate: an.fps,
                        repeat: an.loop ? -1 : 0,
                    })),
                    globalTimeScale: 1,
                }),
            });
        }
        return out;
    }

    // Godot 4: SpriteFrames (.tres) — AtlasTexture alt kaynakları
    function godot(ctx) {
        let list = anims(ctx);
        if (!list.length) list = [{ name: 'default', frames: ctx.frames.map((f) => f.name), fps: 8, loop: true }];
        const byName = new Map(ctx.frames.map((f) => [f.name, f]));
        const subs = [];       // [id, frame]
        const subId = new Map();
        const need = (n) => {
            if (!subId.has(n)) { subId.set(n, subs.length); subs.push(byName.get(n)); }
            return subId.get(n);
        };
        const animBlocks = list.map((an) => {
            const fr = an.frames.filter((n) => byName.has(n)).map((n) =>
                `{\n"duration": 1.0,\n"texture": SubResource("AtlasTexture_${need(n)}")\n}`);
            return `{\n"frames": [${fr.join(', ')}],\n"loop": ${an.loop ? 'true' : 'false'},\n"name": &"${an.name.replace(/"/g, '')}",\n"speed": ${an.fps}.0\n}`;
        });
        const lines = [];
        lines.push(`[gd_resource type="SpriteFrames" load_steps=${subs.length + 2} format=3]`, '');
        lines.push(`[ext_resource type="Texture2D" path="res://${ctx.image}" id="1_sheet"]`, '');
        subs.forEach((f, i) => {
            lines.push(`[sub_resource type="AtlasTexture" id="AtlasTexture_${i}"]`);
            lines.push('atlas = ExtResource("1_sheet")');
            lines.push(`region = Rect2(${f.x}, ${f.y}, ${f.w}, ${f.h})`, '');
        });
        lines.push('[resource]');
        lines.push(`animations = [${animBlocks.join(', ')}]`, '');
        return [{ name: `${ctx.base}.tres`, data: lines.join('\n') }];
    }

    // Unity: Editor dilimleme + AnimationClip üretim scripti
    function unity(ctx) {
        const cs = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
        const fl = (v) => rnd(v).toString() + 'f';
        const frames = ctx.frames.map((f) => {
            const p = pv(f);
            return `        new F("${cs(f.name)}", ${f.x}, ${f.y}, ${f.w}, ${f.h}, ${fl(p.x)}, ${fl(1 - p.y)}),`;
        }).join('\n');
        const list = anims(ctx);
        const animLines = list.map((a) =>
            `        new A("${cs(a.name)}", ${a.fps}f, ${a.loop ? 'true' : 'false'}, new[] { ${a.frames.map((n) => `"${cs(n)}"`).join(', ')} }),`
        ).join('\n');
        const cls = 'GridSplitSlicer_' + ctx.base.replace(/[^A-Za-z0-9_]/g, '_');
        const code = `#if UNITY_EDITOR
// GridSplit Pro tarafından üretildi.
// Kullanım: bu dosyayı projenizde bir "Editor" klasörüne koyun, "${ctx.image}" görselini Assets'e ekleyin,
// görseli Project penceresinde seçip  Assets > GridSplit > Slice Selected Texture  menüsünü çalıştırın.
using System.Collections.Generic;
using System.Linq;
using UnityEditor;
using UnityEngine;

public static class ${cls}
{
    struct F { public string n; public int x, y, w, h; public float px, py;
        public F(string n, int x, int y, int w, int h, float px, float py) { this.n = n; this.x = x; this.y = y; this.w = w; this.h = h; this.px = px; this.py = py; } }
    struct A { public string n; public float fps; public bool loop; public string[] f;
        public A(string n, float fps, bool loop, string[] f) { this.n = n; this.fps = fps; this.loop = loop; this.f = f; } }

    const int SheetHeight = ${ctx.h};

    static readonly F[] Frames = new[]
    {
${frames}
    };

    static readonly A[] Anims = new A[]
    {
${animLines}
    };

    [MenuItem("Assets/GridSplit/Slice Selected Texture")]
    static void Slice()
    {
        var tex = Selection.activeObject as Texture2D;
        if (tex == null) { Debug.LogError("Önce sprite sheet görselini seçin."); return; }
        string path = AssetDatabase.GetAssetPath(tex);
        var imp = (TextureImporter)AssetImporter.GetAtPath(path);
        imp.textureType = TextureImporterType.Sprite;
        imp.spriteImportMode = SpriteImportMode.Multiple;

        var metas = new List<SpriteMetaData>();
        foreach (var f in Frames)
        {
            metas.Add(new SpriteMetaData
            {
                name = f.n,
                rect = new Rect(f.x, SheetHeight - f.y - f.h, f.w, f.h),
                alignment = (int)SpriteAlignment.Custom,
                pivot = new Vector2(f.px, f.py)
            });
        }
#pragma warning disable 618
        imp.spritesheet = metas.ToArray();
#pragma warning restore 618
        EditorUtility.SetDirty(imp);
        imp.SaveAndReimport();

        MakeClips(path);
        Debug.Log("GridSplit: " + Frames.Length + " sprite dilimlendi.");
    }

    static void MakeClips(string path)
    {
        if (Anims.Length == 0) return;
        var sprites = AssetDatabase.LoadAllAssetRepresentationsAtPath(path).OfType<Sprite>().ToDictionary(s => s.name, s => s);
        string dir = System.IO.Path.GetDirectoryName(path);
        foreach (var a in Anims)
        {
            var clip = new AnimationClip { frameRate = a.fps };
            var binding = EditorCurveBinding.PPtrCurve("", typeof(SpriteRenderer), "m_Sprite");
            var keys = a.f.Where(sprites.ContainsKey).Select((n, i) => new ObjectReferenceKeyframe { time = i / a.fps, value = sprites[n] }).ToArray();
            AnimationUtility.SetObjectReferenceCurve(clip, binding, keys);
            var s = AnimationUtility.GetAnimationClipSettings(clip);
            s.loopTime = a.loop;
            AnimationUtility.SetAnimationClipSettings(clip, s);
            AssetDatabase.CreateAsset(clip, dir + "/" + a.n + ".anim");
        }
        AssetDatabase.SaveAssets();
    }
}
#endif
`;
        return [{ name: `${ctx.base}_UnitySlicer.cs`, data: code }];
    }

    // Starling / Sparrow TextureAtlas XML
    function xml(ctx) {
        const L = ['<?xml version="1.0" encoding="UTF-8"?>', `<TextureAtlas imagePath="${esc(ctx.image)}" width="${ctx.w}" height="${ctx.h}">`];
        ctx.frames.forEach((f) => {
            const p = pv(f);
            L.push(`  <SubTexture name="${esc(f.name)}" x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" pivotX="${rnd(p.x)}" pivotY="${rnd(p.y)}"/>`);
        });
        anims(ctx).forEach((a) => {
            L.push(`  <Animation name="${esc(a.name)}" fps="${a.fps}" loop="${a.loop ? 'true' : 'false'}">`);
            a.frames.forEach((n) => L.push(`    <Frame ref="${esc(n)}"/>`));
            L.push('  </Animation>');
        });
        L.push('</TextureAtlas>', '');
        return [{ name: `${ctx.base}_atlas.xml`, data: L.join('\n') }];
    }

    const readmes = {
        phaser: (c) => `Phaser 3\n\nthis.load.atlas('${c.base}', '${c.image}', '${c.base}_phaser.json');\n// animasyonlar (varsa):\n// this.anims.fromJSON(this.cache.json.get('${c.base}_anims'))  (JSON'u ayrıca load.json ile yükleyin)\nthis.add.sprite(x, y, '${c.base}', 'kare_adi');\n`,
        godot: (c) => `Godot 4\n\n1) ${c.image} ve ${c.base}.tres dosyalarını projenizin kök klasörüne (res://) koyun.\n   Alt klasöre koyarsanız .tres içindeki res:// yolunu düzenleyin.\n2) AnimatedSprite2D > Sprite Frames alanına ${c.base}.tres dosyasını atayın.\nNot: Pivot bilgisi SpriteFrames'te tutulmaz.\n`,
        unity: (c) => `Unity\n\n1) ${c.image} görselini Assets içine ekleyin.\n2) ${c.base}_UnitySlicer.cs dosyasını bir "Editor" klasörüne koyun.\n3) Görseli seçip Assets > GridSplit > Slice Selected Texture menüsünü çalıştırın.\n   Sprite'lar adlarıyla, pivotlarıyla dilimlenir; tanımlı animasyonlar için .anim dosyaları üretilir.\nNot: Üretilen script Unity sürümünüzde denenmelidir (eski spritesheet API'sini kullanır).\n`,
        xml: (c) => `Starling / Sparrow TextureAtlas XML (Phaser load.atlasXML ile de okunabilir).\nGörsel: ${c.image}\n`,
    };

    const builders = { json: generic, phaser, godot, unity, xml };

    return {
        needsSheet: (fmt) => fmt !== 'none' && fmt !== 'json',
        build(fmt, ctx) {
            const b = builders[fmt];
            if (!b) return [];
            const files = b(ctx);
            if (readmes[fmt]) files.push({ name: 'KULLANIM.txt', data: readmes[fmt](ctx) });
            return files;
        },
    };
})();
