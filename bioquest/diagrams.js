/* BioQuest · eigene Schemazeichnungen (Gelenk, Arm mit Bizeps/Trizeps, Fußhaltungen). */
(() => {
  'use strict';
  const parts = {
    gelenk: { kopf: 'Gelenkkopf', pfanne: 'Gelenkpfanne', knorpel: 'Gelenkknorpel', kapsel: 'Gelenkkapsel', schmiere: 'Gelenkspalt mit Gelenkschmiere', band: 'Band' }
  };
  function gelenk(opts = {}) {
    const hl = new Set(opts.highlight || []), c = id => 'part' + (hl.has(id) ? ' hl' : '');
    // Gelenkkopf: Kreis r=50 um (210,150); Gelenkspalt bis r=58; Pfanne darunter hohl.
    return '<svg class="diagram" viewBox="0 0 420 340" role="img" aria-label="Schema eines Gelenks">' +
      '<g class="' + c('kapsel') + '" data-part="kapsel"><path d="M128 110 C116 160 116 210 128 250 L292 250 C304 210 304 160 292 110 Z" class="kapsel"/></g>' +
      '<g class="' + c('band') + '" data-part="band"><path d="M112 120 C102 170 102 200 112 250" class="band"/><path d="M308 120 C318 170 318 200 308 250" class="band"/></g>' +
      '<g class="' + c('pfanne') + '" data-part="pfanne"><path d="M146 340 L146 170 L156 173 A58 58 0 0 0 264 173 L274 170 L274 340 Z" class="knochen"/></g>' +
      '<g class="' + c('schmiere') + '" data-part="schmiere"><path d="M157 167 A58 58 0 0 0 263 167 L255 160 A50 50 0 0 1 165 160 Z" class="schmiere"/></g>' +
      '<g class="' + c('kopf') + '" data-part="kopf"><path d="M175 0 L175 115 A50 50 0 1 0 245 115 L245 0 Z" class="knochen"/></g>' +
      '<g class="' + c('knorpel') + '" data-part="knorpel"><path d="M166 174 A58 58 0 0 0 254 174 L258 178 A64 64 0 0 1 162 178 Z" class="knorpel"/><path d="M167 172 A50 50 0 0 0 253 172 L249 167 A44 44 0 0 1 171 167 Z" class="knorpel"/></g>' +
      '<text x="210" y="60" text-anchor="middle" class="dl">Knochen</text><text x="210" y="300" text-anchor="middle" class="dl">Knochen</text></svg>';
  }
  // Arm (seitlich): Oberarm fest, Unterarm dreht um den Ellenbogen. angle 0 = gestreckt, 1 = stark gebeugt.
  function arm(angle = 0) {
    const sh = [90, 70], el = [110, 250];
    // Unterarm: Vektor (0,170) um den Ellenbogen nach vorn/oben gedreht
    const a = -angle * 130 * Math.PI / 180, fx = el[0] - 170 * Math.sin(a), fy = el[1] + 170 * Math.cos(a);
    const fore = [fx, fy];
    const ins = [el[0] + (fore[0] - el[0]) * 0.22, el[1] + (fore[1] - el[1]) * 0.22];
    const biThick = 18 + angle * 22, triThick = 22 - angle * 10;
    const bc = [(sh[0] + 24 + ins[0]) / 2 + biThick, (sh[1] + 30 + ins[1]) / 2];
    const tc = [sh[0] - 14 - triThick, (sh[1] + el[1]) / 2];
    return '<svg class="diagram" viewBox="0 0 460 440" role="img" aria-label="Arm mit Bizeps und Trizeps">' +
      '<path class="muskel tri' + (angle < 0.3 ? ' aktiv' : '') + '" d="M' + (sh[0] - 8) + ' ' + (sh[1] + 20) + ' Q' + tc[0] + ' ' + tc[1] + ' ' + (el[0] - 22) + ' ' + (el[1] + 4) + ' L' + (el[0] - 8) + ' ' + (el[1] - 6) + ' Q' + (tc[0] + 20) + ' ' + tc[1] + ' ' + (sh[0] + 6) + ' ' + (sh[1] + 20) + 'Z"/>' +
      '<line class="kn" x1="' + sh[0] + '" y1="' + sh[1] + '" x2="' + el[0] + '" y2="' + el[1] + '"/>' +
      '<line class="kn" x1="' + el[0] + '" y1="' + el[1] + '" x2="' + r(fore[0]) + '" y2="' + r(fore[1]) + '"/>' +
      '<circle class="gel" cx="' + el[0] + '" cy="' + el[1] + '" r="13"/><circle class="gel" cx="' + sh[0] + '" cy="' + sh[1] + '" r="16"/>' +
      '<path class="muskel bi' + (angle > 0.3 ? ' aktiv' : '') + '" d="M' + (sh[0] + 14) + ' ' + (sh[1] + 26) + ' Q' + r(bc[0]) + ' ' + r(bc[1]) + ' ' + r(ins[0] + 6) + ' ' + r(ins[1]) + ' L' + r(ins[0]) + ' ' + r(ins[1] + 4) + ' Q' + r(bc[0] - biThick) + ' ' + r(bc[1]) + ' ' + (sh[0] + 4) + ' ' + (sh[1] + 28) + 'Z"/>' +
      '<text class="dl" x="' + r(bc[0] + 12) + '" y="' + r(bc[1]) + '">Bizeps' + (angle > 0.3 ? ' – zieht sich zusammen' : ' – entspannt') + '</text>' +
      '<text class="dl" x="4" y="' + r(tc[1] - 110) + '">Trizeps' + (angle < 0.3 ? ' – zieht sich zusammen' : ' – gedehnt') + '</text>' +
      '<text class="dl" x="' + (el[0] + 18) + '" y="' + (el[1] + 30) + '">Ellenbogengelenk</text></svg>';
  }
  const r = n => Math.round(n);
  // Fußhaltungen: Mensch, Hund, Pferd (Unterschenkel, Fersenbein gelb, Mittelfuß, Zehen)
  function gang() {
    const foot = (x, label, pts, heel) => {
      let s = '<g transform="translate(' + x + ',0)"><line class="boden" x1="0" x2="200" y1="250" y2="250"/>';
      for (let i = 0; i < pts.length - 1; i++) s += '<line class="kn" x1="' + pts[i][0] + '" y1="' + pts[i][1] + '" x2="' + pts[i + 1][0] + '" y2="' + pts[i + 1][1] + '"/>';
      for (const p of pts.slice(1, -1)) s += '<circle class="gel" cx="' + p[0] + '" cy="' + p[1] + '" r="6"/>';
      s += '<circle class="ferse" cx="' + heel[0] + '" cy="' + heel[1] + '" r="11"/>';
      return s + '<text class="dl" x="100" y="282" text-anchor="middle">' + label + '</text></g>';
    };
    return '<svg class="diagram" viewBox="0 0 660 300" role="img" aria-label="Sohlengänger, Zehengänger und Zehenspitzengänger">' +
      foot(0, 'Sohlengänger (Mensch)', [[100, 40], [104, 220], [150, 246], [186, 248]], [92, 238]) +
      foot(220, 'Zehengänger (Hund)', [[90, 30], [110, 140], [130, 226], [170, 246]], [100, 132]) +
      foot(440, 'Zehenspitzengänger (Pferd)', [[90, 10], [104, 100], [108, 210], [116, 246]], [94, 92]) + '</svg>';
  }
  window.BioDiagrams = { parts, render(name, opts) { return name === 'gelenk' ? gelenk(opts) : name === 'arm' ? arm(opts?.angle || 0) : name === 'gang' ? gang() : ''; } };
})();
