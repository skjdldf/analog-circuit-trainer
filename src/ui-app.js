(function() {
'use strict';

const BD = window.BoardData;
const { AnalogBench, defaultState } = window.AnalogSolver;
const AL = window.AnalogLessons;

const $ = id => document.getElementById(id);
const all = q => Array.from(document.querySelectorAll(q));
const set = (id, t) => { const el = $(id); if (el) el.textContent = t; };
const on = (id, fn) => $(id)?.addEventListener('click', fn);
const ar = (id, v) => $(id)?.setAttribute('aria-pressed', String(!!v));
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const clone = x => JSON.parse(JSON.stringify(x));

// Crisp Feather-style inline SVG icons
const ICONS = {
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
  help: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm0-14a2 2 0 0 1 2 2c0 1.3-2 1.6-2 3m0 3h.01',
  save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8',
  power: 'M12 2v10M6.2 6.2a8 8 0 1 0 11.6 0',
  branch: 'M7 7v10m0-5c8 0 10-2 10-5M9.5 4.5a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0m10 0a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0m-10 15a2.5 2.5 0 1 0-5 0 2.5 2.5 0 1 0 5 0',
  undo: 'M9 4 3 10l6 6M3 10h11q7 0 7 7v2',
  redo: 'm15 4 6 6-6 6m6-6H10q-7 0-7 7v2',
  eye: 'M2 12q10-12 20 0-10 12-20 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  clear: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15',
  panel: 'M3 4h18v16H3zM15 4v16',
  fit: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  cursor: 'M4 3l16 8-7 2 5 6-3 2-4-7-5 6z',
  target: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM2 12h4m12 0h4M12 2v4m0 12v4',
  play: 'M6 4l14 8-14 8z'
};
all('[data-i]').forEach(i => {
  i.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[i.dataset.i]}"/></svg>`;
});

// Per-view persistent state store (independent wiring & settings for `full` vs `focus`)
let activeView = 'full';
let currentLesson = 'op_inv';
const viewStores = { full: new Map(), focus: new Map() };
let state = AL.getLessonState(currentLesson, false);
let bench = new AnalogBench(state);
let simResult = bench.simulate();
let undoStack = [];
let redoStack = [];
let logs = [];
let serial = 0;
let tableData = {}; // lessonId -> array of row readings
let picked = null;
let branch = false;
let hint = [];
let guided = false;
let hoverID = null;
let hoverWire = null;
let xyMode = false;
let simTimer = 0;
let lastPlugs = [];
let noticeTimer = 0;

// Zoom/Pan transform
let z = 1, minScale = 1, tx = 0, ty = 0;
let pointer = null;
const stage = $('stage');
const panel = $('panel');
const svg = $('boardSvg');

function storageKey(view = activeView, lesson = currentLesson) {
  return `analogbox.v1.${view}.${lesson}`;
}

function saveLocal() {
  viewStores[activeView].set(currentLesson, {
    state: clone(state),
    undoStack: clone(undoStack),
    redoStack: clone(redoStack),
    logs: logs.slice(-200)
  });
  try {
    localStorage.setItem(storageKey(), JSON.stringify(state));
    localStorage.setItem('analogbox.v1.last', JSON.stringify({ view: activeView, lesson: currentLesson }));
  } catch (e) {}
}

function loadLocal(view, lesson) {
  const mem = viewStores[view].get(lesson);
  if (mem) return { state: clone(mem.state), undoStack: clone(mem.undoStack), redoStack: clone(mem.redoStack), logs: mem.logs.slice() };
  try {
    const raw = localStorage.getItem(storageKey(view, lesson));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.wires)) return { state: sanitizeState(parsed), undoStack: [], redoStack: [], logs: [] };
    }
  } catch (e) {}
  return { state: AL.getLessonState(lesson, false), undoStack: [], redoStack: [], logs: [] };
}

function sanitizeState(raw) {
  const base = defaultState();
  const holes = BD.views.full.holes;
  const wires = (raw.wires || []).filter(w => w && holes[w.a] && holes[w.b] && w.a !== w.b).map(w => ({ a: w.a, b: w.b }));
  return {
    ...base,
    wires,
    power: !!raw.power,
    oaPower: raw.oaPower !== false,
    dcPower: raw.dcPower !== false,
    supplyVolt: Number(raw.supplyVolt) === 15 ? 15 : 12,
    dc1: { range: raw.dc1?.range === 0.5 ? 0.5 : 5, val: Number(raw.dc1?.val) || 0 },
    dc2: { range: raw.dc2?.range === 0.5 ? 0.5 : 5, val: Number(raw.dc2?.val) || 0 },
    pots: { ...base.pots, ...(raw.pots || {}) },
    fg: { ...base.fg, ...(raw.fg || {}) },
    dmm: { mode: ['dcv', 'acv', 'ohm'].includes(raw.dmm?.mode) ? raw.dmm.mode : 'dcv' },
    osc: { ...base.osc, ...(raw.osc || {}) }
  };
}

function notice(msg) {
  clearTimeout(noticeTimer);
  set('notice', msg);
  $('notice').hidden = false;
  noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 2200);
}

function logAction(text) {
  const dmm = simResult?.dmmReading ? `${simResult.dmmReading.text} ${simResult.dmmReading.unit}` : '—';
  logs.push({ seq: ++serial, text, dmm, f: simResult?.oscData?.meas1?.freq || 0 });
  if (logs.length > 300) logs.shift();
  if (!$('tab-data').hidden) renderLog();
}

function tell(msg, style = '') {
  set('status', msg);
  $('status').className = style;
  $('status').title = msg;
  const n = picked ? wireCountAt(picked) : 0;
  $('connections').hidden = !n;
  if (n) set('connections', `本孔接线 (${n})`);
  $('cancel').hidden = !picked && !branch && !hint.length;
  $('cancel').textContent = branch ? '结束分支' : '取消';
}

const wireCountAt = id => state.wires.reduce((n, w) => n + (w.a === id || w.b === id ? 1 : 0), 0);
const occupied = id => state.wires.some(w => w.a === id || w.b === id);
const holeName = id => BD.titles[id] || id;
const pairText = (a, b) => `${holeName(a)} → ${holeName(b)}`;

function wireHash(a, b) {
  const s = a < b ? a + '|' + b : b + '|' + a;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function wireColor(w) {
  const ga = BD.groups[w.a], gb = BD.groups[w.b];
  if (ga === 'GND' || gb === 'GND') return '#1f2b3a';
  if (w.a.startsWith('+12V') || w.b.startsWith('+12V') || w.a === 'PWR.+12V' || w.b === 'PWR.+12V') return '#dc2f2f';
  if (w.a.startsWith('OSC.CH1') || w.b.startsWith('OSC.CH1')) return '#eab308';
  if (w.a.startsWith('OSC.CH2') || w.b.startsWith('OSC.CH2')) return '#0891b2';
  if (w.a.startsWith('FG.CH1') || w.b.startsWith('FG.CH1')) return '#ea580c';
  if (w.a.startsWith('DMM.V') || w.b.startsWith('DMM.V')) return '#e11d48';
  if (w.a.startsWith('DC.OUT') || w.b.startsWith('DC.OUT')) return '#dc2626';
  return ['#1d4ed8', '#0f766e', '#7e22ce', '#b45309', '#0369a1', '#15803d', '#be185d'][wireHash(w.a, w.b) % 7];
}

// =====================================================================
// Crisp SVG Vector Renderer for Focus View (`集成运放专项` 1280 x 760)
// =====================================================================
const RESISTOR_BANDS = {
  100000: ['#6b3a12', '#171717', '#e3b30e', '#c79b36'],
  20000:  ['#dc2626', '#171717', '#f97316', '#c79b36'],
  16000:  ['#6b3a12', '#2563eb', '#f97316', '#c79b36'],
  10000:  ['#6b3a12', '#171717', '#f97316', '#c79b36'],
  6800:   ['#2563eb', '#6b7280', '#dc2626', '#c79b36'],
  5100:   ['#16a34a', '#6b3a12', '#dc2626', '#c79b36'],
  3300:   ['#f97316', '#f97316', '#dc2626', '#c79b36'],
  1000:   ['#6b3a12', '#171717', '#dc2626', '#c79b36']
};

function svgEl(tag, attrs = '') { return `<${tag} ${attrs}/>`; }
function sTxt(x, y, text, sz = 12, fill = '#183444', extra = '') {
  return `<text x="${x}" y="${y}" font-size="${sz}" font-weight="650" fill="${fill}" text-anchor="middle" ${extra}>${text}</text>`;
}
function goldJackDef() {
  return `<defs>
    <radialGradient id="gBrass" cx=".38" cy=".32"><stop stop-color="#fff4bf"/><stop offset=".45" stop-color="#e3b149"/><stop offset=".85" stop-color="#9c6818"/><stop offset="1" stop-color="#5d3d0c"/></radialGradient>
    <linearGradient id="gPlate" x1="0" y1="0" x2=".25" y2="1"><stop stop-color="#f7f9f8"/><stop offset=".5" stop-color="#e7ecee"/><stop offset="1" stop-color="#d7e0e4"/></linearGradient>
    <linearGradient id="gEpoxy" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4e5862"/><stop offset=".15" stop-color="#2c353d"/><stop offset="1" stop-color="#141a20"/></linearGradient>
    <g id="gj"><circle r="11.5" fill="#fff" opacity=".8"/><circle r="10.4" fill="url(#gBrass)" stroke="#5c4724" stroke-width="1"/><circle r="6" fill="#2a2013" stroke="#ffdf8e" stroke-width=".9"/><circle r="4.5" fill="#0d141a"/></g>
  </defs>`;
}

function buildFocusBoardBackdrop() {
  const H = BD.views.focus.holes;
  let g = goldJackDef();
  // Frame & aluminum backplate
  g += `<rect width="1280" height="760" fill="#243a46"/>`;
  g += `<rect x="18" y="16" width="936" height="596" rx="12" fill="url(#gPlate)" stroke="#9ab0bc" stroke-width="2"/>`;
  g += `<rect x="26" y="24" width="920" height="580" rx="8" fill="none" stroke="#1e2d36" stroke-width="1.6"/>`;
  g += sTxt(486, 588, '集成运放实验电路板（μA741 × 4 · 高清矢量专项版）', 14.5, '#253f4e');

  // Panel corner screws
  for (const [sx, sy] of [[34,32],[938,32],[34,596],[938,596]]) {
    g += `<circle cx="${sx}" cy="${sy}" r="6.5" fill="#bcc8ce" stroke="#536671"/><path d="M${sx-3.5} ${sy}h7M${sx} ${sy-3.5}v7" stroke="#425560" stroke-width="1.6"/>`;
  }

  // Resistors on op-amp board
  for (const r of BD.resistors.filter(x => x.board === 'oa')) {
    const a = H[r.id + '.a'], b = H[r.id + '.b'];
    const mx = (a.x + b.x) / 2, y = a.y;
    const bands = RESISTOR_BANDS[r.r] || RESISTOR_BANDS[10000];
    g += `<line x1="${a.x}" y1="${y}" x2="${b.x}" y2="${y}" stroke="#7b878e" stroke-width="2.6"/>`;
    g += `<rect x="${mx-24}" y="${y-9}" width="48" height="18" rx="6" fill="#2e769c" stroke="#1c4a63"/>`;
    bands.forEach((c, i) => {
      g += `<rect x="${mx-17+i*10}" y="${y-9}" width="4.5" height="18" fill="${c}"/>`;
    });
    g += sTxt(mx, y + 23, r.short, 11.5, '#173442', 'font-family="Consolas,monospace"');
  }

  // Capacitors
  for (const c of BD.capacitors) {
    const a = H[c.id + '.a'], b = H[c.id + '.b'];
    const mx = (a.x + b.x) / 2, y = a.y;
    g += `<line x1="${a.x}" y1="${y}" x2="${b.x}" y2="${y}" stroke="#7b878e" stroke-width="2.6"/>`;
    g += `<ellipse cx="${mx}" cy="${y}" rx="13" ry="12" fill="#e09a33" stroke="#965d0c" stroke-width="1.2"/>`;
    g += `<path d="M${mx-4} ${y-8}v16M${mx+4} ${y-8}v16" stroke="#fff9e6" stroke-width="1.6" opacity=".6"/>`;
    g += sTxt(mx, y + 24, c.short, 11.5, '#6b4204', 'font-family="Consolas,monospace"');
  }

  // Zeners & Diodes (left = cathode K, right = anode A — matching photo!)
  for (const z of [...BD.zeners, ...BD.diodes]) {
    const isZ = z.id.startsWith('DZ');
    const k = H[z.id + '.k'], a = H[z.id + '.a'];
    const mx = (k.x + a.x) / 2, y = k.y;
    g += `<line x1="${k.x}" y1="${y}" x2="${a.x}" y2="${y}" stroke="#7b878e" stroke-width="2.4"/>`;
    g += `<rect x="${mx-16}" y="${y-7}" width="32" height="14" rx="3" fill="${isZ ? '#d9534f' : '#e3773b'}" stroke="#402116"/>`;
    g += `<rect x="${mx-13}" y="${y-7}" width="5" height="14" fill="#1b1b1b"/>`;
    // Schematic overlay arrow pointing right->left (A->K)
    g += `<polygon points="${mx+7},${y-15} ${mx+7},${y-6} ${mx-2},${y-10.5}" fill="#183444"/>`;
    g += isZ ? `<path d="M${mx-5} ${y-15}l3 0v9l3 0" fill="none" stroke="#183444" stroke-width="1.6"/>`
             : `<line x1="${mx-2}" y1="${y-15}" x2="${mx-2}" y2="${y-6}" stroke="#183444" stroke-width="1.6"/>`;
    g += sTxt(k.x, y - 14, 'K', 9, '#a33322') + sTxt(a.x, y - 14, 'A', 9, '#195461');
    g += sTxt(mx, y + 22, z.short, 11.5, '#173442', 'font-family="Consolas,monospace"');
  }

  // Ground hooks & GND rails
  for (const gid of ['HOOK_G1', 'HOOK_G2']) {
    const p = H[gid];
    g += `<path d="M${p.x} ${p.y}v-22h12" fill="none" stroke="#4d606a" stroke-width="2"/>`;
    g += sTxt(p.x, p.y + 22, 'GND', 10, '#2e4a58', 'font-family="Consolas,monospace"');
  }
  for (const gid of ['GND_L', 'GND_R']) {
    const p = H[gid];
    g += sTxt(p.x + (gid === 'GND_L' ? 32 : -32), p.y + 4, 'GND', 11.5, '#253f4e', 'font-family="Consolas,monospace"');
  }

  // Potentiometers (POT_100K & POT_10K)
  for (const [id, x, y0, yw, y2, lab] of [['POT_100K', 772, 92, 138, 184, '100K'], ['POT_10K', 772, 238, 282, 326, '10K']]) {
    g += `<path d="M${x} ${y0}h32v${y2-y0}h-32M${x} ${yw}h22" fill="none" stroke="#223e4d" stroke-width="2"/>`;
    g += `<polygon points="${x+24},${yw} ${x+15},${yw-5} ${x+15},${yw+5}" fill="#223e4d"/>`;
    g += `<rect x="${x+26}" y="${yw-24}" width="12" height="48" fill="#fff" stroke="#223e4d" stroke-width="1.8"/>`;
    g += `<circle cx="${x+76}" cy="${yw}" r="26" fill="#2c3339" stroke="#6d7880" stroke-width="2.5"/>`;
    g += `<line id="dial_${id}" x1="${x+76}" y1="${yw}" x2="${x+76}" y2="${yw-20}" stroke="#72f3d2" stroke-width="3.2" stroke-linecap="round"/>`;
    g += sTxt(x+76, yw + 42, `${lab} 电位器`, 11.5, '#193545');
    g += sTxt(x+76, yw + 56, '—', 11, '#00695c', `id="svgVal_${id}" font-family="Consolas,monospace"`);
  }

  // Sub-board +/-12V power switch & LEDs
  g += `<rect x="884" y="128" width="52" height="44" rx="5" fill="#243138" stroke="#5c6c75"/>`;
  g += `<rect x="896" y="138" width="28" height="24" rx="3" fill="#46555e"/>`;
  g += `<circle id="led_oa_p" cx="890" cy="92" r="6" fill="#702323" stroke="#301010"/>`;
  g += `<circle id="led_oa_n" cx="890" cy="210" r="6" fill="#1b5431" stroke="#0c2616"/>`;
  g += sTxt(910, 74, '+12V', 11, '#a92d26') + sTxt(910, 234, '−12V', 11, '#186b42');
  g += sTxt(910, 186, '电源开关', 10.5, '#334e5c');

  // 4x uA741 DIP-8 Sockets
  for (let i = 0; i < 4; i++) {
    const id = 'OA' + (i + 1);
    const p1 = H[id+'.1'], p5 = H[id+'.5'], p2 = H[id+'.2'], p3 = H[id+'.3'], p6 = H[id+'.6'];
    const rx = p2.x + 18, ry = 420, rw = 96, rh = 124;
    g += `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="5" fill="#f9fbfb" stroke="#223b49" stroke-width="1.8"/>`;
    g += `<path d="M${p1.x} ${p1.y}V${ry}M${p5.x} ${p5.y}V${ry}M${p2.x} ${p2.y}H${rx}M${p3.x} ${p3.y}H${rx}M${rx+rw} ${p6.y}H${p6.x}" stroke="#223b49" stroke-width="1.8"/>`;
    g += `<polygon points="${rx+28},${ry+16} ${rx+28},${ry+44} ${rx+56},${ry+30}" fill="none" stroke="#223b49" stroke-width="1.8"/>`;
    g += sTxt(rx+68, ry+34, '∞', 15, '#223b49');
    g += `<rect x="${rx+28}" y="${ry+54}" width="40" height="58" rx="4" fill="url(#gEpoxy)" stroke="#111"/>`;
    g += `<path d="M${rx+42} ${ry+54}a6 6 0 0 0 12 0" fill="#101519"/>`;
    g += sTxt(rx+48, ry+87, id, 12, '#82f0d4', 'font-family="Consolas,monospace"');
    g += sTxt(rx+48, ry+103, 'μA741', 10, '#cfdbe0', 'font-family="Consolas,monospace"');
    g += sTxt(rx+12, p2.y+5, '−', 14, '#a63322') + sTxt(rx+12, p3.y+5, '+', 14, '#116d62');
    g += sTxt(p1.x-10, p1.y+15, '1', 9.5, '#3b5360') + sTxt(p5.x+10, p5.y+15, '5', 9.5, '#3b5360');
    g += sTxt(p2.x, p2.y-14, '2', 9.5, '#3b5360') + sTxt(p3.x, p3.y+21, '3', 9.5, '#3b5360') + sTxt(p6.x, p6.y-14, '6', 9.5, '#3b5360');
  }

  // Right-side card: Power, DC Signal Source, Borrowable Neighbor Resistors, Bridge Hubs
  g += `<rect x="968" y="16" width="294" height="596" rx="12" fill="url(#gPlate)" stroke="#9ab0bc" stroke-width="2"/>`;
  g += `<rect x="980" y="30" width="270" height="170" rx="8" fill="#f3f7f9" stroke="#7d95a2"/>`;
  g += sTxt(1115, 52, '固定电源与双路直流信号源', 13, '#173442');
  g += sTxt(1014, 74, '+12V', 10.5, '#b42318') + sTxt(1014, 118, 'GND', 10, '#334e5c') + sTxt(1014, 198, '−12V', 10.5, '#186b42');
  g += sTxt(1082, 74, '+5V', 10.5, '#b42318') + sTxt(1082, 118, 'GND', 10, '#334e5c') + sTxt(1082, 198, '−5V', 10.5, '#186b42');
  g += sTxt(1182, 78, 'OUT1', 11.5, '#0f5f57', 'font-family="Consolas,monospace"') + sTxt(1182, 146, 'OUT2', 11.5, '#0f5f57', 'font-family="Consolas,monospace"');
  g += sTxt(1182, 121, '—', 10, '#0c5c50', 'id="svgDc1" font-family="Consolas,monospace"') + sTxt(1182, 189, '—', 10, '#0c5c50', 'id="svgDc2" font-family="Consolas,monospace"');

  // Borrowable neighbor resistors box
  g += `<rect x="980" y="212" width="270" height="168" rx="8" fill="#eff8f6" stroke="#6aaea3"/>`;
  g += sTxt(1115, 234, '邻板借用电阻（12.4 / 图12-2）', 12.5, '#0d544c');
  for (const r of BD.resistors.filter(x => x.board === 'ext')) {
    const a = H[r.id + '.a'], b = H[r.id + '.b'], mx = (a.x + b.x)/2;
    g += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${a.y}" stroke="#6c8089" stroke-width="2.4"/>`;
    g += `<rect x="${mx-34}" y="${a.y-9}" width="68" height="18" rx="5" fill="#2e769c" stroke="#18465e"/>`;
    g += sTxt(mx, a.y + 4, r.short, 10.5, '#fff', 'font-family="Consolas,monospace"');
  }

  // Extra top potentiometers + 4 bridge hubs
  g += `<rect x="980" y="390" width="270" height="90" rx="8" fill="#f3f7f9" stroke="#7d95a2"/>`;
  g += sTxt(1115, 405, '顶栏备用电位器（100K / 10K / 1K）', 10.5, '#3b5563');
  g += sTxt(1040, 441, '100K', 10, '#2a4654') + sTxt(1166, 441, '10K', 10, '#2a4654') + sTxt(1106, 478, '1K', 10, '#2a4654');

  g += `<rect x="980" y="488" width="270" height="114" rx="8" fill="#f3f7f9" stroke="#7d95a2"/>`;
  for (let h = 1; h <= 4; h++) {
    const y = 508 + (h - 1) * 26;
    g += `<line x1="1038" y1="${y}" x2="1182" y2="${y}" stroke="#59a89d" stroke-width="2.5"/>`;
    g += sTxt(1004, y + 4, 'H' + h, 10, '#0c5c50', 'font-family="Consolas,monospace"');
  }

  // Bottom Instrument Strip (PDF-styled RIGOL FG, FLUKE 17B, RIGOL DS1052D)
  g += `<rect x="18" y="624" width="1244" height="120" rx="12" fill="#162731" stroke="#537282" stroke-width="1.6"/>`;
  const instCard = (x, w, title, col) =>
    `<rect x="${x}" y="636" width="${w}" height="96" rx="8" fill="#1f3542" stroke="${col}" stroke-width="1.6"/>` +
    sTxt(x + w/2, 656, title, 12.5, '#e8f4f8');
  g += instCard(32, 360, 'RIGOL DG1022Z 函数信号发生器', '#e6bc3c');
  g += `<rect x="48" y="668" width="142" height="50" rx="5" fill="#0b1a26" stroke="#4f606c"/>`;
  g += sTxt(119, 690, '—', 13, '#62f0d4', 'id="svgFgFreq" font-family="Consolas,monospace"') + sTxt(119, 709, '—', 10.5, '#ffe14d', 'id="svgFgAmp" font-family="Consolas,monospace"');
  g += sTxt(236, 720, 'CH1', 11, '#ffe14d', 'font-family="Consolas,monospace"') + sTxt(322, 720, 'GND', 11, '#c3d5df', 'font-family="Consolas,monospace"');

  g += instCard(410, 310, 'FLUKE 17B 数字万用表', '#f5c830');
  g += `<rect x="424" y="668" width="76" height="50" rx="5" fill="#9fb299" stroke="#d49e13" stroke-width="2"/>`;
  g += sTxt(462, 698, '0.000', 13.5, '#172519', 'id="svgDmmVal" font-family="Consolas,monospace"');
  g += sTxt(538, 720, 'VΩ', 11, '#ff7b72', 'font-family="Consolas,monospace"') + sTxt(624, 720, 'COM', 11, '#c3d5df', 'font-family="Consolas,monospace"');

  g += instCard(738, 510, 'RIGOL DS1052D 双踪数字示波器', '#39d8ff');
  g += `<rect x="752" y="668" width="140" height="50" rx="5" fill="#071117" stroke="#526570"/>`;
  g += `<path d="M758 693H886" stroke="#223a46" stroke-width="1"/><path d="M760 693q14-20 28 0t28 0 28 0 28 0" stroke="#ffe14d" fill="none" stroke-width="1.6"/>`;
  g += `<path d="M760 698l14-14 28 28 28-28 28 28 14-14" stroke="#39d8ff" fill="none" stroke-width="1.4" opacity=".85"/>`;
  g += sTxt(936, 720, 'CH1', 11, '#ffe14d', 'font-family="Consolas,monospace"') + sTxt(1028, 720, 'CH2', 11, '#39d8ff', 'font-family="Consolas,monospace"') + sTxt(1120, 720, 'GND', 11, '#c3d5df', 'font-family="Consolas,monospace"');

  // Render crisp golden brass sockets for all 118 holes
  for (const h of Object.values(H)) {
    g += `<use href="#gj" x="${h.x}" y="${h.y}"/>`;
  }
  return g;
}

// =====================================================================
// Mount Board Layer (`full` photo vs `focus` SVG)
// =====================================================================
const jackEls = new Map();

function mountBoard() {
  const view = BD.views[activeView];
  panel.style.width = view.width + 'px';
  panel.style.height = view.height + 'px';
  svg.setAttribute('viewBox', `0 0 ${view.width} ${view.height}`);

  if (activeView === 'full') {
    $('photo').hidden = false;
    if (!$('photo').src && window.__FULL_BOX_IMG__) $('photo').src = window.__FULL_BOX_IMG__;
    set('viewBadge', '实物整盘 · 双视图独立保存');
  } else {
    $('photo').hidden = true;
    set('viewBadge', '集成运放专项 · 高清矢量板');
  }

  const backHtml = activeView === 'focus' ? buildFocusBoardBackdrop() : '';
  const hitR = activeView === 'focus' ? 14.5 : 15;
  const jacksHtml = Object.values(view.holes).map(h =>
    `<g class="jack" data-id="${h.id}" tabindex="0" role="button" aria-label="${h.title}" transform="translate(${h.x} ${h.y})"><circle class="hit" r="${hitR}" fill="transparent"/></g>`
  ).join('');

  // Invisible interactive spots for on-board power switch in focus view
  const ctrlSpots = activeView === 'focus'
    ? `<g class="ctrl-spot" data-action="oaPower"><rect x="882" y="126" width="56" height="48" rx="6" fill="transparent"/></g>` +
      `<g class="ctrl-spot" data-action="pot10k"><circle cx="848" cy="282" r="28" fill="transparent"/></g>` +
      `<g class="ctrl-spot" data-action="pot100k"><circle cx="848" cy="138" r="28" fill="transparent"/></g>`
    : '';

  svg.innerHTML = `<g id="backdrop">${backHtml}</g><g id="cables"></g><g id="ctrlLayer">${ctrlSpots}</g><g id="pinLayer">${jacksHtml}</g><g id="overlay" pointer-events="none"></g>`;
  jackEls.clear();
  for (const el of svg.querySelectorAll('.jack')) jackEls.set(el.dataset.id, el);
  lastPlugs = [];
  fit();
  drawCables();
  syncBoardDecor();
}

function syncBoardDecor() {
  if (activeView !== 'focus') return;
  const on = state.power && state.oaPower;
  const lp = $('led_oa_p'), ln = $('led_oa_n');
  if (lp) lp.setAttribute('fill', on ? '#ff3a2e' : '#702323');
  if (ln) ln.setAttribute('fill', on ? '#28f074' : '#1b5431');

  for (const [id, cx, cy] of [['POT_100K', 848, 138], ['POT_10K', 848, 282]]) {
    const pct = clamp(Number(state.pots[id] ?? 50), 0, 100);
    const deg = -135 + pct * 2.7;
    const rad = (deg - 90) * Math.PI / 180;
    const dial = $('dial_' + id);
    if (dial) {
      dial.setAttribute('x2', (cx + 20 * Math.cos(rad)).toFixed(1));
      dial.setAttribute('y2', (cy + 20 * Math.sin(rad)).toFixed(1));
    }
    const total = id === 'POT_100K' ? 100000 : 10000;
    const rVal = Math.max(50, total * pct / 100);
    set('svgVal_' + id, `${pct.toFixed(1)}% · ${(rVal / 1000).toFixed(2)}kΩ`);
  }
  set('svgDc1', state.power && state.dcPower ? `${state.dc1.val >= 0 ? '+' : ''}${state.dc1.val.toFixed(2)}V` : 'OFF');
  set('svgDc2', state.power && state.dcPower ? `${state.dc2.val >= 0 ? '+' : ''}${state.dc2.val.toFixed(2)}V` : 'OFF');
  set('svgFgFreq', state.fg.on ? `${state.fg.freq} Hz` : 'OFF');
  set('svgFgAmp', `${state.fg.amp.toFixed(2)} ${state.fg.ampMode === 'vrms' ? 'Vrms' : 'Vpp'}`);
  set('svgDmmVal', simResult?.dmmReading?.text || '0.000');
}

function wirePath(a, b) {
  const H = BD.views[activeView].holes;
  let A = H[a], B = H[b];
  if (A.y > B.y) [A, B] = [B, A];
  const dx = B.x - A.x, dy = B.y - A.y, dist = Math.hypot(dx, dy);
  const h = wireHash(a, b);
  if (dist < 65) return `M${A.x} ${A.y}q${dx * 0.5 + dy * 0.3} ${dy * 0.5 - dx * 0.3} ${dx} ${dy}`;
  const sway = ((h % 7) - 3) * 14 + (Math.abs(dx) < 85 ? (dx >= 0 ? 32 : -32) : 0);
  if (dy < 80) {
    const bend = clamp(dist * 0.16, 22, 80) + (h % 5) * 6;
    const dir = A.y > (activeView === 'full' ? 680 : 380) ? -bend : bend;
    return `M${A.x} ${A.y}C${A.x + dx * 0.25} ${A.y + dir} ${B.x - dx * 0.25} ${B.y + dir} ${B.x} ${B.y}`;
  }
  return `M${A.x} ${A.y}C${A.x + sway} ${A.y + dy * 0.42} ${B.x + sway} ${B.y - dy * 0.24} ${B.x} ${B.y}`;
}

function drawCables() {
  const H = BD.views[activeView].holes;
  const plugs = {}, counts = {};
  const paths = state.wires.map((w, i) => {
    const d = wirePath(w.a, w.b), col = wireColor(w);
    plugs[w.a] ??= col; plugs[w.b] ??= col;
    counts[w.a] = (counts[w.a] || 0) + 1;
    counts[w.b] = (counts[w.b] || 0) + 1;
    return `<g class="cable" data-wire="${i}" stroke-linecap="round">` +
      `<path d="${d}" fill="none" stroke="transparent" stroke-width="11" pointer-events="stroke"/>` +
      `<path d="${d}" fill="none" stroke="#0919245e" stroke-width="6.8" transform="translate(1 2)"/>` +
      `<path d="${d}" fill="none" stroke="#132433ad" stroke-width="5.2"/>` +
      `<path class="jacket" d="${d}" fill="none" stroke="${col}" stroke-width="4.0"/>` +
      `<path d="${d}" fill="none" stroke="#ffffff70" stroke-width="1.1" transform="translate(-.6 -.7)"/></g>`;
  }).join('');

  const tips = Object.entries(plugs).map(([id, col]) => {
    const p = H[id], n = counts[id];
    const cap = n > 1
      ? `<circle r="10.2" fill="#073e46" stroke="#a3ffde" stroke-width="1.6"/><text y="4.6" font-size="${n > 9 ? 10 : 12.5}" font-weight="700" fill="#fff" text-anchor="middle">${n}</text>`
      : `<circle r="7.2" fill="#1c2634" stroke="#fff" stroke-width=".7"/><circle r="5.9" fill="${col}"/><circle cx="-1.8" cy="-2" r="2.1" fill="#ffffff5b"/>`;
    return `<g class="plug" transform="translate(${p.x} ${p.y})">${cap}</g>`;
  }).join('');

  $('cables').innerHTML = paths + tips;
  set('numWires', state.wires.length + ' 根');
  $('undo').disabled = !undoStack.length;
  $('redo').disabled = !redoStack.length;
  $('clear').disabled = !state.wires.length;
}

function drawOverlay(mousePt = null) {
  const H = BD.views[activeView].holes;
  let frag = '';
  const ring = (id, col, num = '') => {
    const p = H[id]; if (!p) return '';
    return `<circle cx="${p.x}" cy="${p.y}" r="13.5" fill="none" stroke="#122633" stroke-width="4.2"/>` +
           `<circle cx="${p.x}" cy="${p.y}" r="13.5" fill="none" stroke="${col}" stroke-width="3"/>` +
           (num ? `<circle cx="${p.x-13}" cy="${p.y-14}" r="9" fill="#112f3d" stroke="${col}" stroke-width="1.4"/><text x="${p.x-13}" y="${p.y-10}" font-size="11.5" font-weight="700" fill="#fff" text-anchor="middle">${num}</text>` : '');
  };
  if (hoverID && H[hoverID]) {
    const g = bench.rootOf(hoverID);
    for (const id of Object.keys(H)) {
      if (BD.groups[id] === BD.groups[hoverID] || (bench.used.has(id) && bench.rootOf(id) === g)) {
        const p = H[id];
        frag += `<circle cx="${p.x}" cy="${p.y}" r="11" fill="#1be5bc3a" stroke="#007965" stroke-width="2"/>`;
      }
    }
  }
  if (hoverWire != null && state.wires[hoverWire]) {
    const w = state.wires[hoverWire];
    frag += ring(w.a, '#02fad3') + ring(w.b, '#02fad3');
  }
  hint.forEach((id, i) => { frag += ring(id, '#ffca18', String(i + 1)); });
  if (picked && H[picked]) {
    const a = H[picked];
    if (mousePt) {
      frag += `<line x1="${a.x}" y1="${a.y}" x2="${mousePt.x}" y2="${mousePt.y}" stroke="#0b3844" stroke-width="3.4" stroke-dasharray="7 5"/>` +
              `<line x1="${a.x}" y1="${a.y}" x2="${mousePt.x}" y2="${mousePt.y}" stroke="#34fdda" stroke-width="1.9" stroke-dasharray="7 5"/>`;
    }
    frag += ring(picked, '#00ffd5');
  }
  for (const cid of simResult?.conflicts || []) {
    if (H[cid]) {
      const p = H[cid];
      frag += `<circle cx="${p.x}" cy="${p.y}" r="12.5" fill="none" stroke="#ff261b" stroke-width="3.5"/>`;
    }
  }
  $('overlay').innerHTML = frag;
}

// =====================================================================
// Zoom & Pan
// =====================================================================
function place() {
  const v = BD.views[activeView];
  const w = stage.clientWidth, h = stage.clientHeight;
  tx = v.width * z > w ? clamp(tx, w - v.width * z - 24, 24) : (w - v.width * z) / 2;
  ty = v.height * z > h ? clamp(ty, h - v.height * z - 24, 24) : (h - v.height * z) / 2;
  panel.style.transform = `translate(${tx}px,${ty}px) scale(${z})`;
  set('fit', Math.round(100 * z / Math.max(0.01, minScale)) + '%');
}

function fit() {
  const v = BD.views[activeView];
  if (!stage.clientWidth || !stage.clientHeight) return;
  minScale = Math.min((stage.clientWidth - 16) / v.width, (stage.clientHeight - 16) / v.height);
  z = minScale;
  place();
}

function zoom(nextScale, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) {
  const nz = clamp(nextScale, minScale, Math.max(4, minScale * 5));
  tx = cx - (cx - tx) * nz / z;
  ty = cy - (cy - ty) * nz / z;
  z = nz;
  place();
}

function focusAt(x, y, factor) {
  z = clamp(factor, minScale, 3.2);
  tx = stage.clientWidth / 2 - x * z;
  ty = stage.clientHeight / 2 - y * z;
  place();
}

// =====================================================================
// Simulation & RIGOL DS1052D Oscilloscope Canvas Rendering
// =====================================================================
function runSim(immediate = false) {
  const exec = () => {
    bench = new AnalogBench(state);
    simResult = bench.simulate();
    renderSimOutputs();
    saveLocal();
  };
  if (immediate) { clearTimeout(simTimer); exec(); return; }
  clearTimeout(simTimer);
  simTimer = setTimeout(exec, 20);
}

function fmtFreq(f) {
  if (!f || f <= 0) return '— Hz';
  return f >= 1000 ? `${(f / 1000).toFixed(3)} kHz` : `${f.toFixed(1)} Hz`;
}

function drawScope() {
  const canvas = $('scopeCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.fillStyle = '#061014';
  ctx.fillRect(0, 0, W, H);

  // Graticule (12 horizontal x 8 vertical divisions like RIGOL DS1052D)
  const cols = 12, rows = 8;
  ctx.strokeStyle = '#1b313a';
  ctx.lineWidth = 1;
  for (let i = 1; i < cols; i++) {
    const x = Math.round(W * i / cols) + 0.5;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let j = 1; j < rows; j++) {
    const y = Math.round(H * j / rows) + 0.5;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
  // Center crosshairs
  ctx.strokeStyle = '#2d4b58';
  ctx.beginPath(); ctx.moveTo(0, H / 2 + 0.5); ctx.lineTo(W, H / 2 + 0.5);
  ctx.moveTo(W / 2 + 0.5, 0); ctx.lineTo(W / 2 + 0.5, H); ctx.stroke();

  const osc = state.osc;
  const data = simResult?.oscData;
  const c1Scale = Number(osc.ch1Scale) || 1;
  const c2Scale = Number(osc.ch2Scale) || 1;
  const tDiv = Number(osc.timeDiv) || 0.0005;
  const tSpan = tDiv * cols;
  const pxPerDivY = H / rows;

  if (data && data.t.length >= 2) {
    if (xyMode) {
      ctx.strokeStyle = '#62f0d4';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      for (let i = 0; i < data.t.length; i++) {
        const x = W / 2 + (data.ch1[i] / c1Scale) * (W / cols);
        const y = H / 2 - (data.ch2[i] / c2Scale) * pxPerDivY;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else {
      const drawTrace = (arr, scale, color, enabled) => {
        if (!enabled) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.1;
        ctx.shadowColor = color;
        ctx.shadowBlur = 4;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < data.t.length; i++) {
          const x = (data.t[i] / tSpan) * W;
          if (x > W + 2) break;
          const y = H / 2 - (arr[i] / scale) * pxPerDivY;
          if (!started) { ctx.moveTo(x, y); started = true; }
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.shadowBlur = 0;
      };
      drawTrace(data.ch1, c1Scale, '#ffe14d', osc.ch1On);
      drawTrace(data.ch2, c2Scale, '#39d8ff', osc.ch2On);
    }
  }

  // On-screen RIGOL bottom overlay bar
  ctx.fillStyle = '#09171dce';
  ctx.fillRect(0, H - 21, W, 21);
  ctx.font = 'bold 11.5px Consolas, monospace';
  ctx.fillStyle = '#ffe14d';
  ctx.fillText(`CH1 ${osc.ch1Cpl} ${c1Scale >= 1 ? c1Scale.toFixed(1) + 'V' : (c1Scale * 1000).toFixed(0) + 'mV'}`, 10, H - 7);
  ctx.fillStyle = '#39d8ff';
  ctx.fillText(`CH2 ${osc.ch2Cpl} ${c2Scale >= 1 ? c2Scale.toFixed(1) + 'V' : (c2Scale * 1000).toFixed(0) + 'mV'}`, 162, H - 7);
  ctx.fillStyle = '#e2eef3';
  const tStr = tDiv >= 0.001 ? `${(tDiv * 1000).toFixed(2)}ms` : `${(tDiv * 1e6).toFixed(0)}μs`;
  ctx.fillText(`Time ${tStr}/div`, 322, H - 7);
  ctx.fillStyle = osc.running ? '#58ef8d' : '#ff6b57';
  ctx.fillText(xyMode ? 'X-Y 模式' : (osc.running ? "TRIG'D" : 'STOP'), W - 82, H - 7);
}

function renderSimOutputs() {
  const r = simResult;
  set('ptxt', state.power ? '电源已开' : '电源已关');
  ar('power', state.power);

  // DMM LCD
  const dmm = r.dmmReading;
  set('miniDmmVal', dmm.text);
  set('miniDmmUnit', dmm.unit);
  set('miniDmmMode', state.dmm.mode === 'dcv' ? 'DC V' : state.dmm.mode === 'acv' ? 'AC V (RMS)' : 'Ω 电阻');
  all('[data-dmm]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.dmm === state.dmm.mode)));

  // Scope header & measurements
  const m1 = r.oscData.meas1, m2 = r.oscData.meas2;
  const fDisp = m1.freq > 0 ? m1.freq : m2.freq;
  set('scopeFreqBadge', `Trig · ${fmtFreq(fDisp)}`);
  $('scopeMeas').innerHTML =
    `<span class="c1">CH1: Upp=${m1.vpp.toFixed(2)}V  Urms=${m1.vrms.toFixed(3)}V  f=${fmtFreq(m1.freq)}  T=${m1.periodMs ? m1.periodMs.toFixed(2) + 'ms' : '—'}</span>` +
    `<span class="c2">CH2: Upp=${m2.vpp.toFixed(2)}V  Urms=${m2.vrms.toFixed(3)}V  f=${fmtFreq(m2.freq)}</span>` +
    `<span class="ph">Δφ=${fDisp > 0 && m1.vpp > 0.05 && m2.vpp > 0.05 ? r.oscData.phaseDeg.toFixed(1) + '°' : '—'}</span>`;

  drawScope();
  syncBoardDecor();
  drawOverlay();

  // Alerts & guided net progress
  const badHtml = r.errors.map(e => `<div class="bad">${e}</div>`).join('');
  const warnHtml = r.warnings.map(w => `<div class="warn">${w}</div>`).join('');
  $('alerts').innerHTML = (badHtml + warnHtml) || (state.power ? '回路正常，未检测到电源冲突或接地缺失。悬停接线孔可实时读电位。' : '请先完成接线，再打开右上角总电源。');
  const lb = $('liveBadge');
  lb.className = 'badge ' + (r.errors.length ? 'bad' : state.power && !r.warnings.length ? 'ok' : '');
  set('liveBadge', r.errors.length ? '接线异常' : !state.power ? '电源关闭' : r.warnings.length ? '待检查' : '正常运行');

  const l = AL.LESSONS[currentLesson];
  if (l.nets.length) {
    const done = l.nets.filter(n => bench.connected(n.a, n.b)).length;
    const next = l.nets.find(n => !bench.connected(n.a, n.b));
    set('progressText', `${done} / ${l.nets.length}`);
    $('progressBar').style.width = `${(done / l.nets.length) * 100}%`;
    set('nextText', next ? `下一根 · ${next.name}` : '参考接线已全部连通');
    set('pair', next ? pairText(next.a, next.b) : (r.errors[0] || r.warnings[0] || '可以调节仪器旋钮或采入读数记录表。'));
    $('btnLocate').disabled = !next;
    $('stepBox').hidden = false;
  } else {
    $('stepBox').hidden = true;
  }
}

// =====================================================================
// Sync Right-Sidebar Instrument Controls
// =====================================================================
function syncInstrumentUI() {
  $('supplySel').value = String(state.supplyVolt);
  ar('btnOaPwr', state.oaPower); set('btnOaPwr', `运放板电源: ${state.oaPower ? '开' : '关'}`);
  ar('btnDcPwr', state.dcPower); set('btnDcPwr', `直流信号源: ${state.dcPower ? '开' : '关'}`);

  for (const ch of [1, 2]) {
    const d = state['dc' + ch];
    set(`dc${ch}Range`, `±${d.range}V 档`);
    const sl = $(`dc${ch}Slider`), num = $(`dc${ch}Num`);
    sl.min = -d.range; sl.max = d.range; sl.step = d.range === 0.5 ? 0.01 : 0.05;
    num.min = -d.range; num.max = d.range; num.step = d.range === 0.5 ? 0.01 : 0.05;
    sl.value = d.val; num.value = d.val;
  }

  // Potentiometers
  const potWrap = $('potControls');
  potWrap.innerHTML = BD.pots.filter(p => p.board === 'oa').map(p => {
    const pct = clamp(Number(state.pots[p.id] ?? 50), 0, 100);
    const rOhm = Math.max(50, p.r * pct / 100);
    return `<div class="pot-item">
      <div class="row between"><b>${p.short} 电位器 (${p.id})</b><span style="font:700 12px var(--mono);color:var(--main)">${pct.toFixed(1)}% · ${(rOhm/1000).toFixed(2)} kΩ</span></div>
      <input type="range" min="0" max="100" step="0.1" value="${pct}" data-pot="${p.id}">
      <div class="fine-btns">
        <button data-pstep="${p.id}:-1">−1%</button>
        <button data-pstep="${p.id}:-0.1">−0.1%</button>
        <button data-pstep="${p.id}:+0.1">+0.1%</button>
        <button data-pstep="${p.id}:+1">+1%</button>
      </div>
    </div>`;
  }).join('');

  // Function generator
  const fg = state.fg;
  ar('btnFgOn', fg.on); set('btnFgOn', `Output: ${fg.on ? 'ON' : 'OFF'}`);
  set('fgLcdFreq', fg.freq >= 1000 ? `${(fg.freq / 1000).toFixed(3)} kHz` : `${Number(fg.freq).toFixed(1)} Hz`);
  set('fgLcdWave', fg.wave.toUpperCase());
  set('fgLcdAmp', `${Number(fg.amp).toFixed(3)} ${fg.ampMode === 'vrms' ? 'Vrms' : 'Vpp'}`);
  set('fgLcdOff', `偏置 ${Number(fg.offset).toFixed(2)} V`);
  all('[data-wave]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.wave === fg.wave)));
  $('fgFreqNum').value = fg.freq; $('fgFreqSlider').value = Math.min(5000, fg.freq);
  set('fgAmpMode', `幅值: ${fg.ampMode === 'vrms' ? 'Vrms' : 'Vpp'}`);
  $('fgAmpNum').value = fg.amp; $('fgAmpSlider').value = fg.amp;
  $('fgOffNum').value = fg.offset;

  // Textbook frequency quick pills
  const l = AL.LESSONS[currentLesson];
  const pills = l.tableSchema?.kind === 'freq_sweep' ? l.tableSchema.freqs : [50, 218, 339, 500, 526, 1000, 2000];
  $('freqPills').innerHTML = pills.map(f =>
    `<button data-qf="${f}" class="${l.tableSchema?.cutoffFreq === f ? 'fc-pill' : ''}">${f}Hz</button>`
  ).join('');

  // Scope controls
  $('ch1Scale').value = String(state.osc.ch1Scale);
  $('ch2Scale').value = String(state.osc.ch2Scale);
  $('timeDiv').value = String(state.osc.timeDiv);
  set('ch1Cpl', state.osc.ch1Cpl);
  set('ch2Cpl', state.osc.ch2Cpl);
  ar('btnCh1En', state.osc.ch1On);
  ar('btnCh2En', state.osc.ch2On);
  $('btnRun').textContent = state.osc.running ? 'RUN' : 'STOP';
  $('btnRun').classList.toggle('stopped', !state.osc.running);
}

// =====================================================================
// Textbook Measurement Tables & CSV Export
// =====================================================================
function getLessonTableRows() {
  if (!tableData[currentLesson]) tableData[currentLesson] = {};
  return tableData[currentLesson];
}

function renderTable() {
  const l = AL.LESSONS[currentLesson];
  const wrap = $('tableWrap');
  const rows = getLessonTableRows();
  if (!l.tableSchema) {
    set('tableTitle', '实验测量记录表');
    wrap.innerHTML = '<p>当前模式无固定教材表格。可切换至 12.1~12.6 或综合应用 1~4 查看对应测量表。</p>';
    $('btnCapture').disabled = true;
    $('btnAutoTable').disabled = true;
    return;
  }
  $('btnCapture').disabled = false;
  $('btnAutoTable').disabled = l.tableSchema.kind === 'scope_wave';
  set('tableTitle', l.tableSchema.title);
  const ts = l.tableSchema;

  if (ts.kind === 'dc_single') {
    wrap.innerHTML = `<table><thead><tr>${ts.columns.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>` +
      ts.inputs.map((ui, i) => {
        const val = rows[i] ?? '';
        const theo = ts.theoryFn(ui).toFixed(3);
        const auf = val !== '' ? (Number(val) / ui).toFixed(2) : '—';
        return `<tr><td>${ui > 0 ? '+' : ''}${ui}</td><td><input class="cell-in" data-row="${i}" value="${val}"></td><td>${theo}</td><td>${auf}</td></tr>`;
      }).join('') + `</tbody></table>`;
  } else if (ts.kind === 'dc_dual') {
    wrap.innerHTML = `<table><thead><tr>${ts.columns.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>` +
      ts.inputs.map(([u1, u2], i) => {
        const val = rows[i] ?? '';
        const theo = ts.theoryFn(u1, u2).toFixed(3);
        return `<tr><td>${u1 > 0 ? '+' : ''}${u1}</td><td>${u2 > 0 ? '+' : ''}${u2}</td><td><input class="cell-in" data-row="${i}" value="${val}"></td><td>${theo}</td></tr>`;
      }).join('') + `</tbody></table>`;
  } else if (ts.kind === 'freq_sweep') {
    wrap.innerHTML = `<table><thead><tr>${ts.columns.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>` +
      ts.freqs.map((f, i) => {
        const val = rows[i] ?? '';
        const theo = ts.cutoffFreq === 218 ? (1 / (1 + (f / 338.63) ** 2)) : (((f / 338.63) ** 2) / (1 + (f / 338.63) ** 2));
        return `<tr style="${f === ts.cutoffFreq ? 'background:#fff9e6' : ''}"><td><b>${f}</b>${f === ts.cutoffFreq ? ' ★' : ''}</td><td><input class="cell-in" data-row="${i}" value="${val}"></td><td>${Math.log10(f).toFixed(3)}</td><td>${theo.toFixed(3)}</td></tr>`;
      }).join('') + `</tbody></table>`;
  } else {
    wrap.innerHTML = `<table><thead><tr><th>测量项目</th><th>当前记录值</th></tr></thead><tbody>` +
      ts.fields.map((fld, i) =>
        `<tr><td style="text-align:left">${fld}</td><td><input class="cell-in" data-row="${i}" value="${rows[i] ?? ''}"></td></tr>`
      ).join('') + `</tbody></table>`;
  }
}

function captureReading() {
  const l = AL.LESSONS[currentLesson];
  if (!l.tableSchema) return;
  const rows = getLessonTableRows();
  const ts = l.tableSchema;
  if (ts.kind === 'dc_single') {
    const idx = ts.inputs.findIndex(u => Math.abs(u - state.dc1.val) < 0.08);
    if (idx >= 0) rows[idx] = simResult.dmmReading.value.toFixed(3);
    else notice('请将 OUT1 设为表内对应电压值后再采入');
  } else if (ts.kind === 'dc_dual') {
    const idx = ts.inputs.findIndex(([u1, u2]) => Math.abs(u1 - state.dc1.val) < 0.08 && Math.abs(u2 - state.dc2.val) < 0.08);
    if (idx >= 0) rows[idx] = simResult.dmmReading.value.toFixed(3);
    else notice('请将 OUT1 / OUT2 设为表内对应组合后再采入');
  } else if (ts.kind === 'freq_sweep') {
    const idx = ts.freqs.findIndex(f => Math.abs(f - state.fg.freq) <= 3);
    if (idx >= 0) rows[idx] = simResult.dmmReading.value.toFixed(3);
    else notice('请将信号源频率调至表内对应频点后再采入');
  } else {
    const m1 = simResult.oscData.meas1, m2 = simResult.oscData.meas2;
    if (currentLesson === 'app_wien') {
      rows[0] = m1.vpp.toFixed(2);
      rows[1] = m1.vrms.toFixed(3);
      rows[2] = m1.periodMs.toFixed(2);
      rows[3] = m1.freq.toFixed(1);
      rows[4] = m1.vpp < 0.1 ? '不起振' : m1.crest >= 1.35 ? `正弦(CF=${m1.crest.toFixed(2)})` : `平顶失真(CF=${m1.crest.toFixed(2)})`;
    } else if (currentLesson.startsWith('app_sqtri')) {
      rows[0] = m1.vpp.toFixed(2);
      rows[1] = m2.vpp.toFixed(2);
      rows[2] = m1.periodMs.toFixed(2);
      rows[3] = m1.freq.toFixed(1);
      rows[4] = currentLesson === 'app_sqtri_100n' ? '500.0' : '531.9';
    } else {
      rows[0] = m1.vpp.toFixed(2);
      rows[1] = m2.vpp.toFixed(2);
      rows[2] = m1.periodMs.toFixed(2);
      rows[3] = m1.freq.toFixed(1);
      rows[4] = `Δφ = ${simResult.oscData.phaseDeg.toFixed(1)}°`;
    }
  }
  renderTable();
  logAction('采入测量读数');
  notice('已将当前实测值填入表格');
}

function autoFillTable() {
  const l = AL.LESSONS[currentLesson];
  if (!l.tableSchema || l.tableSchema.kind === 'scope_wave') return;
  const ts = l.tableSchema;
  const rows = getLessonTableRows();
  if (!state.power || !state.oaPower || simResult.errors.length) {
    notice('请先确保接线正确且已通电'); return;
  }
  const saved = clone(state);
  if (ts.kind === 'dc_single') {
    ts.inputs.forEach((ui, i) => {
      const s = clone(saved); s.dc1.val = ui; s.dmm.mode = 'dcv';
      rows[i] = new AnalogBench(s).simulate().dmmReading.value.toFixed(3);
    });
  } else if (ts.kind === 'dc_dual') {
    ts.inputs.forEach(([u1, u2], i) => {
      const s = clone(saved); s.dc1.val = u1; s.dc2.val = u2; s.dmm.mode = 'dcv';
      rows[i] = new AnalogBench(s).simulate().dmmReading.value.toFixed(3);
    });
  } else if (ts.kind === 'freq_sweep') {
    ts.freqs.forEach((f, i) => {
      const s = clone(saved); s.fg.on = true; s.fg.freq = f; s.fg.ampMode = 'vrms'; s.fg.amp = 1.0; s.dmm.mode = 'acv';
      rows[i] = new AnalogBench(s).simulate().dmmReading.value.toFixed(3);
    });
  }
  renderTable();
  logAction('一键扫频/自动填表核对');
  notice('已完成自动扫频填表，可与理论值逐点核对');
}

function exportCsv() {
  const l = AL.LESSONS[currentLesson];
  const rows = getLessonTableRows();
  const ts = l.tableSchema;
  let lines = [];
  if (ts?.kind === 'dc_single') {
    lines = [['ui/V', '实测 uo/V', '理论 uo/V', 'Auf'], ...ts.inputs.map((u, i) => [u, rows[i] ?? '', ts.theoryFn(u).toFixed(3), rows[i] ? (Number(rows[i]) / u).toFixed(2) : ''])];
  } else if (ts?.kind === 'dc_dual') {
    lines = [['ui1/V', 'ui2/V', '实测 uo/V', '理论 uo/V'], ...ts.inputs.map(([u1, u2], i) => [u1, u2, rows[i] ?? '', ts.theoryFn(u1, u2).toFixed(3)])];
  } else if (ts?.kind === 'freq_sweep') {
    lines = [['f/Hz', '实测 Uo/V', 'lg f'], ...ts.freqs.map((f, i) => [f, rows[i] ?? '', Math.log10(f).toFixed(3)])];
  } else if (ts?.kind === 'scope_wave') {
    lines = [['项目', '记录值'], ...ts.fields.map((f, i) => [f, rows[i] ?? ''])];
  } else {
    lines = [['序号', '操作', '万用表'], ...logs.map(r => [r.seq, r.text, r.dmm])];
  }
  const csv = '\ufeff' + lines.map(r => r.map(x => `"${String(x).replaceAll('"', '""')}"`).join(',')).join('\r\n');
  downloadFile(csv, `模电实验_${currentLesson}.csv`, 'text/csv;charset=utf-8');
}

function renderLog() {
  $('logList').innerHTML = logs.length
    ? logs.slice(-40).reverse().map(r => `<div><b>#${r.seq} ${r.text}</b><br><small>DMM: ${r.dmm}${r.f > 0 ? ` · f=${r.f.toFixed(1)}Hz` : ''}</small></div>`).join('')
    : '<p>操作接线或调节旋钮后自动记录。</p>';
}

// =====================================================================
// Wiring & Actions
// =====================================================================
function pushUndo() {
  undoStack.push(clone(state));
  if (undoStack.length > 60) undoStack.shift();
  redoStack = [];
}

function commit(msg, nextGuide = false) {
  drawCables();
  syncInstrumentUI();
  runSim(true);
  logAction(msg);
  if (nextGuide) {
    const next = AL.LESSONS[currentLesson].nets.find(n => !bench.connected(n.a, n.b));
    if (next) locate(next);
    else { hint = []; guided = false; drawOverlay(); tell('参考接线已全部连通！可打开电源观察读数。', 'good'); }
  } else {
    tell(simResult.errors[0] || msg, simResult.errors.length ? 'issue' : 'good');
  }
}

function cancel(say = true) {
  picked = null; branch = false; hint = []; guided = false;
  ar('branch', false);
  drawOverlay();
  if (say) tell('单击两个接线孔连线；已接孔可继续分支。');
}

function jackClick(id) {
  if (!picked) {
    picked = id;
    const n = wireCountAt(id);
    tell((branch ? '固定起点 ' : '已选 ') + holeName(id) + (n ? ` · 已接 ${n} 根` : '') + (branch ? '，依次点击终点。' : '，点击另一个孔连线。'), 'good');
    drawOverlay();
    return;
  }
  if (picked === id) {
    cancel(false);
    tell(branch ? '已退出连续分支。' : '已取消选择，原有接线保留。');
    return;
  }
  if (state.wires.some(w => (w.a === picked && w.b === id) || (w.a === id && w.b === picked))) {
    if (!branch) cancel(false);
    tell('两孔之间已有导线。');
    return;
  }
  const a = picked, keepBranch = branch, wasGuided = guided;
  pushUndo();
  state.wires.push({ a, b: id });
  if (!keepBranch) { picked = null; hint = []; }
  commit(`已连接 ${pairText(a, id)}`, wasGuided && !keepBranch);
}

function detachWire(idx) {
  if (!state.wires[idx]) return;
  pushUndo();
  const w = state.wires.splice(idx, 1)[0];
  cancel(false);
  commit(`已拆除 ${pairText(w.a, w.b)}`);
}

function removeAllAt(id) {
  if (!occupied(id)) return;
  pushUndo();
  const before = state.wires.length;
  state.wires = state.wires.filter(w => w.a !== id && w.b !== id);
  cancel(false);
  commit(`已拆除 ${holeName(id)} 上的 ${before - state.wires.length} 根导线`);
}

function locate(step) {
  if (!step) return;
  cancel(false);
  const a = occupied(step.a) && !occupied(step.b) ? step.b : step.a;
  const b = a === step.a ? step.b : step.a;
  hint = [a, b]; guided = true;
  const H = BD.views[activeView].holes;
  const A = H[a], B = H[b];
  const scale = Math.min(2.2, (stage.clientWidth - 90) / (Math.abs(B.x - A.x) + 80), (stage.clientHeight - 90) / (Math.abs(B.y - A.y) + 80));
  focusAt((A.x + B.x) / 2, (A.y + B.y) / 2, Math.max(minScale, scale));
  drawOverlay();
  tell(`按黄色编号 1 → 2 接线：${pairText(a, b)}`, 'good');
}

function switchLesson(id) {
  saveLocal();
  currentLesson = id;
  const loaded = loadLocal(activeView, id);
  state = loaded.state;
  if (!state.wires.length) state.power = false;
  undoStack = loaded.undoStack;
  redoStack = loaded.redoStack;
  logs = loaded.logs;
  const l = AL.LESSONS[id];
  $('lesson').value = id;
  set('goalTitle', l.title);
  set('goalDesc', l.desc);
  set('formulaBox', l.formula || '');
  $('schemWrap').innerHTML = l.schematicSvg || '';
  $('schemWrap').hidden = !l.schematicSvg;
  cancel(false);
  drawCables();
  syncInstrumentUI();
  renderTable();
  runSim(true);
  tell(state.wires.length ? '已恢复本任务接线与仪器状态。' : l.tips || '单击两孔连线，或点「一键演示」直接体验。');
}

function switchView(v) {
  if (v === activeView) return;
  saveLocal();
  activeView = v;
  $('viewFull').toggleAttribute('aria-current', v === 'full');
  if (v === 'full') $('viewFull').setAttribute('aria-current', 'page');
  $('viewFocus').toggleAttribute('aria-current', v === 'focus');
  if (v === 'focus') $('viewFocus').setAttribute('aria-current', 'page');
  const loaded = loadLocal(activeView, currentLesson);
  state = loaded.state;
  if (!state.wires.length) state.power = false; undoStack = loaded.undoStack; redoStack = loaded.redoStack; logs = loaded.logs;
  cancel(false);
  mountBoard();
  syncInstrumentUI();
  runSim(true);
  notice(v === 'full' ? '已切换至实物整盘（独立保存）' : '已切换至集成运放专项高清板（独立保存）');
}

function demoLoad(powerOn = true) {
  if (currentLesson === 'free') return switchLesson('op_inv');
  pushUndo();
  state = AL.getLessonState(currentLesson, true);
  state.power = powerOn;
  cancel(false);
  commit(powerOn ? '已一键演示（载入参考接线、通电并调好仪器）' : '已载入参考接线（断电状态）');
}

function autoScaleScope() {
  const m1 = simResult.oscData.meas1, m2 = simResult.oscData.meas2;
  const pickScale = (vpp) => {
    const need = Math.max(0.2, vpp / 5.5);
    return [0.2, 0.5, 1, 2, 5].find(s => s >= need) || 5;
  };
  if (m1.vpp > 0.05) state.osc.ch1Scale = pickScale(m1.vpp);
  if (m2.vpp > 0.05) state.osc.ch2Scale = pickScale(m2.vpp);
  const f = m1.freq > 0 ? m1.freq : m2.freq;
  if (f > 0) {
    const needT = (3 / f) / 12;
    state.osc.timeDiv = [0.0001, 0.00025, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02].find(t => t >= needT) || 0.02;
  }
  syncInstrumentUI();
  drawScope();
  notice('示波器已执行 AUTO 自动量程');
}

// =====================================================================
// Dialogs & File I/O
// =====================================================================
function openDialog(title, html) {
  set('dialogTitle', title);
  $('content').innerHTML = html;
  if (!$('dialog').open) $('dialog').showModal();
  $('tip').hidden = true;
}
function closeDialog() { $('dialog').close(); }
function downloadFile(str, name, mime) {
  const url = URL.createObjectURL(new Blob([str], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function showConnectionsModal() {
  if (!picked || !occupied(picked)) return;
  const id = picked, n = wireCountAt(id);
  openDialog(`${holeName(id)} · ${n} 根导线`, `<p>可单独拆除其中一根，或一键拆除本孔全部连线。</p>` +
    state.wires.map((w, i) => w.a === id || w.b === id
      ? `<div class="wireRow"><b style="background:${wireColor(w)}"></b><span>${holeName(w.a === id ? w.b : w.a)}</span><button data-del="${i}">拆除</button></div>` : '').join('') +
    `<div class="holeActions"><button id="removeAll">拆除全部 ${n} 根</button><button id="contWire" class="primary">继续接线</button></div>`);
  on('removeAll', () => { closeDialog(); removeAllAt(id); });
  on('contWire', () => { closeDialog(); drawOverlay(); });
  all('[data-del]').forEach(el => el.onclick = () => { closeDialog(); detachWire(+el.dataset.del); });
}

function showNetsModal() {
  const l = AL.LESSONS[currentLesson];
  openDialog(`参考接线表 · ${l.title}`, `<p class="info">点击任一行在面板上高亮定位 1 → 2 接线孔。✓ 表示已连通。</p>` +
    l.nets.map((n, i) => `<button class="net" data-loc="${i}"><span>${bench.connected(n.a, n.b) ? '✓' : '○'}</span><span>${n.name}</span><span>${pairText(n.a, n.b)}</span><span style="color:var(--main)">定位</span></button>`).join(''));
  all('[data-loc]').forEach(el => el.onclick = () => { closeDialog(); locate(l.nets[+el.dataset.loc]); });
}

function showWireListModal() {
  openDialog(`当前导线清单 · ${state.wires.length} 根`,
    state.wires.length ? state.wires.map((w, i) => `<div class="wireRow"><b style="background:${wireColor(w)}"></b><span>${pairText(w.a, w.b)}</span><button data-trace="${i}">定位</button><button data-delw="${i}">删除</button></div>`).join('') : '<p>尚未连接任何导线。</p>');
  all('[data-trace]').forEach(el => el.onclick = () => { closeDialog(); locate(state.wires[+el.dataset.trace]); });
  all('[data-delw]').forEach(el => el.onclick = () => { detachWire(+el.dataset.delw); showWireListModal(); });
}

function showProbesModal() {
  const used = [...bench.used];
  openDialog('节点电位表（实时 MNA 求解）', `<p>显示所有已接线孔位的直流电压（DC）、有效值（RMS）与峰峰值（Vpp）。</p>` +
    (used.length ? `<table><thead><tr><th>接线孔</th><th>DC / V</th><th>RMS / V</th><th>Vpp / V</th></tr></thead><tbody>` +
      used.map(id => {
        const s = simResult.nodeStats[id] || { vdc: 0, vrms: 0, vpp: 0 };
        return `<tr><td style="text-align:left">${holeName(id)}</td><td>${s.vdc.toFixed(3)}</td><td>${s.vrms.toFixed(3)}</td><td>${s.vpp.toFixed(2)}</td></tr>`;
      }).join('') + `</tbody></table>` : '<p>当前无接线。</p>'));
}

function showFilesModal() {
  openDialog('接线文件（JSON 导入 / 导出）', `<p>两视图共用同一逻辑孔 ID，导出的 JSON 文件可在「实物整盘」与「集成运放专项」之间通用。</p>` +
    `<div class="two"><button id="doExport" class="primary">导出当前 JSON</button><button id="doImport">导入接线 JSON</button></div>` +
    `<p style="margin-top:10px">当前任务：<b>${AL.LESSONS[currentLesson].title}</b>（${state.wires.length} 根导线）</p>`);
  on('doExport', () => {
    downloadFile(JSON.stringify({ format: 'analogbox-v1', lesson: currentLesson, state }, null, 2), `模电实验箱_${currentLesson}.json`, 'application/json');
  });
  on('doImport', () => $('fileInput').click());
}

function showPinoutModal() {
  openDialog('μA741 引脚与实验核心公式', `<p class="info">实验板上 4 个 8 脚插座内的 <b>μA741</b> 芯片正负电源（7 脚 +Vcc、4 脚 −Vee）已在 PCB 内部接通板载 ±12V 开关，接线时只需连接 2 / 3 / 6 脚即可。</p>
    <table><thead><tr><th>脚号</th><th>符号</th><th>功能说明</th></tr></thead><tbody>
      <tr><td>1, 5</td><td>OA1, OA2</td><td>调零端（通常悬空）</td></tr>
      <tr><td>2</td><td>IN−</td><td>反相输入端</td></tr>
      <tr><td>3</td><td>IN+</td><td>同相输入端</td></tr>
      <tr><td>4</td><td>−Vee</td><td>内部已接 −12V（或 ±15V 模式）</td></tr>
      <tr><td>6</td><td>OUT</td><td>运放输出端</td></tr>
      <tr><td>7</td><td>+Vcc</td><td>内部已接 +12V（或 ±15V 模式）</td></tr>
    </tbody></table>
    <h3>考前重点公式速记</h3>
    <p>• 反相比例：<code>u_o = -(R_F/R_1)u_i</code>；同相比例：<code>u_o = (1 + R_F/R_1)u_i</code><br>
       • 差动减法（R1=R2, RF=R3）：<code>u_o = (R_F/R_1)(u_i2 - u_i1)</code><br>
       • 反相积分：<code>u_o = -(1/R_1C)∫u_i dt</code>；微分：<code>u_o = -R_F C(du_i/dt)</code><br>
       • RC 桥式正弦振荡：<code>f_0 = 1/(2πRC) ≈ 338.6 Hz</code>，起振 <code>R_4+R_5 &gt; 2R_3</code><br>
       • 方波—三角波：<code>f_0 = R_2/(4R_1RC)</code>，三角波幅值 <code>±(R_1/R_2)U_Z</code><br>
       • 二阶低通 fc：<code>0.644 / (2πRC) ≈ 218 Hz</code>；二阶高通 fc：<code>1.554 / (2πRC) ≈ 526 Hz</code></p>`);
}

function showHelpModal() {
  openDialog('模拟电子技术实验箱 · 使用说明', `<p class="info">点击上方可在 <b>「实物整盘」</b> 与 <b>「集成运放专项（高清矢量）」</b> 间自由切换，两视图各自独立保留接线。</p>
    <h3>1. 接线与拆线</h3>
    <p>• 单击一个金色接线孔，再单击另一个孔完成连线。已接孔支持<b>一孔多线</b>，角标显示根数。<br>
       • 点「连续分支」后选一次起点，可连续点多个终点。<br>
       • 单击导线拆单根；右键孔位拆本孔全部；选中已接孔后点「本孔接线」可逐根管理。支持 <code>Ctrl+Z / Ctrl+Y</code> 撤销重做。</p>
    <h3>2. 外部仪器与测压注意事项</h3>
    <p>• <b>FLUKE 17B 万用表</b>：<code>DC V</code> 测直流比例/加减法；<code>AC V</code> 测有源滤波器有效值（<code>1.000 V → 0.707 V</code>）；<code>Ω</code> 档需在<b>断电</b>下测量电阻或电位器。<br>
       • <b>RIGOL 函数信号发生器</b>：必须将 <code>FG.GND</code> 接到实验箱任意 <code>GND</code> 孔，否则不形成闭合回路！<br>
       • <b>RIGOL DS1052D 双踪示波器</b>：<code>OSC.GND</code> 接地夹同样需接 <code>GND</code>。可随时点 <code>AUTO</code> 自动调整档位，或切换 <code>Y-T / X-Y</code>。</p>
    <h3>3. 考前高频调参技巧</h3>
    <p>• 做 <b>RC 桥式正弦波振荡器（图 12-1）</b> 时，到「仪器面板」用 <code>POT_10K</code> 的 <code>±0.1%</code> 微调按钮，可清晰观察 <code>35% 不起振 → 42.5% 最大不失真正弦 → 75% 上下半波平顶饱和失真</code>。<br>
       • <b>12.4 减法器 20k 工况</b> 与 <b>方波—三角波工况②</b> 需第二只 20kΩ 电阻，可直接使用邻板备用 <code>EXT_20K</code>，或串联 555 区的两只 <code>10K</code> 电阻。</p>`);
}

// =====================================================================
// Event Binding & Init
// =====================================================================
function initLessonSelect() {
  const sel = $('lesson');
  const groups = new Map();
  for (const id of AL.ORDER) {
    const l = AL.LESSONS[id];
    if (!groups.has(l.group)) groups.set(l.group, []);
    groups.get(l.group).push(l);
  }
  for (const [gName, items] of groups.entries()) {
    const og = document.createElement('optgroup');
    og.label = gName;
    for (const l of items) og.append(new Option(`${l.code}  ${l.title}`, l.id));
    sel.append(og);
  }
}

stage.addEventListener('wheel', e => {
  e.preventDefault();
  const r = stage.getBoundingClientRect();
  zoom(z * Math.exp(-clamp(e.deltaY, -240, 240) * 0.002), e.clientX - r.x, e.clientY - r.y);
}, { passive: false });

stage.addEventListener('pointerdown', e => {
  if (e.target.closest('#zoomTools') || e.button !== 0) return;
  const r = stage.getBoundingClientRect();
  pointer = { id: e.pointerId, x: e.clientX - r.x, y: e.clientY - r.y, tx, ty, target: e.target, moved: false };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', e => {
  const r = stage.getBoundingClientRect();
  const px = e.clientX - r.x, py = e.clientY - r.y;
  if (pointer && pointer.id === e.pointerId) {
    const dx = px - pointer.x, dy = py - pointer.y;
    if (Math.hypot(dx, dy) > 4) pointer.moved = true;
    if (pointer.moved) { stage.classList.add('drag'); tx = pointer.tx + dx; ty = pointer.ty + dy; place(); }
    return;
  }
  const j = e.target.closest('.jack'), c = e.target.closest('.cable');
  const nextId = j ? j.dataset.id : null, nextW = c ? +c.dataset.wire : null;
  if (nextId !== hoverID || nextW !== hoverWire) {
    hoverID = nextId; hoverWire = nextW;
    for (const el of all('.cable')) {
      const idx = +el.dataset.wire;
      const match = hoverID ? (bench.connected(hoverID, state.wires[idx].a)) : (hoverWire === idx);
      el.classList.toggle('focus', match);
      el.classList.toggle('dim', (hoverID || hoverWire != null) && !match);
    }
    drawOverlay({ x: (px - tx) / z, y: (py - ty) / z });
  } else if (picked) {
    drawOverlay({ x: (px - tx) / z, y: (py - ty) / z });
  }
  if (hoverID) {
    const st = simResult.nodeStats[hoverID] || { vdc: 0, vrms: 0, vpp: 0 };
    const info = state.power
      ? `DC ${st.vdc.toFixed(3)} V · RMS ${st.vrms.toFixed(3)} V · Vpp ${st.vpp.toFixed(2)} V`
      : '未通电';
    const cnt = wireCountAt(hoverID);
    set('tip', `${holeName(hoverID)}\n${info}${cnt ? `\n已接 ${cnt} 根 · 右击全拆` : ''}`);
    $('tip').hidden = false;
    $('tip').style.left = clamp(e.clientX + 14, 6, window.innerWidth - 295) + 'px';
    $('tip').style.top = (e.clientY > 100 ? e.clientY - 68 : e.clientY + 18) + 'px';
  } else if (hoverWire != null && state.wires[hoverWire]) {
    set('tip', `${pairText(state.wires[hoverWire].a, state.wires[hoverWire].b)}\n单击拆除此导线`);
    $('tip').hidden = false;
    $('tip').style.left = clamp(e.clientX + 14, 6, window.innerWidth - 280) + 'px';
    $('tip').style.top = (e.clientY > 80 ? e.clientY - 50 : e.clientY + 18) + 'px';
  } else {
    $('tip').hidden = true;
  }
});
function endPointer(e) {
  if (!pointer || pointer.id !== e.pointerId) return;
  const p = pointer; pointer = null;
  stage.classList.remove('drag');
  if (e.type === 'pointerup' && !p.moved) {
    const j = p.target.closest('.jack'), c = p.target.closest('.cable'), act = p.target.closest('[data-action]');
    if (j) jackClick(j.dataset.id);
    else if (c) {
      if (picked) tell('已选择起点，请先按 Esc 取消后再单击导线拆除。', 'issue');
      else detachWire(+c.dataset.wire);
    } else if (act) {
      if (act.dataset.action === 'oaPower') { state.oaPower = !state.oaPower; syncInstrumentUI(); runSim(true); }
      else { switchTab('inst'); }
    }
  }
}
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => stage.addEventListener(ev, endPointer));
stage.addEventListener('pointerleave', () => { hoverID = null; hoverWire = null; $('tip').hidden = true; drawOverlay(); });
svg.addEventListener('contextmenu', e => {
  const j = e.target.closest('.jack'); if (!j) return;
  e.preventDefault(); removeAllAt(j.dataset.id);
});
new ResizeObserver(fit).observe(stage);

function switchTab(tab) {
  all('[data-tab]').forEach(b => b.classList.toggle('chosen', b.dataset.tab === tab));
  for (const t of ['guide', 'inst', 'data']) $('tab-' + t).hidden = (t !== tab);
  if (tab === 'data') { renderTable(); renderLog(); }
}
all('[data-tab]').forEach(b => b.onclick = () => switchTab(b.dataset.tab));

on('viewFull', () => switchView('full'));
on('viewFocus', () => switchView('focus'));
on('zIn', () => zoom(z * 1.3));
on('zOut', () => zoom(z / 1.3));
on('zFull', fit);
on('fit', fit);
on('toggleSide', () => $('mainGrid').classList.toggle('wide'));
on('btnToggleScope', () => { $('scopeDock').classList.toggle('collapsed'); setTimeout(fit, 30); });

on('power', () => { state.power = !state.power; logAction(state.power ? '打开总电源' : '关闭总电源'); runSim(true); });
on('btnOaPwr', () => { state.oaPower = !state.oaPower; syncInstrumentUI(); runSim(true); });
on('btnDcPwr', () => { state.dcPower = !state.dcPower; syncInstrumentUI(); runSim(true); });
$('supplySel').onchange = e => { state.supplyVolt = +e.target.value; runSim(true); };

on('branch', () => {
  branch = !branch; ar('branch', branch);
  if (!branch) cancel(); else tell('连续分支模式：先选一次起点，再依次点击多个终点。', 'good');
});
on('cancel', () => cancel());
on('undo', () => { if (!undoStack.length) return; redoStack.push(clone(state)); state = undoStack.pop(); cancel(false); commit('已撤销上一步'); });
on('redo', () => { if (!redoStack.length) return; undoStack.push(clone(state)); state = redoStack.pop(); cancel(false); commit('已重做'); });
on('fade', () => ar('fade', svg.classList.toggle('fade')));
on('clear', () => { if (!state.wires.length) return; pushUndo(); state.wires = []; cancel(false); commit('已清空导线'); });
on('wireOnly', () => demoLoad(false));
on('btnDemo', () => demoLoad(true));
on('btnLocate', () => {
  const next = AL.LESSONS[currentLesson].nets.find(n => !bench.connected(n.a, n.b));
  locate(next);
});
on('connections', showConnectionsModal);
on('btnNets', showNetsModal);
on('wList', showWireListModal);
on('btnProbes', showProbesModal);
on('btnFiles', showFilesModal);
on('btnPinout', showPinoutModal);
on('btnHelp', showHelpModal);
on('close', closeDialog);
$('dialog').onclick = e => { if (e.target === $('dialog')) closeDialog(); };
$('lesson').onchange = e => switchLesson(e.target.value);

// DMM mode buttons
all('[data-dmm]').forEach(b => b.onclick = () => {
  state.dmm.mode = b.dataset.dmm;
  if (state.dmm.mode === 'ohm' && state.power) notice('提示：测电阻建议先关闭右上角总电源');
  runSim(true);
});

// DC Signal Source controls
for (const ch of [1, 2]) {
  on(`dc${ch}Range`, () => {
    const d = state['dc' + ch];
    d.range = d.range === 5 ? 0.5 : 5;
    d.val = clamp(d.val, -d.range, d.range);
    syncInstrumentUI(); runSim(true);
  });
  $(`dc${ch}Slider`).oninput = e => {
    state['dc' + ch].val = +e.target.value;
    $(`dc${ch}Num`).value = state['dc' + ch].val;
    runSim(false);
  };
  $(`dc${ch}Num`).onchange = e => {
    const d = state['dc' + ch];
    d.val = clamp(+e.target.value || 0, -d.range, d.range);
    $(`dc${ch}Slider`).value = d.val;
    runSim(true);
  };
}
all('[data-dc]').forEach(wrap => wrap.addEventListener('click', e => {
  const btn = e.target.closest('button[data-v]'); if (!btn) return;
  const ch = +wrap.dataset.dc, v = +btn.dataset.v;
  const d = state['dc' + ch];
  if (Math.abs(v) > d.range) d.range = 5;
  d.val = v;
  syncInstrumentUI(); runSim(true);
}));

// Potentiometer events (delegated)
$('potControls').addEventListener('input', e => {
  const id = e.target.dataset.pot; if (!id) return;
  state.pots[id] = clamp(+e.target.value, 0, 100);
  syncBoardDecor();
  const label = e.target.previousElementSibling.querySelector('span');
  const tot = id === 'POT_100K' ? 100000 : 10000;
  if (label) label.textContent = `${state.pots[id].toFixed(1)}% · ${(Math.max(50, tot * state.pots[id] / 100) / 1000).toFixed(2)} kΩ`;
  runSim(false);
});
$('potControls').addEventListener('click', e => {
  const b = e.target.closest('button[data-pstep]'); if (!b) return;
  const [id, delta] = b.dataset.pstep.split(':');
  state.pots[id] = clamp(+(Number(state.pots[id] ?? 50) + Number(delta)).toFixed(2), 0, 100);
  syncInstrumentUI(); runSim(true);
});

// Function Generator controls
on('btnFgOn', () => { state.fg.on = !state.fg.on; syncInstrumentUI(); runSim(true); });
all('[data-wave]').forEach(b => b.onclick = () => { state.fg.wave = b.dataset.wave; syncInstrumentUI(); runSim(true); });
$('fgFreqSlider').oninput = e => { state.fg.freq = +e.target.value; $('fgFreqNum').value = state.fg.freq; set('fgLcdFreq', state.fg.freq >= 1000 ? `${(state.fg.freq/1000).toFixed(3)} kHz` : `${state.fg.freq.toFixed(1)} Hz`); runSim(false); };
$('fgFreqNum').onchange = e => { state.fg.freq = clamp(+e.target.value || 500, 5, 20000); syncInstrumentUI(); runSim(true); };
$('freqPills').addEventListener('click', e => {
  const b = e.target.closest('button[data-qf]'); if (!b) return;
  state.fg.freq = +b.dataset.qf; state.fg.on = true; syncInstrumentUI(); runSim(true);
});
on('fgAmpMode', () => {
  state.fg.ampMode = state.fg.ampMode === 'vpp' ? 'vrms' : 'vpp';
  syncInstrumentUI(); runSim(true);
});
$('fgAmpSlider').oninput = e => { state.fg.amp = +e.target.value; $('fgAmpNum').value = state.fg.amp; set('fgLcdAmp', `${state.fg.amp.toFixed(3)} ${state.fg.ampMode === 'vrms' ? 'Vrms' : 'Vpp'}`); runSim(false); };
$('fgAmpNum').onchange = e => { state.fg.amp = clamp(+e.target.value || 1, 0.05, 10); syncInstrumentUI(); runSim(true); };
$('fgOffNum').onchange = e => { state.fg.offset = clamp(+e.target.value || 0, -5, 5); syncInstrumentUI(); runSim(true); };

// Scope controls
on('btnAuto', autoScaleScope);
on('btnRun', () => { state.osc.running = !state.osc.running; syncInstrumentUI(); drawScope(); });
$('ch1Scale').onchange = e => { state.osc.ch1Scale = +e.target.value; drawScope(); };
$('ch2Scale').onchange = e => { state.osc.ch2Scale = +e.target.value; drawScope(); };
$('timeDiv').onchange = e => { state.osc.timeDiv = +e.target.value; runSim(true); };
on('ch1Cpl', () => { state.osc.ch1Cpl = state.osc.ch1Cpl === 'DC' ? 'AC' : 'DC'; syncInstrumentUI(); runSim(true); });
on('ch2Cpl', () => { state.osc.ch2Cpl = state.osc.ch2Cpl === 'DC' ? 'AC' : 'DC'; syncInstrumentUI(); runSim(true); });
on('btnCh1En', () => { state.osc.ch1On = !state.osc.ch1On; ar('btnCh1En', state.osc.ch1On); drawScope(); });
on('btnCh2En', () => { state.osc.ch2On = !state.osc.ch2On; ar('btnCh2En', state.osc.ch2On); drawScope(); });
on('btnXY', () => { xyMode = !xyMode; ar('btnXY', xyMode); set('btnXY', xyMode ? 'X-Y 模式' : 'Y-T 时域'); drawScope(); });

// Table & log controls
on('btnCapture', captureReading);
on('btnAutoTable', autoFillTable);
on('btnExportCsv', exportCsv);
on('btnClearLog', () => { logs = []; renderLog(); });
$('tableWrap').addEventListener('change', e => {
  if (e.target.dataset.row != null) { getLessonTableRows()[+e.target.dataset.row] = e.target.value; renderTable(); }
});

// File import
$('fileInput').onchange = async () => {
  const f = $('fileInput').files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data.format !== 'analogbox-v1' || !AL.LESSONS[data.lesson]) throw Error('bad');
    currentLesson = data.lesson;
    state = sanitizeState(data.state);
    state.power = false; // import powered off for safety
    $('lesson').value = currentLesson;
    const l = AL.LESSONS[currentLesson];
    set('goalTitle', l.title); set('goalDesc', l.desc); set('formulaBox', l.formula || '');
    $('schemWrap').innerHTML = l.schematicSvg || '';
    commit('已导入接线 JSON（默认断电，检查后开启电源）');
  } catch (err) {
    openDialog('未能导入', '<p>请选择本模拟电路实验箱导出的 JSON 文件。</p>');
  }
  $('fileInput').value = '';
};

document.addEventListener('keydown', e => {
  if ($('dialog').open || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 'Escape') cancel();
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $(e.shiftKey ? 'redo' : 'undo').click(); }
  else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); $('redo').click(); }
});

// Startup
initLessonSelect();
mountBoard();
try {
  const last = JSON.parse(localStorage.getItem('analogbox.v1.last'));
  if (last && AL.LESSONS[last.lesson]) currentLesson = last.lesson;
} catch (e) {}
switchLesson(currentLesson);
})();
