/* Cricket figure: a male Teleogryllus oceanicus whose song fades as the
 * flatwing morph takes over. No dependencies.
 *
 *   SiteFigs.cricket.mount(el)        build the figure inside el
 *   SiteFigs.cricket.setProgress(p)   scroll progress of the figure, 0..1
 *   SiteFigs.cricket.setActive(bool)  false stops the animation loop and the sound
 *
 * Scrolling turns a normal-winged singing male (p = 0) into a silent flatwing
 * male (p = 1): the harp and mirror disappear from the wing, the sound waves
 * and the oscillogram die out, and the parasitoid fly loses its target.
 * Flatwing males keep making the wing motion, so the wings never stop.
 * Sound is synthesised with Web Audio and only plays after a button press.
 */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var W = 360, H = 228;

  /* ---------- song pattern (seconds) ----------
     One long chirp of 6 pulses, then 7 short two-pulse chirps, then a pause.
     Each pulse is one closing stroke of the forewings. */
  var CYCLE = 1.7, CARRIER = 4800;
  var PULSES = [];
  (function () {
    var i;
    for (i = 0; i < 6; i++) PULSES.push({ t: i * 0.066, d: 0.042, a: 0.7 + 0.06 * i, long: true });
    for (i = 0; i < 7; i++) {
      PULSES.push({ t: 0.47 + i * 0.112, d: 0.03, a: 0.85, long: false });
      PULSES.push({ t: 0.47 + i * 0.112 + 0.042, d: 0.03, a: 0.9, long: false });
    }
  })();
  var STEP = 0.002, ENV = new Float32Array(Math.round(CYCLE / STEP));
  PULSES.forEach(function (p) {
    var a = Math.round(p.t / STEP), n = Math.round(p.d / STEP);
    for (var k = 0; k < n; k++) ENV[a + k] = p.a * Math.sin(Math.PI * (k + 0.5) / n);
  });
  function mod(a, b) { return ((a % b) + b) % b; }
  function env(t) { return ENV[Math.floor(mod(t, CYCLE) / STEP) % ENV.length]; }
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function f1(x) { return Math.round(x * 10) / 10; }

  function el(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  var CSS = [
    '.cricket-fig{position:relative;margin:0 0 14px}',
    '.cricket-fig .cricket-svg{display:block;width:100%;height:auto;margin:0;overflow:hidden;touch-action:pan-y}',
    '.cricket-svg .cricket-ink{fill:var(--ink,#14221f)}',
    '.cricket-svg .cricket-teal{fill:var(--teal,#0e7767)}',
    '.cricket-svg .cricket-flip{fill:var(--flip,#c93c64)}',
    '.cricket-svg .cricket-edge{stroke:var(--paper,#f3f5f1);stroke-width:1;stroke-linejoin:round}',
    '.cricket-svg .cricket-eye{fill:var(--paper,#f3f5f1)}',
    '.cricket-svg .cricket-ln{fill:none;stroke:var(--ink,#14221f);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '.cricket-svg .cricket-pp{fill:none;stroke:var(--paper,#f3f5f1);stroke-width:1;stroke-linecap:round}',
    '.cricket-svg .cricket-st{stroke:var(--teal,#0e7767)}',
    '.cricket-svg .cricket-sf{stroke:var(--flip,#c93c64)}',
    '.cricket-svg .cricket-sm{stroke:var(--muted,#5a6a65)}',
    '.cricket-svg .cricket-lensbg{fill:var(--surface,#fbfcfa);stroke:var(--muted,#5a6a65);stroke-width:1.2}',
    '.cricket-svg text{font-family:var(--mono,ui-monospace,Menlo,Consolas,monospace);font-size:8.5px;fill:var(--muted,#5a6a65)}',
    '.cricket-svg text.cricket-hot{fill:var(--flip,#c93c64)}',
    '.cricket-btn{display:inline-flex;align-items:center;gap:8px;min-height:40px;margin:8px 0 0;padding:0 14px 0 12px;',
    'font:500 12.5px/1 var(--mono,ui-monospace,Menlo,Consolas,monospace);color:var(--ink,#14221f);background:var(--surface,#fbfcfa);',
    'border:1px solid var(--rule,#d5dcd6);border-radius:999px;cursor:pointer;-webkit-tap-highlight-color:transparent;',
    'transition:border-color .2s,color .2s,background-color .2s}',
    '.cricket-btn:hover{border-color:var(--flip,#c93c64)}',
    '.cricket-btn:focus-visible{outline:2px solid var(--flip,#c93c64);outline-offset:2px}',
    '.cricket-btn[aria-pressed="true"]{border-color:var(--flip,#c93c64);color:var(--flip,#c93c64);background:var(--flip-soft,#f6e3e9)}',
    '.cricket-fig .cricket-btn-icon{display:block;width:12px;height:12px;margin:0;flex:none}',
    '.cricket-btn-icon path{fill:currentColor}',
    '.cricket-note{display:inline-block;margin:0 0 0 10px;font:12px/1.3 var(--mono,ui-monospace,Menlo,Consolas,monospace);color:var(--muted,#5a6a65)}',
    '@media (prefers-reduced-motion:reduce){.cricket-btn{transition:none}}'
  ].join('');

  /* ---------- wing venation in the lens: normal male -> flatwing ----------
     Each vein is one cubic [x0,y0, c1x,c1y, c2x,c2y, x1,y1]; base of the wing
     is on the right. Normal: file, harp veins, diagonal, mirror. Flatwing:
     the same veins run lengthwise, as in a female wing. */
  var VEINS = [
    { w: 1.1, n: [82, 44, 66, 33, 42, 31, 24, 40], f: [82, 44, 66, 33, 42, 31, 24, 40] },            // leading edge vein
    { w: 2.6, n: [75, 35, 72, 46, 70, 58, 67, 70], f: [82, 57, 66, 62, 46, 67, 30, 66], file: 1 },   // stridulatory file (Cu2)
    { w: 1.1, n: [73, 38, 62, 42, 52, 47, 45, 53], f: [82, 47, 64, 40, 44, 39, 23, 44] },            // diagonal vein
    { w: 1.1, n: [72, 46, 64, 49, 58, 55, 54, 63], f: [82, 50, 64, 46, 44, 46, 21, 49] },            // harp vein
    { w: 1.1, n: [70, 55, 65, 57, 61, 62, 58, 68], f: [82, 53, 64, 52, 44, 53, 21, 54] },            // harp vein
    { w: 1.3, n: [45, 53, 41, 42, 28, 42, 27, 53], f: [82, 55, 64, 57, 44, 60, 24, 59] },            // mirror, upper rim
    { w: 1.3, n: [45, 53, 43, 65, 30, 66, 27, 53], f: [60, 60, 52, 63, 42, 65, 32, 64] },            // mirror, lower rim
    { w: 1.0, n: [43, 49, 38, 53, 33, 56, 29, 58], f: [58, 49, 50, 49, 42, 50, 34, 51] }             // vein dividing the mirror
  ];

  var ANT = [  // antennae: base, two control points, tip
    { p: [221, 113, 248, 90, 298, 84, 349, 97], ph: 0 },
    { p: [219, 111, 240, 74, 290, 60, 341, 65], ph: 1.7 }
  ];
  var ARC_C = [128, 98], ARC_R0 = 22, ARC_R1 = 170, ARC_V = 150;      // sound waves leave the wings
  var ARC_A0 = -105 * Math.PI / 180, ARC_A1 = -14 * Math.PI / 180;
  var OSC = { x0: 16, x1: 344, y: 208, h: 13, n: 165, dt: 0.0125 };
  var HINGE = [170, 110], WING_UP = 28, WING_STROKE = 5;

  var S = null;  // state of the mounted figure

  function build(host) {
    if (!document.getElementById('cricket-style')) {
      var st = document.createElement('style');
      st.id = 'cricket-style';
      st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    var wrap = document.createElement('div');
    wrap.className = 'cricket-fig';
    var svg = el('svg', {
      'class': 'cricket-svg', viewBox: '0 0 ' + W + ' ' + H, role: 'img',
      'aria-label': 'A male field cricket rubbing its forewings to sing. As you scroll, its wings turn into flatwings and the song falls silent, so the parasitoid fly can no longer find it.'
    }, wrap);
    var defs = el('defs', {}, svg);
    el('path', { d: 'M83 50 C76 31 40 26 22 39 C14 46 15 60 24 67 C42 77 74 74 83 58 Z' }, el('clipPath', { id: 'cricket-lens-clip' }, defs));

    /* ground and grass */
    el('path', { 'class': 'cricket-ln cricket-sm', 'stroke-width': 1.4, d: 'M8 172 H352' }, svg);
    var grass = [];
    [[20, 26, -4], [27, 15, 5], [300, 22, 5], [309, 32, -3], [318, 14, 6], [342, 20, -4]].forEach(function (g) {
      grass.push({ x: g[0], h: g[1], lean: g[2], node: el('path', { 'class': 'cricket-ln cricket-st', 'stroke-width': 1.4 }, svg) });
    });

    /* sound waves */
    var arcsG = el('g', {}, svg), arcs = [];
    for (var i = 0; i < 26; i++) arcs.push(el('path', { 'class': 'cricket-ln cricket-sf', opacity: 0 }, arcsG));

    /* parasitoid fly (Ormia ochracea), facing the cricket */
    var fly = el('g', {}, svg);
    var flyBody = el('g', {}, fly);
    el('path', { 'class': 'cricket-ln cricket-sf', 'stroke-width': 0.9, d: 'M-3 3 l-2 5 M0 3.5 l0 5 M3 3.5 l2.5 4.5' }, flyBody);
    el('ellipse', { 'class': 'cricket-flip', cx: 6.5, cy: 1, rx: 6, ry: 4 }, flyBody);
    el('ellipse', { 'class': 'cricket-flip', cx: 0, cy: 0, rx: 4.6, ry: 3.8 }, flyBody);
    el('circle', { 'class': 'cricket-flip', cx: -5.6, cy: -0.4, r: 3 }, flyBody);
    el('circle', { 'class': 'cricket-eye', cx: -6.6, cy: -1, r: 1.3 }, flyBody);
    var flyWings = [
      el('ellipse', { 'class': 'cricket-flip', cx: 5, cy: -8, rx: 8.5, ry: 2.6, opacity: 0.45 }, flyBody),
      el('ellipse', { 'class': 'cricket-flip', cx: 5, cy: -8, rx: 8.5, ry: 2.6, opacity: 0.3 }, flyBody)
    ];
    var flyLabel = el('text', { x: 0, y: 19, 'text-anchor': 'middle', 'class': 'cricket-hot' }, fly);
    flyLabel.textContent = 'parasitoid fly';

    /* ---- the cricket, side view, facing right ---- */
    var body = el('g', {}, svg);

    // cerci: long, unsegmented, hairy
    el('path', { 'class': 'cricket-ln', 'stroke-width': 1.5, d: 'M84 127 C68 121 52 118 34 111 M84 134 C68 137 52 141 33 148' }, body);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 0.6, d: 'M74 123.5 l-1.5 -3 M66 120.6 l-1.5 -3 M58 118 l-1.5 -3 M50 115.6 l-1.5 -3 M42 113 l-1.5 -3 M70 122 l0.5 3 M62 119.4 l0.5 3 M54 117 l0.5 3 M46 114.4 l0.5 3 M74 136.2 l-1 3 M66 137.8 l-1 3 M58 139.8 l-1 3 M50 142.2 l-1 3 M42 145 l-1 3 M70 137 l-0.5 -3 M62 138.8 l-0.5 -3 M54 141 l-0.5 -3 M46 143.6 l-0.5 -3' }, body);

    // far-side legs
    var far = el('g', { opacity: 0.5 }, body);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 3.2, d: 'M194 139 L212 150' }, far);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 1.8, d: 'M212 150 L218 167 L230 171' }, far);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 3.2, d: 'M184 141 L180 156' }, far);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 1.8, d: 'M180 156 L186 168 L198 171' }, far);
    el('path', { 'class': 'cricket-ink', d: 'M176 136 C166 118 150 104 134 96 C129 100 131 106 136 110 C149 120 160 131 166 143 Z' }, far);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 2, d: 'M134 98 L119 166 L107 171' }, far);

    // far forewing (the left wing, underneath)
    var wingFar = el('g', {}, body);
    el('path', { 'class': 'cricket-teal', opacity: 0.45, d: 'M170 109 C142 99 106 103 86 120 C110 127 146 125 170 118 Z' }, wingFar);

    // abdomen with segment lines
    el('path', { 'class': 'cricket-ink', d: 'M172 111 C142 107 102 112 82 124 C76 128 77 136 85 139 C112 147 150 147 173 142 Z' }, body);
    el('path', { 'class': 'cricket-pp', opacity: 0.5, d: 'M98 118 C94 126 95 135 99 142 M112 114 C108 124 109 136 113 144 M127 112 C123 123 124 136 128 145 M142 110 C139 122 139 136 143 145 M157 110 C154 122 154 135 158 144' }, body);

    // pronotum (saddle-shaped shield of the prothorax)
    el('path', { 'class': 'cricket-ink', d: 'M169 108 C177 103 190 103 198 108 L199 138 C191 143 177 143 169 140 Z' }, body);
    el('path', { 'class': 'cricket-pp', opacity: 0.7, d: 'M169.5 109 C167.5 119 167.5 130 169.5 140 M198.6 109 C200.4 119 200.4 129 199.4 138' }, body);
    el('path', { 'class': 'cricket-pp', opacity: 0.45, d: 'M173 111 C179 108 189 108 195 111' }, body);

    // head: globular, mouthparts pointing down
    el('ellipse', { 'class': 'cricket-ink', cx: 211, cy: 124, rx: 15.5, ry: 17.5 }, body);
    el('path', { 'class': 'cricket-ink', d: 'M213 139 C217 143 223 142 225 137 L221 131 Z' }, body);          // labrum and mandible
    el('path', { 'class': 'cricket-ln', 'stroke-width': 1.3, d: 'M218 141 L223 148 L221 154 M212 141 L214 149 L211 153' }, body); // palps
    el('ellipse', { 'class': 'cricket-eye', cx: 217, cy: 116, rx: 4.2, ry: 5.4, transform: 'rotate(-14 217 116)' }, body);  // compound eye
    el('ellipse', { 'class': 'cricket-ink', cx: 218, cy: 116.5, rx: 1.7, ry: 2.6, transform: 'rotate(-14 218 116.5)' }, body);
    el('circle', { 'class': 'cricket-ink', cx: 220.5, cy: 112.5, r: 2.4 }, body);                              // antennal sockets
    var antNodes = [el('path', { 'class': 'cricket-ln', 'stroke-width': 1.3 }, body), el('path', { 'class': 'cricket-ln', 'stroke-width': 1.3 }, body)];

    // near forewing (the right wing, on top), raised for singing
    var wingNear = el('g', {}, body);
    el('path', { 'class': 'cricket-teal', d: 'M170 109 C142 99 106 103 86 120 C110 127 146 125 170 118 Z' }, wingNear);
    var wingMirror = el('ellipse', { 'class': 'cricket-flip', cx: 112, cy: 114.5, rx: 8, ry: 4.6, transform: 'rotate(-10 112 114.5)' }, wingNear);
    var wingVeinsN = el('path', { 'class': 'cricket-pp', d: 'M168 111 C142 104 112 106 92 119 M160 108 C158 112 156 116 153 121 M156 110 C148 112 138 114 128 121 M150 108 C144 112 136 116 132 122 M124 110 C120 114 118 118 118 123' }, wingNear);
    var wingVeinsF = el('path', { 'class': 'cricket-pp', opacity: 0, d: 'M168 111 C142 104 112 106 92 119 M166 113 C142 108 114 110 94 121 M166 115 C144 112 118 114 100 122 M164 117 C146 116 126 118 110 123' }, wingNear);

    // near-side legs: fore leg with the tympanum (ear) on the tibia
    el('path', { 'class': 'cricket-ln', 'stroke-width': 3.6, d: 'M191 140 L206 153' }, body);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 2.2, d: 'M206 153 L210 168' }, body);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 1.5, d: 'M210 168 L222 171 l3 -1.5' }, body);
    el('ellipse', { 'class': 'cricket-eye', cx: 207.3, cy: 158, rx: 0.9, ry: 2, transform: 'rotate(-15 207.3 158)' }, body);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 3.6, d: 'M180 142 L172 157' }, body);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 2.2, d: 'M172 157 L176 168' }, body);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 1.5, d: 'M176 168 L188 171 l3 -1.5' }, body);
    // hind leg: jumping femur, spined tibia, three-part tarsus
    el('path', { 'class': 'cricket-ink cricket-edge', d: 'M172 139 C163 119 143 102 122 92 C116 96 118 104 124 109 C138 120 150 133 158 147 Z' }, body);
    el('path', { 'class': 'cricket-pp', opacity: 0.5, d: 'M161 133 l-8 5 M153 123 l-8 6 M144 113 l-7 6 M134 105 l-6 6 M126 98 l-4 5' }, body);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 2.6, d: 'M122 95 L105 165' }, body);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 1.6, d: 'M105 165 L91 171 l-3 -1.5' }, body);
    el('path', { 'class': 'cricket-ln', 'stroke-width': 1, d: 'M116.5 118 l-5 0.5 M114 128 l-5 0.5 M111.5 138 l-5 0.5 M109 148 l-5 0.5 M107 157 l-4.5 1.5' }, body);

    /* lens: the forewing seen from above */
    el('path', { 'class': 'cricket-ln cricket-sm', 'stroke-width': 1, 'stroke-dasharray': '2 3', d: 'M78 72 L104 93' }, svg);
    var lens = el('g', {}, svg);
    el('circle', { 'class': 'cricket-lensbg', cx: 48, cy: 50, r: 37 }, lens);
    var lensIn = el('g', { 'clip-path': 'url(#cricket-lens-clip)' }, lens);
    el('path', { 'class': 'cricket-teal', opacity: 0.22, d: 'M83 50 C76 31 40 26 22 39 C14 46 15 60 24 67 C42 77 74 74 83 58 Z' }, lensIn);
        var mirrorFill = el('path', { 'class': 'cricket-flip', d: 'M45 53 C41 42 28 42 27 53 C30 66 43 65 45 53 Z' }, lensIn);
    var harpFill = el('path', { 'class': 'cricket-flip', d: 'M73 38 C62 42 52 47 45 53 L58 68 L67 70 Z' }, lensIn);
    var veinNodes = VEINS.map(function (v) {
      return el('path', { 'class': 'cricket-ln' + (v.file ? ' cricket-sf' : ''), 'stroke-width': v.w }, lensIn);
    });
    el('path', { 'class': 'cricket-ln cricket-st', 'stroke-width': 1.5, d: 'M83 50 C76 31 40 26 22 39 C14 46 15 60 24 67 C42 77 74 74 83 58 Z' }, lens);
    var lensLabel = el('text', { x: 48, y: 99, 'text-anchor': 'middle' }, svg);

    /* oscillogram */
    el('text', { x: OSC.x0, y: 190 }, svg).textContent = 'song';
    var status = el('text', { x: OSC.x1, y: 190, 'text-anchor': 'end' }, svg);
    var osc = el('path', { 'class': 'cricket-ln cricket-sf', 'stroke-width': 1.25, 'stroke-linecap': 'butt' }, svg);

    /* button */
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cricket-btn';
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = '<svg class="cricket-btn-icon" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1 L11 6 L2 11 Z"/></svg><span class="cricket-btn-label">Play song</span>';
    var note = document.createElement('span');
    note.className = 'cricket-note';
    note.setAttribute('aria-live', 'polite');
    wrap.appendChild(btn);
    wrap.appendChild(note);
    host.appendChild(wrap);

    return {
      svg: svg, grass: grass, arcs: arcs, fly: fly, flyBody: flyBody, flyWings: flyWings, flyLabel: flyLabel,
      body: body, antNodes: antNodes, wingNear: wingNear, wingFar: wingFar, wingMirror: wingMirror,
      wingVeinsN: wingVeinsN, wingVeinsF: wingVeinsF, mirrorFill: mirrorFill, harpFill: harpFill,
      veinNodes: veinNodes, lensLabel: lensLabel, status: status, osc: osc, btn: btn, note: note
    };
  }

  /* ---------- drawing ---------- */

  // silence: 0 = normal wing, full song; 1 = flatwing, silent
  function silenceOf(p) { return smooth(0.3, 0.78, p); }

  function drawMorph(s) {          // things that only depend on the morph
    var d = S.dom, i, j, v, c = [];
    for (i = 0; i < VEINS.length; i++) {
      v = VEINS[i];
      for (j = 0; j < 8; j++) c[j] = f1(lerp(v.n[j], v.f[j], s));
      d.veinNodes[i].setAttribute('d', 'M' + c[0] + ' ' + c[1] + ' C' + c[2] + ' ' + c[3] + ' ' + c[4] + ' ' + c[5] + ' ' + c[6] + ' ' + c[7]);
      if (v.file) d.veinNodes[i].setAttribute('stroke-width', f1(lerp(v.w, 1.1, s)));
    }
    var a = clamp(1 - s * 1.6);
    d.mirrorFill.setAttribute('opacity', f1(a * 3.2) / 10);
    d.harpFill.setAttribute('opacity', f1(a * 2) / 10);
    d.wingMirror.setAttribute('opacity', f1(a * 8.5) / 10);
    d.wingVeinsN.setAttribute('opacity', f1((1 - s) * 7) / 10);
    d.wingVeinsF.setAttribute('opacity', f1(s * 7) / 10);
    var lab = s < 0.5 ? 'normal wing' : 'flatwing', stat = s < 0.12 ? 'calling' : s < 0.93 ? 'fading' : 'silent';
    if (d.lensLabel.textContent !== lab) d.lensLabel.textContent = lab;
    if (d.status.textContent !== stat) {
      d.status.textContent = stat;
      d.status.setAttribute('class', s < 0.93 ? 'cricket-hot' : '');
    }
    if (S.playing) setNote();
  }

  function drawFrame(t, wall) {    // t: song clock, wall: wall clock (seconds)
    var d = S.dom, s = S.s, loud = 1 - s, i, k;

    // forewings: each sound pulse is one closing stroke; the motion survives in flatwings
    var e = S.reduced ? 0 : env(t);
    d.wingNear.setAttribute('transform', 'rotate(' + f1(WING_UP - WING_STROKE * e) + ' ' + HINGE[0] + ' ' + HINGE[1] + ')');
    d.wingFar.setAttribute('transform', 'rotate(' + f1(WING_UP + 4 + WING_STROKE * e) + ' ' + HINGE[0] + ' ' + HINGE[1] + ')');
    d.body.setAttribute('transform', 'translate(0 ' + f1(e * 0.5) + ')');

    // sound waves: one arc per pulse, travelling out from the wings
    var n = 0, cyc = Math.floor(t / CYCLE), c, r, p, age, o;
    for (c = cyc; c >= cyc - 1; c--) {
      for (k = PULSES.length - 1; k >= 0 && n < d.arcs.length; k--) {
        p = PULSES[k];
        age = t - (c * CYCLE + p.t);
        if (age < 0) continue;
        r = ARC_R0 + age * ARC_V;
        if (r > ARC_R1) continue;
        o = loud * p.a * Math.pow(1 - (r - ARC_R0) / (ARC_R1 - ARC_R0), 0.75) * Math.min(1, age * 14);
        if (o < 0.02) continue;
        d.arcs[n].setAttribute('d',
          'M' + f1(ARC_C[0] + r * Math.cos(ARC_A0)) + ' ' + f1(ARC_C[1] + r * Math.sin(ARC_A0)) +
          ' A' + f1(r) + ' ' + f1(r) + ' 0 0 1 ' + f1(ARC_C[0] + r * Math.cos(ARC_A1)) + ' ' + f1(ARC_C[1] + r * Math.sin(ARC_A1)));
        d.arcs[n].setAttribute('opacity', Math.round(o * 100) / 100);
        d.arcs[n].setAttribute('stroke-width', p.long ? 1.7 : 1.2);
        n++;
      }
    }
    for (i = n; i < d.arcs.length; i++) d.arcs[i].setAttribute('opacity', 0);

    // oscillogram: newest sound on the right
    var tq = Math.floor(t / OSC.dt) * OSC.dt, dx = (OSC.x1 - OSC.x0) / (OSC.n - 1), path = '', a, x;
    for (i = 0; i < OSC.n; i++) {
      a = env(tq - (OSC.n - 1 - i) * OSC.dt + OSC.dt * 0.5) * loud * OSC.h;
      a = a * (0.82 + 0.18 * Math.sin(i * 12.9898 + Math.floor(tq / OSC.dt) * 0.37));
      if (a < 0.5) a = 0.5;
      x = f1(OSC.x0 + i * dx);
      path += 'M' + x + ' ' + f1(OSC.y - a) + 'V' + f1(OSC.y + a);
    }
    d.osc.setAttribute('d', path);

    // antennae: slow sweep, a kick from scrolling, a lean towards the pointer
    S.kick *= 0.9;
    for (i = 0; i < 2; i++) {
      var q = ANT[i].p, sw = S.reduced ? 0 : Math.sin(wall * 0.9 + ANT[i].ph), sw2 = S.reduced ? 0 : Math.sin(wall * 2.3 + ANT[i].ph * 2);
      var by = sw * 7 + S.kick * 22 + S.lean[1] * 10, bx = S.lean[0] * 8;
      d.antNodes[i].setAttribute('d', 'M' + q[0] + ' ' + q[1] +
        ' C' + f1(q[2] + bx * 0.3) + ' ' + f1(q[3] + by * 0.35) +
        ' ' + f1(q[4] + bx * 0.7 + sw2 * 1.5) + ' ' + f1(q[5] + by * 0.8) +
        ' ' + f1(q[6] + bx - Math.abs(by) * 0.15) + ' ' + f1(q[7] + by * 1.6 + sw2 * 3));
    }

    // grass
    for (i = 0; i < d.grass.length; i++) {
      var g = d.grass[i], gl = g.lean + (S.reduced ? 0 : Math.sin(wall * 1.3 + i * 1.9) * 2.2) + S.kick * 8;
      g.node.setAttribute('d', 'M' + g.x + ' 172 q' + f1(gl * 0.2) + ' ' + f1(-g.h * 0.6) + ' ' + f1(gl) + ' ' + (-g.h));
    }

    // the fly homes in on the song and drifts away once it is gone
    var hx = S.reduced ? 0 : Math.sin(wall * 2.1) * 3 + Math.sin(wall * 5.3) * 1.2;
    var hy = S.reduced ? 0 : Math.sin(wall * 3.3 + 1) * 2.4;
    var away = s * s;
    d.fly.setAttribute('transform', 'translate(' + f1(lerp(282, 352, away) + hx) + ' ' + f1(lerp(30, 4, away) + hy) + ')');
    d.fly.setAttribute('opacity', Math.round(clamp(1.15 - s * 1.25) * 100) / 100);
    d.flyBody.setAttribute('transform', 'rotate(' + f1(lerp(18, -24, s)) + ')');
    var flap = S.reduced ? 0.5 : mod(wall * 23, 1);
    d.flyWings[0].setAttribute('transform', 'rotate(' + f1(-30 + 34 * flap) + ' 0 -3)');
    d.flyWings[1].setAttribute('transform', 'rotate(' + f1(-64 + 34 * flap) + ' 0 -3)');
  }

  /* ---------- loop ---------- */

  function now() { return (window.performance && performance.now ? performance.now() : Date.now()) / 1000; }
  function songClock(wall) {
    if (S.playing && S.audio && S.audio.ctx.state === 'running') return S.audio.ctx.currentTime - S.audio.t0;
    return wall;
  }
  function tick() {
    S.raf = 0;
    if (!S.active) return;
    var wall = now();
    var ds = S.target - S.s;
    if (Math.abs(ds) > 0.0005) { S.s += ds * 0.14; drawMorph(S.s); }
    else if (S.s !== S.target) { S.s = S.target; drawMorph(S.s); }
    drawFrame(songClock(wall), wall);
    S.raf = requestAnimationFrame(tick);
  }
  function start() {
    if (!S.active || S.reduced || S.raf || document.hidden) return;
    S.raf = requestAnimationFrame(tick);
  }
  function halt() { if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; } }
  function still() {            // one static frame, used with reduced motion
    S.s = S.target;
    drawMorph(S.s);
    drawFrame(0.36, 0);
  }

  /* ---------- sound ---------- */

  function gainFor(s) { return 0.16 * Math.pow(1 - s, 1.6); }

  function setNote() {
    var msg = '';
    if (S.playing) msg = S.target > 0.93 ? 'Flatwing males are silent.' : '';
    if (S.dom.note.textContent !== msg) S.dom.note.textContent = msg;
  }

  function setButton(on) {
    var b = S.dom.btn;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.querySelector('path').setAttribute('d', on ? 'M2 2 H10 V10 H2 Z' : 'M2 1 L11 6 L2 11 Z');
    b.querySelector('.cricket-btn-label').textContent = on ? 'Stop' : 'Play song';
    if (!on) S.dom.note.textContent = '';
  }

  function schedule() {
    var A = S.audio;
    if (!A || !S.playing) return;
    if (A.ctx.state !== 'running') return;
    var horizon = A.ctx.currentTime + 0.35, p, t;
    while (true) {
      p = PULSES[A.next % PULSES.length];
      t = A.t0 + Math.floor(A.next / PULSES.length) * CYCLE + p.t;
      if (t > horizon) break;
      if (t > A.ctx.currentTime) {
        A.env.gain.setValueAtTime(0, t);
        A.env.gain.linearRampToValueAtTime(p.a, t + p.d * 0.3);
        A.env.gain.setValueAtTime(p.a, t + p.d * 0.6);
        A.env.gain.linearRampToValueAtTime(0, t + p.d);
        // the carrier sags a little during each closing stroke
        A.osc.frequency.setValueAtTime(CARRIER * 1.015, t);
        A.osc.frequency.linearRampToValueAtTime(CARRIER * 0.985, t + p.d);
      }
      A.next++;
    }
  }

  function play() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { S.dom.note.textContent = 'This browser cannot play the song.'; return; }
    var A = S.audio;
    try {
      // iPhone: keep the song audible with the ring switch on silent
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch (e) {}
    if (!A) {
      var ctx;
      try { ctx = new AC(); } catch (e) { S.dom.note.textContent = 'This browser cannot play the song.'; return; }
      A = S.audio = { ctx: ctx, next: 0, t0: 0, timer: 0 };
      A.master = ctx.createGain();
      A.master.gain.value = 0;
      A.master.connect(ctx.destination);
      A.env = ctx.createGain();
      A.env.gain.value = 0;
      A.env.connect(A.master);
      ctx.onstatechange = function () {
        // phone call, lock screen, tab switch: Safari interrupts the context
        if (S && S.playing && ctx.state !== 'running' && ctx.state !== 'closed') {
          var back = ctx.resume();
          if (back && back.catch) back.catch(function () {});
        }
      };
    }
    var ctx2 = A.ctx;
    var r = ctx2.resume ? ctx2.resume() : null;   // must happen inside the tap for Safari
    if (r && r.catch) r.catch(function () {});
    // a fresh oscillator for every run
    A.osc = ctx2.createOscillator();
    A.osc.type = 'sine';
    A.osc.frequency.value = CARRIER;
    A.osc2 = ctx2.createOscillator();
    A.osc2.type = 'sine';
    A.osc2.frequency.value = CARRIER * 2;
    A.h2 = ctx2.createGain();
    A.h2.gain.value = 0.12;
    A.osc.connect(A.env);
    A.osc2.connect(A.h2);
    A.h2.connect(A.env);
    var t = ctx2.currentTime;
    A.env.gain.cancelScheduledValues(t);
    A.env.gain.setValueAtTime(0, t);
    A.master.gain.cancelScheduledValues(t);
    A.master.gain.setValueAtTime(gainFor(S.target), t);
    A.osc.start();
    A.osc2.start();
    A.t0 = t + 0.08;
    A.next = 0;
    S.playing = true;
    schedule();
    A.timer = setInterval(schedule, 90);
    setButton(true);
    setNote();
    if (S.reduced) still();
  }

  function stop() {
    if (!S || !S.playing) return;
    S.playing = false;
    var A = S.audio;
    if (A) {
      clearInterval(A.timer);
      var t = A.ctx.currentTime;
      try {
        A.env.gain.cancelScheduledValues(t);
        A.master.gain.cancelScheduledValues(t);
        A.master.gain.setTargetAtTime(0, t, 0.015);
        A.osc.frequency.cancelScheduledValues(t);
        A.osc.stop(t + 0.12);
        A.osc2.stop(t + 0.12);
      } catch (e) {}
      var ctx = A.ctx;
      setTimeout(function () {
        if (S && !S.playing && ctx.state === 'running' && ctx.suspend) {
          var p = ctx.suspend();
          if (p && p.catch) p.catch(function () {});
        }
      }, 200);
    }
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (e) {}
    setButton(false);
  }

  /* ---------- public API ---------- */

  function mount(host) {
    if (!host) return;
    if (S) { if (S.host === host) return; unmount(); }
    var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    S = {
      host: host, dom: build(host), active: true, reduced: !!(mq && mq.matches),
      target: 0, s: 0, p: 0, kick: 0, lean: [0, 0], raf: 0, playing: false, audio: null, mq: mq
    };
    var d = S.dom;
    d.btn.addEventListener('click', function () { if (S.playing) stop(); else play(); });

    S.onMove = function (ev) {
      if (S.reduced || ev.pointerType === 'touch') return;
      var b = d.svg.getBoundingClientRect();
      if (!b.width) return;
      S.lean = [clamp((ev.clientX - b.left) / b.width) * 2 - 1, clamp((ev.clientY - b.top) / b.height) * 2 - 1];
    };
    S.onLeave = function () { S.lean = [0, 0]; };
    d.svg.addEventListener('pointermove', S.onMove);
    d.svg.addEventListener('pointerleave', S.onLeave);

    S.onVis = function () {
      if (document.hidden) { halt(); stop(); } else start();
    };
    document.addEventListener('visibilitychange', S.onVis);
    S.onMq = function () {
      S.reduced = !!S.mq.matches;
      if (S.reduced) { halt(); still(); } else start();
    };
    if (mq) { if (mq.addEventListener) mq.addEventListener('change', S.onMq); else if (mq.addListener) mq.addListener(S.onMq); }

    still();
    start();
  }

  function unmount() {
    if (!S) return;
    halt();
    stop();
    document.removeEventListener('visibilitychange', S.onVis);
    if (S.mq) { if (S.mq.removeEventListener) S.mq.removeEventListener('change', S.onMq); else if (S.mq.removeListener) S.mq.removeListener(S.onMq); }
    if (S.audio && S.audio.ctx.close) { try { S.audio.ctx.close(); } catch (e) {} }
    var w = S.dom.svg.parentNode;
    if (w && w.parentNode) w.parentNode.removeChild(w);
    S = null;
  }

  function setProgress(p) {
    if (!S) return;
    p = clamp(+p || 0);
    var dp = p - S.p;
    S.p = p;
    S.target = silenceOf(p);
    if (!S.reduced) S.kick = Math.max(-1, Math.min(1, S.kick + dp * 9));   // scrolling flicks the antennae
    if (S.playing && S.audio) {
      S.audio.master.gain.setTargetAtTime(gainFor(S.target), S.audio.ctx.currentTime, 0.06);
      setNote();
    }
    if (S.reduced || !S.active) still();
  }

  function setActive(on) {
    if (!S) return;
    on = !!on;
    if (on === S.active) { if (on) start(); return; }
    S.active = on;
    if (on) start(); else { halt(); stop(); }
  }

  window.SiteFigs = window.SiteFigs || {};
  window.SiteFigs.cricket = { mount: mount, setProgress: setProgress, setActive: setActive, unmount: unmount };
})();
