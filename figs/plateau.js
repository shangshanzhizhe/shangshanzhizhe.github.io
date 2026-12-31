/* Plateau figure: a yak on the Qinghai-Tibet Plateau and a zokor digging below it.
 *
 * Plain script, no dependencies. Registers
 *   window.SiteFigs.plateau = { mount(el), setProgress(p), setActive(bool) }
 *
 * mount(el)      el is the container the figure should live in. A direct child <svg>
 *                of el (the old static drawing) is replaced; if el is itself an <svg>
 *                it is replaced in place.
 * setProgress(p) p in 0..1, scroll progress of the figure through the viewport.
 *                The yak walks, the zokor's tunnel advances, the mountains shift.
 * setActive(b)   false stops the animation loop (figure off screen).
 *
 * Colours come from the page's CSS variables (--ink, --teal, --flip, ...), so the
 * light and dark themes follow automatically. With prefers-reduced-motion the figure
 * renders one still frame and ignores scroll progress.
 * Hovering or tapping the figure sends a gust of wind through it.
 */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var GY = 124;            // ground line
  var YAK_SCALE = 0.9;
  var STRIDE = 10;         // foot travel per step, yak-local units
  var CYCLE_DIST = STRIDE / 0.6;   // body travel per full leg cycle (stance is 60%)
  var TUNNEL_D = 'M40 124 C44 140 52 156 74 160 C100 165 120 150 150 156 C180 162 200 176 232 172 C262 168 280 158 306 162 C320 164 330 170 338 172';
  var F0 = 0.2;            // share of the tunnel already dug at progress 0
  var uid = 0;

  var CSS = [
    '.plateau-svg{display:block;width:100%;height:auto;overflow:hidden;touch-action:pan-y;-webkit-tap-highlight-color:transparent}',
    '.plateau-svg *{vector-effect:none}',
    '.plateau-f-ink{fill:var(--ink,#14221f)}',
    '.plateau-f-flip{fill:var(--flip,#c93c64)}',
    '.plateau-f-teal{fill:var(--teal,#0e7767)}',
    '.plateau-f-muted{fill:var(--muted,#5a6a65)}',
    '.plateau-f-rule{fill:var(--rule,#d5dcd6)}',
    '.plateau-f-surface{fill:var(--surface,#fbfcfa)}',
    '.plateau-f-soft{fill:var(--flip-soft,#f6e3e9)}',
    '.plateau-s{fill:none;stroke-linecap:round;stroke-linejoin:round}',
    '.plateau-s-ink{stroke:var(--ink,#14221f)}',
    '.plateau-s-flip{stroke:var(--flip,#c93c64)}',
    '.plateau-s-teal{stroke:var(--teal,#0e7767)}',
    '.plateau-s-muted{stroke:var(--muted,#5a6a65)}',
    '.plateau-s-rule{stroke:var(--rule,#d5dcd6)}',
    '.plateau-s-surface{stroke:var(--surface,#fbfcfa)}',
    '.plateau-hair{fill:var(--ink,#14221f);stroke:var(--surface,#fbfcfa);stroke-width:.5;stroke-opacity:.3;stroke-linejoin:round}',
    '.plateau-svg text.plateau-label{font-family:var(--mono,ui-monospace,Menlo,Consolas,monospace);font-size:10px;fill:var(--muted,#5a6a65)}'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById('plateau-style')) return;
    var s = document.createElement('style');
    s.id = 'plateau-style';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(v) { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); }
  function f1(v) { return Math.round(v * 10) / 10; }
  function f2(v) { return Math.round(v * 100) / 100; }
  function mk(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  // small deterministic random, so the drawing is the same on every load
  function rng(seed) {
    return function () {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
  }

  // top line of the yak's back, yak-local coordinates (x forward, y up is negative)
  var BACK = [[-52, -46], [-36, -57], [2, -60], [12, -66.5], [24, -70], [34, -66], [42, -56]];
  function backY(x) {
    for (var i = 1; i < BACK.length; i++) {
      if (x <= BACK[i][0]) {
        var a = BACK[i - 1], b = BACK[i];
        return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
      }
    }
    return BACK[BACK.length - 1][1];
  }

  function staticMarkup(id) {
    var r = rng(7), i, s = '';
    // soil stipple and a few stones
    var dots = '';
    for (i = 0; i < 90; i++) {
      var dx = r() * 360, dy = GY + 5 + r() * 70, dr = 0.5 + r() * 0.6;
      if (dx < 150 && dy > 184) continue;   // keep the label clear
      dots += '<circle cx="' + f1(dx) + '" cy="' + f1(dy) + '" r="' + f1(dr) + '"/>';
    }
    s += '<defs>' +
      '<clipPath id="' + id + '-below"><rect x="-10" y="' + GY + '" width="380" height="90"/></clipPath>' +
      '<clipPath id="' + id + '-above"><rect x="-10" y="-20" width="380" height="' + (GY + 20) + '"/></clipPath>' +
      '</defs>';
    // sky
    s += '<g data-k="sun"><circle class="plateau-f-soft" cx="300" cy="36" r="13"/>' +
      '<circle class="plateau-s plateau-s-flip" cx="300" cy="36" r="13" stroke-width=".8" opacity=".45"/></g>';
    s += '<g data-k="clouds" class="plateau-s plateau-s-muted" stroke-width="1.1" opacity=".7">' +
      '<path data-k="cloud" d="M0 0 h34 a6 6 0 0 0 -3 -10 a9 9 0 0 0 -16 -4 a7 7 0 0 0 -11 5 a4.6 4.6 0 0 0 -4 9 z"/>' +
      '<path data-k="cloud" d="M0 0 h24 a4.5 4.5 0 0 0 -2 -7.5 a7 7 0 0 0 -12 -3 a5 5 0 0 0 -8 3.5 a3.5 3.5 0 0 0 -2 7 z"/>' +
      '</g>';
    // far range with snow caps
    s += '<g data-k="far">' +
      '<path class="plateau-f-rule" opacity=".55" d="M-30 124 L-30 96 L4 70 L22 84 L44 62 L62 78 L104 32 L128 60 L146 50 L176 84 L198 70 L226 92 L262 40 L288 68 L306 58 L340 90 L366 72 L400 96 L400 124 Z"/>' +
      '<path class="plateau-s plateau-s-muted" stroke-width="1.1" d="M-30 96 L4 70 L22 84 L44 62 L62 78 L104 32 L128 60 L146 50 L176 84 L198 70 L226 92 L262 40 L288 68 L306 58 L340 90 L366 72 L400 96"/>' +
      '<g class="plateau-f-surface plateau-s-muted" stroke-width=".8" stroke-linejoin="round">' +
      '<path d="M104 32 L89.3 48 L94 45 L99 52 L104 46 L109 53 L113 47 L118 48.3 Z"/>' +
      '<path d="M262 40 L251 55.9 L255 52 L259 59 L263 52 L268 58 L271 52 L275 54 Z"/>' +
      '<path d="M44 62 L36 70 L40 68 L44 73 L48 68 L52 69.1 Z"/>' +
      '<path d="M146 50 L139.5 53.6 L143 56 L147 53.5 L151 58.6 Z"/>' +
      '<path d="M306 58 L299 62 L303 64 L307 61.5 L311 66.4 Z"/>' +
      '</g>' +
      '<path class="plateau-s plateau-s-muted" stroke-width=".7" opacity=".55" d="M104 46 L108 70 L100 92 M262 52 L258 76 L266 98 M44 73 L48 92 M146 56 L150 78 M198 70 L194 90 M306 64 L310 84 M4 70 L8 92"/>' +
      '</g>';
    // near hills
    s += '<g data-k="near">' +
      '<path class="plateau-f-rule" d="M-40 124 L-40 108 C0 96 30 100 60 106 C100 114 130 98 170 100 C210 102 230 112 270 108 C310 104 340 96 400 104 L400 124 Z"/>' +
      '<path class="plateau-s plateau-s-muted" stroke-width=".9" opacity=".8" d="M-40 108 C0 96 30 100 60 106 C100 114 130 98 170 100 C210 102 230 112 270 108 C310 104 340 96 400 104"/>' +
      '</g>';
    s += '<g data-k="snow" class="plateau-f-muted" clip-path="url(#' + id + '-above)"></g>';
    // soil cross-section
    s += '<rect class="plateau-f-rule" x="0" y="' + GY + '" width="360" height="' + (200 - GY) + '" opacity=".5"/>' +
      '<g class="plateau-f-muted" opacity=".45">' + dots + '</g>' +
      '<g class="plateau-s plateau-s-muted" stroke-width=".8" opacity=".6">' +
      '<ellipse cx="24" cy="176" rx="6" ry="3.4"/><ellipse cx="124" cy="179" rx="8" ry="3.6"/><ellipse cx="190" cy="142" rx="5" ry="2.6"/><ellipse cx="300" cy="190" rx="7" ry="3"/><ellipse cx="336" cy="142" rx="4.5" ry="2.4"/>' +
      '</g>';
    s += '<g data-k="roots" class="plateau-s plateau-s-teal" stroke-width=".9" opacity=".8"></g>';
    // the burrow, revealed by scroll
    s += '<g clip-path="url(#' + id + '-below)">' +
      '<path data-k="tunnelEdge" class="plateau-s plateau-s-muted" stroke-width="19.4" d="' + TUNNEL_D + '"/>' +
      '<path data-k="tunnel" class="plateau-s plateau-s-surface" stroke-width="17.4" d="' + TUNNEL_D + '"/>' +
      '<g data-k="dirt" class="plateau-f-muted"></g>' +
      // zokor: stout cylinder, blunt head, pin-point eye, no ear flap, short tail, huge fore claws
      '<g data-k="zokor">' +
      '<path class="plateau-s plateau-s-flip" stroke-width="1.5" d="M-15 2 q-5 1.2 -7.5 -2"/>' +
      '<g data-k="zHind"><path class="plateau-s plateau-s-ink" stroke-width="1.5" d="M-8 6.4 l-1.6 2.4 l4.4 .2"/></g>' +
      '<path class="plateau-f-flip" d="M-15 2 C-17 -4 -10 -7.5 -2 -7.5 C4 -7.5 9 -6.6 12 -4.2 C15 -2.6 17 -.2 17.6 1.4 C17.6 3.4 15 5 12 5.6 C8 7 2 7.5 -4 7.5 C-10 7.5 -14 6 -15 2 Z"/>' +
      '<path class="plateau-s plateau-s-surface" stroke-width=".8" opacity=".5" d="M-9 -4.6 l-2.6 1.4 M-3 -5.2 l-2.6 1.4 M3 -5 l-2.6 1.4 M8 -3.6 l-2.4 1.3 M-7 0 l-2.6 1.4 M-1 .4 l-2.6 1.4 M5 0 l-2.6 1.4 M-11 3.2 l-2 1 M-4 4.6 l-2.4 1"/>' +
      '<circle class="plateau-f-ink" cx="11.2" cy="-1.4" r=".8"/>' +
      '<path class="plateau-s plateau-s-ink" stroke-width=".45" opacity=".7" d="M15 2.8 l4.2 2 M15.4 2 l5 .4 M15 1.2 l4.4 -1.6"/>' +
      '<circle class="plateau-f-surface plateau-s-ink" stroke-width=".5" cx="17.3" cy="1.4" r="1.25"/>' +
      '<path class="plateau-f-surface" d="M15.4 3.6 l1.5 -.3 l-.2 1.7 l-.9 0 z"/>' +
      '<g data-k="zClaw">' +
      '<path class="plateau-s plateau-s-flip" stroke-width="4.2" d="M8 4 L13 6.2"/>' +
      '<path class="plateau-s plateau-s-ink" stroke-width="1.3" d="M13.6 5.4 q4 -3.4 7.4 -1.4 M14 6.4 q4.2 -1.4 8 1.2 M13.6 7.2 q3.2 .6 6.2 4.2"/>' +
      '</g>' +
      '</g>' +
      '</g>';
    // surface: grass, mounds, plants
    s += '<g data-k="plants" clip-path="url(#' + id + '-above)"></g>';
    s += '<g data-k="mounds"></g>';
    s += '<path class="plateau-s plateau-s-ink" stroke-width="2" d="M0 ' + GY + ' H360"/>';
    s += '<g data-k="grass" class="plateau-s plateau-s-teal" stroke-width="1.2"></g>';
    // entrance mound, always there
    s += '<g><path class="plateau-f-rule plateau-s-ink" stroke-width="1.6" stroke-linejoin="round" d="M20 124 Q30 109 40 108 Q51 109 60 124 Z"/>' +
      '<g class="plateau-f-muted" opacity=".6"><circle cx="34" cy="117" r=".8"/><circle cx="42" cy="113" r=".7"/><circle cx="47" cy="119" r=".8"/><circle cx="39" cy="120" r=".6"/><circle cx="29" cy="121" r=".6"/></g></g>';
    // yak
    s += '<g data-k="yak">' +
      '<ellipse class="plateau-f-ink" cx="0" cy="1.2" rx="50" ry="2.6" opacity=".13"/>' +
      '<g data-k="yakFlip">' +
      '<g data-k="legsFar" opacity=".55"></g>' +
      '<g data-k="yakBob">' +
      '<g data-k="tail"><path class="plateau-hair" d="M-50 -49 C-58 -47 -62.5 -37 -63 -25 C-63.4 -18 -61.5 -12 -59.5 -9 L-57.6 -14 L-56 -8 L-54 -15 L-52 -10 C-49.6 -20 -50 -34 -47 -44 Z"/>' +
      '<path class="plateau-s plateau-s-surface" stroke-width=".7" opacity=".3" d="M-55 -42 C-59 -34 -59.5 -24 -58 -15 M-52 -40 C-55 -32 -55.5 -24 -54.5 -17"/></g>' +
      '<path class="plateau-f-ink" d="M-52 -44 C-53 -52 -46 -57 -36 -57 C-22 -58 -8 -57 2 -60 C8 -66 16 -71 24 -70 C32 -69 38 -62 42 -56 C46 -52 47 -46 46 -40 C45 -30 42 -22 38 -16 L-46 -16 C-52 -24 -53 -34 -52 -44 Z"/>' +
      '</g>' +
      '<g data-k="legsNear"></g>' +
      '<g data-k="yakBob2">' +
      '<g data-k="strands" class="plateau-s plateau-s-surface" stroke-width=".8" opacity=".22"></g>' +
      '<g data-k="locks"></g>' +
      '<g data-k="mane"></g>' +
      '<g data-k="head">' +
      // far horn, then head, then near horn: out from the poll, up and forward, tip turning back
      '<path class="plateau-f-ink" opacity=".55" transform="translate(-5.5 1.5)" d="M44.5 -55 C49 -63 55 -70 56.5 -78 C57 -82 56 -85 54.5 -87 C59 -85 60.6 -81 60 -77 C58.5 -68 53 -60 48.5 -54 Z"/>' +
      '<g data-k="ear"><path class="plateau-hair" d="M43 -52 C38 -57.5 32 -57 29.5 -53.5 C34 -50.5 39.5 -49.5 43.5 -50.5 Z"/></g>' +
      '<path class="plateau-f-ink" d="M30 -58 C38 -61 46 -59 50 -54.5 C56 -49.5 61 -42.5 63.2 -35.5 C64.2 -31.5 62 -28 58 -28 C54 -28 50 -30 47 -32 C43 -34 37 -34 32 -38 Z"/>' +
      '<g data-k="beard"></g>' +
      '<path class="plateau-hair" d="M40 -57.5 L45.5 -62 L46.5 -57.5 L51 -60.5 L50.5 -55 Z"/>' +
      '<path class="plateau-f-ink" d="M44.5 -55 C49 -63 55 -70 56.5 -78 C57 -82 56 -85 54.5 -87 C59 -85 60.6 -81 60 -77 C58.5 -68 53 -60 48.5 -54 Z"/>' +
      '<path class="plateau-s plateau-s-surface" stroke-width=".6" opacity=".35" d="M47.4 -57.4 l2.6 1.8 M49.6 -60.6 l2.8 1.6 M51.8 -64 l2.8 1.4"/>' +
      '<ellipse class="plateau-f-surface" cx="60" cy="-31.4" rx="3.3" ry="2.7" opacity=".55"/>' +
      '<ellipse class="plateau-f-ink" cx="61.6" cy="-32.2" rx=".9" ry=".6"/>' +
      '<path class="plateau-s plateau-s-ink" stroke-width=".5" d="M57.6 -29.6 q2 .9 4 -.1"/>' +
      '<g data-k="eye"><ellipse class="plateau-f-surface" cx="52.4" cy="-45.6" rx="1.5" ry="1.2"/><circle class="plateau-f-ink" cx="52.7" cy="-45.5" r=".65"/></g>' +
      '<g data-k="puffs" class="plateau-s plateau-s-muted" stroke-width=".9"><circle r="2" cx="66" cy="-31"/><circle r="2" cx="66" cy="-31"/><circle r="2" cx="66" cy="-31"/></g>' +
      '</g>' +
      '</g>' +
      '</g>' +
      '</g>';
    s += '<text class="plateau-label" x="8" y="195">Qinghai–Tibet Plateau</text>';
    return s;
  }

  function lockPath(x, by, tx, ty, hw) {
    var lean = tx - x, my = by + (ty - by) * 0.72;
    return 'M' + f1(x - hw) + ' ' + f1(by) +
      'Q' + f1(x - hw * 0.8 + lean * 0.3) + ' ' + f1(my) + ' ' + f1(tx) + ' ' + f1(ty) +
      'Q' + f1(x + hw * 0.8 + lean * 0.35) + ' ' + f1(my + 1) + ' ' + f1(x + hw) + ' ' + f1(by);
  }

  function Figure(el) {
    ensureStyle();
    var self = this;
    this.id = 'plateau-' + (++uid);
    var svg = mk('svg', {
      viewBox: '0 0 360 200', role: 'img', 'class': 'plateau-svg', id: this.id,
      'aria-label': 'A long-haired yak walking across the snowy Qinghai-Tibet Plateau, its coat and tail blowing in the wind, while a zokor digs its burrow through the soil underneath'
    });
    svg.innerHTML = staticMarkup(this.id);
    if (el.tagName && el.tagName.toLowerCase() === 'svg') {
      el.parentNode.replaceChild(svg, el);
    } else {
      var old = null, c = el.children;
      for (var i = 0; i < c.length; i++) if (c[i].tagName.toLowerCase() === 'svg') { old = c[i]; break; }
      if (old) el.replaceChild(svg, old); else el.insertBefore(svg, el.firstChild);
    }
    this.svg = svg;
    var q = {};
    Array.prototype.forEach.call(svg.querySelectorAll('[data-k]'), function (n) {
      var k = n.getAttribute('data-k');
      if (q[k]) { if (!Array.isArray(q[k])) q[k] = [q[k]]; q[k].push(n); } else q[k] = n;
    });
    this.q = q;

    var r = rng(21);

    // --- tunnel geometry
    var L = q.tunnel.getTotalLength();
    this.L = L;
    var samples = [];
    for (i = 0; i <= 240; i++) {
      var len = L * i / 240, pt = q.tunnel.getPointAtLength(len);
      samples.push([len, pt.x, pt.y]);
    }
    function atX(x) {
      for (var j = 8; j < samples.length; j++) if (samples[j][1] >= x) return samples[j];
      return samples[samples.length - 1];
    }

    // --- mounds pushed up as the tunnel passes
    this.mounds = [112, 206, 318].map(function (x) {
      var g = mk('g', {}, q.mounds);
      mk('path', { 'class': 'plateau-f-rule plateau-s-ink', 'stroke-width': 1.6, 'stroke-linejoin': 'round', d: 'M-12 0 Q-6 -8.6 0 -9 Q7 -8.6 12 0 Z' }, g);
      var d = mk('g', { 'class': 'plateau-f-muted', opacity: 0.6 }, g);
      mk('circle', { cx: -4, cy: -3, r: 0.7 }, d); mk('circle', { cx: 2, cy: -5.4, r: 0.7 }, d); mk('circle', { cx: 5, cy: -2.4, r: 0.6 }, d);
      return { x: x, len: atX(x)[0], g: g };
    });

    // --- plants whose roots the zokor reaches; it pulls them under
    this.plants = [160, 270].map(function (x, n) {
      var smp = atX(x);
      var root = mk('path', { d: 'M' + x + ' ' + GY + ' c1.5 6 -1.5 12 0 ' + f1(smp[2] - GY - 4) + ' M' + x + ' ' + (GY + 8) + ' q-4 3 -5 8 M' + x + ' ' + (GY + 13) + ' q4 3 4.4 8' }, q.roots);
      var g = mk('g', {}, q.plants);
      mk('path', { 'class': 'plateau-s plateau-s-teal', 'stroke-width': 1.3, d: 'M0 2 C-1 -5 1 -10 0 -14 M0 -3 q-5.5 -1 -7.5 -5.5 M0 -6 q5.5 -1 7 -5.5' }, g);
      var fl = mk('g', { 'class': 'plateau-f-flip' }, g);
      for (var k = 0; k < 5; k++) {
        var a = k * Math.PI * 2 / 5 - Math.PI / 2;
        mk('circle', { cx: f1(Math.cos(a) * 2.3), cy: f1(-15 + Math.sin(a) * 2.3), r: 1.7 }, fl);
      }
      mk('circle', { 'class': 'plateau-f-surface', cx: 0, cy: -15, r: 1.1 }, g);
      return { x: x, len: smp[0], g: g, root: root, ph: n * 1.7 };
    });

    // --- grass
    this.grass = [8, 16, 70, 84, 96, 132, 142, 178, 190, 228, 240, 252, 288, 300, 338, 348, 356].map(function (x) {
      var blades = [];
      for (var k = 0; k < 3; k++) blades.push({ dx: (k - 1) * 2.2 + (r() - 0.5), h: 5 + r() * 5.5, lean: (r() - 0.5) * 3 });
      return { x: x, blades: blades, el: mk('path', {}, q.grass), ph: r() * 6 };
    });

    // --- snow
    this.snow = [];
    for (i = 0; i < 30; i++) {
      this.snow.push({
        x: r() * 380, y: r() * GY, v: 9 + r() * 10, ph: r() * 6,
        el: mk('circle', { r: f1(0.5 + r() * 0.8), opacity: f2(0.35 + r() * 0.4) }, q.snow)
      });
    }

    // --- dirt thrown back by the zokor
    this.dirt = [];
    for (i = 0; i < 8; i++) this.dirt.push({ ph: i / 8, side: r() - 0.5, el: mk('circle', { r: f1(0.7 + r() * 0.7) }, q.dirt) });

    // --- yak coat: a skirt of long locks, chest and thigh locks, beard, mane, texture strands
    this.locks = [];
    function addLock(parent, x, by, ty, hw) {
      self.locks.push({ x: x, by: by, ty: ty, hw: hw, len: ty - by, ph: r() * 6, el: mk('path', { 'class': 'plateau-hair' }, parent) });
    }
    addLock(q.locks, -51, -34, -13, 5);
    for (var x = -47; x <= 37; x += 6) addLock(q.locks, x, -27, -9.5 + (r() - 0.5) * 3.2, 5.6);
    addLock(q.locks, 41, -34, -13, 5);
    addLock(q.locks, 44.5, -40, -19, 4);
    // a second, shorter tier higher on the flank
    for (x = -43; x <= 33; x += 9.5) addLock(q.locks, x, -40, -24 + (r() - 0.5) * 3, 5.2);
    addLock(q.beard, 38, -37, -24, 3.4);
    addLock(q.beard, 43, -34.5, -23, 3.2);
    addLock(q.beard, 48, -32.5, -24.5, 2.8);

    this.mane = [];
    for (x = -8; x <= 40; x += 5.4) this.mane.push({ x: x, y: backY(x) + 1.5, ph: r() * 6, el: mk('path', { 'class': 'plateau-hair' }, q.mane) });

    this.strands = [];
    for (x = -42; x <= 36; x += 7.2) this.strands.push({ x: x, y0: backY(x) + 5 + r() * 3, y1: -41 - r() * 5, ph: r() * 6, el: mk('path', {}, q.strands) });

    // --- legs: [hip x, phase offset, hind?, parent]
    this.legs = [
      { hx: -29, ph: 0.5, hind: true, far: true },
      { hx: 31, ph: 0.75, hind: false, far: true },
      { hx: -37, ph: 0.0, hind: true, far: false },
      { hx: 25, ph: 0.25, hind: false, far: false }
    ].map(function (lg) {
      var p = lg.far ? q.legsFar : q.legsNear;
      lg.up = mk('path', { 'class': 'plateau-s plateau-s-ink', 'stroke-width': 8 }, p);
      lg.lo = mk('path', { 'class': 'plateau-s plateau-s-ink', 'stroke-width': 5.2 }, p);
      lg.hoof = mk('path', { 'class': 'plateau-s plateau-s-ink', 'stroke-width': 6.6, 'stroke-linecap': 'butt' }, p);
      return lg;
    });

    // --- state
    this.pt = 0; this.ps = 0; this.prevPs = 0;
    this.t = 0; this.last = 0; this.raf = 0;
    this.active = true;
    this.amp = 0; this.walk = 0; this.dir = 1; this.dirT = 1;
    this.idle = 0; this.graze = 0; this.gust = 0; this.act = 0; this.digPh = 0;
    this.mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.reduced = !!(this.mq && this.mq.matches);

    this.onGust = function () { if (!self.reduced) self.gust = 1; };
    svg.addEventListener('pointerenter', this.onGust);
    svg.addEventListener('pointerdown', this.onGust);
    this.onMq = function () { self.reduced = self.mq.matches; self.sync(); };
    if (this.mq) {
      if (this.mq.addEventListener) this.mq.addEventListener('change', this.onMq);
      else if (this.mq.addListener) this.mq.addListener(this.onMq);
    }
    this.tick = function (ts) { self.frame(ts); };
    this.sync();
  }

  Figure.prototype.sync = function () {
    var run = this.active && !this.reduced;
    if (run && !this.raf) { this.last = 0; this.raf = requestAnimationFrame(this.tick); }
    if (!run && this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    if (this.reduced) this.still();
  };

  // one composed frame for reduced motion
  Figure.prototype.still = function () {
    this.ps = this.prevPs = 0.56; this.t = 2.2; this.amp = 0; this.dir = 1; this.graze = 0; this.gust = 0; this.act = 0;
    this.walk = 0; this.digPh = 0.9;
    this.render(true);
  };

  Figure.prototype.frame = function (ts) {
    this.raf = requestAnimationFrame(this.tick);
    var dt = this.last ? Math.min(0.05, (ts - this.last) / 1000) : 0.016;
    this.last = ts;
    this.t += dt;
    // ease progress toward the scroll position
    this.prevPs = this.ps;
    this.ps += (this.pt - this.ps) * (1 - Math.exp(-dt * 5));
    var dp = this.ps - this.prevPs, speed = Math.abs(dp) / dt;       // progress per second
    if (Math.abs(this.pt - this.ps) > 0.004) this.dirT = this.pt > this.ps ? 1 : -1;
    this.dir += (this.dirT - this.dir) * (1 - Math.exp(-dt * 11));
    var ampT = clamp(speed * 9, 0, 1);
    this.amp += (ampT - this.amp) * (1 - Math.exp(-dt * 8));
    this.act += (clamp(speed * 5, 0, 1) - this.act) * (1 - Math.exp(-dt * 6));
    this.walk += Math.abs(dp) * 160 / YAK_SCALE / CYCLE_DIST;
    this.idle = speed > 0.02 ? 0 : this.idle + dt;
    this.graze += ((this.idle > 1.3 ? 1 : 0) - this.graze) * (1 - Math.exp(-dt * (this.idle > 1.3 ? 2.2 : 7)));
    this.gust *= Math.exp(-dt * 1.3);
    this.digPh += dt * (7 + 34 * this.act);
    this.dt = dt;
    this.render(false);
  };

  // wind in world coordinates: negative blows to the left
  Figure.prototype.wind = function (x, ph) {
    var t = this.t, g = this.gust;
    return (-1.3 + 1.5 * Math.sin(1.9 * t + 0.07 * x + ph) + 0.7 * Math.sin(3.7 * t + 0.19 * x + ph * 1.7)) * (1 + 1.6 * g) - 4.5 * g;
  };

  Figure.prototype.render = function (still) {
    var q = this.q, t = this.t, ps = this.ps, i, n, w;

    // --- parallax
    q.sun.setAttribute('transform', 'translate(' + f2(3 - ps * 6) + ' 0)');
    q.far.setAttribute('transform', 'translate(' + f2(7 - ps * 14) + ' 0)');
    q.near.setAttribute('transform', 'translate(' + f2(13 - ps * 26) + ' 0)');
    var cl = q.cloud;
    var cx0 = ((70 - t * 2.2 - ps * 30) % 440 + 440) % 440 - 50, cx1 = ((236 - t * 3.1 - ps * 44) % 440 + 440) % 440 - 50;
    cl[0].setAttribute('transform', 'translate(' + f1(cx0) + ' 30)');
    cl[1].setAttribute('transform', 'translate(' + f1(cx1) + ' 50)');

    // --- snow
    var dt = still ? 0 : this.dt;
    for (i = 0; i < this.snow.length; i++) {
      n = this.snow[i];
      n.y += n.v * dt * (1 + this.gust);
      n.x += (-5 - 46 * this.gust + 3 * Math.sin(t * 1.3 + n.ph)) * dt;
      if (n.y > GY + 2) { n.y = -3; n.x = Math.random() * 400; }
      if (n.x < -4) n.x += 384;
      n.el.setAttribute('cx', f1(n.x)); n.el.setAttribute('cy', f1(n.y));
    }

    // --- grass
    for (i = 0; i < this.grass.length; i++) {
      n = this.grass[i]; w = this.wind(n.x, n.ph) * 0.75;
      var d = '';
      for (var k = 0; k < 3; k++) {
        var b = n.blades[k], bx = n.x + b.dx;
        d += 'M' + f1(bx) + ' ' + GY + 'Q' + f1(bx + b.lean * 0.3) + ' ' + f1(GY - b.h * 0.6) + ' ' + f1(bx + b.lean + w * b.h / 8) + ' ' + f1(GY - b.h);
      }
      n.el.setAttribute('d', d);
    }

    // --- tunnel and zokor
    var L = this.L, s = (F0 + (1 - F0) * ps) * L;
    q.tunnel.setAttribute('stroke-dasharray', f1(s) + ' ' + f1(L + 40));
    q.tunnelEdge.setAttribute('stroke-dasharray', f1(s) + ' ' + f1(L + 40));
    var dig = Math.sin(this.digPh);
    var c = clamp(s - 13.5 + dig * 0.9, 0, L);
    var p0 = q.tunnel.getPointAtLength(Math.max(0, c - 5)), p1 = q.tunnel.getPointAtLength(Math.min(L, c + 5)), pc = q.tunnel.getPointAtLength(c);
    var ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    q.zokor.setAttribute('transform', 'translate(' + f1(pc.x) + ' ' + f1(pc.y + 0.8) + ') rotate(' + f1(ang * 57.2958) + ') scale(' + f2(1 + dig * 0.012) + ' ' + f2(1 - dig * 0.02) + ')');
    q.zClaw.setAttribute('transform', 'rotate(' + f1(-12 + 26 * dig) + ' 8 4)');
    q.zHind.setAttribute('transform', 'rotate(' + f1(14 * Math.sin(this.digPh * 0.5 + 1)) + ' -8 6.4)');
    var face = q.tunnel.getPointAtLength(clamp(s + 4, 0, L)), ca = Math.cos(ang), sa = Math.sin(ang);
    for (i = 0; i < this.dirt.length; i++) {
      n = this.dirt[i];
      var life = still ? n.ph : ((n.ph + this.digPh * 0.11) % 1);
      var back = 3 + life * 13, up = (n.side * 9) - Math.sin(life * Math.PI) * 3;
      n.el.setAttribute('cx', f1(face.x - ca * back - sa * up));
      n.el.setAttribute('cy', f1(face.y - sa * back + ca * up));
      n.el.setAttribute('opacity', f2((1 - life) * (0.35 + 0.6 * this.act)));
    }
    for (i = 0; i < this.mounds.length; i++) {
      n = this.mounds[i];
      var sc = smooth((s - n.len - 6) / 16);
      n.g.setAttribute('transform', 'translate(' + n.x + ' ' + GY + ') scale(' + f2(0.4 + 0.6 * sc) + ' ' + f2(sc) + ')');
      n.g.setAttribute('opacity', sc > 0.02 ? 1 : 0);
    }
    for (i = 0; i < this.plants.length; i++) {
      n = this.plants[i];
      var sink = clamp((s - n.len + 4) / 18, 0, 1);
      var shake = still ? 0 : Math.sin(sink * Math.PI) * Math.sin(t * 34 + n.ph) * 9;
      var swayP = this.wind(n.x, n.ph) * 1.6;
      n.g.setAttribute('transform', 'translate(' + n.x + ' ' + f1(GY + smooth(sink) * 21) + ') rotate(' + f1(shake + swayP) + ')');
      n.root.setAttribute('opacity', f2(1 - sink));
    }

    // --- yak
    var dirSign = this.dir >= 0 ? 1 : -1;
    var amp = this.amp, bob = -Math.abs(Math.sin(this.walk * Math.PI * 4)) * 0.9 * amp;
    q.yak.setAttribute('transform', 'translate(' + f1(72 + ps * 160) + ' ' + GY + ')');
    var sx = this.dir * YAK_SCALE;
    if (Math.abs(sx) < 0.04) sx = 0.04 * dirSign;
    q.yakFlip.setAttribute('transform', 'scale(' + f2(sx) + ' ' + YAK_SCALE + ')');
    var breath = still ? 0 : Math.sin(t * 1.7) * 0.25;
    var bobTr = 'translate(0 ' + f2(bob + breath) + ')';
    q.yakBob.setAttribute('transform', bobTr);
    q.yakBob2.setAttribute('transform', bobTr);

    // legs: two-bone IK from hip to a foot that stays planted through the stance
    for (i = 0; i < 4; i++) {
      var lg = this.legs[i], ph = (this.walk + lg.ph) % 1, fx, lift = 0;
      if (ph < 0.6) fx = STRIDE / 2 - STRIDE * (ph / 0.6);
      else { var u = (ph - 0.6) / 0.4; fx = -STRIDE / 2 + STRIDE * (0.5 - 0.5 * Math.cos(Math.PI * u)); lift = 4.6 * Math.sin(Math.PI * u); }
      var hx = lg.hx, hy = -24 + bob, tx = lg.hx + (lg.hind ? -2 : 1) + fx * amp, ty = -2.4 - lift * amp;
      var A = 13.4, B = 11.6, dx = tx - hx, dy = ty - hy, dist = clamp(Math.sqrt(dx * dx + dy * dy), 3, A + B - 0.05);
      var base = Math.atan2(dy, dx), al = Math.acos(clamp((A * A + dist * dist - B * B) / (2 * A * dist), -1, 1));
      var ka = base + (lg.hind ? 1 : -1) * al, kx = hx + A * Math.cos(ka), ky = hy + A * Math.sin(ka);
      var lx = tx - kx, ly = ty - ky, ll = Math.sqrt(lx * lx + ly * ly) || 1;
      lg.up.setAttribute('d', 'M' + f1(hx) + ' ' + f1(hy - 4) + 'L' + f1(kx) + ' ' + f1(ky));
      lg.lo.setAttribute('d', 'M' + f1(kx) + ' ' + f1(ky) + 'L' + f1(tx) + ' ' + f1(ty));
      lg.hoof.setAttribute('d', 'M' + f1(tx - lx / ll * 0.6) + ' ' + f1(ty - ly / ll * 0.6) + 'L' + f1(tx + lx / ll * 2.4) + ' ' + f1(ty + ly / ll * 2.4));
    }

    // coat
    var yx = 72 + ps * 160, drag = -1.6 * amp;
    for (i = 0; i < this.locks.length; i++) {
      n = this.locks[i];
      w = dirSign * this.wind(yx + n.x * dirSign, n.ph) + drag;
      var k2 = n.len / 17;
      n.el.setAttribute('d', lockPath(n.x, n.by, n.x + w * 1.5 * k2, n.ty - Math.abs(w) * 0.22 * k2, n.hw));
    }
    for (i = 0; i < this.mane.length; i++) {
      n = this.mane[i];
      w = dirSign * this.wind(yx + n.x * dirSign, n.ph) + drag;
      n.el.setAttribute('d', 'M' + f1(n.x - 3.4) + ' ' + f1(n.y) + 'Q' + f1(n.x - 2) + ' ' + f1(n.y - 4) + ' ' + f1(n.x - 2.4 + w * 1.1) + ' ' + f1(n.y - 6.2 + Math.abs(w) * 0.25) + 'Q' + f1(n.x + 1.6) + ' ' + f1(n.y - 3.4) + ' ' + f1(n.x + 3.4) + ' ' + f1(n.y) + 'Z');
    }
    for (i = 0; i < this.strands.length; i++) {
      n = this.strands[i];
      w = dirSign * this.wind(yx + n.x * dirSign, n.ph) + drag;
      n.el.setAttribute('d', 'M' + f1(n.x) + ' ' + f1(n.y0) + 'Q' + f1(n.x - 1 + w * 0.3) + ' ' + f1((n.y0 + n.y1) / 2) + ' ' + f1(n.x - 2.4 + w * 0.8) + ' ' + f1(n.y1));
    }

    // tail: bushy, horse-like; idle sway, a flick now and then, lifted a little by wind
    var localWind = dirSign * this.wind(yx - 50 * dirSign, 0.4) + drag;
    var sw = Math.sin(t * 0.83), flick = sw > 0.72 ? (sw - 0.72) * 3.6 * Math.sin(t * 9.5) * 20 : 0;
    q.tail.setAttribute('transform', 'rotate(' + f1(still ? 6 : 4 - localWind * 3.2 + flick + amp * 6 * Math.sin(this.walk * Math.PI * 2)) + ' -50 -47)');

    // head: carried low when walking, down in the grass when the yak has stood a while
    var g = smooth(this.graze), munch = g * 2.2 * Math.sin(t * 6.5);
    var nod = amp * 2.4 * Math.sin(this.walk * Math.PI * 4 + 0.6);
    q.head.setAttribute('transform', 'translate(' + f1(g * 3) + ' ' + f1(g * 14) + ') rotate(' + f1(g * 28 + munch + nod) + ' 30 -50)');
    var es = Math.sin(t * 0.61 + 2), ef = es > 0.86 ? Math.sin(t * 22) * 14 : 0;
    q.ear.setAttribute('transform', 'rotate(' + f1(ef - localWind * 1.2) + ' 43 -51.5)');
    var blink = (t % 4.3) < 0.13 ? 0.12 : 1;
    q.eye.setAttribute('transform', 'translate(0 ' + f2(-45.6 * (1 - blink)) + ') scale(1 ' + blink + ')');
    // breath in cold air
    var pf = q.puffs.children;
    for (i = 0; i < pf.length; i++) {
      var pl = still ? 2 : ((t / 2.9 + i * 0.12) % 1) * 2.4;   // one exhale, three trailing rings
      var on = pl < 1 && g < 0.25;
      pf[i].setAttribute('opacity', on ? f2(Math.sin(pl * Math.PI) * 0.75) : 0);
      if (on) {
        pf[i].setAttribute('cx', f1(65 + pl * 11));
        pf[i].setAttribute('cy', f1(-31 - pl * 4 - i * 0.6));
        pf[i].setAttribute('r', f1(1 + pl * 2.8));
      }
    }
  };

  Figure.prototype.destroy = function () {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.svg.removeEventListener('pointerenter', this.onGust);
    this.svg.removeEventListener('pointerdown', this.onGust);
    if (this.mq) {
      if (this.mq.removeEventListener) this.mq.removeEventListener('change', this.onMq);
      else if (this.mq.removeListener) this.mq.removeListener(this.onMq);
    }
  };

  var current = null;
  window.SiteFigs = window.SiteFigs || {};
  window.SiteFigs.plateau = {
    mount: function (el) {
      if (!el) return;
      if (current) current.destroy();
      current = new Figure(el);
    },
    setProgress: function (p) {
      if (!current) return;
      p = +p;
      if (p !== p) return;
      current.pt = clamp(p, 0, 1);
    },
    setActive: function (on) {
      if (!current) return;
      current.active = !!on;
      current.sync();
    }
  };
})();
