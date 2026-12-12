// Real scientific images (museum photos / historical anatomical plates) with clickable bone zones.
// Content (image, source, licence, zones) lives in content/atlas-photos.json; this file only renders.
// Zone shapes, in image pixels: {l:[x1,y1,x2,y2,...], w} = thick polyline, {p:[x1,y1,...]} = polygon.
(function () {
  const schematic = window.BioSkeletons;
  let PHOTOS = {};
  const BUILD = document.querySelector('meta[name="bioquest-build"]')?.content || '';
  const v = url => BUILD ? url + '?v=' + BUILD : url;
  const ready = fetch(v('./content/atlas-photos.json')).then(r => r.json()).then(d => { PHOTOS = d.species || {}; }).catch(() => {});
  const has = (sp, ids) => { const p = PHOTOS[sp]; return !!p && ids.every(id => p.zones[id]); };
  const pts = a => { const o = []; for (let i = 0; i + 1 < a.length; i += 2) o.push(a[i] + ',' + a[i + 1]); return o; };
  function shape(s) {
    if (s.p) return '<polygon class="hit area" points="' + pts(s.p).join(' ') + '"/>';
    return '<polyline class="hit" points="' + pts(s.l).join(' ') + '" style="stroke-width:' + s.w + 'px"/>';
  }
  function center(sp, id) {
    const z = PHOTOS[sp]?.zones[id]; if (!z) return schematic.center(sp, id);
    if (z.c) return z.c;
    const all = z.s.flatMap(s => s.p || s.l), n = all.length / 2;
    let x = 0, y = 0; for (let i = 0; i < all.length; i += 2) { x += all[i]; y += all[i + 1]; }
    return [Math.round(x / n), Math.round(y / n)];
  }
  function usePhoto(sp, opts) {
    if (opts.schema || !PHOTOS[sp]) return false;
    return has(sp, [...(opts.need || []), ...(opts.highlight || []), ...Object.keys(opts.numbers || {})]);
  }
  function render(sp, opts = {}) {
    if (!usePhoto(sp, opts)) return schematic.render(sp, opts);
    const p = PHOTOS[sp], hl = new Set(opts.highlight || []), k = p.w / 400;
    let svg = '<svg class="atlas photo atlas-' + sp + '" viewBox="0 0 ' + p.w + ' ' + p.h + '" role="img" aria-label="' + (opts.label || p.title) + '">' +
      '<image href="' + v(p.src) + '" width="' + p.w + '" height="' + p.h + '"/>';
    for (const [id, z] of Object.entries(p.zones))
      svg += '<g class="bone' + (hl.has(id) ? ' hl' : '') + '" data-bone="' + id + '"' + (opts.interactive ? ' tabindex="0" role="button" aria-label="Knochen"' : '') + '>' + z.s.map(shape).join('') + '</g>';
    if (opts.numbers) for (const [id, n] of Object.entries(opts.numbers)) {
      const c = center(sp, id);
      svg += '<g class="num" data-bone="' + id + '"><circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + Math.round(14 * k) + '" style="stroke-width:' + (2 * k) + 'px"/><text x="' + c[0] + '" y="' + Math.round(c[1] + 6 * k) + '" text-anchor="middle" style="font-size:' + Math.round(16 * k) + 'px">' + n + '</text></g>';
    }
    return svg + '</svg><p class="credit">' + p.creditShort + '</p>';
  }
  window.BioSkeletons = { ...schematic, render, center, hasPhoto: (sp, ids = []) => !!PHOTOS[sp] && has(sp, ids), photo: sp => PHOTOS[sp], ready };
})();
