/* BioQuest · Skelett-Atlas. Eigene schematische Lehrtafeln (seitlich: Hund, Katze, Pferd; von vorn: Mensch).
   Jeder Knochen ist ein eigenes, anklickbares Element mit stabiler ID. Die Zeichnungen sind didaktisch vereinfacht,
   Zahl und Lage der Knochen folgen der Fachliteratur (siehe content/sources.json). */
(() => {
  'use strict';
  const r1 = n => Math.round(n * 10) / 10;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const len = v => Math.hypot(v[0], v[1]);
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const P = (...pts) => pts.map(p => r1(p[0]) + ' ' + r1(p[1])).join(' ');

  // Long bone: shaft + rounded joint ends (Epiphysen).
  function long(a, b, w, ra = w * 0.9, rb = w * 0.9) {
    const d = sub(b, a), l = len(d) || 1, n = [-d[1] / l, d[0] / l];
    const off = (p, k) => [p[0] + n[0] * k, p[1] + n[1] * k];
    const shaft = { t: 'path', d: 'M' + P(off(a, w / 2)) + 'L' + P(off(b, w / 2)) + 'L' + P(off(b, -w / 2)) + 'L' + P(off(a, -w / 2)) + 'Z' };
    const knob = (p, r) => [{ t: 'circle', cx: r1(p[0] + n[0] * r * 0.35), cy: r1(p[1] + n[1] * r * 0.35), r: r1(r * 0.72) },
      { t: 'circle', cx: r1(p[0] - n[0] * r * 0.35), cy: r1(p[1] - n[1] * r * 0.35), r: r1(r * 0.72) }];
    return [shaft, ...knob(a, ra), ...knob(b, rb)];
  }
  // Quadratic Bézier point
  const qb = (a, c, b, t) => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];
  // Chain of vertebrae along a curve; spine processes point to "up" side (dorsal).
  function vertebrae(a, c, b, count, size0, size1, spine0 = 0, spine1 = 0, dorsalSign = -1) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count, p = qb(a, c, b, t), q = qb(a, c, b, Math.min(1, t + 0.01)), d = sub(q, p), l = len(d) || 1;
      const u = [d[0] / l, d[1] / l], n = [-u[1] * dorsalSign * -1, u[0] * dorsalSign * -1];
      const s = size0 + (size1 - size0) * t, h = s * 0.62, half = (len(sub(qb(a, c, b, (i + 1) / count), qb(a, c, b, i / count))) / 2) * 0.86;
      const c1 = [p[0] - u[0] * half + n[0] * h / 2, p[1] - u[1] * half + n[1] * h / 2], c2 = [p[0] + u[0] * half + n[0] * h / 2, p[1] + u[1] * half + n[1] * h / 2];
      const c3 = [p[0] + u[0] * half - n[0] * h / 2, p[1] + u[1] * half - n[1] * h / 2], c4 = [p[0] - u[0] * half - n[0] * h / 2, p[1] - u[1] * half - n[1] * h / 2];
      out.push({ t: 'path', d: 'M' + P(c1, c2, c3, c4) + 'Z' });
      const sp = spine0 + (spine1 - spine0) * t;
      if (sp > 1) {
        const base = [p[0] + n[0] * h / 2, p[1] + n[1] * h / 2], tip = [base[0] + n[0] * sp - u[0] * sp * 0.25, base[1] + n[1] * sp - u[1] * sp * 0.25];
        out.push({ t: 'line', x1: r1(base[0]), y1: r1(base[1]), x2: r1(tip[0]), y2: r1(tip[1]), w: Math.max(2, s * 0.28) });
      }
    }
    return out;
  }
  const blocks = (a, b, n, w) => { const out = []; for (let i = 0; i < n; i++) { const p = lerp(a, b, (i + 0.5) / n); out.push({ t: 'circle', cx: r1(p[0]), cy: r1(p[1]), r: w }); } return out; };
  // Series of phalanx bones from a to b
  function digits(a, b, n, w) { const out = []; for (let i = 0; i < n; i++) out.push(...long(lerp(a, b, i / n + 0.02), lerp(a, b, (i + 1) / n - 0.02), w * (1 - i * 0.12), w * 0.75, w * 0.65)); return out; }
  function ribs(spinePts, sternPts, bulge, w) {
    return spinePts.map((s, i) => { const e = sternPts[i], m = lerp(s, e, 0.5), c = [m[0] - bulge[i], m[1] + bulge[i] * 0.15];
      return { t: 'qline', d: 'M' + P(s) + 'Q' + P(c) + ' ' + P(e), w }; });
  }

  // ---------- Quadrupeds (seitlich, Kopf links) ----------
  function quadruped(k) {
    const B = {};
    B.schaedel = [{ t: 'path', d: k.skull }, { t: 'circle', cx: k.orbit[0], cy: k.orbit[1], r: k.orbit[2], hole: true }];
    B.unterkiefer = [{ t: 'path', d: k.jaw }];
    B.halswirbel = vertebrae(...k.neck, 7, k.vs * 1.15, k.vs * 1.1, k.vs * 0.5, k.vs * 0.6);
    B.brustwirbel = vertebrae(...k.thorax, k.nThor, k.vs, k.vs * 0.95, k.withers, k.vs * 1.1);
    B.lendenwirbel = vertebrae(...k.lumbar, k.nLum, k.vs * 1.05, k.vs * 1.05, k.vs * 1.1, k.vs * 1.0);
    B.kreuzbein = [{ t: 'path', d: k.sacrum }];
    B.schwanzwirbel = vertebrae(...k.tail, k.nTail, k.vs * 0.85, k.vs * 0.3, 0, 0);
    // Rippen: from thoracic vertebrae to sternum line
    const n = k.nThor, sp = [], st = [], bul = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n; sp.push(qb(...k.thorax, t));
      const floating = i >= n - k.floating;
      const target = qb(...k.sternum, Math.min(1, i / (n - k.floating - 1 || 1)));
      st.push(floating ? lerp(sp[i], [target[0] + k.ribSweep, target[1]], 0.55 + 0.1 * (n - 1 - i) / k.floating) : [target[0] + k.ribSweep * (i / n), target[1]]);
      bul.push(-k.ribSweep * 1.1);
    }
    B.rippen = ribs(sp, st, bul, k.ribW);
    B.brustbein = blocks(k.sternum[0], k.sternum[2], 7, k.vs * 0.45);
    B.schulterblatt = [{ t: 'path', d: k.scapula, translucent: true }];
    if (k.clavicle) B.schluesselbein = long(...k.clavicle, 3, 2.6, 2.6);
    B.oberarm = long(k.shoulder, k.elbow, k.lw * 1.05, k.lw * 1.25, k.lw * 1.15);
    B.speiche = long(k.elbowF, k.carpus, k.lw * 0.75, k.lw * 0.9, k.lw);
    B.elle = k.ulnaReduced ? long(k.olecranon, lerp(k.elbowF, k.carpus, 0.35), k.lw * 0.7, k.lw * 0.9, k.lw * 0.3)
      : long(k.olecranon, lerp(k.carpus, k.elbowF, -0.02).map((v, i) => v + (i === 0 ? k.lw * 0.6 : 0)), k.lw * 0.55, k.lw * 0.9, k.lw * 0.6);
    B.handwurzel = blocks(k.carpus, k.carpusEnd, 2, k.lw * 0.8);
    B.mittelhand = long(k.carpusEnd, k.mcEnd, k.lw * 0.6, k.lw * 0.6, k.lw * 0.6);
    if (k.splints) B.mittelhand.push(...long(lerp(k.carpusEnd, k.mcEnd, 0.03).map((v, i) => v + (i ? 0 : k.lw * 0.7)), lerp(k.carpusEnd, k.mcEnd, 0.6).map((v, i) => v + (i ? 0 : k.lw * 0.5)), k.lw * 0.25, k.lw * 0.3, 1));
    B.finger = digits(k.mcEnd, k.toeF, k.nPh, k.lw * 0.5);
    B.becken = [{ t: 'path', d: k.pelvis }, { t: 'circle', cx: k.hip[0], cy: k.hip[1], r: k.lw * 0.6, hole: true }];
    B.oberschenkel = long(k.hip, k.knee, k.lw * 1.1, k.lw * 1.3, k.lw * 1.2);
    B.kniescheibe = [{ t: 'ellipse', cx: k.patella[0], cy: k.patella[1], rx: k.lw * 0.45, ry: k.lw * 0.7 }];
    B.schienbein = long(k.kneeB, k.hock, k.lw * 0.95, k.lw * 1.15, k.lw * 0.95);
    B.wadenbein = k.fibulaReduced ? long(lerp(k.kneeB, k.hock, 0.04).map((v, i) => v + (i ? 0 : k.lw * 0.9)), lerp(k.kneeB, k.hock, 0.45).map((v, i) => v + (i ? 0 : k.lw * 0.7)), k.lw * 0.25, k.lw * 0.45, 1)
      : long(lerp(k.kneeB, k.hock, 0.05).map((v, i) => v + (i ? 0 : k.lw * 1.05)), lerp(k.kneeB, k.hock, 0.95).map((v, i) => v + (i ? 0 : k.lw * 0.85)), k.lw * 0.3, k.lw * 0.5, k.lw * 0.45);
    B.fusswurzel = [...long(k.hock, k.calc, k.lw * 0.6, k.lw * 0.75, k.lw * 0.75), ...blocks(k.hock, k.tarsEnd, 2, k.lw * 0.7)];
    B.mittelfuss = long(k.tarsEnd, k.mtEnd, k.lw * 0.6, k.lw * 0.6, k.lw * 0.6);
    if (k.splints) B.mittelfuss.push(...long(lerp(k.tarsEnd, k.mtEnd, 0.03).map((v, i) => v + (i ? 0 : -k.lw * 0.7)), lerp(k.tarsEnd, k.mtEnd, 0.6).map((v, i) => v + (i ? 0 : -k.lw * 0.5)), k.lw * 0.25, k.lw * 0.3, 1));
    B.zehen = digits(k.mtEnd, k.toeH, k.nPh, k.lw * 0.5);
    if (k.hoofs) { B.finger.push({ t: 'path', d: k.hoofs[0], horn: true }); B.zehen.push({ t: 'path', d: k.hoofs[1], horn: true }); }
    return { viewBox: k.viewBox, ground: k.ground, view: 'seitlich', bones: B, outline: k.outline, order: ['rippen', 'brustbein', 'halswirbel', 'brustwirbel', 'lendenwirbel', 'kreuzbein', 'schwanzwirbel', 'becken', 'schaedel', 'unterkiefer', 'wadenbein', 'schienbein', 'oberschenkel', 'kniescheibe', 'fusswurzel', 'mittelfuss', 'zehen', 'elle', 'speiche', 'oberarm', 'schulterblatt', 'schluesselbein', 'handwurzel', 'mittelhand', 'finger'] };
  }

  const dog = quadruped({
    viewBox: '0 0 800 520', ground: 484, vs: 13, lw: 11, nThor: 13, nLum: 7, nTail: 20, floating: 1, nPh: 3, ribW: 5, ribSweep: 26,
    skull: 'M92 158 C96 148 120 146 150 140 C168 120 196 108 222 118 C240 126 244 146 236 162 C226 176 206 180 190 178 L150 182 C130 184 104 184 94 176 C88 170 88 164 92 158 Z',
    orbit: [182, 148, 10],
    jaw: 'M96 182 C120 190 160 192 196 190 L210 172 L222 176 L214 196 C196 206 140 204 100 192 Z',
    neck: [[236, 160], [262, 178], [300, 218]], withers: 34,
    thorax: [[304, 218], [380, 200], [478, 206]],
    lumbar: [[480, 206], [535, 196], [590, 214]],
    sacrum: 'M590 206 L632 214 L630 232 L592 228 Z',
    tail: [[634, 226], [710, 250], [752, 336]],
    sternum: [[318, 344], [390, 372], [455, 360]],
    scapula: 'M312 210 L372 200 L346 286 L328 300 L318 292 Z',
    shoulder: [326, 300], elbow: [366, 372], elbowF: [362, 378], olecranon: [384, 362], carpus: [356, 440], carpusEnd: [354, 456],
    mcEnd: [346, 472], toeF: [316, 480],
    pelvis: 'M578 200 L606 204 L628 258 L672 272 L664 286 L620 280 L598 262 L582 216 Z', hip: [620, 266],
    knee: [590, 346], patella: [578, 344], kneeB: [594, 352], hock: [640, 420], calc: [662, 404], tarsEnd: [636, 444],
    mtEnd: [626, 470], toeH: [598, 480], clavicle: null,
    outline: 'M80 160 C88 140 140 132 160 120 L176 84 L198 110 C226 104 248 122 248 148 C270 170 300 196 330 196 C420 184 520 182 600 196 C640 204 660 214 690 232 C740 262 770 310 764 352 L752 350 C746 314 716 274 676 256 L668 300 C664 340 650 380 656 412 C660 440 652 462 646 474 L644 486 L592 486 L600 472 C612 466 624 458 626 444 C618 420 604 392 596 372 C560 370 500 362 456 380 C420 390 400 394 384 392 C376 420 370 450 368 470 L366 486 L310 486 L320 474 C334 470 340 462 342 448 C342 420 336 394 330 370 C318 356 306 334 300 310 C290 280 270 250 248 222 C230 206 214 196 200 196 C160 200 120 200 96 192 C82 186 76 172 80 160 Z'
  });

  const cat = quadruped({
    viewBox: '0 0 800 520', ground: 484, vs: 11, lw: 8.5, nThor: 13, nLum: 7, nTail: 22, floating: 1, nPh: 3, ribW: 4, ribSweep: 20,
    skull: 'M128 176 C126 158 140 132 170 122 C196 114 224 122 236 142 C244 158 240 176 228 186 C214 194 196 196 180 196 L148 196 C136 194 128 188 128 176 Z',
    orbit: [178, 158, 13],
    jaw: 'M136 196 C156 204 188 206 214 202 L224 186 L236 190 L230 208 C212 218 168 216 140 204 Z',
    neck: [[240, 176], [262, 196], [296, 232]], withers: 22,
    thorax: [[300, 234], [370, 218], [456, 226]],
    lumbar: [[458, 226], [520, 204], [588, 226]],
    sacrum: 'M588 218 L620 226 L618 242 L590 240 Z',
    tail: [[622, 236], [720, 236], [772, 150]],
    sternum: [[312, 350], [380, 372], [440, 362]],
    scapula: 'M304 224 L352 214 L334 290 L318 304 L308 296 Z',
    shoulder: [316, 304], elbow: [350, 372], elbowF: [346, 378], olecranon: [364, 364], carpus: [342, 444], carpusEnd: [340, 457],
    mcEnd: [334, 472], toeF: [312, 480],
    pelvis: 'M574 214 L596 218 L612 262 L650 276 L644 288 L606 284 L588 266 L578 226 Z', hip: [606, 268],
    knee: [584, 350], patella: [574, 348], kneeB: [588, 356], hock: [628, 424], calc: [646, 410], tarsEnd: [624, 446],
    mtEnd: [612, 470], toeH: [590, 480], clavicle: [[300, 306], [318, 312]],
    outline: 'M120 178 C118 160 126 140 140 128 L138 92 L166 114 C184 108 204 108 218 112 L246 84 L250 124 C258 146 256 174 246 190 C268 210 290 226 320 226 C390 214 470 206 540 200 C580 198 610 210 630 228 C690 234 732 220 760 164 L776 150 C778 184 744 250 640 252 C650 300 656 360 642 416 C640 440 632 462 624 476 L624 486 L580 486 L590 474 C604 468 614 456 612 442 C604 410 600 388 596 372 C560 368 500 360 450 372 C420 380 390 386 372 384 C366 414 360 444 356 466 L354 486 L304 486 L314 474 C326 470 332 462 332 448 C330 420 328 396 322 376 C310 364 300 344 294 320 C286 290 270 260 248 236 C230 220 210 210 190 208 C160 208 138 204 126 194 C120 188 120 184 120 178 Z'
  });

  const horse = quadruped({
    viewBox: '0 0 800 560', ground: 532, vs: 12, lw: 11, nThor: 18, nLum: 6, nTail: 18, floating: 1, nPh: 3, ribW: 4.5, ribSweep: 22,
    ulnaReduced: true, fibulaReduced: true, splints: true,
    skull: 'M40 148 C40 136 54 128 74 122 L150 70 C168 58 190 60 200 76 C206 90 200 106 186 114 L120 150 C96 162 66 168 52 166 C44 162 40 156 40 148 Z',
    orbit: [168, 84, 11],
    jaw: 'M50 168 C70 170 100 164 122 154 L170 128 L188 100 L196 112 L180 138 L128 168 C100 180 70 182 52 178 Z',
    neck: [[200, 88], [232, 150], [300, 196]], withers: 52,
    thorax: [[304, 196], [400, 186], [500, 200]],
    lumbar: [[502, 200], [535, 196], [570, 202]],
    sacrum: 'M570 194 L624 204 L622 222 L572 214 Z',
    tail: [[626, 214], [660, 236], [668, 320]],
    sternum: [[300, 316], [380, 356], [470, 352]],
    scapula: 'M300 172 L344 172 L318 272 L300 286 L292 278 Z',
    shoulder: [298, 284], elbow: [330, 346], elbowF: [326, 352], olecranon: [346, 334], carpus: [324, 430], carpusEnd: [324, 446],
    mcEnd: [324, 494], toeF: [304, 526],
    pelvis: 'M556 194 L590 186 L618 236 L660 252 L652 268 L612 262 L592 246 L566 206 Z', hip: [604, 244],
    knee: [618, 330], patella: [630, 324], kneeB: [618, 336], hock: [652, 418], calc: [672, 404], tarsEnd: [650, 438],
    mtEnd: [650, 494], toeH: [630, 526], clavicle: null,
    hoofs: ['M296 512 L318 510 L326 532 L292 532 Z', 'M622 512 L644 510 L652 532 L618 532 Z'],
    outline: 'M30 150 C32 132 50 124 70 116 L140 62 L150 34 L166 52 C186 48 204 60 212 78 C232 120 270 160 306 166 C340 158 400 160 460 170 C520 176 580 172 620 190 C650 204 672 222 678 250 C686 290 676 330 672 360 L660 356 C664 320 662 290 656 264 C650 300 640 330 650 360 C660 390 668 410 662 440 C660 470 658 494 660 510 L664 534 L614 534 L626 512 C636 500 640 488 640 470 C638 440 630 420 618 400 C606 376 600 360 596 350 C560 350 520 340 480 350 C420 372 380 370 350 360 C344 390 336 420 334 450 C332 480 334 500 338 512 L342 534 L288 534 L300 512 C308 500 312 488 312 470 C312 440 312 410 308 380 C300 350 290 320 282 296 C270 260 250 220 230 196 C200 160 160 150 120 166 C90 178 60 180 44 174 C34 168 30 160 30 150 Z'
  });

  // ---------- Mensch (von vorn) ----------
  function human() {
    const B = {}, lw = 10;
    B.schaedel = [{ t: 'path', d: 'M200 30 C236 30 256 56 256 88 C256 108 250 120 244 128 L240 146 L160 146 L156 128 C150 120 144 108 144 88 C144 56 164 30 200 30 Z' },
      { t: 'circle', cx: 180, cy: 104, r: 11, hole: true }, { t: 'circle', cx: 220, cy: 104, r: 11, hole: true }, { t: 'path', d: 'M200 112 L194 128 L206 128 Z', hole: true }];
    B.unterkiefer = [{ t: 'path', d: 'M162 138 L170 160 C180 172 220 172 230 160 L238 138 L228 140 L222 156 C212 162 188 162 178 156 L172 140 Z' }];
    B.halswirbel = vertebrae([200, 172], [200, 182], [200, 206], 7, 11, 12, 0, 0);
    B.schluesselbein = [...long([196, 214], [138, 206], 5, 4.5, 5), ...long([204, 214], [262, 206], 5, 4.5, 5)];
    B.schulterblatt = [{ t: 'path', d: 'M136 206 L160 214 L156 262 L140 244 Z', translucent: true }, { t: 'path', d: 'M264 206 L240 214 L244 262 L260 244 Z', translucent: true }];
    B.brustbein = [{ t: 'path', d: 'M193 216 L207 216 L209 290 L200 304 L191 290 Z' }];
    B.brustwirbel = vertebrae([200, 210], [200, 260], [200, 330], 12, 11, 13, 0, 0);
    const rib = [];
    for (let i = 0; i < 12; i++) {
      const y = 218 + i * 11, span = 34 + Math.min(i, 6) * 6 - Math.max(0, i - 8) * 6, drop = 24 + i * 2.4;
      const endIn = i < 7 ? 8 : i < 10 ? 22 : span - 10;
      for (const s of [-1, 1]) {
        rib.push({ t: 'qline', d: 'M' + P([200 + s * 8, y]) + 'C' + P([200 + s * (span + 20), y - 6], [200 + s * (span + 26), y + drop * 0.7], [200 + s * endIn, y + drop]) , w: 3.6 });
      }
    }
    B.rippen = rib;
    B.lendenwirbel = vertebrae([200, 332], [200, 362], [200, 392], 5, 15, 16, 0, 0);
    B.kreuzbein = [{ t: 'path', d: 'M184 396 L216 396 L210 432 L200 440 L190 432 Z' }];
    B.steissbein = [{ t: 'path', d: 'M195 442 L205 442 L201 454 L199 454 Z' }];
    B.becken = [{ t: 'path', d: 'M182 398 C150 384 128 392 124 414 C122 440 140 456 156 466 L168 490 L194 486 L190 462 L186 438 Z' },
      { t: 'path', d: 'M218 398 C250 384 272 392 276 414 C278 440 260 456 244 466 L232 490 L206 486 L210 462 L214 438 Z' },
      { t: 'circle', cx: 156, cy: 452, r: 8, hole: true }, { t: 'circle', cx: 244, cy: 452, r: 8, hole: true }];
    const arm = s => {
      const sh = [200 + s * 66, 222], el = [200 + s * 80, 338], wr = [200 + s * 92, 438];
      return { oberarm: long(sh, el, lw, 12, 10),
        elle: long([el[0] - s * 4, el[1] + 4], [wr[0] - s * 4, wr[1]], 6, 6, 4.5),
        speiche: long([el[0] + s * 6, el[1] + 6], [wr[0] + s * 8, wr[1]], 6, 4.5, 6.5),
        handwurzel: blocks([wr[0] - s * 4, wr[1] + 10], [wr[0] + s * 10, wr[1] + 10], 3, 5),
        mittelhand: [0, 1, 2, 3, 4].flatMap(f => long([wr[0] - s * 6 + s * f * 5.5, wr[1] + 18], [wr[0] - s * 12 + s * f * 8 + (f === 4 ? s * 8 : 0), wr[1] + 46 - (f === 4 ? 14 : 0)], 3, 2.6, 2.8)),
        finger: [0, 1, 2, 3, 4].flatMap(f => { const st = [wr[0] - s * 12 + s * f * 8 + (f === 4 ? s * 8 : 0), wr[1] + 50 - (f === 4 ? 14 : 0)];
          const en = [st[0] - s * (2 - f) * 1.5 + (f === 4 ? s * 10 : 0), st[1] + (f === 4 ? 26 : f === 2 ? 46 : 40)]; return digits(st, en, f === 4 ? 2 : 3, 5); }) };
    };
    const L = arm(-1), R = arm(1);
    for (const id of Object.keys(L)) B[id] = [...L[id], ...R[id]];
    const leg = s => {
      const hip = [200 + s * 44, 452], kn = [200 + s * 34, 640], an = [200 + s * 32, 820];
      return { oberschenkel: long(hip, kn, 13, 13, 14), kniescheibe: [{ t: 'ellipse', cx: kn[0], cy: kn[1] - 4, rx: 7, ry: 9 }],
        schienbein: long([kn[0] - s * 3, kn[1] + 14], [an[0] - s * 4, an[1]], 11, 12, 9),
        wadenbein: long([kn[0] + s * 13, kn[1] + 18], [an[0] + s * 11, an[1] + 2], 4.5, 5, 6),
        fusswurzel: blocks([an[0] - s * 6, an[1] + 18], [an[0] + s * 12, an[1] + 18], 3, 7),
        mittelfuss: [0, 1, 2, 3, 4].flatMap(f => long([an[0] - s * 10 + s * f * 6, an[1] + 28], [an[0] - s * 14 + s * f * 7.5, an[1] + 56], 3.6, 3, 3.2)),
        zehen: [0, 1, 2, 3, 4].flatMap(f => digits([an[0] - s * 14 + s * f * 7.5, an[1] + 60], [an[0] - s * 15 + s * f * 8, an[1] + 78 - f * 2], f === 0 ? 2 : 3, 4.6)) };
    };
    const LL = leg(-1), RL = leg(1);
    for (const id of Object.keys(LL)) B[id] = [...LL[id], ...RL[id]];
    return { viewBox: '0 0 400 920', ground: 910, view: 'von vorn', bones: B,
      outline: 'M200 18 C242 18 266 50 264 92 C262 120 256 140 244 156 L232 190 C250 200 270 202 284 210 C300 226 300 260 300 300 C302 340 304 380 306 420 C306 450 304 480 300 506 L284 508 C282 480 280 450 278 420 L274 380 C276 420 280 450 282 480 C276 540 268 600 262 650 C258 720 252 780 250 830 C252 860 262 880 262 898 L210 898 C210 870 214 840 212 820 C212 760 214 700 210 650 L204 520 L196 520 L190 650 C186 700 188 760 188 820 C186 840 190 870 190 898 L138 898 C138 880 148 860 150 830 C148 780 142 720 138 650 C132 600 124 540 118 480 C120 450 124 420 126 380 L122 420 C120 450 118 480 116 508 L100 506 C96 480 94 450 94 420 C96 380 98 340 100 300 C100 260 100 226 116 210 C130 202 150 200 168 190 L156 156 C144 140 138 120 136 92 C134 50 158 18 200 18 Z',
      order: ['rippen', 'brustwirbel', 'brustbein', 'halswirbel', 'lendenwirbel', 'kreuzbein', 'steissbein', 'becken', 'schulterblatt', 'schluesselbein', 'schaedel', 'unterkiefer', 'oberarm', 'elle', 'speiche', 'handwurzel', 'mittelhand', 'finger', 'oberschenkel', 'schienbein', 'wadenbein', 'kniescheibe', 'fusswurzel', 'mittelfuss', 'zehen'] };
  }

  const SKELETONS = { mensch: human(), hund: dog, katze: cat, pferd: horse };

  function shapeSvg(s, layer) {
    const cls = s.hole ? 'h' : s.horn ? 'horn' : s.translucent ? 'tr' : '';
    if (s.t === 'circle') return '<circle class="' + cls + '" cx="' + s.cx + '" cy="' + s.cy + '" r="' + s.r + '"/>';
    if (s.t === 'ellipse') return '<ellipse class="' + cls + '" cx="' + s.cx + '" cy="' + s.cy + '" rx="' + s.rx + '" ry="' + s.ry + '"/>';
    if (s.t === 'path') return '<path class="' + cls + '" d="' + s.d + '"/>';
    const w = layer === 'o' ? s.w + 3 : s.w;
    if (s.t === 'line') return '<line class="ln" x1="' + s.x1 + '" y1="' + s.y1 + '" x2="' + s.x2 + '" y2="' + s.y2 + '" style="stroke-width:' + w + 'px"/>';
    if (s.t === 'qline') return '<path class="ln" d="' + s.d + '" style="stroke-width:' + w + 'px"/>';
    return '';
  }
  // Render to SVG markup. opts: {interactive, highlight:[ids], dim:bool, outline:0..1, labels:{id:text}, numbers:{id:n}}
  function render(species, opts = {}) {
    const sk = SKELETONS[species]; if (!sk) return '';
    const order = sk.order.filter(id => sk.bones[id]);
    const hl = new Set(opts.highlight || []);
    let svg = '<svg class="atlas atlas-' + species + '" viewBox="' + sk.viewBox + '" role="img" aria-label="' + (opts.label || ('Skelett ' + species)) + '">';
    svg += '<line class="ground" x1="0" x2="800" y1="' + sk.ground + '" y2="' + sk.ground + '"/>';
    svg += '<path class="body" d="' + sk.outline + '" style="opacity:' + (opts.outline ?? 0.16) + '"/>';
    for (const id of order) {
      const shapes = sk.bones[id];
      svg += '<g class="bone' + (hl.has(id) ? ' hl' : '') + (opts.dim && !hl.has(id) ? ' dim' : '') + '" data-bone="' + id + '"' + (opts.interactive ? ' tabindex="0" role="button"' : '') + '>';
      svg += '<g class="o">' + shapes.map(s => shapeSvg(s, 'o')).join('') + '</g><g class="f">' + shapes.map(s => shapeSvg(s, 'f')).join('') + '</g></g>';
    }
    if (opts.numbers) for (const [id, n] of Object.entries(opts.numbers)) {
      const c = center(species, id); if (!c) continue;
      svg += '<g class="num" data-bone="' + id + '"><circle cx="' + c[0] + '" cy="' + c[1] + '" r="13"/><text x="' + c[0] + '" y="' + (c[1] + 5) + '" text-anchor="middle">' + n + '</text></g>';
    }
    if (opts.outline >= 0.95) svg += '<path class="body solid" d="' + sk.outline + '"/>';
    return svg + '</svg>';
  }
  // Approximate centre of a bone (for numbered markers).
  function center(species, id) {
    const sk = SKELETONS[species], shapes = sk && sk.bones[id]; if (!shapes) return null;
    const pts = [];
    for (const s of shapes) {
      if (s.hole) continue;
      if (s.cx != null) pts.push([s.cx, s.cy]);
      else if (s.x1 != null) pts.push([s.x1, s.y1]);
      else { const nums = s.d.match(/-?\d+(\.\d+)?/g).map(Number); for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]); }
    }
    // For paired bones (Mensch) take the left-side half to keep the marker on one bone.
    let use = pts;
    if (species === 'mensch') { const left = pts.filter(p => p[0] < 200); if (left.length && left.length < pts.length) use = left; }
    const x = use.reduce((a, p) => a + p[0], 0) / use.length, y = use.reduce((a, p) => a + p[1], 0) / use.length;
    return [Math.round(x), Math.round(y)];
  }
  window.BioSkeletons = { SKELETONS, render, center, species: Object.keys(SKELETONS) };
})();
