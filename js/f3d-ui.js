/* SMARTFACTORY 3D — интерфейс цеха: камера, подписи, панели, показатели «до / после». */
(function () {
  'use strict';
  const F = window.F3D, M = F.M;
  const S = (window.F3D_STATE = { layout: 'current', extra: false });
  const $ = (id) => document.getElementById(id);
  const view = $('factory3d'), stage = $('f3dStage'), canvas = $('f3dCanvas');
  if (!view || !canvas) return;
  const STATUS_TXT = { ok: 'В норме', warn: 'Высокая загрузка', bad: 'Перегрузка' };
  const STATUS_COL = { ok: '#20a477', warn: '#e6a23c', bad: '#e45468' };
  const LAYOUT_NAME = { current: 'AS-IS · два ряда', line: 'Линейная', u: 'U-ячейка' };

  let R, gbS, gbD, gbO, scene, atlasCv = document.createElement('canvas');
  const dyn = new F.Mesh(20000);
  let sel = null, labelsOn = true, shadowsOn = true, tour = false, lastT = 0, labelEls = [];
  const cam = { yaw: 0.62, pitch: 0.62, dist: 25, t: [0.5, 0.4, 0.4] };
  let goal = null;
  const Lv = (() => { const l = [-0.36, 0.86, 0.42], n = Math.hypot(...l); return l.map(v => v / n); })();

  /* ---------- панели управления ---------- */
  stage.insertAdjacentHTML('beforeend', `
    <div class="f3d-labels" id="f3dLabels"></div>
    <div class="f3d-bar f3d-tl">
      <div class="f3d-seg" id="f3dLayouts">
        <button data-l="current">AS-IS · два ряда</button><button data-l="line">Линейная</button><button data-l="u">U-ячейка</button>
      </div>
      <label class="f3d-toggle"><input type="checkbox" id="f3dExtra"><span>＋ Параллельный пост РМ 8Б</span></label>
      <button class="f3d-accent" id="f3dBest">★ Рекомендуемый вариант</button>
    </div>
    <div class="f3d-bar f3d-tr">
      <button data-cam="overview">Общий вид</button><button data-cam="top">Сверху</button><button data-cam="bottleneck">Узкое место</button><button data-cam="operator">Глазами оператора</button>
      <button id="f3dTour">▶ Автообзор</button><button id="f3dLab" class="on">Подписи</button><button id="f3dShadow" class="on">Тени</button><button id="f3dShot">⬇ Снимок</button>
    </div>
    <div class="f3d-kpis" id="f3dKpis"></div>
    <aside class="f3d-panel" id="f3dPanel" hidden></aside>
    <div class="f3d-hint">ЛКМ — вращение · ПКМ / Shift — перемещение · колесо — масштаб · клик по рабочему месту — карточка операции</div>
    <div class="f3d-fallback" id="f3dFallback" hidden><b>3D-режим недоступен</b><p>В этом браузере не включён WebGL. Откройте проект в актуальном Chrome, Edge или Firefox — остальные разделы работают как обычно.</p></div>`);

  /* ---------- инициализация ---------- */
  try { R = F.Renderer(canvas); } catch (e) { $('f3dFallback').hidden = false; console.warn(e); return; }
  gbS = R.makeBuffer(); gbD = R.makeBuffer(); gbO = R.makeBuffer();

  function rebuild() {
    scene = F.buildStatic(S.layout, S.extra);
    F.drawAtlas(atlasCv, S.extra); R.setAtlas(atlasCv);
    R.upload(gbS, scene.mesh); R.upload(gbO, scene.over);
    buildLabels(); renderKpis(); syncControls();
    if (sel && !scene.stations.find(s => s.id === sel)) sel = null;
    renderPanel();
  }
  F.routeFactor = (layout) => F.buildRoute(F.layoutStations(layout, false)).len / F.buildRoute(F.layoutStations('current', false)).len;
  F.baseRoute = () => F.buildRoute(F.layoutStations('current', false)).len;

  /* ---------- подписи над постами ---------- */
  function buildLabels() {
    const box = $('f3dLabels'); box.innerHTML = '';
    labelEls = scene.stations.map(st => {
      const e = document.createElement('div'); e.className = 'f3d-lab'; e.dataset.id = st.id;
      const st2 = F.status(st.op, S.extra);
      e.innerHTML = `<i style="background:${STATUS_COL[st2]}"></i><b>РМ ${String(st.op).padStart(2, '0')}${st.extra8b ? 'Б' : ''}</b><span>${Math.round(F.opTime(st.op, S.extra))} с</span>`;
      e.onclick = () => select(st.id);
      box.appendChild(e); return e;
    });
  }
  function updateLabels(vp, w, h) {
    scene.stations.forEach((st, i) => {
      const e = labelEls[i]; if (!e) return;
      const p = M.project(vp, st.x, 2.95, st.z);
      const ok = labelsOn && p[3] > 0 && Math.abs(p[0]) < 1.1 && Math.abs(p[1]) < 1.1;
      e.style.display = ok ? '' : 'none';
      if (ok) e.style.transform = `translate(${((p[0] * 0.5 + 0.5) * w).toFixed(1)}px,${((-p[1] * 0.5 + 0.5) * h).toFixed(1)}px) translate(-50%,-100%)`;
      e.classList.toggle('sel', st.id === sel); e.classList.toggle('compact', cam.dist > 15);
    });
  }

  /* ---------- показатели до / после ---------- */
  function renderKpis() {
    const b = F.kpis('current', false), n = F.kpis(S.layout, S.extra);
    const same = S.layout === 'current' && !S.extra;
    const d = (a, c, unit, lowerBetter) => {
      if (same) return '<em class="flat">базовый вариант</em>';
      const df = c - a, good = lowerBetter ? df < 0 : df > 0;
      return `<em class="${df === 0 ? 'flat' : good ? 'up' : 'down'}">${df > 0 ? '+' : ''}${Math.round(df)} ${unit} к AS-IS</em>`;
    };
    $('f3dKpis').innerHTML = `
      <div><small>Узкое место</small><b>РМ ${String(n.bottleneckOp).padStart(2, '0')} · ${Math.round(n.bottleneckTime)} с</b>${same ? '<em class="down">выше такта на ' + (n.bottleneckTime - 120) + ' с</em>' : '<em class="' + (n.bottleneckTime > 120 ? 'down' : 'up') + '">' + (n.bottleneckTime > 120 ? 'выше такта' : 'в пределах такта 120 с') + '</em>'}</div>
      <div><small>Выпуск за 20 мин</small><b>${n.output} шт.</b>${d(b.output, n.output, 'шт.', false)}</div>
      <div><small>Маршрут изделия</small><b>${n.route.toFixed(1)} м</b>${d(b.route, n.route, 'м', true)}</div>
      <div><small>Вариант</small><b class="sm">${LAYOUT_NAME[S.layout]}${S.extra ? ' + РМ 8Б' : ''}</b><em class="flat">расчёт по модели · DEMO</em></div>`;
  }
  function syncControls() {
    document.querySelectorAll('#f3dLayouts button').forEach(b => b.classList.toggle('on', b.dataset.l === S.layout));
    $('f3dExtra').checked = S.extra;
  }

  /* ---------- карточка поста ---------- */
  function select(id) { sel = (sel === id) ? null : id; renderPanel(); }
  function renderPanel() {
    const p = $('f3dPanel'); if (!sel) { p.hidden = true; return; }
    const st = scene.stations.find(s => s.id === sel); if (!st) { p.hidden = true; return; }
    const t = F.opTime(st.op, S.extra), s = F.status(st.op, S.extra), dv = Math.round(t - 120);
    const pl = parts.filter((x, i) => partOps[i + 1] === st.op);
    p.hidden = false;
    p.innerHTML = `<button class="x" onclick="F3D.select(null)">×</button>
      <div class="eb">РМ ${String(st.op).padStart(2, '0')}${st.extra8b ? 'Б' : ''} · Оператор ${st.op}</div><h3>${ops[st.op - 1][1]}</h3>
      <span class="state ${s}">${STATUS_TXT[s]}</span>
      <p>${ops[st.op - 1][3]}</p>
      <div class="m3"><div><small>Норматив</small><b>${Math.round(t)} с</b></div><div><small>Такт</small><b>120 с</b></div><div><small>Отклонение</small><b style="color:${STATUS_COL[s]}">${dv > 0 ? '+' : ''}${dv} с</b></div></div>
      <div class="pb"><i style="width:${Math.min(100, t / 170 * 100)}%;background:${STATUS_COL[s]}"></i></div>
      <small class="lbl">Детали операции (${pl.length})</small>
      <div class="chips">${pl.slice(0, 9).map(x => `<span>${x}</span>`).join('')}${pl.length > 9 ? `<span>+${pl.length - 9}</span>` : ''}</div>
      <button class="btn primary" style="width:100%;margin-top:12px" onclick="F3D.focus('${st.id}')">Приблизить к рабочему месту</button>`;
  }

  /* ---------- камера ---------- */
  function eye() {
    const c = Math.cos(cam.pitch);
    return [cam.t[0] + cam.dist * c * Math.sin(cam.yaw), cam.t[1] + cam.dist * Math.sin(cam.pitch), cam.t[2] + cam.dist * c * Math.cos(cam.yaw)];
  }
  function fly(g) { goal = Object.assign({ yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, t: cam.t.slice() }, g); tour = false; $('f3dTour').classList.remove('on'); $('f3dTour').textContent = '▶ Автообзор'; }
  function worstStation() { let b = null, bt = -1; scene.stations.forEach(s => { const t = F.opTime(s.op, S.extra); if (t > bt) { bt = t; b = s; } }); return b; }
  F.focus = (id) => { const st = scene.stations.find(s => s.id === id); if (!st) return; fly({ yaw: st.a + 0.55, pitch: 0.3, dist: 3.4, t: [st.x, 1.0, st.z] }); };
  F.select = (id) => { sel = id; renderPanel(); };
  const presets = {
    overview: () => fly({ yaw: 0.62, pitch: 0.62, dist: 25, t: [0.5, 0.4, 0.4] }),
    top: () => fly({ yaw: 0, pitch: 1.5, dist: 22, t: [0, 0, 0] }),
    bottleneck: () => { const w = worstStation(); sel = w.id; renderPanel(); F.focus(w.id); },
    operator: () => { const w = scene.stations.find(s => s.op === 5) || scene.stations[0]; fly({ yaw: w.a, pitch: 0.12, dist: 5.2, t: [w.x + Math.sin(w.a) * 1.4, 1.35, w.z + Math.cos(w.a) * 1.4 - 0.2] }); }
  };
  document.querySelectorAll('[data-cam]').forEach(b => b.onclick = () => presets[b.dataset.cam]());
  $('f3dTour').onclick = () => { tour = !tour; goal = null; $('f3dTour').classList.toggle('on', tour); $('f3dTour').textContent = tour ? '❚❚ Автообзор' : '▶ Автообзор'; if (tour) { cam.pitch = 0.5; cam.dist = 28; cam.t = [0, 0.6, 0]; } };
  $('f3dLab').onclick = (e) => { labelsOn = !labelsOn; e.currentTarget.classList.toggle('on', labelsOn); };
  $('f3dShadow').onclick = (e) => { shadowsOn = !shadowsOn; e.currentTarget.classList.toggle('on', shadowsOn); };
  $('f3dShot').onclick = () => { R.draw(lastFrame); canvas.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'SMARTFACTORY_VENTO-C_3D_' + S.layout + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); notify('Снимок сохранён'); }); };
  document.querySelectorAll('#f3dLayouts button').forEach(b => b.onclick = () => { S.layout = b.dataset.l; rebuild(); });
  $('f3dExtra').onchange = (e) => { S.extra = e.target.checked; rebuild(); };
  $('f3dBest').onclick = () => { S.layout = 'u'; S.extra = true; rebuild(); presets.overview(); notify('Применён рекомендуемый вариант: U-ячейка + параллельный пост РМ 8Б'); };
  F.apply = (layout, extra) => { S.layout = layout; S.extra = !!extra; rebuild(); };
  F.show = () => switchView('factory3d');

  /* ---------- ввод: мышь, колесо, касание ---------- */
  const ptrs = new Map(); let moved = 0, downAt = null;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button, sh: e.shiftKey }); moved = 0; downAt = { x: e.clientX, y: e.clientY }; goal = null; });
  canvas.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; moved += Math.abs(dx) + Math.abs(dy);
    if (ptrs.size === 2) {
      const o = [...ptrs.entries()].find(([k]) => k !== e.pointerId)[1];
      const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      cam.dist = Math.min(70, Math.max(2.2, cam.dist * d0 / (d1 || 1))); pan(dx / 2, dy / 2);
    } else if (p.b === 2 || p.sh || p.b === 1) pan(dx, dy);
    else { cam.yaw -= dx * 0.0055; cam.pitch = Math.min(1.52, Math.max(0.06, cam.pitch + dy * 0.0055)); }
    p.x = e.clientX; p.y = e.clientY;
  });
  const up = e => {
    if (ptrs.size === 1 && moved < 6 && downAt) { const r = canvas.getBoundingClientRect(); pick(e.clientX - r.left, e.clientY - r.top); }
    ptrs.delete(e.pointerId);
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', e => ptrs.delete(e.pointerId));
  canvas.addEventListener('wheel', e => { e.preventDefault(); goal = null; cam.dist = Math.min(70, Math.max(2.2, cam.dist * Math.exp(e.deltaY * 0.0012))); }, { passive: false });
  function pan(dx, dy) {
    const k = cam.dist * 0.0014, sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
    cam.t[0] += -dx * cy * k + dy * -sy * k; cam.t[2] += dx * sy * k + dy * -cy * k;
    cam.t[0] = Math.max(-22, Math.min(22, cam.t[0])); cam.t[2] = Math.max(-14, Math.min(14, cam.t[2]));
  }
  let lastVP = null;
  function pick(px, py) {
    if (!lastVP) return;
    const w = canvas.clientWidth, h = canvas.clientHeight; let best = null, bd = 1e9;
    scene.stations.forEach(st => {
      const p = M.project(lastVP, st.x, 1.1, st.z); if (p[3] <= 0) return;
      const sx = (p[0] * 0.5 + 0.5) * w, sy = (-p[1] * 0.5 + 0.5) * h, d = Math.hypot(sx - px, sy - py);
      const rad = Math.max(28, 120 / p[3] * 9);
      if (d < rad && d < bd) { bd = d; best = st; }
    });
    if (best) select(best.id);
  }

  /* ---------- цикл отрисовки ---------- */
  let lastFrame = null;
  function ring(m, x, z, r, col, pulse) {
    const pts = []; for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 2; pts.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
    m.strip(pts, 0.1, 0.016, F.C(col).map(v => v * pulse), F.MAT.EMIT);
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (!view.classList.contains('active') || !scene || F.paused) return;
    const t = now / 1000, dt = Math.min(0.1, t - lastT); lastT = t;
    if (goal) {
      const k = 1 - Math.pow(0.0015, dt);
      let dy = goal.yaw - cam.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      cam.yaw += dy * k; cam.pitch += (goal.pitch - cam.pitch) * k; cam.dist += (goal.dist - cam.dist) * k;
      for (let i = 0; i < 3; i++) cam.t[i] += (goal.t[i] - cam.t[i]) * k;
      if (Math.abs(dy) + Math.abs(goal.dist - cam.dist) < 0.01) goal = null;
    }
    if (tour) cam.yaw += dt * 0.09;
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    const e = eye();
    const proj = M.persp(0.82, w / h, 0.25, 170), vw = M.look(e, cam.t, [0, 1, 0]), vp = M.mul(proj, vw);
    const le = Lv.map(v => v * 70), lvp = M.mul(M.ortho(-26, 26, -26, 26, 10, 150), M.look(le, [0, 0, 0], [0, 1, 0]));
    dyn.reset();
    scene.stations.forEach(st => { F.drawOperator(dyn, st, t, S.extra); F.drawAndon(dyn, st, t, S.extra); });
    F.drawCart(dyn, scene.route, t); F.drawForklift(dyn, t);
    const pulse = 0.55 + 0.45 * Math.sin(t * 4);
    const worst = worstStation(), wt = F.opTime(worst.op, S.extra);
    if (wt > 120) ring(dyn, worst.x + Math.sin(worst.a) * 0.45, worst.z + Math.cos(worst.a) * 0.45, 1.2, '#e45468', pulse);
    if (sel) { const s = scene.stations.find(q => q.id === sel); if (s) ring(dyn, s.x + Math.sin(s.a) * 0.45, s.z + Math.cos(s.a) * 0.45, 1.45, '#3ec1ff', 0.7 + 0.3 * pulse); }
    R.upload(gbD, dyn, true);
    lastVP = vp;
    lastFrame = { vp, lvp, cam: new Float32Array(e), L: new Float32Array(Lv), time: t, stat: gbS, dyn: gbD, over: cam.pitch < 0.36 ? gbO : null, bg: [0.05, 0.09, 0.14], exposure: 1.0, shadows: shadowsOn };
    R.draw(lastFrame);
    updateLabels(vp, w, h);
  }

  rebuild();
  requestAnimationFrame(frame);
  window.addEventListener('resize', () => { /* размер учитывается в draw */ });
})();
