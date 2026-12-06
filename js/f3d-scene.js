/* SMARTFACTORY 3D — сцена цеха: планировки, рабочие столы, оборудование, операторы. */
(function () {
  'use strict';
  const F = window.F3D, MAT = F.MAT, Mesh = F.Mesh;
  const HALL = { x: 20, z: 11, h: 8 };
  F.HALL = HALL;
  const TAKT = () => (window.F3D_TAKT || 120);
  const STATUS_COL = { ok: '#20a477', warn: '#e6a23c', bad: '#e45468' };

  /* ---------- Модель: время, статусы, показатели ---------- */
  F.opTime = (op, extra) => (op === 8 && extra) ? ops[7][2] / 2 : ops[op - 1][2];
  F.status = (op, extra) => { const t = F.opTime(op, extra); return t > TAKT() ? 'bad' : t > TAKT() * 0.8 ? 'warn' : 'ok'; };

  /* ---------- Планировки ---------- */
  F.layoutStations = function (layout, extra) {
    const S = [];
    const add = (op, x, z, a, id) => S.push({ id: id || ('op' + op), op, x, z, a, extra8b: id === 'op8b' });
    if (layout === 'line') {
      for (let op = 1; op <= 10; op++) add(op, (op - 5.5) * 2.4, -0.9, 0);
      if (extra) add(8, (8 - 5.5) * 2.4, 3.0, Math.PI, 'op8b');
    } else if (layout === 'u') {
      for (let k = 0; k < 5; k++) add(k + 1, (k - 2) * 2.2, -1.7, 0);
      for (let k = 0; k < 5; k++) add(k + 6, (2 - k) * 2.2, 1.7, Math.PI);
      if (extra) add(8, 6.9, 0, -Math.PI / 2, 'op8b');
    } else { // AS-IS: два ряда, как на схеме проекта
      const L = positions.left, R = positions.right;
      L.forEach((op, k) => add(op, (k - 2) * 2.4, -2.9, 0));
      R.forEach((op, k) => add(op, (k - 2) * 2.4, 2.9, Math.PI));
      if (extra) add(8, 7.2, 2.9, Math.PI, 'op8b');
    }
    S.forEach(s => { // точка стояния оператора
      s.spot = [s.x + Math.sin(s.a) * 0.68, s.z + Math.cos(s.a) * 0.68];
    });
    return S;
  };
  function hop(P, Q) {
    if (Math.abs(P[1] - Q[1]) < 0.2 || Math.abs(P[0] - Q[0]) < 0.2) return [P, Q];
    return [P, [P[0], 0], [Q[0], 0], Q];
  }
  F.buildRoute = function (stations) {
    const byOp = {}; stations.forEach(s => { if (!s.extra8b) byOp[s.op] = s; });
    let pts = [byOp[1].spot.slice()];
    for (let op = 1; op < 10; op++) { const h = hop(byOp[op].spot, byOp[op + 1].spot); h.slice(1).forEach(p => pts.push(p.slice())); }
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    let branch = null;
    const b = stations.find(s => s.extra8b);
    if (b) branch = [].concat(hop(byOp[7].spot, b.spot), hop(b.spot, byOp[9].spot).slice(1));
    return { pts, len, branch };
  };
  F.kpis = function (layout, extra) {
    const st = F.layoutStations(layout, extra), r = F.buildRoute(st);
    let bt = 0, bop = 1;
    for (let op = 1; op <= 10; op++) { const t = F.opTime(op, extra); if (t > bt) { bt = t; bop = op; } }
    return { bottleneckOp: bop, bottleneckTime: bt, output: Math.floor(1200 / bt), route: r.len };
  };

  /* ---------- Атлас текстур ---------- */
  const AT = 2048;
  const rect = (x, y, w, h) => [x / AT, y / AT, (x + w) / AT, (y + h) / AT];
  const R_PLATE = (i) => rect((i % 8) * 256, Math.floor(i / 8) * 128, 256, 128);
  const R_SCREEN = (i) => rect((i % 8) * 256, 768 + Math.floor(i / 8) * 128, 256, 128);
  const R_BOARD = rect(0, 256, 1024, 512), R_BANNER = rect(1024, 256, 1024, 256);
  const R_FLOOR = (i) => rect(1024 + (i % 2) * 512, 512 + Math.floor(i / 2) * 128, 512, 128);
  const R_SIGN = (i) => rect(i * 256, 1024, 256, 256);
  function wrap(ctx, text, x, y, w, lh) {
    const words = text.split(' '); let line = '';
    for (const wd of words) { const t = line + wd + ' '; if (ctx.measureText(t).width > w && line) { ctx.fillText(line, x, y); line = wd + ' '; y += lh; } else line = t; }
    ctx.fillText(line, x, y); return y;
  }
  F.drawAtlas = function (cv, extra) {
    cv.width = AT; cv.height = AT; const g = cv.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, AT, AT);
    const FONT = 'Segoe UI, Arial, sans-serif';
    for (let i = 0; i < 11; i++) {
      const op = i < 10 ? i + 1 : 8, b = i === 10, x = (i % 8) * 256, y = Math.floor(i / 8) * 128;
      if (b && !extra) { g.fillStyle = '#334'; g.fillRect(x, y, 256, 128); continue; }
      const t = F.opTime(op, extra), st = F.status(op, extra);
      g.fillStyle = '#0f2a43'; g.fillRect(x, y, 256, 128);
      g.fillStyle = STATUS_COL[st]; g.fillRect(x, y, 14, 128);
      g.fillStyle = '#fff'; g.font = `800 50px ${FONT}`; g.textBaseline = 'alphabetic';
      g.fillText('РМ ' + String(op).padStart(2, '0') + (b ? 'Б' : ''), x + 30, y + 58);
      g.font = `600 17px ${FONT}`; g.fillStyle = '#9fc4e0';
      g.fillText(b ? 'Параллельный пост' : names[op], x + 30, y + 84);
      g.fillStyle = STATUS_COL[st]; g.font = `800 26px ${FONT}`; g.fillText(Math.round(t) + ' с', x + 30, y + 114);
      g.fillStyle = '#e8f1f8'; g.font = `600 15px ${FONT}`; g.fillText('такт ' + TAKT() + ' с', x + 120, y + 112);
      // экраны инструкций
      const sx = (i % 8) * 256, sy = 768 + Math.floor(i / 8) * 128;
      g.fillStyle = '#0b1622'; g.fillRect(sx, sy, 256, 128);
      g.fillStyle = '#1479bd'; g.fillRect(sx, sy, 256, 24);
      g.fillStyle = '#fff'; g.font = `700 15px ${FONT}`; g.fillText('РАБОЧИЙ СТАНДАРТ · ОП. ' + op, sx + 8, sy + 17);
      g.fillStyle = '#cfe3f3'; g.font = `600 13px ${FONT}`; wrap(g, ops[op - 1][1], sx + 8, sy + 44, 240, 15);
      g.fillStyle = '#26384c'; g.fillRect(sx + 8, sy + 92, 240, 10);
      g.fillStyle = STATUS_COL[st]; g.fillRect(sx + 8, sy + 92, Math.min(240, 240 * t / 170), 10);
      g.fillStyle = '#fff'; g.font = `700 14px ${FONT}`; g.fillText(Math.round(t) + ' / ' + TAKT() + ' с', sx + 8, sy + 120);
    }
    // инфоцентр
    const bx = 0, by = 256; g.fillStyle = '#0c1a2a'; g.fillRect(bx, by, 1024, 512);
    g.fillStyle = '#1479bd'; g.fillRect(bx, by, 1024, 64);
    g.fillStyle = '#fff'; g.font = `800 34px ${FONT}`; g.fillText('ИНФОЦЕНТР · УЧАСТОК СБОРКИ VENTO-C · СМЕНА 1', bx + 28, by + 43);
    const k = F.kpis(window.F3D_STATE ? window.F3D_STATE.layout : 'current', extra);
    const tiles = [['БЕЗОПАСНОСТЬ', '0', 'несчастных случаев', '#20a477'], ['КАЧЕСТВО', '98%', 'годных изделий', '#2d91c6'],
      ['ИСПОЛНЕНИЕ ЗАКАЗА', k.output + ' / 10', 'расчётный выпуск за 20 мин', k.output >= 10 ? '#20a477' : '#e6a23c'],
      ['ЗАТРАТЫ · НЗП', extra ? '4' : '6', 'единиц в потоке', '#e6a23c'], ['КУЛЬТУРА', '4', 'предложения улучшений', '#48a8d4']];
    tiles.forEach((t, i) => {
      const x = bx + 24 + i * 198, y = by + 92;
      g.fillStyle = '#13283d'; g.fillRect(x, y, 186, 190); g.fillStyle = t[3]; g.fillRect(x, y, 186, 8);
      g.fillStyle = '#9fb8cc'; g.font = `700 17px ${FONT}`; g.fillText(t[0], x + 14, y + 42);
      g.fillStyle = '#fff'; g.font = `800 52px ${FONT}`; g.fillText(t[1], x + 14, y + 112);
      g.fillStyle = '#9fb8cc'; g.font = `600 15px ${FONT}`; wrap(g, t[2], x + 14, y + 150, 160, 18);
    });
    g.fillStyle = '#13283d'; g.fillRect(bx + 24, by + 304, 976, 180);
    g.fillStyle = '#9fb8cc'; g.font = `700 17px ${FONT}`; g.fillText('ЗАГРУЗКА ОПЕРАЦИЙ, с (целевой такт ' + TAKT() + ' с)', bx + 40, by + 334);
    for (let op = 1; op <= 10; op++) {
      const t = F.opTime(op, extra), x = bx + 44 + (op - 1) * 94, h = t / 170 * 110;
      g.fillStyle = t > TAKT() ? '#e45468' : t > TAKT() * 0.8 ? '#e6a23c' : '#2d91c6'; g.fillRect(x, by + 472 - h, 60, h);
      g.fillStyle = '#fff'; g.font = `700 15px ${FONT}`; g.fillText(String(op), x + 24, by + 476 - 0 + 0);
    }
    g.strokeStyle = '#e6edf3'; g.setLineDash([8, 6]); g.lineWidth = 2; const ty = by + 472 - TAKT() / 170 * 110;
    g.beginPath(); g.moveTo(bx + 36, ty); g.lineTo(bx + 990, ty); g.stroke(); g.setLineDash([]);
    // баннер
    g.fillStyle = '#0f2a43'; g.fillRect(1024, 256, 1024, 256);
    const gr = g.createLinearGradient(1024, 256, 2048, 512); gr.addColorStop(0, '#0f3a5f'); gr.addColorStop(1, '#0b2236'); g.fillStyle = gr; g.fillRect(1024, 256, 1024, 256);
    g.fillStyle = '#2995d1'; g.fillRect(1064, 306, 110, 110);
    g.fillStyle = '#fff'; g.font = `900 64px ${FONT}`; g.fillText('SF', 1086, 380);
    g.font = `800 78px ${FONT}`; g.fillText('SMARTFACTORY 3D', 1210, 360);
    g.fillStyle = '#9fc4e0'; g.font = `600 34px ${FONT}`; g.fillText('Участок сборки регулятора давления газа VENTO-C', 1214, 418);
    g.fillStyle = '#e6a23c'; g.fillRect(1064, 456, 884, 6);
    // надписи на полу
    const floorTxt = ['ПРИЁМКА МАТЕРИАЛОВ', 'КОМПЛЕКТОВАНИЕ', 'ГОТОВАЯ ПРОДУКЦИЯ', 'УЧАСТОК СБОРКИ VENTO-C'];
    floorTxt.forEach((t, i) => {
      const x = 1024 + (i % 2) * 512, y = 512 + Math.floor(i / 2) * 128;
      g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(x, y, 512, 128);
      g.fillStyle = '#f2c230'; g.fillRect(x, y, 512, 128);
      g.fillStyle = '#1b1b1b'; g.fillRect(x + 6, y + 6, 500, 116);
      g.fillStyle = '#f2c230'; let fs = 46; g.font = `800 ${fs}px ${FONT}`; while (g.measureText(t).width > 470 && fs > 20) { fs -= 2; g.font = `800 ${fs}px ${FONT}`; } g.textAlign = 'center'; g.fillText(t, x + 256, y + 64 + fs * 0.35); g.textAlign = 'left';
    });
    // знаки безопасности
    const signs = [['#1e9e5a', '→', 'ВЫХОД'], ['#c4412e', '🧯', ''], ['#2d6db5', '+', 'АПТЕЧКА'], ['#e6b800', '⚠', '']];
    signs.forEach((s, i) => {
      g.fillStyle = s[0]; g.fillRect(i * 256, 1024, 256, 256);
      g.fillStyle = '#fff'; g.font = `800 120px ${FONT}`; g.textAlign = 'center'; g.fillText(s[1] === '🧯' ? 'F' : s[1], i * 256 + 128, 1024 + 150);
      g.font = `700 36px ${FONT}`; g.fillText(s[2], i * 256 + 128, 1024 + 225); g.textAlign = 'left';
    });
  };

  /* ---------- псевдослучайные числа ---------- */
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  /* ---------- Рабочий стол ---------- */
  const FRAME = '#5f6b77', TOP = '#cba776', EDGE = '#20272e';
  function housing(m, x, y, z, s) {
    s = s || 1;
    m.cyl(x, y, z, 0.075 * s, 0.05 * s, '#a9b2bb', MAT.METAL, 16);
    m.cyl(x, y + 0.05 * s, z, 0.07 * s, 0.025 * s, '#8892a0', MAT.METAL, 16, 0.045 * s);
    m.cyl(x + 0.05 * s, y + 0.02 * s, z, 0.012 * s, 0.07 * s, '#c8a64b', MAT.METAL, 8);
  }
  function bolts(m, x, y, z, n, col) { for (let i = 0; i < n; i++) m.cyl(x + (i % 3) * 0.03, y, z + Math.floor(i / 3) * 0.03, 0.009, 0.03, col || '#c3cad1', MAT.METAL, 6); }
  function bench(m, st, extra) {
    const op = st.op, id = st.id;
    const cell = id === 'op8b' ? 10 : op - 1;
    m.push(st.x, st.z, st.a);
    // столешница: бук с чёрной окантовкой
    m.box(0, 0.90, 0, 1.6, 0.04, 0.8, EDGE, MAT.PAINT, { top: TOP, mt: MAT.WOOD });
    // рама
    [[-0.74, -0.34], [0.74, -0.34], [-0.74, 0.34], [0.74, 0.34]].forEach(([x, z]) => {
      m.box(x, 0.03, z, 0.05, 0.87, 0.05, FRAME, MAT.PAINT);
      m.cyl(x, 0, z, 0.035, 0.03, '#15191d', MAT.PLASTIC, 8);
    });
    m.box(0, 0.80, -0.34, 1.5, 0.05, 0.03, FRAME, MAT.PAINT); m.box(0, 0.80, 0.34, 1.5, 0.05, 0.03, FRAME, MAT.PAINT);
    m.box(-0.74, 0.80, 0, 0.03, 0.05, 0.7, FRAME, MAT.PAINT); m.box(0.74, 0.80, 0, 0.03, 0.05, 0.7, FRAME, MAT.PAINT);
    m.box(0, 0.22, 0, 1.46, 0.025, 0.7, '#8a949e', MAT.PAINT, { top: '#b4bcc3' });
    // тумба с ящиками
    m.box(0.50, 0.30, 0, 0.44, 0.50, 0.68, '#c3cbd3', MAT.PAINT);
    for (let i = 0; i < 3; i++) {
      m.box(0.50, 0.33 + i * 0.16, 0.341, 0.40, 0.003, 0.002, '#20272e', 0, { noBack: true });
      m.box(0.50, 0.40 + i * 0.16, 0.346, 0.14, 0.014, 0.012, '#4a5560', MAT.METAL);
    }
    // ESD-коврик
    m.box(-0.2, 0.94, 0.05, 1.0, 0.004, 0.56, '#2f7a5a', MAT.ESD);
    // задняя рама, перфорированная панель
    [-0.78, 0.78].forEach(x => m.box(x, 0.94, -0.36, 0.045, 1.62, 0.045, FRAME, MAT.PAINT));
    m.box(0, 1.66, -0.36, 1.6, 0.05, 0.05, FRAME, MAT.PAINT);
    m.box(0, 1.08, -0.385, 1.52, 0.58, 0.012, '#9aa5b0', MAT.PAINT, { front: '#a8b2bc', mf: MAT.PEG });
    // инструмент на панели
    const cols = ['#d6402b', '#e6a23c', '#2d91c6', '#20a477', '#d6402b', '#2d91c6'];
    for (let i = 0; i < 6; i++) {
      const x = -0.62 + i * 0.1;
      m.cylAB(x, 1.5, -0.37, x, 1.4, -0.37 + 0.005, 0.012, cols[i], MAT.PLASTIC, 6);
      m.cylAB(x, 1.4, -0.365, x, 1.29, -0.365, 0.004, '#c3cad1', MAT.METAL, 5);
    }
    m.box(0.12, 1.30, -0.365, 0.05, 0.16, 0.012, '#3d4650', MAT.METAL);
    m.box(0.30, 1.28, -0.365, 0.04, 0.18, 0.012, '#d6402b', MAT.PLASTIC);
    // полка с контейнерами (KLT)
    m.box(0, 1.00, -0.31, 1.52, 0.02, 0.15, FRAME, MAT.PAINT);
    const binC = ['#1f6fb5', '#8d99a6', '#e2b01e', '#1f6fb5', '#8d99a6'], R = rng(op * 7 + (id === 'op8b' ? 3 : 0));
    for (let i = 0; i < 5; i++) {
      const x = -0.6 + i * 0.3;
      m.box(x, 1.02, -0.30, 0.27, 0.13, 0.17, binC[i], MAT.PLASTIC, { noTop: false });
      m.box(x, 1.147, -0.30, 0.24, 0.002, 0.14, '#1a2027', 0);
      for (let k = 0; k < 7; k++) m.cyl(x - 0.08 + R() * 0.16, 1.148, -0.30 - 0.04 + R() * 0.08, 0.011, 0.014 + R() * 0.012, k % 3 ? '#c3cad1' : '#c8a64b', MAT.METAL, 6);
    }
    // LED-светильник
    m.box(0, 1.74, -0.24, 1.36, 0.03, 0.16, '#c7d0d8', MAT.PAINT);
    m.box(0, 1.735, -0.24, 1.28, 0.006, 0.11, '#ffffff', MAT.EMIT);
    // монитор на кронштейне
    m.cylAB(0.72, 0.95, -0.34, 0.72, 1.46, -0.34, 0.016, '#59636e', MAT.METAL, 8);
    m.cylAB(0.72, 1.46, -0.34, 0.55, 1.46, -0.14, 0.014, '#59636e', MAT.METAL, 8);
    m.box(0.55, 1.28, -0.13, 0.52, 0.32, 0.03, '#12171c', MAT.PLASTIC);
    m.tex([0.30, 1.295, -0.1145], [0.80, 1.295, -0.1145], [0.80, 1.585, -0.1145], [0.30, 1.585, -0.1145], F.R_SCREEN(cell), MAT.SCREEN);
    // табличка поста (двусторонняя)
    [-0.78, 0.78].forEach(x => m.box(x, 1.66, -0.36, 0.04, 0.9, 0.04, FRAME, MAT.PAINT));
    m.tex([-0.6, 1.92, -0.335], [0.6, 1.92, -0.335], [0.6, 2.52, -0.335], [-0.6, 2.52, -0.335], F.R_PLATE(cell), MAT.SIGN);
    m.tex([0.6, 1.92, -0.395], [-0.6, 1.92, -0.395], [-0.6, 2.52, -0.395], [0.6, 2.52, -0.395], F.R_PLATE(cell), MAT.SIGN);
    m.box(0, 1.915, -0.365, 1.2, 0.01, 0.06, FRAME, MAT.PAINT);
    m.box(0, 2.52, -0.365, 1.2, 0.01, 0.06, FRAME, MAT.PAINT);
    // изделия и оснастка на столе
    const y = 0.944;
    if (op === 1) { housing(m, -0.1, y, 0.0); housing(m, 0.12, y, 0.1, 0.9); m.cyl(0.3, y, 0.05, 0.06, 0.02, '#8892a0', MAT.METAL, 14); }
    else if (op === 2) { for (let i = 0; i < 4; i++) m.cyl(-0.1, y + i * 0.012, 0, 0.07, 0.01, i % 2 ? '#222' : '#b4bcc3', i % 2 ? MAT.PLASTIC : MAT.METAL, 16); housing(m, 0.18, y, 0.1); }
    else if (op === 3) { for (let i = 0; i < 3; i++) m.cylAB(-0.2 + i * 0.12, y + 0.012, 0.0, -0.2 + i * 0.12, y + 0.07, 0.0, 0.016, '#d0d6dc', MAT.METAL, 8); m.cyl(0.2, y, 0.05, 0.04, 0.03, '#c8a64b', MAT.METAL, 12); }
    else if (op === 4) { housing(m, -0.05, y, 0.05); m.cyl(0.2, y, 0.0, 0.05, 0.02, '#c8a64b', MAT.METAL, 14); m.cyl(0.3, y, 0.1, 0.035, 0.03, '#c8a64b', MAT.METAL, 14); }
    else if (op === 5) { for (let i = 0; i < 3; i++) m.cyl(-0.12, y + i * 0.006, 0.02, 0.08, 0.005, '#ecebe6', MAT.PLASTIC, 18); m.cyl(0.18, y, 0.08, 0.06, 0.02, '#8892a0', MAT.METAL, 14); }
    else if (op === 6) { m.cyl(-0.1, y, 0.0, 0.06, 0.05, '#c3cad1', MAT.METAL, 8); bolts(m, 0.12, y, 0.0, 5, '#9aa3ab'); }
    else if (op === 7) { housing(m, -0.05, y, 0.03, 1.15); m.cylAB(0.25, y + 0.012, 0.05, 0.25, y + 0.1, 0.05, 0.025, '#d0d6dc', MAT.METAL, 8); }
    else if (op === 8) {
      m.box(-0.05, y, 0.03, 0.34, 0.035, 0.28, '#2b343d', MAT.PAINT); housing(m, -0.05, y + 0.035, 0.03);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; m.cyl(-0.05 + Math.cos(a) * 0.055, y + 0.085, 0.03 + Math.sin(a) * 0.055, 0.007, 0.012, '#c3cad1', MAT.METAL, 6); }
      m.box(0.32, y, 0.1, 0.2, 0.03, 0.16, '#d6402b', MAT.PLASTIC); bolts(m, 0.27, y + 0.03, 0.08, 6);
      m.cylAB(0.2, 1.64, -0.36, 0.1, 1.2, 0.1, 0.004, '#202020', MAT.METAL, 4); // балансир
      m.cylAB(0.1, 1.2, 0.1, 0.1, 1.04, 0.1, 0.022, '#e6a23c', MAT.PLASTIC, 10);
      m.cylAB(0.1, 1.04, 0.1, 0.08, 0.96, 0.1, 0.01, '#9aa3ab', MAT.METAL, 8);
    } else if (op === 9) { for (let i = 0; i < 3; i++) m.cyl(-0.2 + i * 0.1, y, 0.0, 0.017, 0.06, '#c8a64b', MAT.METAL, 8); m.cylAB(0.05, y + 0.02, 0.15, 0.3, y + 0.02, 0.15, 0.015, '#b57a38', MAT.METAL, 8); housing(m, 0.2, y, -0.05); }
    else if (op === 10) {
      housing(m, -0.2, y, 0.05); m.cyl(0.1, y, 0.05, 0.05, 0.03, '#2b343d', MAT.PLASTIC, 16);
      m.cyl(0.1, y + 0.03, 0.05, 0.042, 0.003, '#f2f2f2', MAT.PLASTIC, 16); m.cylAB(0.1, y + 0.034, 0.05, 0.12, y + 0.034, 0.02, 0.003, '#d6402b', 0, 4);
      m.box(0.32, y, 0.15, 0.14, 0.07, 0.11, '#20a477', MAT.PLASTIC); m.box(0.32, y, -0.02, 0.14, 0.07, 0.11, '#c4412e', MAT.PLASTIC);
    }
    // НЗП: стопка лотков слева
    const wip = op === 8 ? (extra ? 3 : 6) : op === 10 ? 1 : op === 7 ? 2 : 1;
    const wn = id === 'op8b' ? 2 : wip;
    for (let i = 0; i < wn; i++) {
      m.box(-0.58, 0.94 + i * 0.055, 0.1, 0.34, 0.05, 0.26, i % 2 ? '#1f6fb5' : '#8d99a6', MAT.PLASTIC, { r: (i % 3 - 1) * 0.04 });
      housing(m, -0.58, 0.994 + i * 0.055, 0.1, 0.7);
    }
    // антиусталостный коврик оператора
    m.box(0, 0.001, 0.80, 0.95, 0.022, 0.70, '#23282e', MAT.RUBBER);
    [[0, 0.46], [0, 1.14]].forEach(([x, z]) => m.box(x, 0.0225, z, 0.95, 0.002, 0.03, '#e6b800', 0));
    m.box(-0.46, 0.0225, 0.8, 0.03, 0.002, 0.7, '#e6b800', 0); m.box(0.46, 0.0225, 0.8, 0.03, 0.002, 0.7, '#e6b800', 0);
    m.pop();
  }

  /* ---------- Окружение ---------- */
  function pallet(m, x, z, a, load, R, h) {
    m.push(x, z, a);
    m.box(0, 0, 0, 1.2, 0.14, 0.8, '#b88b55', MAT.PALLET);
    m.box(0, 0.14, 0, 1.2, 0.02, 0.8, '#a67c49', MAT.PALLET);
    if (load === 'cartons') {
      const rows = 2 + Math.floor(R() * 3);
      for (let r = 0; r < rows; r++) for (let k = 0; k < 2; k++) m.box(-0.3 + k * 0.6, 0.16 + r * 0.26, 0, 0.58, 0.25, 0.76, k ? '#c19a6b' : '#b88f5d', MAT.CARD, { r: (R() - .5) * 0.03 });
      m.box(0, 0.16, 0.381, 1.2, 0.022, 0.006, '#f1ede2', MAT.PLASTIC);
    } else if (load === 'wrapped') {
      m.box(0, 0.16, 0, 1.16, h || 1.1, 0.76, '#c19a6b', MAT.CARD);
      m.box(0, 0.16, 0, 1.19, h || 1.1, 0.79, '#e9f1f7', MAT.PLASTIC, { noTop: true });
      m.box(0, 0.16 + (h || 1.1) * 0.55, 0.396, 0.34, 0.2, 0.003, '#ffffff', MAT.PLASTIC);
    } else if (load === 'crates') {
      for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) m.box(-0.3 + k * 0.6, 0.16 + r * 0.22, 0, 0.56, 0.21, 0.4, k ? '#1f6fb5' : '#8d99a6', MAT.PLASTIC);
    }
    m.pop();
  }
  function racks(m, x0, z, R) {
    const bays = 3, bw = 2.7, ups = [];
    for (let k = 0; k <= bays; k++) ups.push(x0 + k * bw);
    ups.forEach(x => [-0.45, 0.45].forEach(dz => { m.box(x, 0, z + dz, 0.08, 4.7, 0.07, '#1b5fa8', MAT.PAINT); m.box(x, 0, z + dz, 0.18, 0.04, 0.16, '#15477c', MAT.PAINT); }));
    [0.2, 1.75, 3.3].forEach((y, lv) => {
      for (let k = 0; k < bays; k++) {
        [-0.45, 0.45].forEach(dz => m.box(x0 + k * bw + bw / 2, y, z + dz, bw - 0.08, 0.12, 0.06, '#e5671c', MAT.PAINT));
      }
    });
  }
  function racksLoaded(m, x0, z, R) {
    const bays = 3, bw = 2.7;
    [0.32, 1.87, 3.42].forEach((y) => {
      for (let k = 0; k < bays; k++) for (let p = 0; p < 2; p++) if (R() > 0.12) {
        m.push(0, 0, 0, y);
        const lt = ['cartons', 'wrapped', 'crates'][Math.floor(R() * 3)];
        pallet(m, x0 + k * bw + 0.7 + p * 1.3, z, 0, lt, R, 0.95);
        m.pop();
      }
    });
  }
  function column(m, x, z, withExt) {
    m.box(x, 0, z, 0.36, 8, 0.36, '#3b556d', MAT.PAINT); m.box(x, 0, z, 0.55, 0.03, 0.55, '#2a3b4b', MAT.PAINT);
    m.box(x, 0.03, z, 0.46, 0.95, 0.46, '#e0b020', MAT.PAINT);
    [0.25, 0.55, 0.85].forEach(h => m.box(x, h, z, 0.47, 0.1, 0.47, '#1b1b1b', MAT.PAINT, { noTop: true, noBot: true }));
    if (withExt) { m.cyl(x + 0.0, 1.3, z + 0.22, 0.06, 0.34, '#c4412e', MAT.PAINT, 12); m.box(x, 1.3, z + 0.205, 0.14, 0.4, 0.01, '#f2f2f2', MAT.PLASTIC); m.cyl(x, 1.64, z + 0.22, 0.02, 0.05, '#222', MAT.METAL, 8); }
  }
  function forkliftBuild(m) { // смотрит в -z; вилы впереди
    m.box(0, 0.28, 0.25, 1.0, 0.6, 1.25, '#f2b705', MAT.PAINT);
    m.box(0, 0.18, 0.95, 0.96, 0.52, 0.5, '#2b2f33', MAT.PAINT); // противовес
    m.box(0, 0.88, 0.35, 0.9, 0.06, 0.9, '#f2b705', MAT.PAINT);
    [[-0.42, -0.1], [0.42, -0.1], [-0.42, 0.78], [0.42, 0.78]].forEach(([x, z]) => m.box(x, 0.9, z, 0.05, 1.05, 0.05, '#2b2f33', MAT.PAINT));
    m.box(0, 1.93, 0.34, 0.95, 0.05, 0.95, '#2b2f33', MAT.PAINT);
    m.box(0, 0.62, 0.45, 0.5, 0.1, 0.42, '#16191c', MAT.FABRIC); m.box(0, 0.7, 0.62, 0.5, 0.52, 0.1, '#16191c', MAT.FABRIC);
    m.box(0, 0.78, -0.15, 0.4, 0.34, 0.04, '#16191c', MAT.PLASTIC); // руль
    [-0.3, 0.3].forEach(x => { m.box(x, 0.1, -0.62, 0.07, 2.0, 0.07, '#1d2227', MAT.PAINT); m.box(x, 0.12, -0.62, 0.14, 0.04, 0.2, '#1d2227', MAT.PAINT); });
    m.box(0, 0.5, -0.66, 0.9, 0.05, 0.04, '#1d2227', MAT.PAINT);
    [-0.3, 0.3].forEach(x => m.box(x, 0.06, -1.4, 0.1, 0.05, 1.2, '#2a2f34', MAT.METAL));
    [[-0.52, -0.1], [0.52, -0.1], [-0.52, 0.85], [0.52, 0.85]].forEach(([x, z]) => { m.cylAB(x - 0.08, 0.2, z, x + 0.08, 0.2, z, 0.2, '#111', MAT.RUBBER, 14); m.cylAB(x - 0.085, 0.2, z, x + 0.085, 0.2, z, 0.1, '#9aa3ab', MAT.METAL, 10); });
    m.box(0, 2.0, 0.34, 0.2, 0.08, 0.1, '#ff8a00', MAT.EMIT);
  }
  F.forkliftBuild = forkliftBuild;

  F.buildStatic = function (layout, extra) {
    const m = new Mesh(80000), over = new Mesh(8000), R = rng(42);
    const H = HALL;
    // грунт и пол
    m.flat(0, 0, 400, 400, -0.04, '#0d1722', MAT.PAINT);
    m.flat(0, 0, H.x * 2, H.z * 2, 0, '#767f87', MAT.FLOOR);
    // стены (только внутренние грани)
    const wallC = '#dfe5ea', dark = '#34495e';
    const W = (p0, p1, p2, p3, c, mt) => m.quad(p0, p1, p2, p3, F.C(c), mt, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    W([-H.x, 0, -H.z], [H.x, 0, -H.z], [H.x, 1.5, -H.z], [-H.x, 1.5, -H.z], dark, MAT.PAINT);
    W([-H.x, 1.5, -H.z], [H.x, 1.5, -H.z], [H.x, H.h, -H.z], [-H.x, H.h, -H.z], wallC, MAT.WALL);
    W([H.x, 0, H.z], [-H.x, 0, H.z], [-H.x, 1.5, H.z], [H.x, 1.5, H.z], dark, MAT.PAINT);
    W([H.x, 1.5, H.z], [-H.x, 1.5, H.z], [-H.x, H.h, H.z], [H.x, H.h, H.z], wallC, MAT.WALL);
    W([-H.x, 0, H.z], [-H.x, 0, -H.z], [-H.x, 1.5, -H.z], [-H.x, 1.5, H.z], dark, MAT.PAINT);
    W([-H.x, 1.5, H.z], [-H.x, 1.5, -H.z], [-H.x, H.h, -H.z], [-H.x, H.h, H.z], wallC, MAT.WALL);
    W([H.x, 0, -H.z], [H.x, 0, H.z], [H.x, 1.5, H.z], [H.x, 1.5, -H.z], dark, MAT.PAINT);
    W([H.x, 1.5, -H.z], [H.x, 1.5, H.z], [H.x, H.h, H.z], [H.x, H.h, -H.z], wallC, MAT.WALL);
    // жёлтая полоса по низу стен
    m.quad([-H.x, 0.0, -H.z + 0.01], [H.x, 0.0, -H.z + 0.01], [H.x, 0.12, -H.z + 0.01], [-H.x, 0.12, -H.z + 0.01], F.C('#e0b020'), MAT.PAINT);
    // окна (светопрозрачные ленты)
    for (let i = 0; i < 12; i++) {
      const x = -19 + i * 3.3;
      m.quad([x, 5.8, -H.z + 0.03], [x + 3.0, 5.8, -H.z + 0.03], [x + 3.0, 7.4, -H.z + 0.03], [x, 7.4, -H.z + 0.03], F.C('#fff'), MAT.GLASS, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
    for (let i = 0; i < 6; i++) {
      const z = -9 + i * 3.3;
      m.quad([-H.x + 0.03, 5.8, z + 3.0], [-H.x + 0.03, 5.8, z], [-H.x + 0.03, 7.4, z], [-H.x + 0.03, 7.4, z + 3.0], F.C('#fff'), MAT.GLASS, [[0, 0], [1, 0], [1, 1], [0, 1]]);
      m.quad([H.x - 0.03, 5.8, z], [H.x - 0.03, 5.8, z + 3.0], [H.x - 0.03, 7.4, z + 3.0], [H.x - 0.03, 7.4, z], F.C('#fff'), MAT.GLASS, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
    // ворота на правой стене
    const gz = 6.0;
    m.quad([H.x - 0.03, 0, gz - 2.2], [H.x - 0.03, 0, gz + 2.2], [H.x - 0.03, 4.4, gz + 2.2], [H.x - 0.03, 4.4, gz - 2.2], F.C('#7f8c99'), MAT.PAINT);
    for (let i = 1; i < 14; i++) m.quad([H.x - 0.04, i * 0.31, gz - 2.2], [H.x - 0.04, i * 0.31, gz + 2.2], [H.x - 0.04, i * 0.31 + 0.02, gz + 2.2], [H.x - 0.04, i * 0.31 + 0.02, gz - 2.2], F.C('#5f6c78'), MAT.PAINT);
    // баннер и инфоцентр на задней стене
    m.tex([-7, 3.6, -H.z + 0.04], [1, 3.6, -H.z + 0.04], [1, 5.6, -H.z + 0.04], [-7, 5.6, -H.z + 0.04], R_BANNER_, MAT.SIGN);
    m.box(8.0, 1.95, -H.z + 0.08, 5.3, 2.7, 0.1, '#10151a', MAT.PLASTIC);
    m.tex([5.5, 2.15, -H.z + 0.135], [10.5, 2.15, -H.z + 0.135], [10.5, 4.55, -H.z + 0.135], [5.5, 4.55, -H.z + 0.135], F.R_BOARD, MAT.SCREEN);
    // знаки безопасности
    m.tex([-0.9, 2.2, -H.z + 0.04], [-0.2, 2.2, -H.z + 0.04], [-0.2, 2.9, -H.z + 0.04], [-0.9, 2.9, -H.z + 0.04], F.R_SIGN(0), MAT.SIGN);
    m.tex([13.2, 2.0, -H.z + 0.04], [13.9, 2.0, -H.z + 0.04], [13.9, 2.7, -H.z + 0.04], [13.2, 2.7, -H.z + 0.04], F.R_SIGN(2), MAT.SIGN);
    m.tex([H.x - 0.04, 2.0, -3.7], [H.x - 0.04, 2.0, -3.0], [H.x - 0.04, 2.7, -3.0], [H.x - 0.04, 2.7, -3.7], F.R_SIGN(3), MAT.SIGN);
    // колонны
    [-15, -5, 5, 15].forEach((x, i) => { column(m, x, -8.2, i % 2 === 0); });
    // стеллажи, приёмка, комплектация, готовая продукция
    racks(m, -19.4, -10.2, rng(1)); // каркас
    racksLoaded(m, -19.4, -10.2, rng(5));
    [[-17.2, 3.2, 0.1, 'cartons'], [-15.8, 3.3, -0.05, 'wrapped'], [-17.3, 5.2, 0, 'crates'], [-15.7, 5.4, 0.1, 'cartons'], [-17.0, 7.1, 0, 'wrapped']].forEach(p => pallet(m, p[0], p[1], p[2], p[3], R, 1.1));
    // ручная гидравлическая тележка
    m.push(-14.2, 6.0, 0.6); m.box(0, 0.05, 0, 0.55, 0.1, 1.5, '#c0392b', MAT.PAINT); m.cylAB(0, 0.1, 0.75, 0, 1.1, 0.95, 0.018, '#2b2f33', MAT.METAL, 8); m.cylAB(-0.1, 1.1, 0.95, 0.1, 1.1, 0.95, 0.02, '#2b2f33', MAT.PLASTIC, 8); m.pop();
    // супермаркет комплектующих
    for (let lv = 0; lv < 3; lv++) {
      m.box(-10.2, 0.5 + lv * 0.62, -7.6, 3.2, 0.04, 0.7, '#8a949e', MAT.PAINT);
      for (let k = 0; k < 8; k++) m.box(-11.5 + k * 0.38, 0.54 + lv * 0.62, -7.6, 0.34, 0.2, 0.5, ['#1f6fb5', '#8d99a6', '#e2b01e', '#1f6fb5'][k % 4], MAT.PLASTIC);
    }
    [-11.85, -8.55].forEach(x => [-7.95, -7.25].forEach(z => m.box(x, 0, z, 0.05, 2.1, 0.05, '#1b5fa8', MAT.PAINT)));
    m.box(-10.2, 2.1, -7.6, 3.4, 0.04, 0.8, '#1b5fa8', MAT.PAINT);
    // готовая продукция
    [[14.5, 3.6], [16.0, 3.6], [14.5, 5.2], [16.0, 5.2], [17.5, 3.6]].forEach((p, i) => pallet(m, p[0], p[1], 0, 'wrapped', R, 0.7 + (i % 2) * 0.35));
    // надписи и разметка на полу
    const FT = (cx, cz, w, d, i) => m.tex([cx - w / 2, 0.006, cz + d / 2], [cx + w / 2, 0.006, cz + d / 2], [cx + w / 2, 0.006, cz - d / 2], [cx - w / 2, 0.006, cz - d / 2], F.R_FLOOR(i), MAT.SIGN);
    FT(-16.3, 9.2, 4.0, 1.0, 0); FT(-10.2, -5.5, 4.0, 1.0, 1); FT(15.5, 8.6, 4.0, 1.0, 2);
    // участок сборки: эпоксидная зона и разметка
    const st = F.layoutStations(layout, extra);
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    st.forEach(s => { x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); z0 = Math.min(z0, s.z); z1 = Math.max(z1, s.z); });
    x0 -= 2.4; x1 += 2.4; z0 -= 2.0; z1 += 2.0;
    if (layout === 'line') { z0 = -3.4; z1 = (extra ? 5.2 : 2.4); }
    m.flat((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, 0.003, '#4b7ea3', MAT.FLOOR);
    const ln = (ax, az, bx, bz, c) => m.strip([[ax, az], [bx, bz]], 0.1, 0.007, c || '#e6b800', MAT.PAINT);
    ln(x0, z0, x1, z0); ln(x0, z1, x1, z1); ln(x0, z0, x0, z1); ln(x1, z0, x1, z1);
    FT((x0 + x1) / 2, z1 + 0.65, 5.0, 1.25, 3);
    // проезд погрузчика
    m.strip([[-19.5, 8.75], [19.5, 8.75]], 0.1, 0.006, '#ffffff', MAT.PAINT); m.strip([[-19.5, 10.45], [19.5, 10.45]], 0.1, 0.006, '#ffffff', MAT.PAINT);
    for (let x = -19; x < 19; x += 2.0) m.strip([[x, 9.6], [x + 0.9, 9.6]], 0.08, 0.006, '#e6b800', MAT.PAINT);
    // столы
    st.forEach(s => bench(m, s, extra));
    // маршрут изделия на полу
    const rt = F.buildRoute(st);
    m.strip(rt.pts, 0.55, 0.012, '#26b6ff', MAT.ROUTE);
    if (rt.branch) m.strip(rt.branch, 0.3, 0.012, '#7fe0a0', MAT.ROUTE);
    // ---- верхний слой (виден при низких ракурсах) ----
    [-15, -5, 5, 15].forEach(x => over.box(x, 7.55, 0, 0.2, 0.3, 22, '#31475b', MAT.PAINT));
    [-8.2, 8.2].forEach(z => over.box(0, 7.55, z, 40, 0.4, 0.3, '#31475b', MAT.PAINT));
    for (let x = -18; x <= 18; x += 6) for (let z = -6; z <= 6; z += 6) {
      over.cylAB(x - 0.5, 7.55, z, x - 0.5, 6.1, z, 0.008, '#222', MAT.METAL, 4); over.cylAB(x + 0.5, 7.55, z, x + 0.5, 6.1, z, 0.008, '#222', MAT.METAL, 4);
      over.box(x, 5.95, z, 1.5, 0.12, 0.36, '#c7d0d8', MAT.PAINT);
      over.box(x, 5.945, z, 1.4, 0.006, 0.28, '#ffffff', MAT.EMIT);
    }
    over.cylAB(-20, 6.9, -10.2, 20, 6.9, -10.2, 0.1, '#c4412e', MAT.PAINT, 12);
    over.cylAB(-20, 6.9, 10.2, 20, 6.9, 10.2, 0.08, '#2d6db5', MAT.PAINT, 12);
    over.box(0, 6.3, -9.3, 38, 0.6, 0.8, '#aeb7bf', MAT.METAL);
    return { mesh: m, over, stations: st, route: rt };
  };
  const R_BANNER_ = rect(1024, 256, 1024, 256);
  F.R_SCREEN = R_SCREEN; F.R_PLATE = R_PLATE; F.R_BOARD = R_BOARD; F.R_FLOOR = R_FLOOR; F.R_SIGN = R_SIGN;

  /* ---------- Динамика: операторы, андон, тележка, погрузчик ---------- */
  const SKIN = ['#e0b394', '#c98f6b', '#f0c8a8', '#a8704c'], HAIR = ['#2b1d14', '#4b3320', '#1a1a1a', '#6b4a2b', '#8a8a8a'];
  function arm(m, sx, sy, sz, hx, hy, hz, side, coat, skin) {
    const L = 0.27; { let ddx = hx - sx, ddy = hy - sy, ddz = hz - sz; const dd = Math.hypot(ddx, ddy, ddz), mxr = 2 * L * 0.96; if (dd > mxr) { const f = mxr / dd; hx = sx + ddx * f; hy = sy + ddy * f; hz = sz + ddz * f; } }
    const mx = (sx + hx) / 2, my = (sy + hy) / 2, mz = (sz + hz) / 2;
    let dx = hx - sx, dy = hy - sy, dz = hz - sz; const d = Math.hypot(dx, dy, dz) || 1e-6; dx /= d; dy /= d; dz /= d;
    let bx = side * 0.7, by = -1, bz = 0.35; const dot = bx * dx + by * dy + bz * dz; bx -= dx * dot; by -= dy * dot; bz -= dz * dot;
    const bl = Math.hypot(bx, by, bz) || 1; bx /= bl; by /= bl; bz /= bl;
    const h = Math.sqrt(Math.max(0, L * L - d * d / 4));
    const ex = mx + bx * h, ey = my + by * h, ez = mz + bz * h;
    m.cylAB(sx, sy, sz, ex, ey, ez, 0.05, coat, MAT.FABRIC, 8, 0.043, false);
    m.cylAB(ex, ey, ez, hx, hy, hz, 0.043, coat, MAT.FABRIC, 8, 0.036, false);
    m.sph(ex, ey, ez, 0.045, coat, MAT.FABRIC, 6);
    m.sph(hx, hy, hz, 0.04, '#e9eef2', MAT.PLASTIC, 6);
  }
  F.drawOperator = function (m, st, t, extra) {
    const id = st.id, seed = st.op * 13 + (st.extra8b ? 5 : 0);
    const tm = F.opTime(st.op, extra), sp = 0.9 + tm / 170 * 1.6, stt = F.status(st.op, extra);
    const skin = SKIN[seed % 4], hair = HAIR[seed % 5], coat = stt === 'bad' ? '#cfd9e6' : '#d6dee8', pants = '#2a3441';
    const k = t * sp + seed;
    const sway = Math.sin(t * 0.7 + seed) * 0.01;
    m.push(st.x, st.z, st.a);
    const oz = 0.68 + sway; // положение оператора
    [-0.1, 0.1].forEach(x => { m.box(x, 0.022, oz - 0.04, 0.1, 0.07, 0.27, '#1a1d21', MAT.PLASTIC); m.cylAB(x, 0.09, oz, x * 1.05, 0.92, oz, 0.062, pants, MAT.FABRIC, 8, 0.075, false); });
    m.box(0, 0.88, oz, 0.38, 0.3, 0.22, pants, MAT.FABRIC);
    m.box(0, 1.1, oz, 0.38, 0.38, 0.22, coat, MAT.FABRIC);
    m.box(0, 1.4, oz, 0.44, 0.1, 0.22, coat, MAT.FABRIC);
    m.box(0, 1.3, oz - 0.112, 0.1, 0.04, 0.004, STATUS_COL[stt], MAT.PLASTIC);
    m.cylAB(0, 1.46, oz, 0, 1.55, oz - 0.02, 0.05, skin, MAT.PLASTIC, 8, 0.045, false);
    m.sph(0, 1.64, oz - 0.04, 0.105, skin, MAT.PLASTIC, 10, 1.1);
    m.sph(0, 1.665, oz - 0.02, 0.112, hair, MAT.FABRIC, 10, 1.0);
    m.box(0, 1.64, oz - 0.14, 0.17, 0.035, 0.012, '#9fd4f2', MAT.PLASTIC);
    // руки
    const reach = 0.5 + 0.5 * Math.sin(k * 0.25), a1 = Math.sin(k * 1.6), a2 = Math.cos(k * 1.3);
    const tgtL = [-0.28 + 0.10 * a1, 0.99 + 0.04 * Math.abs(a2), 0.22 + 0.08 * a2], binL = [-0.30, 1.12, -0.18];
    const tgtR = [0.22 + 0.10 * a2, 0.99 + 0.04 * Math.abs(a1), 0.24 + 0.08 * a1], binR = [0.2, 1.16, -0.2];
    const mix = (a, b, w) => a.map((v, i) => v + (b[i] - v) * w);
    const wL = Math.pow(Math.max(0, Math.sin(k * 0.25)), 6), wR = Math.pow(Math.max(0, Math.sin(k * 0.25 + 2.2)), 6);
    const hl = mix(tgtL, binL, wL), hr = mix(tgtR, binR, wR);
    arm(m, -0.23, 1.38, oz, hl[0], hl[1], hl[2], -1, coat, skin);
    arm(m, 0.23, 1.38, oz, hr[0], hr[1], hr[2], 1, coat, skin);
    m.pop();
  };
  F.drawAndon = function (m, st, t, extra) {
    const s = F.status(st.op, extra); m.push(st.x, st.z, st.a);
    const blink = s === 'bad' ? (Math.sin(t * 6) > 0 ? 1 : 0.15) : 1;
    m.cyl(-0.62, 0.94, -0.28, 0.012, 0.42, '#2b2f33', MAT.METAL, 6);
    const seg = [['#e45468', s === 'bad'], ['#e6a23c', s === 'warn'], ['#20a477', s === 'ok']];
    seg.forEach(([c, on], i) => {
      const col = on ? F.C(c).map(v => v * blink) : F.C(c).map(v => v * 0.22);
      m.cyl(-0.62, 1.36 + (2 - i) * 0.045, -0.28, 0.034, 0.045, col, on ? MAT.EMIT : MAT.PLASTIC, 10);
    });
    m.pop();
  };
  F.drawCart = function (m, route, t) {
    const pts = route.pts; let tot = route.len, v = 0.9, cyc = tot / v + 6, ph = (t % (2 * cyc)), fwd = ph < cyc, u = fwd ? ph : ph - cyc;
    let dist = Math.min(tot, Math.max(0, (u - 1.5) * v)); if (!fwd) dist = tot - dist;
    let acc = 0, x = pts[0][0], z = pts[0][1], ang = 0;
    for (let i = 1; i < pts.length; i++) {
      const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (dist <= acc + L || i === pts.length - 1) { const f = L ? Math.min(1, (dist - acc) / L) : 0; x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f; z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f; ang = Math.atan2(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); break; }
      acc += L;
    }
    m.push(x, z, ang);
    m.box(0, 0.12, 0, 0.55, 0.03, 0.9, '#2d6db5', MAT.PAINT);
    m.box(0, 0.6, 0, 0.55, 0.03, 0.9, '#8a949e', MAT.PAINT);
    [[-0.26, -0.43], [0.26, -0.43], [-0.26, 0.43], [0.26, 0.43]].forEach(([a, b]) => { m.box(a, 0.12, b, 0.03, 0.8, 0.03, '#59636e', MAT.METAL); m.cylAB(a - 0.02, 0.07, b, a + 0.02, 0.07, b, 0.07, '#111', MAT.RUBBER, 10); });
    m.cylAB(-0.26, 0.92, 0.43, 0.26, 0.92, 0.43, 0.014, '#59636e', MAT.METAL, 8);
    if (fwd) { housing(m, 0, 0.63, 0.1, 1.0); housing(m, 0, 0.15, -0.1, 1.0); m.box(0, 0.63, -0.18, 0.3, 0.06, 0.22, '#1f6fb5', MAT.PLASTIC); }
    m.pop();
  };
  F.drawForklift = function (m, t) {
    const per = 34 / 1.4, cyc = per * 2 + 8, ph = t % cyc; let x, ang, load;
    if (ph < per) { x = -17 + ph * 1.4; ang = -Math.PI / 2; load = true; }
    else if (ph < per + 4) { x = 17; ang = -Math.PI / 2; load = false; }
    else if (ph < 2 * per + 4) { x = 17 - (ph - per - 4) * 1.4; ang = Math.PI / 2; load = false; }
    else { x = -17; ang = Math.PI / 2; load = false; }
    m.push(x, 9.6, ang); F.forkliftBuild(m);
    if (load) { m.push(0, -1.45, 0); pallet(m, 0, 0, Math.PI / 2, 'cartons', rng(9), 1); m.pop(); }
    m.pop();
  };
  F.pallet = pallet; F.rng = rng;
})();
