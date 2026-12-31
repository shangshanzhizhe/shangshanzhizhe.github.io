/* Formica worker walking under two supergene haplotypes.
   Scroll progress drives the gait and flips the middle segment of haplotype 2
   into its inverted arrangement; the thorax colour follows the haplotype.
   API: SiteFigs.ant = { mount(el), setProgress(p), setActive(bool) } */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var W = 360, H = 200, GROUND = 186, CX = 180;
  var TOP_Y = 17, BOT_Y = 41, BAR_H = 8;
  var STRIDE_PX = 58;            // ground covered per gait cycle
  var CYCLES_PER_SCROLL = 7;     // gait cycles over one full scroll pass
  var IDLE_HZ = 0.45;            // slow walk while visible and not scrolling

  var CSS = [
    '.ant-svg{display:block;width:100%;height:auto;overflow:visible}',
    '.ant-svg text{font-family:var(--mono,ui-monospace,monospace);font-size:10px;fill:var(--muted)}',
    '.ant-svg .ant-ink{fill:var(--ink)}',
    '.ant-svg .ant-teal{fill:var(--teal)}',
    '.ant-svg .ant-mix{fill:var(--teal);fill:color-mix(in srgb,var(--flip) var(--ant-f,0%),var(--teal))}',
    '.ant-svg .ant-ln{fill:none;stroke:var(--ink);stroke-linecap:round;stroke-linejoin:round}',
    '.ant-svg .ant-pale{fill:none;stroke:var(--surface,var(--paper));stroke-linecap:round;stroke-linejoin:round}',
    '.ant-svg .ant-muted{fill:none;stroke:var(--muted);stroke-linecap:round}',
    '.ant-svg .ant-grass{fill:none;stroke:var(--teal);stroke-width:1.3;stroke-linecap:round}',
    '.ant-svg .ant-eye{fill:var(--surface,var(--paper))}',
    '.ant-svg .ant-far{opacity:.42}',
    '.ant-svg .ant-lab-inv{fill:var(--flip)}'
  ].join('\n');

  function S(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function f1(n) { return Math.round(n * 10) / 10; }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function smooth(a, b, x) { x = clamp01((x - a) / (b - a)); return x * x * (3 - 2 * x); }
  function frac(x) { return x - Math.floor(x); }

  /* haplotype blocks: [x0, x1, inInversion] */
  var BLOCKS = [
    [24, 62, 0], [65, 103, 0],
    [108, 141, 1], [145, 178, 1], [182, 215, 1], [219, 252, 1],
    [257, 295, 0], [298, 336, 0]
  ];

  /* legs: root (coxa tip), foot range while on the ground (front, back), knee rise, knee bias */
  var LEGS = [
    { name: 'fore', rx: 207, ry: 145, aep: 262, pep: 231, rise: 13, bias: 0.4, kx: 2 },
    { name: 'mid',  rx: 189, ry: 146, aep: 210, pep: 182, rise: 8,  bias: 0.5,  kx: -5 },
    { name: 'hind', rx: 171, ry: 145, aep: 147, pep: 110, rise: 17, bias: 0.3, kx: -2 }
  ];
  var DUTY = 0.62;

  var st = { el: null, svg: null, active: false, raf: 0, last: 0, clock: 0,
             target: 0, p: 0, reduced: false, parts: null };

  function build(el) {
    if (!document.getElementById('ant-style')) {
      var s = document.createElement('style');
      s.id = 'ant-style'; s.textContent = CSS;
      document.head.appendChild(s);
    }
    var svg = S('svg', { 'class': 'ant-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img',
      'aria-label': 'A Formica worker ant walking beneath two haplotypes of a supergene. ' +
        'As the page scrolls, the middle segment of the second haplotype flips into its inverted arrangement, ' +
        'the ribbons joining the two copies cross, and the ant\u2019s thorax changes colour with it.' });
    var P = { svg: svg };

    /* ---------- haplotypes ---------- */
    var hap = S('g', { id: 'ant-hap' }, svg);
    S('text', { x: 24, y: 11 }, hap).textContent = 'standard';
    P.labStd = S('text', { x: 24, y: 61 }, hap); P.labStd.textContent = 'standard';
    P.labInv = S('text', { x: 24, y: 61, 'class': 'ant-lab-inv' }, hap); P.labInv.textContent = 'inverted';
    P.ribbons = []; P.bot = []; P.chev = [];
    var gRib = S('g', { opacity: '.2' }, hap), gBar = S('g', null, hap);
    var nInv = 0;
    BLOCKS.forEach(function (b) {
      var cls = b[2] ? 'ant-mix' : 'ant-teal';
      var shade = b[2] ? 0.5 + 0.166 * nInv : 1;
      P.ribbons.push(S('path', { 'class': cls }, gRib));
      S('rect', { 'class': 'ant-teal', x: b[0], y: TOP_Y, width: b[1] - b[0], height: BAR_H, rx: 3, opacity: shade }, gBar);
      P.bot.push(S('rect', { 'class': cls, y: BOT_Y, height: BAR_H, rx: 3, opacity: shade }, gBar));
      if (b[2]) {
        S('path', { 'class': 'ant-pale', 'stroke-width': 1.3, d: chevrons(b, TOP_Y, 1) }, gBar);
        P.chev.push(S('path', { 'class': 'ant-pale', 'stroke-width': 1.3 }, gBar));
        nInv++;
      } else P.chev.push(null);
    });
    P.bp = S('path', { 'class': 'ant-muted', 'stroke-width': 1, 'stroke-dasharray': '1.5 2' }, hap);
    P.link = S('path', { 'class': 'ant-muted', 'stroke-width': 1, 'stroke-dasharray': '1 4', opacity: '.75' }, svg);

    /* ---------- ground ---------- */
    P.ground = S('path', { 'class': 'ant-muted', 'stroke-width': 1.3, d: 'M6 ' + GROUND + ' H354', 'stroke-dasharray': '16 9 3 12' }, svg);
    P.props = [];
    [[30, 'g'], [118, 'p'], [176, 'g'], [262, 'p'], [330, 'g'], [395, 'p']].forEach(function (d) {
      var g = S('g', null, svg);
      if (d[1] === 'g') S('path', { 'class': 'ant-grass', d: 'M0 0 q2 -9 -2 -15 M4 0 q0 -7 5 -11 M-3 0 q-1 -5 -5 -7' }, g);
      else S('path', { 'class': 'ant-muted', 'stroke-width': 1.2, d: 'M-4 0 q1 -4 5 -4 q4 0 5 4' }, g);
      P.props.push({ g: g, x: d[0] });
    });

    /* ---------- ant ---------- */
    var ant = P.ant = S('g', { id: 'ant-worker' }, svg);
    P.shadow = S('ellipse', { 'class': 'ant-ink', cx: 168, cy: GROUND + 1.5, rx: 86, ry: 2.6, opacity: '.09' }, ant);
    P.far = S('g', { 'class': 'ant-far' }, ant);
    var body = P.body = S('g', null, ant);
    P.near = S('g', null, ant);

    // gaster: five visible tergites, pubescence, acidopore at the tip (Formicinae have no sting)
    var gas = P.gaster = S('g', null, body);
    S('path', { 'class': 'ant-ink', d: 'M142 127 C140 109 122 103 102 106 C82 109 68 121 69 133 C70 139 74 143 80 146 C98 153 126 149 138 139 C141 135 142 131 142 127 Z' }, gas);
    S('path', { 'class': 'ant-pale', 'stroke-width': 1.2, opacity: '.75', d: 'M127 106 C121 120 122 137 128 147 M111 105 C104 120 105 139 111 150 M95 108 C88 121 89 138 95 149 M81 115 C76 124 77 136 82 146' }, gas);
    S('path', { 'class': 'ant-pale', 'stroke-width': .8, opacity: '.45', d: 'M134 112 l2 -4 M119 108 l1 -5 M103 109 l0 -5 M88 114 l-2 -4 M76 122 l-4 -3 M72 132 l-5 0 M118 126 l3 -2 M102 128 l3 -2 M87 130 l3 -2 M118 138 l3 -1 M102 141 l3 -1' }, gas);
    S('circle', { 'class': 'ant-eye', cx: 70.5, cy: 135, r: 1.1, opacity: '.8' }, gas);
    // petiole: one upright scale
    S('path', { 'class': 'ant-ln', 'stroke-width': 3, d: 'M141 132 L158 131' }, body);
    S('path', { 'class': 'ant-ink', d: 'M145.5 135 L147.5 116 Q150 112 152.5 116 L154.5 135 Z' }, body);
    // mesosoma: pronotum, mesonotum, groove, rounded propodeum
    S('path', { 'class': 'ant-mix', d: 'M214 124 C214 112 204 106 194 107 C188 107 184 110 180 113.5 C177 115 175 114 172 113 C164 111 157 117 157 126 C157 132 160 137 166 138 L206 138 C211 136 214 131 214 124 Z' }, body);
    S('path', { 'class': 'ant-pale', 'stroke-width': 1, opacity: '.7', d: 'M197 107.5 C192 116 192 128 196 137 M179 114.5 C176 122 177 131 180 137' }, body);
    S('circle', { 'class': 'ant-eye', cx: 166.5, cy: 122, r: 1.2, opacity: '.8' }, body);
    S('path', { 'class': 'ant-ln', 'stroke-width': 3.2, d: 'M212 122 L220 119' }, body);
    // head, with far antenna behind it
    var head = P.head = S('g', null, body);
    P.antF = antenna(head, 244, 107, true, -16);
    S('path', { 'class': 'ant-ink', d: 'M218 118 C216 104 226 97 237 98 C248 99 254.5 108 252.5 118 C251.5 124 246 129 240 130.5 C232 132 220 128 218 118 Z' }, head);
    S('path', { 'class': 'ant-ink', d: 'M247 121.5 L262 127.5 L258.5 129 L260 131 L255.5 131 L244 127.5 Z' }, head);
    S('path', { 'class': 'ant-pale', 'stroke-width': .9, opacity: '.6', d: 'M250.5 111 C248 116 247 120 246.5 124' }, head);
    S('ellipse', { 'class': 'ant-eye', cx: 237.5, cy: 108, rx: 2.5, ry: 3.3, transform: 'rotate(-15 237.5 108)' }, head);
    S('path', { 'class': 'ant-ln', 'stroke-width': 1, d: 'M224 126.5 l3 5 M229 129 l4 4.5' }, head); // palps
    P.antN = antenna(head, 246.5, 109.5, false, 6);

    // legs
    P.legs = [];
    LEGS.forEach(function (L, i) {
      [0, 1].forEach(function (far) {
        var g = S('g', null, far ? P.far : P.near);
        var o = { L: L, far: far, off: ((i % 2) ^ far) ? 0.5 : 0 };
        o.coxa = S('path', { 'class': 'ant-ln', 'stroke-width': 4.6 }, g);
        o.femur = S('path', { 'class': 'ant-ln', 'stroke-width': 3.1 }, g);
        o.tibia = S('path', { 'class': 'ant-ln', 'stroke-width': 2.1 }, g);
        o.tarsus = S('path', { 'class': 'ant-ln', 'stroke-width': 1.25 }, g);
        P.legs.push(o);
      });
    });

    el.textContent = '';
    el.appendChild(svg);
    return P;
  }

  function antenna(parent, bx, by, far, rest) {
    var ex = bx + 15, ey = by - 20;
    var g = S('g', far ? { 'class': 'ant-far' } : null, parent);
    S('path', { 'class': 'ant-ln', 'stroke-width': 2, d: 'M' + bx + ' ' + by + ' L' + ex + ' ' + ey }, g);
    var fu = S('g', null, g);
    // funiculus: 11 short segments after the elbow
    S('path', { 'class': 'ant-ln', 'stroke-width': 2.3, 'stroke-linecap': 'butt', 'stroke-dasharray': '2.35 .8',
      d: 'M' + ex + ' ' + ey + ' c9 -5 21 -5 31 4' }, fu);
    return { g: g, fu: fu, bx: bx, by: by, ex: ex, ey: ey, ph: far ? 1.7 : 0, rest: rest };
  }

  function chevrons(b, y, c) {
    var m = (b[0] + b[1]) / 2, cy = y + BAR_H / 2, d = '';
    [-5, 3].forEach(function (o) {
      var xa = CX + (m + o - CX) * c, xb = CX + (m + o + 3 - CX) * c;
      d += 'M' + f1(xa) + ' ' + (cy - 2.3) + ' L' + f1(xb) + ' ' + cy + ' L' + f1(xa) + ' ' + (cy + 2.3);
    });
    return d;
  }

  function drawHap(P, f) {
    var c = Math.cos(Math.PI * f), y1 = TOP_Y + BAR_H, y2 = BOT_Y, ym = (y1 + y2) / 2;
    P.svg.style.setProperty('--ant-f', Math.round(f * 100) + '%');
    BLOCKS.forEach(function (b, i) {
      var k = b[2] ? c : 1;
      var a = CX + (b[0] - CX) * k, z = CX + (b[1] - CX) * k;
      var lo = Math.min(a, z), w = Math.max(Math.abs(z - a), 1.2);
      var r = P.bot[i];
      r.setAttribute('x', f1(lo)); r.setAttribute('width', f1(w)); r.setAttribute('rx', f1(Math.min(3, w / 2)));
      P.ribbons[i].setAttribute('d',
        'M' + b[0] + ' ' + y1 + ' C' + b[0] + ' ' + ym + ' ' + f1(a) + ' ' + ym + ' ' + f1(a) + ' ' + y2 +
        ' L' + f1(z) + ' ' + y2 + ' C' + f1(z) + ' ' + ym + ' ' + b[1] + ' ' + ym + ' ' + b[1] + ' ' + y1 + ' Z');
      if (P.chev[i]) {
        P.chev[i].setAttribute('d', chevrons(b, BOT_Y, c));
        P.chev[i].setAttribute('opacity', f1(Math.min(1, Math.abs(c) * 2.5)));
      }
    });
    P.labStd.setAttribute('opacity', f1(1 - smooth(0.25, 0.47, f)));
    P.labInv.setAttribute('opacity', f1(smooth(0.53, 0.75, f)));
    P.bp.setAttribute('d', 'M105.5 ' + (TOP_Y - 3) + ' V' + (BOT_Y + BAR_H + 3) + ' M254.5 ' + (TOP_Y - 3) + ' V' + (BOT_Y + BAR_H + 3));
  }

  function drawLeg(o, phase, bob) {
    var L = o.L, t = frac(phase + o.off), x, lift = 0;
    if (t < DUTY) x = L.aep - (L.aep - L.pep) * (t / DUTY);
    else {
      var s = (t - DUTY) / (1 - DUTY), e = s * s * (3 - 2 * s);
      x = L.pep + (L.aep - L.pep) * e; lift = Math.sin(Math.PI * s);
    }
    var sh = o.far ? 5 : 0;                       // far-side legs sit a little ahead in this view
    var rx = L.rx + sh * 0.6, ry = L.ry + bob - (o.far ? 1.5 : 0);
    var ax = x + sh, ay = GROUND - 5 - lift * 8;
    var kx = rx + (ax - rx) * L.bias + L.kx, ky = ry - L.rise - lift * 3;
    var tx = ax + 8.5 - lift * 2, ty = ay + 5 + lift * 2.5;
    var cxa = L.name === 'fore' ? 3 : L.name === 'hind' ? -3 : 0;
    o.coxa.setAttribute('d', 'M' + f1(rx - cxa) + ' ' + f1(ry - 7) + ' L' + f1(rx) + ' ' + f1(ry));
    o.femur.setAttribute('d', 'M' + f1(rx) + ' ' + f1(ry) + ' L' + f1(kx) + ' ' + f1(ky));
    o.tibia.setAttribute('d', 'M' + f1(kx) + ' ' + f1(ky) + ' L' + f1(ax) + ' ' + f1(ay));
    o.tarsus.setAttribute('d', 'M' + f1(ax) + ' ' + f1(ay) + ' Q' + f1(ax + 4) + ' ' + f1(ay + 4.5) + ' ' + f1(tx) + ' ' + f1(ty) +
      ' l2.2 -1.4');
  }

  function render() {
    var P = st.parts; if (!P) return;
    var p = st.reduced ? 1 : st.p, t = st.reduced ? 0 : st.clock;
    var phase = st.reduced ? 0.12 : p * CYCLES_PER_SCROLL + t * IDLE_HZ;
    var f = smooth(0.32, 0.68, p);
    drawHap(P, f);

    var shift = phase * STRIDE_PX;
    P.ground.setAttribute('stroke-dashoffset', f1(shift % 40));
    P.props.forEach(function (o) {
      var x = ((o.x - shift) % 440 + 440) % 440 - 40;
      o.g.setAttribute('transform', 'translate(' + f1(x) + ' ' + GROUND + ')');
      o.g.setAttribute('opacity', f1(clamp01(Math.min(x - 2, 358 - x) / 14)));
    });

    var dx = (p - 0.5) * 26;
    var bob = Math.sin(phase * 4 * Math.PI) * 0.7;
    P.ant.setAttribute('transform', 'translate(' + f1(dx) + ' 0)');
    P.body.setAttribute('transform', 'translate(0 ' + f1(bob) + ')');
    P.gaster.setAttribute('transform', 'rotate(' + f1(Math.sin(phase * 2 * Math.PI + 0.6) * 1.8) + ' 142 131)');
    P.head.setAttribute('transform', 'rotate(' + f1(Math.sin(phase * 4 * Math.PI + 1) * 1.6 + Math.sin(t * 0.9) * 1.5) + ' 216 121)');
    [P.antN, P.antF].forEach(function (a) {
      var s1 = a.rest + Math.sin(t * 2.3 + a.ph) * 7 + Math.sin(t * 5.1 + a.ph * 2) * 3;
      var s2 = Math.sin(t * 3.4 + a.ph + 1) * 11 + Math.sin(t * 7.3 + a.ph) * 4;
      a.g.setAttribute('transform', 'rotate(' + f1(s1) + ' ' + a.bx + ' ' + a.by + ')');
      a.fu.setAttribute('transform', 'rotate(' + f1(s2) + ' ' + a.ex + ' ' + a.ey + ')');
    });
    P.legs.forEach(function (o) { drawLeg(o, phase, bob); });

    var lx = 186 + dx, ly = 105 + bob;
    P.link.setAttribute('d', 'M180 ' + (BOT_Y + BAR_H + 4) + ' C180 78 ' + f1(lx) + ' 82 ' + f1(lx) + ' ' + f1(ly));
    P.link.setAttribute('stroke-dashoffset', f1(-(t * 9) % 5));
  }

  function tick(now) {
    if (!st.active) { st.raf = 0; return; }
    var dt = Math.min(0.05, (now - st.last) / 1000 || 0); st.last = now;
    st.clock += dt;
    st.p += (st.target - st.p) * Math.min(1, dt * 9);
    render();
    st.raf = requestAnimationFrame(tick);
  }
  function start() {
    if (st.raf || !st.active || st.reduced || !st.parts) return;
    st.last = performance.now();
    st.raf = requestAnimationFrame(tick);
  }
  function stop() { if (st.raf) cancelAnimationFrame(st.raf); st.raf = 0; }

  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function onMq() { st.reduced = !!(mq && mq.matches); stop(); render(); start(); }
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq); }

  window.SiteFigs = window.SiteFigs || {};
  window.SiteFigs.ant = {
    mount: function (el) {
      if (!el) return;
      stop();
      st.el = el; st.parts = build(el);
      st.reduced = !!(mq && mq.matches);
      st.p = st.target;
      render(); start();
    },
    setProgress: function (p) {
      p = +p; if (p !== p) return;
      st.target = clamp01(p);
      if (!st.raf) { st.p = st.target; render(); }
    },
    setActive: function (on) {
      st.active = !!on;
      if (st.active) start(); else stop();
    }
  };
})();
