/* Recovery, Transfer and Forgetting — page script.
   All charts are hand-drawn SVG from window.PAPER (built by build_data.py).
   The violin is the page's motif: the hero is a grove of three violins that
   grow in, and thin "strings" run down the margins, sprouting half-violin
   leaves (real KDEs of the paper's data) as the reader scrolls. */
(function () {
  'use strict';
  var D = window.PAPER;
  var NS = 'http://www.w3.org/2000/svg';
  var qs = new URLSearchParams(location.search);
  // ?static renders the end state with no motion (handy for screenshots); ?theme=light|dark forces a theme
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches || qs.has('static');
  if (qs.has('static')) document.documentElement.classList.add('static');
  if (qs.get('theme')) document.documentElement.setAttribute('data-theme', qs.get('theme'));

  /* ------------------------------------------------------------ utils */
  function el(tag, attrs, parent) {
    var e = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function txt(parent, x, y, s, attrs) {
    var t = el('text', Object.assign({ x: x, y: y }, attrs || {}), parent);
    String(s).split('\n').forEach(function (line, i) {
      var ts = el('tspan', { x: x, dy: i ? '1.15em' : 0 }, t);
      ts.textContent = line;
    });
    return t;
  }
  function svgBox(container, w, h, label) {
    var s = el('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': label || '' });
    container.appendChild(s);
    return s;
  }
  function lin(d0, d1, r0, r1) {
    var f = function (v) { return r0 + (v - d0) / (d1 - d0) * (r1 - r0); };
    f.inv = function (p) { return d0 + (p - r0) / (r1 - r0) * (d1 - d0); };
    return f;
  }
  function mean(a) { return a.reduce(function (s, v) { return s + v; }, 0) / a.length; }
  function sd(a) { var m = mean(a); return Math.sqrt(a.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / Math.max(1, a.length - 1)); }
  function fmt(v, d) { d = d == null ? 0 : d; var s = Math.abs(v).toFixed(d); return (v < 0 ? '−' : '') + s; }
  function niceTicks(lo, hi, step) { var out = []; for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6)); return out; }

  // Gaussian KDE (Silverman bandwidth), evaluated on [min, max] like the paper's cut violins.
  function kde(pts, n) {
    n = n || 60;
    var lo = Math.min.apply(null, pts), hi = Math.max.apply(null, pts);
    var s = sd(pts) || 1, bw = 1.06 * s * Math.pow(pts.length, -0.2) * 0.9;
    var out = [];
    for (var i = 0; i <= n; i++) {
      var y = lo + (hi - lo) * i / n, dsum = 0;
      for (var j = 0; j < pts.length; j++) { var z = (y - pts[j]) / bw; dsum += Math.exp(-0.5 * z * z); }
      out.push([y, dsum / (pts.length * bw)]);
    }
    var mx = Math.max.apply(null, out.map(function (p) { return p[1]; }));
    return out.map(function (p) { return [p[0], p[1] / mx]; });
  }
  // half violin path: flat edge at cx, bulging to the left (dir=-1) or right (dir=1)
  function halfViolinPath(dens, cx, ys, width, dir) {
    var d = 'M' + cx + ',' + ys(dens[0][0]).toFixed(1);
    dens.forEach(function (p) { d += 'L' + (cx + dir * p[1] * width).toFixed(1) + ',' + ys(p[0]).toFixed(1); });
    d += 'L' + cx + ',' + ys(dens[dens.length - 1][0]).toFixed(1) + 'Z';
    return d;
  }
  function fullViolinPath(dens, cx, ys, width) {
    var d = '', i;
    for (i = 0; i < dens.length; i++) d += (i ? 'L' : 'M') + (cx - dens[i][1] * width).toFixed(1) + ',' + ys(dens[i][0]).toFixed(1);
    for (i = dens.length - 1; i >= 0; i--) d += 'L' + (cx + dens[i][1] * width).toFixed(1) + ',' + ys(dens[i][0]).toFixed(1);
    return d + 'Z';
  }
  // one-sided beeswarm: returns x offsets (>=0) for points at pixel ys
  function swarm(pys, r) {
    var idx = pys.map(function (y, i) { return i; }).sort(function (a, b) { return pys[a] - pys[b]; });
    var placed = [], off = new Array(pys.length);
    idx.forEach(function (i) {
      var y = pys[i], x = 0;
      for (var k = 0; k < 40; k++) {
        x = k * r * 1.9;
        var ok = placed.every(function (p) { var dx = p[0] - x, dy = p[1] - y; return dx * dx + dy * dy >= (2 * r) * (2 * r) * 0.92; });
        if (ok) break;
      }
      placed.push([x, y]); off[i] = x;
    });
    return off;
  }

  /* ------------------------------------------------------------ tooltip */
  var tip = document.getElementById('tip');
  function showTip(evt, html) {
    tip.innerHTML = html; tip.classList.add('on');
    var x = evt.clientX + 14, y = evt.clientY + 14;
    var w = tip.offsetWidth, h = tip.offsetHeight;
    if (x + w > window.innerWidth - 8) x = evt.clientX - w - 14;
    if (y + h > window.innerHeight - 8) y = evt.clientY - h - 14;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  function hideTip() { tip.classList.remove('on'); }
  function hover(node, html) {
    node.addEventListener('mousemove', function (e) { showTip(e, typeof html === 'function' ? html() : html); });
    node.addEventListener('mouseleave', hideTip);
    node.addEventListener('touchstart', function (e) { var t = e.touches[0]; showTip({ clientX: t.clientX, clientY: t.clientY }, typeof html === 'function' ? html() : html); }, { passive: true });
  }

  /* ------------------------------------------------------------ toggles */
  /* ---------- scroll-drawn figures ----------
     Every results figure starts "awaiting": its CSS animations are paused on their
     first frame. As you scroll through a figure, its whole choreography (animations,
     counters, the token sweep) is scrubbed to match how far you have scrolled. It
     only moves forward; once fully drawn it stays drawn and is never replayed.
     Redraws from the buttons afterwards use the light fade they always had. */
  function figOf(node) { return node.closest ? node.closest('figure') : null; }
  function fresh(host) { var f = figOf(host); return !reduce && !!f && f.getAttribute('data-draw') === 'scroll' && !f.classList.contains('entered'); }
  function scrub(host, fn) { var f = figOf(host); (f._scrub = f._scrub || []).push(fn); }
  function ease(k) { return 1 - Math.pow(1 - k, 3); }
  // a number that counts up over [delay, delay+dur] seconds of the figure's timeline
  function counter(host, node, to, show, delay, dur) {
    node.firstChild.textContent = show(0);
    var t0 = delay || 0, d = (dur || 900) / 1000;
    scrub(host, function (t) {
      if (!node.isConnected) return t0 + d;
      var k = Math.min(1, Math.max(0, (t - t0) / d));
      node.firstChild.textContent = k >= 1 ? show(to) : show(to * ease(k));
      return t0 + d;
    });
  }
  function anim(node, cls, delay, dur) {
    node.classList.add(cls);
    if (delay) node.style.animationDelay = delay.toFixed(3) + 's';
    if (dur) node.style.animationDuration = dur + 's';
    if (cls === 'a-draw') node.setAttribute('pathLength', 1);
    return node;
  }
  function wireEntrances() {
    var figs = Array.prototype.slice.call(document.querySelectorAll('figure.fig'));
    if (reduce) { figs.forEach(function (f) { f.classList.remove('await'); f.classList.add('entered'); }); return; }
    var heads = Array.prototype.slice.call(document.querySelectorAll('main h2, main h3'));
    figs.forEach(function (f) {
      // the heading a figure belongs to: the last h2/h3 before it
      heads.forEach(function (h) { if (h.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING) f._h = h; });
      f._chart = f.querySelector('.panes, .chart') || f;
      f._scroll = f.getAttribute('data-draw') === 'scroll';
    });
    function totalOf(f) {
      var t = 0;
      (f.getAnimations ? f.getAnimations({ subtree: true }) : []).forEach(function (a) { t = Math.max(t, a.effect.getComputedTiming().endTime || 0); });
      t /= 1000;
      (f._scrub || []).forEach(function (fn) { t = Math.max(t, fn(-1) || 0); });
      return t;
    }
    function render(f, p) {
      var t = p * f._total;
      (f.getAnimations ? f.getAnimations({ subtree: true }) : []).forEach(function (a) { a.currentTime = t * 1000; });
      (f._scrub || []).forEach(function (fn) { fn(t, p); });
    }
    // a plot is drawn once its centre is in the lower quarter of the screen (most of it visible)
    function ready(f) {
      var vh = window.innerHeight, c = f._chart.getBoundingClientRect();
      var atEnd = window.scrollY + vh >= document.documentElement.scrollHeight - 2;
      if (atEnd && c.top < vh) return true;
      // violin figures: drawn once their section heading reaches the middle of the screen
      if (f.getAttribute('data-trigger') === 'heading' && f._h)
        return f._h.getBoundingClientRect().top <= vh * 0.5 && c.top < vh && c.bottom > 0;
      return c.top + c.height / 2 <= vh * 0.75 && c.bottom > 0;
    }
    // figures marked data-draw="scroll" are drawn by the scroll itself: progress runs
    // from 0 just before the plot's middle reaches the bottom of the screen to 1 when it
    // is 60% of the way down, eased per frame, and never runs backwards
    function scrollGoal(f) {
      var r = f._chart.getBoundingClientRect(), vh = window.innerHeight;
      var mid = r.top + Math.min(r.height, vh * 0.8) / 2;
      var p = (vh * 1.1 - mid) / (vh * 0.5);
      if (window.scrollY + vh >= document.documentElement.scrollHeight - 2 && r.top < vh) p = 1;
      return Math.min(1, Math.max(0, p));
    }
    var playing = [], looping = false;
    function loop() {
      var now = performance.now();
      playing = playing.filter(function (f) {
        var p;
        if (f._scroll) {
          f._goal = Math.max(f._goal, scrollGoal(f));
          p = f._p + (f._goal - f._p) * 0.15;
          if (f._goal - p < 0.003) p = f._goal;
          if (p <= f._p && p < 1) return true;
          f._p = p;
        } else return false;
        render(f, p);
        if (p >= 1) { f.classList.remove('await'); f.classList.add('entered'); return false; }
        return true;
      });
      looping = playing.some(function (f) { return !f._scroll || f._goal > f._p; });
      if (looping) requestAnimationFrame(loop);
    }
    function check() {
      figs = figs.filter(function (f) {
        if (f._scroll) {
          if (playing.indexOf(f) < 0 && scrollGoal(f) > 0) { f._goal = 0; f._p = 0; playing.push(f); }
          return playing.indexOf(f) < 0;
        }
        if (!ready(f)) return true;
        f.classList.remove('await'); f.classList.add('entered');
        if (f._redraw) f._redraw();
        return false;
      });
      if (playing.length && !looping) { looping = true; requestAnimationFrame(loop); }
      if (!figs.length && !playing.length) { window.removeEventListener('scroll', check); clearInterval(poll); }
    }
    figs.forEach(function (f) { f._total = totalOf(f) || 1; render(f, 0); });
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    var poll = setInterval(check, 300);
    check();
  }
  if (!reduce) document.querySelectorAll('figure.fig').forEach(function (f) { f.classList.add('await'); });

  function pills(container, items, initial, onPick, opts) {
    opts = opts || {};
    var btns = [];
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.className = 'pill' + (it.key === initial ? ' on' : '');
      b.type = 'button';
      b.setAttribute('aria-pressed', it.key === initial);
      if (it.color) { var sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = it.color; b.appendChild(sw); }
      b.appendChild(document.createTextNode(it.label));
      b.addEventListener('click', function () {
        var turningOff = opts.toggleable && b.classList.contains('on');
        btns.forEach(function (x) { x.classList.remove('on'); x.setAttribute('aria-pressed', false); });
        if (!turningOff) { b.classList.add('on'); b.setAttribute('aria-pressed', true); }
        onPick(turningOff ? null : it.key);
      });
      container.appendChild(b); btns.push(b);
    });
  }

  /* ============================================================ HERO GROVE */
  function drawGrove() {
    var host = document.getElementById('grove');
    var W = 980, H = 420, top = 30, bot = 360;
    var panes = D.rtf.all;
    var ys = lin(-60, 155, bot, top);
    var s = svgBox(host, W, H, '');
    // zones
    el('rect', { x: 40, y: ys(0), width: W - 160, height: bot - ys(0) + 10, class: 'zone-red' }, s);
    el('line', { x1: 40, x2: W - 120, y1: ys(100), y2: ys(100), class: 'ref-expert' }, s);
    el('line', { x1: 40, x2: W - 120, y1: ys(0), y2: ys(0), class: 'ref-init' }, s);
    txt(s, W - 112, ys(100) - 4, 'Expert\n(100%)', { class: 't-ink', 'font-size': 12 });
    txt(s, W - 112, ys(0) - 4, 'Student before\nOPD (0%)', { 'font-size': 12 });
    var names = ['Recovery', 'Transfer', 'Forgetting'];
    var sub = ['in-domain teacher · in-domain data', 'in-domain teacher · out-of-domain data', 'out-of-domain teacher · out-of-domain data'];
    var colors = ['var(--green)', 'var(--blue)', 'var(--red)'];
    panes.forEach(function (p, i) {
      var g = p.groups[0];
      var cx = 150 + i * 280;
      var dens = kde(g.pts, 80);
      var gv = el('g', {}, s);
      var path = el('path', { d: fullViolinPath(dens, cx, ys, 62), class: 'vio' }, gv);
      path.style.fill = 'color-mix(in srgb, ' + colors[i] + ' 16%, transparent)';
      path.style.stroke = colors[i];
      if (!reduce) { path.style.transformOrigin = cx + 'px ' + ys(g.mean) + 'px'; path.style.transform = 'scale(0.02, 1)'; path.style.transition = 'transform 1.4s cubic-bezier(.2,.8,.2,1) ' + (0.25 + i * 0.35) + 's'; }
      // the violin "string": a thin line through the body
      el('line', { x1: cx, x2: cx, y1: ys(dens[0][0]) + 6, y2: ys(dens[dens.length - 1][0]) - 6, stroke: colors[i], 'stroke-width': 0.8, opacity: 0.5 }, gv);
      var pys = g.pts.map(ys), off = swarm(pys, 3.1);
      var dots = g.pts.map(function (v, j) {
        var side = j % 2 ? 1 : -1;
        var c = el('circle', { cx: cx + side * (off[j] / 2 + 2), cy: pys[j], r: 2.6, fill: 'var(--surface)', stroke: colors[i], 'stroke-width': 1 }, gv);
        if (!reduce) { c.style.opacity = 0; c.style.transition = 'opacity .5s ' + (1.3 + i * 0.35 + j * 0.012) + 's'; }
        return c;
      });
      var mx = cx + 96;
      el('circle', { cx: mx, cy: ys(g.mean), r: 5, fill: 'var(--ink)' }, gv);
      var lab = txt(gv, mx + 12, ys(g.mean) + 8, '0%', { class: 't-big', 'font-size': 26 });
      var tt = txt(s, cx, H - 32, names[i], { class: 't-title', 'text-anchor': 'middle', 'font-size': 18 });
      tt.style.fill = colors[i];
      txt(s, cx, H - 12, sub[i], { 'text-anchor': 'middle', 'font-size': 11.5 });
      var target = Math.round(g.mean);
      function go() {
        path.style.transform = 'scale(1,1)';
        dots.forEach(function (c) { c.style.opacity = 1; });
        var t0 = Date.now(), dur = 1300, delay = 600 + i * 350;
        var iv = setInterval(function () {
          var k = Math.min(1, Math.max(0, (Date.now() - t0 - delay) / dur));
          lab.firstChild.textContent = Math.round(target * (1 - Math.pow(1 - k, 3))) + '%';
          if (k >= 1) clearInterval(iv);
        }, 30);
      }
      if (reduce) { lab.firstChild.textContent = target + '%'; }
      else setTimeout(go, 80);
    });
  }

  /* ============================================================ SETUP */
  function drawSetup() {
    var teachers = [['Agentic', 'STEM'], ['Agentic', 'MT'], ['STEM', 'MT']];
    var bench = {
      Agentic: 'EnterpriseOpsGym · AgentQA',
      STEM: 'Reasoning: GPQA-Diamond · AIME 2026',
      MT: 'WMT24++ (xCOMET-XL)'
    };
    var t = 0, a = 'Agentic';
    var tp = document.getElementById('teacherPick'), dp = document.getElementById('distillPick');
    function renderDistill() {
      dp.querySelectorAll('.pill').forEach(function (b) { b.remove(); });
      if (teachers[t].indexOf(a) < 0) a = teachers[t][0];
      pills(dp, teachers[t].map(function (d) { return { key: d, label: d }; }), a, function (k) { a = k; render(); });
    }
    function render() {
      var T = teachers[t], B = T[0] === a ? T[1] : T[0];
      var C = ['Agentic', 'STEM', 'MT'].filter(function (d) { return T.indexOf(d) < 0; })[0];
      document.getElementById('nTeacher').innerHTML = 'π<sub>T</sub> on ' + T[0] + ' + ' + T[1];
      document.getElementById('nStudent').innerHTML = a + ' prompts only';
      var rows = [
        ['rec', a, 'Recovery', 'teacher expert · in the data'],
        ['tr', B, 'Transfer', 'teacher expert · never in the data'],
        ['fg', C, 'Forgetting', 'teacher not expert · never in the data']
      ];
      var box = document.getElementById('nEvals');
      box.innerHTML = rows.map(function (r) {
        return '<div class="ev ' + r[0] + ' fadein"><div><div class="d">Evaluate on ' + r[1] + '</div><div class="bm">' + bench[r[1]] + ' — ' + r[3] + '</div></div><div class="s">' + r[2] + '</div></div>';
      }).join('');
    }
    pills(tp, teachers.map(function (T, i) { return { key: i, label: T.join(' + ') }; }), 0, function (k) { t = k; renderDistill(); render(); });
    renderDistill(); render();
  }

  /* ============================================================ EXPERTS */
  function drawExperts(model) {
    var host = document.getElementById('expertsChart');
    host.innerHTML = '';
    var UNIT = { Reasoning: 'pass@1 pts', WMT24: 'score pts (×100)', EnterpriseOpsGym: 'reward pts (×100)' };
    var F = fresh(host);
    D.experts[model].forEach(function (ax, pi) {
      var W = 300, H = 270, L = 36, R = 10, T = 44, B = 56;
      var s = svgBox(host, W, H, ax.title + ': expert gains over initialization');
      var top = Math.max.apply(null, ax.vals), bot = Math.min(0, Math.min.apply(null, ax.vals));
      var step = top > 9 ? 5 : 2;
      var hi = Math.ceil((top + 1.5) / step) * step, lo = bot < 0 ? -step : -step / 2;
      var ys = lin(lo, hi, H - B, T);
      var xs = function (i) { return L + (W - L - R) * (i + 0.5) / 3; };
      txt(s, L, 16, ax.title, { class: 't-title' });
      txt(s, L, 33, 'Experts: ' + ax.experts, { 'font-size': 11 });
      niceTicks(lo, hi, step).forEach(function (v) {
        el('line', { x1: L, x2: W - R, y1: ys(v), y2: ys(v), class: 'grid' }, s);
        txt(s, L - 6, ys(v) + 4, (v > 0 ? '+' : '') + v, { 'text-anchor': 'end', 'font-size': 10 });
      });
      el('line', { x1: L, x2: W - R, y1: ys(0), y2: ys(0), class: 'ref-init' }, s);
      txt(s, W - R, ys(0) + 13, 'init.', { 'text-anchor': 'end', 'font-size': 10 });
      ax.labels.forEach(function (lab, i) {
        var v = ax.vals[i], x = xs(i), exp = ax.expert[i], d = pi * 0.3 + i * 0.14;
        var stem = el('line', { x1: x, x2: x, y1: ys(0), y2: ys(v), stroke: exp ? 'var(--green)' : 'var(--mark)', 'stroke-width': 2 }, s);
        var c = el('circle', { cx: x, cy: ys(v), r: 6.5, 'stroke-width': 2,
          fill: exp ? 'var(--green)' : 'var(--surface)', stroke: exp ? 'var(--green)' : 'var(--mark)', class: F ? '' : 'fadein' }, s);
        var sv = (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1);
        hover(c, '<b>' + lab + '</b><br>' + ax.title + ': ' + sv + ' ' + UNIT[ax.title] + ' over initialization' + (exp ? ' (expert)' : ' (not an expert)'));
        var vt = txt(s, x, v >= 0 ? ys(v) - 11 : ys(v) + 19, sv, { 'text-anchor': 'middle', class: 't-ink', 'font-size': 11 });
        if (F) {
          anim(stem, v >= 0 ? 'a-rise' : 'a-drop', d, 0.7);
          anim(c, 'a-pop', d + 0.55);
          anim(vt, 'a-fade', d + 0.6);
          counter(host, vt, v, function (u) { return (v >= 0 ? '+' : '−') + Math.abs(u).toFixed(1); }, d + 0.6, 700);
        }
        txt(s, x, H - B + 18, lab.replace('+', '+\n'), { 'text-anchor': 'middle', 'font-size': 10.5 });
      });
    });
  }

  /* ============================================================ VIOLIN PANES */
  var GROUP_STYLE = [{ c: 'g', col: 'var(--violin-line)' }, { c: 'b', col: 'var(--blue)' }];
  function drawViolins(host, panes, opts) {
    opts = opts || {};
    host.innerHTML = '';
    var F = fresh(host);
    // shared scale for % panes; pp panes get their own
    var pctPts = [];
    panes.forEach(function (p) { if (p.expert === 100) p.groups.forEach(function (g) { pctPts = pctPts.concat(g.pts); }); });
    var pLo = Math.min(-15, Math.min.apply(null, pctPts)), pHi = Math.max(112, Math.max.apply(null, pctPts));
    panes.forEach(function (p, pi) {
      var pp = p.expert !== 100;
      var lo = pLo, hi = pHi;
      if (pp) {
        var all = []; p.groups.forEach(function (g) { all = all.concat(g.pts); });
        lo = Math.min(-1, Math.min.apply(null, all)); hi = Math.max(p.expert + 1, Math.max.apply(null, all));
      }
      var pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
      var W = 320, H = 360, L = 40, R = 58, T = 34, B = p.groups.length > 1 ? 46 : 40;
      var s = svgBox(host, W, H, p.title + ' violin');
      var ys = lin(lo, hi, H - B, T);
      var title = txt(s, L, 20, p.title, { class: 't-title' });
      var tc = { Recovery: 'var(--green)', Transfer: 'var(--blue)', Forgetting: 'var(--red)' }[p.title];
      if (tc) title.style.fill = tc;
      var step = pp ? (hi - lo > 8 ? 2 : 1) : 50;
      if (ys(0) < H - B) el('rect', { x: L, y: ys(0), width: W - L - R, height: H - B - ys(0), class: 'zone-red' }, s);
      niceTicks(lo, hi, step).forEach(function (v) {
        el('line', { x1: L, x2: W - R, y1: ys(v), y2: ys(v), class: 'grid' }, s);
        txt(s, L - 6, ys(v) + 4, fmt(v), { 'text-anchor': 'end', 'font-size': 10 });
      });
      el('line', { x1: L, x2: W - R, y1: ys(p.expert), y2: ys(p.expert), class: 'ref-expert' }, s);
      el('line', { x1: L, x2: W - R, y1: ys(0), y2: ys(0), class: 'ref-init' }, s);
      txt(s, W - R + 4, ys(p.expert) + 4, pp ? 'Teachers\n(+' + p.expert + ' pp)' : 'Expert', { 'font-size': 10, class: 't-ink' });
      txt(s, W - R + 4, ys(0) + 4, 'Before\nOPD', { 'font-size': 10 });
      if (ys(0) < H - B - 14) txt(s, L + 5, H - B - 6, 'forgetting', { class: 'zone-lbl' });
      var n = p.groups.length, span = (W - L - R) / n;
      p.groups.forEach(function (g, gi) {
        var st = GROUP_STYLE[gi] || GROUP_STYLE[0];
        var cx = L + span * gi + span * (n > 1 ? 0.42 : 0.42);
        var vw = n > 1 ? span * 0.32 : span * 0.34;
        var dens = kde(g.pts, 60);
        var path = el('path', { d: halfViolinPath(dens, cx, ys, vw, -1), class: 'vio' + (gi ? ' b' : '') + (reduce ? '' : F ? ' a-wipe' : ' grow') }, s);
        var d0 = F ? pi * 1.1 + gi * 0.45 : pi * 0.12;
        path.style.animationDelay = d0 + 's';
        if (F) path.style.animationDuration = '0.9s';
        var pys = g.pts.map(ys), rr = g.pts.length > 40 ? 2.5 : 2.9, off = swarm(pys, rr);
        // keep the swarm inside a fixed budget so the mean column never collides with it
        var budget = span * (n > 1 ? 0.15 : 0.26), raw = Math.max.apply(null, off.concat([1]));
        var k = raw > budget ? budget / raw : 1;
        off = off.map(function (o) { return o * k; });
        g.pts.forEach(function (v, j) {
          var c = el('circle', { cx: cx + 4 + off[j], cy: pys[j], r: rr, class: 'dot' + (gi ? ' b' : '') + (reduce ? '' : F ? ' a-rain' : ' fadein') }, s);
          c.style.animationDelay = (F ? d0 + 0.6 + (off[j] / Math.max(1, budget)) * 0.35 + j * 0.006 : 0.3 + pi * 0.12 + j * 0.008) + 's';
          hover(c, (n > 1 ? '<b>' + p.ticks[gi].replace('\n', ' ') + '</b><br>' : '') + p.title + ' checkpoint: ' + fmt(v, 1) + (pp ? ' pp' : '%'));
        });
        var mx = cx + 4 + budget + 14;
        var m = el('circle', { cx: mx, cy: ys(g.mean), r: 5, class: 'mean' + (n > 1 ? ' ' + st.c : '') }, s);
        hover(m, 'Mean ' + fmt(g.mean, 1) + (pp ? ' pp' : '%') + '<br>' + g.pts.length + ' checkpoints');
        var show = function (u) { return (pp && g.mean > 0 ? '+' : '') + fmt(u, pp ? 1 : 0) + (pp ? '' : '%'); };
        var mt = txt(s, mx + 8, ys(g.mean) + 6, show(g.mean), { class: 't-big', 'font-size': n > 1 ? 15 : 19 });
        if (F) {
          var dm = d0 + 1.0 + g.pts.length * 0.006;
          anim(m, 'a-pop', dm + 0.35);
          anim(mt, 'a-fade', dm + 0.35);
          counter(host, mt, g.mean, show, dm + 0.35, 900);
        }
        if (n > 1) txt(s, L + span * (gi + 0.5), H - B + 18, p.ticks[gi].replace('\n', ' '), { 'text-anchor': 'middle', class: 't-ink', 'font-size': 11 });
      });
      if (n === 1) txt(s, L + (W - L - R) / 2, H - B + 20, p.xlabel.replace('\n', ' · '), { 'text-anchor': 'middle', 'font-size': 10.5 });
      else txt(s, L + (W - L - R) / 2, H - 6, p.xlabel.replace('\n', ' · '), { 'text-anchor': 'middle', 'font-size': 10 });
    });
  }

  /* ------------------------------------------------------------ RQ1-3 */
  var RTF_VIEWS = [
    { key: 'all', label: 'All (pooled)' },
    { key: 'qwen', label: 'Qwen3-30B' },
    { key: 'nmc', label: 'NMC' },
    { key: 'eog', label: 'EnterpriseOpsGym' },
    { key: 'agentqa', label: 'AgentQA' },
    { key: 'stem', label: 'Reasoning' },
    { key: 'mt', label: 'WMT24' }
  ];
  var PAPER_STATS = {
    all: ['not significantly below the experts', 'above initialization, below the experts', 'not significantly below initialization']
  };
  var cur = {};
  function drawRTF(view) {
    cur.rtf = view;
    var panes = D.rtf[view];
    drawViolins(document.getElementById('rtfChart'), panes);
    var stats = PAPER_STATS[view];
    document.getElementById('rtfStats').innerHTML = panes.map(function (p, i) {
      var g = p.groups[0];
      return '<div><b>' + Math.round(g.mean) + '%</b>' + (stats ? stats[i] : g.pts.length + ' checkpoints') + '</div>';
    }).join('');
  }

  /* ------------------------------------------------------------ matched control */
  function drawMatched(which) {
    cur.matched = which;
    var host = document.getElementById('matchedChart');
    host.innerHTML = '';
    var rows = [];
    ['qwen', 'nmc'].forEach(function (m) { if (which === 'both' || which === m) D.matched[m].forEach(function (r) { rows.push(Object.assign({ model: m === 'qwen' ? 'Qwen3-30B' : 'NMC' }, r)); }); });
    var W = 640, H = 330, L = 46, R = 210, T = 16, B = 40;
    var s = svgBox(host, W, H, 'Matched pairs slope chart');
    var vals = []; rows.forEach(function (r) { vals.push(r.has, r.lacks); });
    var ys = lin(Math.min(-35, Math.min.apply(null, vals) - 5), Math.max(140, Math.max.apply(null, vals) + 5), H - B, T);
    var x0 = L + 60, x1 = W - R - 60;
    el('rect', { x: L, y: ys(0), width: W - L - R, height: H - B - ys(0), class: 'zone-red' }, s);
    niceTicks(ys.inv(H - B), ys.inv(T), 25).forEach(function (v) {
      el('line', { x1: L, x2: W - R, y1: ys(v), y2: ys(v), class: 'grid' }, s);
      txt(s, L - 6, ys(v) + 4, fmt(v), { 'text-anchor': 'end', 'font-size': 10 });
    });
    el('line', { x1: L, x2: W - R, y1: ys(100), y2: ys(100), class: 'ref-expert' }, s);
    el('line', { x1: L, x2: W - R, y1: ys(0), y2: ys(0), class: 'ref-init' }, s);
    txt(s, x0, H - 14, 'Teacher has the expertise', { 'text-anchor': 'middle', class: 't-ink' });
    txt(s, x1, H - 14, 'Teacher lacks it', { 'text-anchor': 'middle', class: 't-ink' });
    var lab = txt(s, W - R + 16, T + 16, 'Hover a line', { class: 't-ink', 'font-size': 12 });
    var lab2 = txt(s, W - R + 16, T + 34, '', { 'font-size': 11 });
    var diffs = rows.map(function (r) { return r.has - r.lacks; });
    var wins = diffs.filter(function (d) { return d > 0; }).length;
    txt(s, W - R + 16, H - B - 28, 'Higher with expert teacher', { 'font-size': 11 });
    var sumT = txt(s, W - R + 16, H - B - 8, wins + ' of ' + rows.length + ' pairs · mean +' + Math.round(mean(diffs)), { class: 't-title', 'font-size': 14 });
    var F = fresh(host);
    if (F) { anim(sumT, 'a-fade', rows.length * 0.12 + 1.2); counter(host, sumT, wins, function (u) { return Math.round(u) + ' of ' + rows.length + ' pairs · mean +' + Math.round(mean(diffs)); }, rows.length * 0.12 + 1.2, 600); }
    rows.forEach(function (r, ri) {
      var up = r.has > r.lacks, d = ri * 0.12;
      var g = el('g', { class: F ? '' : 'fadein', style: 'cursor:pointer' }, s);
      var line = el('line', { x1: x0, x2: x1, y1: ys(r.has), y2: ys(r.lacks), stroke: up ? 'var(--green)' : 'var(--red)', 'stroke-width': 1.6, opacity: 0.75 }, g);
      var c0 = el('circle', { cx: x0, cy: ys(r.has), r: 5, fill: up ? 'var(--green)' : 'var(--red)' }, g);
      var c1 = el('circle', { cx: x1, cy: ys(r.lacks), r: 5, fill: 'var(--surface)', stroke: up ? 'var(--green)' : 'var(--red)', 'stroke-width': 1.6 }, g);
      if (F) { anim(c0, 'a-pop', d); anim(line, 'a-draw', d + 0.25, 0.8); anim(c1, 'a-pop', d + 0.95); }
      el('line', { x1: x0, x2: x1, y1: ys(r.has), y2: ys(r.lacks), stroke: 'transparent', 'stroke-width': 12 }, g);
      g.addEventListener('mouseenter', function () {
        line.setAttribute('stroke-width', 3.2); line.setAttribute('opacity', 1);
        lab.firstChild.textContent = r.label; lab2.firstChild.textContent = r.model + ': ' + fmt(r.has) + '% → ' + fmt(r.lacks) + '%';
      });
      g.addEventListener('mouseleave', function () { line.setAttribute('stroke-width', 1.6); line.setAttribute('opacity', 0.75); });
      hover(g, '<b>' + r.label + '</b> (' + r.model + ')<br>with expertise: ' + fmt(r.has, 1) + '%<br>without: ' + fmt(r.lacks, 1) + '%');
    });
  }

  /* ============================================================ RQ4 tokens */
  function pearson(pts) {
    var n = pts.length; if (n < 3) return null;
    var mx = mean(pts.map(function (p) { return p[0]; })), my = mean(pts.map(function (p) { return p[1]; }));
    var sxy = 0, sxx = 0, syy = 0;
    pts.forEach(function (p) { sxy += (p[0] - mx) * (p[1] - my); sxx += (p[0] - mx) * (p[0] - mx); syy += (p[1] - my) * (p[1] - my); });
    return { r: sxy / Math.sqrt(sxx * syy), b: sxy / sxx, a: my - sxy / sxx * mx };
  }
  var tokSvgs = [];
  function buildTokens() {
    var host = document.getElementById('tokChart');
    var W = 320, H = 330, L = 40, R = 14, T = 30, B = 40;
    var xs = lin(0, 3.6, L, W - R), ys = lin(-60, 160, H - B, T);
    var cols = ['var(--green)', 'var(--blue)', 'var(--red)'];
    D.tokens.forEach(function (p, i) {
      var s = svgBox(host, W, H, p.title + ' against tokens');
      el('rect', { x: L, y: T, width: W - L - R, height: ys(100) - T, class: 'zone-green' }, s);
      el('rect', { x: L, y: ys(0), width: W - L - R, height: H - B - ys(0), class: 'zone-red' }, s);
      niceTicks(-50, 150, 50).forEach(function (v) { el('line', { x1: L, x2: W - R, y1: ys(v), y2: ys(v), class: 'grid' }, s); txt(s, L - 6, ys(v) + 4, fmt(v), { 'text-anchor': 'end', 'font-size': 10 }); });
      [0, 1, 2, 3].forEach(function (v) { txt(s, xs(v), H - B + 16, v, { 'text-anchor': 'middle', 'font-size': 10 }); });
      txt(s, (L + W - R) / 2, H - 8, 'Distillation tokens (billions)', { 'text-anchor': 'middle', 'font-size': 10.5 });
      el('line', { x1: L, x2: W - R, y1: ys(100), y2: ys(100), class: 'ref-expert' }, s);
      el('line', { x1: L, x2: W - R, y1: ys(0), y2: ys(0), class: 'ref-init' }, s);
      var t = txt(s, L, 18, p.title, { class: 't-title' }); t.style.fill = cols[i];
      var dots = p.pts.map(function (q) {
        var c = el('circle', { cx: xs(q[0]), cy: ys(q[1]), r: 3.6, class: 'sdot' }, s);
        hover(c, p.title + ': ' + fmt(q[1], 1) + '%<br>' + q[0].toFixed(2) + 'B tokens');
        return c;
      });
      var fit = el('line', { class: 'fit' }, s);
      var rl = txt(s, W - R - 4, T + 14, '', { 'text-anchor': 'end', class: 't-ink', 'font-size': 12, 'font-weight': 600 });
      tokSvgs.push({ p: p, dots: dots, fit: fit, rl: rl, xs: xs, ys: ys });
    });
  }
  function updateTokens(maxX) {
    document.getElementById('tokVal').textContent = '≤ ' + maxX.toFixed(2) + 'B tokens';
    var stats = [];
    tokSvgs.forEach(function (o) {
      var shown = [];
      o.p.pts.forEach(function (q, i) {
        var on = q[0] <= maxX + 1e-9;
        o.dots[i].setAttribute('class', 'sdot' + (on ? '' : ' off'));
        if (on) shown.push(q);
      });
      var f = pearson(shown);
      if (f) {
        var xa = Math.min.apply(null, shown.map(function (q) { return q[0]; })), xb = Math.max.apply(null, shown.map(function (q) { return q[0]; }));
        o.fit.setAttribute('x1', o.xs(xa)); o.fit.setAttribute('x2', o.xs(xb));
        o.fit.setAttribute('y1', o.ys(f.a + f.b * xa)); o.fit.setAttribute('y2', o.ys(f.a + f.b * xb));
        o.fit.style.display = '';
        o.rl.firstChild.textContent = 'r = ' + f.r.toFixed(2);
      } else { o.fit.style.display = 'none'; o.rl.firstChild.textContent = ''; }
      var recent = shown.slice().sort(function (a, b) { return b[0] - a[0]; }).slice(0, 8);
      stats.push('<div><b>' + shown.length + ' checkpoints' + (f ? ' · r = ' + f.r.toFixed(2) : '') + '</b>' +
        (recent.length ? 'mean of the latest 8: ' + Math.round(mean(recent.map(function (q) { return q[1]; }))) + '%' : '') + '</div>');
    });
    document.getElementById('tokStats').innerHTML = stats.join('');
  }
  function wireTokens() {
    buildTokens();
    var sl = document.getElementById('tokSlider'), play = document.getElementById('tokPlay');
    sl.max = 3.6;
    sl.value = 3.6;
    var touched = false;
    sl.addEventListener('input', function () { touched = true; updateTokens(+sl.value); });
    var timer = null;
    figOf(sl)._redraw = function () { if (!touched) { sl.value = 0.15; updateTokens(0.15); play.click(); } };
    updateTokens(3.6);
    play.addEventListener('click', function () {
      if (timer) { cancelAnimationFrame(timer); timer = null; play.textContent = '▶ Play'; return; }
      touched = true;
      var v = 0.15, last = null; play.textContent = '❚❚ Pause';
      function tick(ts) {
        if (last == null) last = ts;
        v += (ts - last) / 1000 * 0.75; last = ts;
        if (v >= 3.6) { v = 3.6; sl.value = v; updateTokens(v); timer = null; play.textContent = '▶ Play'; return; }
        sl.value = v; updateTokens(v);
        timer = requestAnimationFrame(tick);
      }
      timer = requestAnimationFrame(tick);
    });
  }

  /* ============================================================ RQ5 */
  function drawPrompts() {
    var host = document.getElementById('promptChart');
    var W = 760, H = 380, L = 48, R = 90, T = 18, B = 46;
    var s = svgBox(host, W, H, 'Recovery against in-domain prompts');
    var F = fresh(host), at = function (x) { return 0.15 + (x - L) / (W - L - R) * 1.6; };
    var c = 0.5, sym = function (x) { return Math.log10(1 + x / c); };
    var xs0 = lin(0, sym(60), L, W - R), xs = function (x) { return xs0(sym(x)); };
    var ys = lin(-75, 145, H - B, T);
    el('rect', { x: L, y: ys(0), width: W - L - R, height: H - B - ys(0), class: 'zone-red' }, s);
    niceTicks(-50, 125, 25).forEach(function (v) { el('line', { x1: L, x2: W - R, y1: ys(v), y2: ys(v), class: 'grid' }, s); txt(s, L - 6, ys(v) + 4, fmt(v), { 'text-anchor': 'end', 'font-size': 10 }); });
    [0, 0.5, 1, 2, 5, 10, 20, 50].forEach(function (v) { txt(s, xs(v), H - B + 16, v, { 'text-anchor': 'middle', 'font-size': 10 }); });
    txt(s, (L + W - R) / 2, H - 8, 'In-domain prompts seen (thousands)', { 'text-anchor': 'middle', 'font-size': 11 });
    txt(s, 12, (T + H - B) / 2, "Teacher's gain recovered (%)", { 'text-anchor': 'middle', 'font-size': 11, transform: 'rotate(-90 12 ' + (T + H - B) / 2 + ')' });
    el('line', { x1: L, x2: W - R, y1: ys(100), y2: ys(100), class: 'ref-expert' }, s);
    el('line', { x1: L, x2: W - R, y1: ys(0), y2: ys(0), class: 'ref-init' }, s);
    el('line', { x1: L, x2: W - R, y1: ys(90), y2: ys(90), stroke: 'var(--green)', 'stroke-dasharray': '2 3', 'stroke-width': 1 }, s);
    txt(s, W - R + 4, ys(100) - 2, 'Teacher (100%)', { class: 't-ink', 'font-size': 10.5 });
    txt(s, W - R + 4, ys(90) + 10, '90%', { 'font-size': 10.5 });
    txt(s, W - R + 4, ys(0) + 4, 'Before\nOPD (0%)', { 'font-size': 10.5 });
    var thr = el('line', { x1: xs(3), x2: xs(3), y1: T, y2: H - B, stroke: 'var(--green)', 'stroke-dasharray': '1.5 3', 'stroke-width': 1.6 }, s);
    var thrT = txt(s, xs(3) + 6, H - B - 8, '~3K prompts', { fill: 'var(--green)', 'font-weight': 600, 'font-size': 12 });
    if (F) { anim(thr, 'a-drop', 2.3, 0.6); anim(thrT, 'a-fade', 2.6); }
    D.prompts.pts.forEach(function (q) {
      var cc = el('circle', { cx: xs(q[0]), cy: ys(q[1]), r: 3.2, fill: 'none', stroke: 'var(--mark)', 'stroke-width': 0.9, opacity: 0.6 }, s);
      if (F) anim(cc, 'a-fade', at(xs(q[0])) * 0.6 + Math.random() * 0.15, 0.4);
      hover(cc, fmt(q[1], 1) + '% after ' + (q[0] * 1000).toFixed(0) + ' in-domain prompts');
    });
    var bins = D.prompts.bins;
    var bl = el('path', { d: bins.map(function (b, i) { return (i ? 'L' : 'M') + xs(b.x) + ',' + ys(b.mean); }).join(''), class: 'bin-line' }, s);
    if (F) anim(bl, 'a-draw', 0.9 + at(xs(bins[0].x)) * 0.5, 1.4);
    bins.forEach(function (b) {
      var m = el('circle', { cx: xs(b.x), cy: ys(b.mean), r: 6, fill: 'var(--ink)' }, s);
      hover(m, 'Bin around ' + (b.x * 1000).toFixed(0) + ' prompts<br>mean ' + b.mean.toFixed(0) + '%');
      var bt = txt(s, xs(b.x) + 9, ys(b.mean) + 18, Math.round(b.mean) + '%', { class: 't-ink', 'font-weight': 700, 'font-size': 13 });
      if (F) {
        var db = 0.9 + at(xs(b.x)) * 0.85;
        anim(m, 'a-pop', db + 0.1); anim(bt, 'a-fade', db + 0.2);
        counter(host, bt, b.mean, function (u) { return Math.round(u) + '%'; }, db + 0.2, 600);
      }
    });
  }

  function skillColor(pair) { return /Reasoning/.test(pair) ? 'var(--c-reason)' : /WMT/.test(pair) ? 'var(--c-mt)' : 'var(--c-agent)'; }
  function drawThreshold() {
    var host = document.getElementById('threshChart');
    var rows = D.threshold, F = fresh(host);
    [['prompts_k', 'Counted in prompts', 'Prompts (thousands)', [0.5, 1, 2, 5], 0.42, 6, 'K'],
     ['tokens_m', 'Counted in tokens', 'Tokens (millions)', [2, 5, 10, 20, 50], 1.4, 60, 'M']].forEach(function (cfg, pi) {
      var W = 500, H = 280, L = 200, R = 20, T = 44, B = 40;
      var s = svgBox(host, W, H, cfg[1]);
      var lx = lin(Math.log10(cfg[4]), Math.log10(cfg[5]), L, W - R), xs = function (v) { return lx(Math.log10(v)); };
      var rowH = (H - T - B) / rows.length, yr = function (i) { return T + rowH * (i + 0.5); };
      txt(s, 8, 18, cfg[1], { class: 't-title' });
      cfg[3].forEach(function (v) { el('line', { x1: xs(v), x2: xs(v), y1: T, y2: H - B, class: 'grid' }, s); txt(s, xs(v), H - B + 16, v, { 'text-anchor': 'middle', 'font-size': 10 }); });
      txt(s, (L + W - R) / 2, H - 6, cfg[2], { 'text-anchor': 'middle', 'font-size': 10.5 });
      var vals = rows.map(function (r) { return r[cfg[0]]; });
      var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals);
      var band = el('rect', { x: xs(mn), y: T, width: xs(mx) - xs(mn), height: H - T - B, fill: 'var(--green-soft)' }, s);
      var rt = txt(s, (xs(mn) + xs(mx)) / 2, T - 7, (mx / mn).toFixed(1) + '× range', { 'text-anchor': 'middle', class: 't-ink', 'font-weight': 600, 'font-size': 11 });
      var dT = pi * 0.5 + rows.length * 0.09 + 0.7;
      if (F) {
        anim(band, 'a-grow-l', dT, 0.9); anim(rt, 'a-fade', dT + 0.5);
        counter(host, rt, mx / mn, function (u) { return Math.max(1, u).toFixed(1) + '× range'; }, dT + 0.5, 800);
      }
      rows.forEach(function (r, i) {
        txt(s, L - 10, yr(i) + 4, r.pair, { 'text-anchor': 'end', 'font-size': 11, class: 't-ink' });
        el('line', { x1: L, x2: W - R, y1: yr(i), y2: yr(i), class: 'grid' }, s);
        var c = el('circle', { cx: xs(r[cfg[0]]), cy: yr(i), r: 6.5, stroke: 'var(--surface)', 'stroke-width': 2 }, s);
        c.style.fill = skillColor(r.pair);
        if (F) { c.style.setProperty('--dx', (L - xs(r[cfg[0]])) + 'px'); anim(c, 'a-slide', pi * 0.5 + i * 0.09, 0.9); }
        hover(c, '<b>' + r.pair + '</b><br>' + r[cfg[0]].toFixed(2) + cfg[6] + ' ' + cfg[0].split('_')[0]);
      });
    });
  }

  var STEP_COLORS = ['var(--s0)', 'var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)'];
  function drawSteps(hl) {
    cur.steps = hl;
    var host = document.getElementById('stepsChart');
    host.innerHTML = '';
    var W = 760, H = 380, L = 48, R = 90, T = 40, B = 46;
    var s = svgBox(host, W, H, 'Recovery by training steps and in-domain share');
    var F = fresh(host);
    var xs = lin(18, 104, L, W - R), ys = lin(-5, 111, H - B, T);
    el('rect', { x: xs(18), y: T, width: xs(37.5) - xs(18), height: H - B - T, class: 'zone-red' }, s);
    txt(s, xs(19), T + 14, 'Tight budget', { class: 'zone-lbl' });
    niceTicks(0, 100, 20).forEach(function (v) { el('line', { x1: L, x2: W - R, y1: ys(v), y2: ys(v), class: 'grid' }, s); txt(s, L - 6, ys(v) + 4, v, { 'text-anchor': 'end', 'font-size': 10 }); });
    [25, 50, 75, 100].forEach(function (v) {
      txt(s, xs(v), H - B + 16, v, { 'text-anchor': 'middle', 'font-size': 10 });
      txt(s, xs(v), T - 10, (v * 512 / 1000).toFixed(1) + 'K', { 'text-anchor': 'middle', 'font-size': 10 });
    });
    txt(s, (L + W - R) / 2, H - 8, 'Training steps', { 'text-anchor': 'middle', 'font-size': 11 });
    txt(s, (L + W - R) / 2, 12, 'Total prompts seen', { 'text-anchor': 'middle', 'font-size': 10.5 });
    el('line', { x1: L, x2: W - R, y1: ys(100), y2: ys(100), class: 'ref-expert' }, s);
    el('line', { x1: L, x2: W - R, y1: ys(0), y2: ys(0), class: 'ref-init' }, s);
    txt(s, W - R + 4, ys(100) + 4, 'Teacher', { class: 't-ink', 'font-size': 10.5 });
    txt(s, W - R + 4, ys(0) + 4, 'Before OPD', { 'font-size': 10.5 });
    var order = D.steps.map(function (l, i) { return i; });
    if (hl != null) order.sort(function (a, b) { return (D.steps[a].share === hl) - (D.steps[b].share === hl); });
    order.forEach(function (i, oi) {
      var l = D.steps[i], on = hl == null || hl === l.share, dl = oi * 0.22;
      var g = el('g', { opacity: on ? 1 : 0.15 }, s);
      var p = el('path', { d: l.x.map(function (x, j) { return (j ? 'L' : 'M') + xs(x) + ',' + ys(l.y[j]); }).join(''), fill: 'none', 'stroke-width': hl === l.share ? 3.2 : 2.2 }, g);
      p.style.stroke = STEP_COLORS[i];
      if (F) anim(p, 'a-draw', dl + 0.1, 1.1);
      l.x.forEach(function (x, j) {
        var c = el('circle', { cx: xs(x), cy: ys(l.y[j]), r: 5, stroke: 'var(--surface)', 'stroke-width': 1.5 }, g);
        c.style.fill = STEP_COLORS[i];
        if (F) anim(c, 'a-pop', dl + 0.1 + 1.1 * j / (l.x.length - 1));
        hover(c, '<b>' + l.share + ' in-domain</b><br>step ' + x + ': ' + l.y[j].toFixed(0) + '%');
      });
      if (hl === l.share || (hl == null && l.share === '0%')) {
        var st = txt(g, xs(100) + 9, ys(l.y[3]) + 4, l.share + ' share', { class: 't-ink', 'font-weight': 600, 'font-size': 11 });
        if (F) anim(st, 'a-fade', order.length * 0.22 + 1.1);
        if (hl === l.share) l.x.forEach(function (x, j) { txt(g, xs(x), ys(l.y[j]) - 10, Math.round(l.y[j]) + '%', { 'text-anchor': 'middle', class: 't-ink', 'font-size': 11 }); });
      }
    });
  }

  /* ============================================================ ROBUSTNESS */
  var ROB = [
    { key: 'mopd', label: 'Multi-teacher (MOPD)', cap: '<b>MOPD.</b> NMC students are distilled from two RL teachers that share one skill (e.g. Agentic+STEM and STEM+MT), on an even mix of the two domains they do not share. Students recover <b>94%</b> on the distilled domains, not significantly below the experts. They transfer <b>71%</b> on the shared skill, for which they see no prompts: significantly above initialization and below the experts. On TruthfulQA, which no teacher is an expert in, they move by only <b>+0.2 points</b>, in points rather than %.' },
    { key: 'sft', label: 'SFT teachers', cap: '<b>RL vs SFT teachers.</b> Same domains and six teacher/data configurations, steps 100–200. Students of SFT teachers <b>recover 75%</b> (RL: 96%) and <b>transfer 28%</b> (RL: 61%). Transfer is still partial: significantly above initialization and below the experts. Neither forgets (SFT: 21%).' },
    { key: 'small', label: 'Smaller student', cap: '<b>Across model sizes.</b> Qwen3-30B RL experts distilled into a Qwen3-4B-Thinking student. With less capacity, recovery is lower (<b>39%</b>), but the pattern holds: partial transfer (<b>18%</b>) and no forgetting (<b>5%</b> above initialization).' },
    { key: 'offline', label: 'Offline distillation', cap: '<b>OPD vs offline distillation</b> (cross-entropy on teacher samples for the same prompts), NMC, steps 100–150. Both recover equally (94% vs 93%). OPD transfers more (<b>61% vs 39%</b>) and is significantly above initialization, while offline is not. OPD transfers more in <b>12 of 16</b> matched checkpoints (median +10 points). Neither method forgets.' }
  ];
  function drawRobust(key) {
    cur.rob = key;
    var r = ROB.filter(function (x) { return x.key === key; })[0];
    drawViolins(document.getElementById('robChart'), D.robust[key]);
    document.getElementById('robCap').innerHTML = r.cap + ' The 0% line is the student before OPD and 100% is the mean of the experts.';
  }
  function wireRobust() {
    var tabs = document.getElementById('robTabs'), btns = [];
    ROB.forEach(function (r, i) {
      var b = document.createElement('button');
      b.className = 'tab' + (i ? '' : ' on'); b.textContent = r.label; b.setAttribute('role', 'tab'); b.type = 'button';
      b.addEventListener('click', function () { btns.forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); drawRobust(r.key); });
      tabs.appendChild(b); btns.push(b);
    });
    var start = ROB.map(function (r) { return r.key; }).indexOf(qs.get('rob'));
    if (start > 0) btns[start].click(); else drawRobust('mopd');
  }

  /* ============================================================ MARGIN STRINGS */
  var margin = { built: false };
  function seeded(seed) {
    var a = seed >>> 0;
    return function () { a = (a + 0x6D2B79F5) >>> 0; var t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function buildMargins() {
    var host = document.getElementById('margins');
    host.innerHTML = ''; margin.built = false;
    var vw = document.documentElement.clientWidth;
    var colW = Math.min(860, vw);
    var side = (vw - colW) / 2;
    if (side < 150) { host.style.height = '0px'; return; }
    var docH = document.documentElement.scrollHeight;
    host.style.height = docH + 'px';
    var grove = document.getElementById('grove').getBoundingClientRect();
    var y0 = grove.bottom + window.scrollY - 30;
    var y1 = docH - 220;
    var datasets = [];
    ['all', 'qwen', 'nmc', 'stem', 'mt', 'eog'].forEach(function (k) { D.rtf[k].forEach(function (p) { datasets.push(p.groups[0].pts); }); });
    Object.keys(D.robust).forEach(function (k) { D.robust[k].forEach(function (p) { p.groups.forEach(function (g) { datasets.push(g.pts); }); }); });
    var heads = Array.prototype.map.call(document.querySelectorAll('main h2'), function (h) { return h.getBoundingClientRect().top + window.scrollY + 14; });
    margin.sides = [];
    [{ x: side * 0.5, dir: -1, seed: 7 }, { x: vw - side * 0.5, dir: 1, seed: 23 }].forEach(function (cfg, si) {
      var rnd = seeded(cfg.seed);
      var svg = el('svg', { width: vw, height: docH, viewBox: '0 0 ' + vw + ' ' + docH }, host);
      svg.style.left = '0px';
      // wavy string
      var pts = [], amp = 8 + rnd() * 6, per = 340 + rnd() * 120, ph = rnd() * 6.28;
      for (var y = y0; y <= y1; y += 6) pts.push([cfg.x + Math.sin(y / per * 6.283 + ph) * amp + Math.sin(y / (per * 0.37) + ph * 2) * amp * 0.25, y]);
      var cum = [0];
      for (var i = 1; i < pts.length; i++) { var dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1]; cum.push(cum[i - 1] + Math.sqrt(dx * dx + dy * dy)); }
      var len = cum[cum.length - 1];
      var path = el('path', { d: pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(''), class: 'mstring' }, svg);
      path.style.strokeDasharray = len; path.style.strokeDashoffset = reduce ? 0 : len;
      var xAt = function (y) { var k = Math.max(0, Math.min(pts.length - 1, Math.round((y - y0) / 6))); return pts[k][0]; };
      // leaves: one at every section heading (alternating), and smaller ones between
      var items = [];
      var spots = [];
      heads.forEach(function (hy, hi) { if (hy > y0 + 40 && hy < y1 - 40) spots.push({ y: hy, big: true, out: (hi + si) % 2 === 0 }); });
      for (var yy = y0 + 160; yy < y1 - 80; yy += 230 + rnd() * 160) {
        if (spots.every(function (sp) { return Math.abs(sp.y - yy) > 110; })) spots.push({ y: yy, big: false, out: rnd() < 0.6 });
      }
      spots.forEach(function (sp) {
        var pts2 = datasets[Math.floor(rnd() * datasets.length)];
        var dens = kde(pts2, 30);
        var h = sp.big ? 110 + rnd() * 50 : 55 + rnd() * 45;
        var w = sp.big ? 34 + rnd() * 14 : 18 + rnd() * 14;
        // outward = away from text column
        var dir = sp.out ? cfg.dir : -cfg.dir;
        if (dir === -cfg.dir) w = Math.min(w, side * 0.5 - 24);
        var x = xAt(sp.y);
        var ys = lin(dens[0][0], dens[dens.length - 1][0], sp.y + h / 2, sp.y - h / 2);
        var leaf = el('path', { d: halfViolinPath(dens, x, ys, w, dir), class: 'mleaf ' + (dir < 0 ? 'l' : 'r') }, svg);
        var extras = [leaf];
        if (sp.big) {
          var peg = el('circle', { cx: x, cy: sp.y, r: 3.6, class: 'mpeg' }, svg);
          extras.push(peg);
        }
        // a few "checkpoint" dots on the far side
        var nd = sp.big ? 6 : 3;
        for (var k = 0; k < nd; k++) {
          var v = pts2[Math.floor(rnd() * pts2.length)];
          extras.push(el('circle', { cx: x - dir * (4 + rnd() * 9), cy: ys(v), r: 1.7, class: 'mdot' }, svg));
        }
        items.push({ y: sp.y - h * 0.3, els: extras, open: false });
      });
      margin.sides.push({ path: path, len: len, cum: cum, y0: y0, items: items });
    });
    margin.built = true;
    if (reduce) margin.sides.forEach(function (sd) { sd.items.forEach(function (it) { it.els.forEach(function (e) { e.classList.add('open'); }); }); });
    else updateMargins();
  }
  function updateMargins() {
    if (!margin.built || reduce) return;
    var tipY = window.scrollY + window.innerHeight * 1.05;
    margin.sides.forEach(function (sd) {
      var k = Math.max(0, Math.min(sd.cum.length - 1, Math.round((tipY - sd.y0) / 6)));
      sd.path.style.strokeDashoffset = Math.max(0, sd.len - sd.cum[k]);
      sd.items.forEach(function (it) {
        if (!it.open && it.y < tipY - 40) { it.open = true; it.els.forEach(function (e) { e.classList.add('open'); }); }
      });
    });
  }

  /* ============================================================ chrome */
  function wireChrome() {
    var prog = document.getElementById('progress');
    var links = Array.prototype.slice.call(document.querySelectorAll('#navlinks a'));
    var targets = links.map(function (a) { return document.querySelector(a.getAttribute('href')); });
    var ticking = false;
    function onScroll() {
      if (ticking) return; ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        var h = document.documentElement.scrollHeight - window.innerHeight;
        prog.style.width = (h > 0 ? window.scrollY / h * 100 : 0) + '%';
        var cur = -1;
        targets.forEach(function (t, i) { if (t && t.getBoundingClientRect().top < 120) cur = i; });
        links.forEach(function (a, i) { a.classList.toggle('active', i === cur); });
        updateMargins();
      });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    var rt = null;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(buildMargins, 200); });

    var btn = document.getElementById('themeBtn');
    try { var saved = localStorage.getItem('rtf-theme'); if (saved && !qs.get('theme')) document.documentElement.setAttribute('data-theme', saved); } catch (e) {}
    btn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme');
      var dark = cur ? cur === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
      var next = dark ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('rtf-theme', next); } catch (e) {}
    });

    document.getElementById('copyBib').addEventListener('click', function (e) {
      var b = e.currentTarget, text = document.getElementById('bib').firstChild.textContent;
      var done = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1400); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {}); else done();
    });
  }

  /* ============================================================ init */
  drawGrove();
  drawSetup();
  pills(document.getElementById('expertPick'), [{ key: 'qwen', label: 'Qwen3-30B' }, { key: 'nmc', label: 'NMC' }], 'qwen', drawExperts);
  drawExperts('qwen');
  pills(document.getElementById('rtfPick'), RTF_VIEWS, 'all', drawRTF);
  drawRTF('all');
  pills(document.getElementById('matchedPick'), [{ key: 'both', label: 'Both models' }, { key: 'qwen', label: 'Qwen3-30B' }, { key: 'nmc', label: 'NMC' }], 'both', drawMatched);
  drawMatched('both');
  wireTokens();
  drawPrompts();
  drawThreshold();
  pills(document.getElementById('sharePick'), D.steps.map(function (l, i) { return { key: l.share, label: l.share, color: STEP_COLORS[i] }; }), null, drawSteps, { toggleable: true });
  drawSteps(null);
  wireRobust();
  wireChrome();
  [['rtfChart', function () { drawRTF(cur.rtf); }],
   ['matchedChart', function () { drawMatched(cur.matched); }],
   ['robChart', function () { drawRobust(cur.rob); }]].forEach(function (x) { figOf(document.getElementById(x[0]))._redraw = x[1]; });
  wireEntrances();
  // build margins once fonts/layout have settled
  var buildLater = function () { setTimeout(buildMargins, 60); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(buildLater); else window.addEventListener('load', buildLater);
})();
