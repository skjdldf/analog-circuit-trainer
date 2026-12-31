(function(root) {
'use strict';

const BD = typeof window !== 'undefined' && window.BoardData ? window.BoardData : require('./board-data.js');

const DEFAULT_POTS = {};
for (const p of BD.pots) DEFAULT_POTS[p.id] = p.initial;

function defaultState() {
  return {
    wires: [],
    power: false,
    oaPower: true,
    dcPower: true,
    supplyVolt: 12,
    dc1: { range: 5, val: 0.5 },
    dc2: { range: 5, val: 1.0 },
    pots: { ...DEFAULT_POTS },
    fg: { on: false, wave: 'sine', freq: 500, ampMode: 'vpp', amp: 1.0, offset: 0.0 },
    dmm: { mode: 'dcv' },
    osc: { ch1On: true, ch2On: true, ch1Scale: 1, ch2Scale: 1, ch1Cpl: 'DC', ch2Cpl: 'DC', timeDiv: 0.0005, running: true }
  };
}

class UnionFind {
  constructor() { this.parent = new Map(); }
  find(x) {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let r = x;
    while (this.parent.get(r) !== r) r = this.parent.get(r);
    let cur = x;
    while (cur !== r) {
      const p = this.parent.get(cur);
      this.parent.set(cur, r);
      cur = p;
    }
    return r;
  }
  union(a, b) {
    const ra = this.find(a), rb = this.find(b);
    if (ra !== rb) this.parent.set(rb, ra);
  }
}

// Fast Gaussian elimination with partial pivoting for dense small MNA matrix (typically N <= 35)
function solveLinear(A, b, n) {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let maxRow = i;
    let maxVal = Math.abs(A[i * n + i]);
    for (let r = i + 1; r < n; r++) {
      const v = Math.abs(A[r * n + i]);
      if (v > maxVal) { maxVal = v; maxRow = r; }
    }
    if (maxVal < 1e-18) {
      A[i * n + i] = 1e-12;
      maxVal = 1e-12;
    }
    if (maxRow !== i) {
      for (let c = i; c < n; c++) {
        const tmp = A[i * n + c];
        A[i * n + c] = A[maxRow * n + c];
        A[maxRow * n + c] = tmp;
      }
      const tb = b[i]; b[i] = b[maxRow]; b[maxRow] = tb;
    }
    const diag = A[i * n + i];
    for (let r = i + 1; r < n; r++) {
      const f = A[r * n + i] / diag;
      if (f === 0) continue;
      for (let c = i + 1; c < n; c++) A[r * n + c] -= f * A[i * n + c];
      b[r] -= f * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i * n + c] * x[c];
    const diag = A[i * n + i];
    x[i] = Math.abs(diag) > 1e-18 ? s / diag : 0;
    if (!Number.isFinite(x[i])) x[i] = 0;
  }
  return x;
}

// Evaluate soft-rail op-amp internal voltage u and slope du/dvd
// Monotonic barrier: u + K * r^9 / (1 - r^2) = A0 * vd
function evalOpAmp(vd, Vsat, A0) {
  const K = 280.0;
  const target = A0 * vd;
  if (Math.abs(target) < 0.55 * Vsat) {
    return { u: target, g: A0 };
  }
  const sgn = target >= 0 ? 1 : -1;
  const tAbs = Math.abs(target);
  // Start inside (-1, 1) reliably
  let r = Math.min(0.999995, Math.max(0.05, tAbs / (tAbs + Vsat * 0.15)));
  if (r * Vsat > tAbs) r = Math.min(0.9999, tAbs / Vsat);
  for (let it = 0; it < 12; it++) {
    const omr2 = 1.0 - r * r;
    const r8 = Math.pow(r, 8);
    const r9 = r8 * r;
    const f = Vsat * r + K * r9 / omr2 - tAbs;
    if (Math.abs(f) < 1e-6) break;
    const df = Vsat + K * (9.0 * r8 * omr2 + 2.0 * r9 * r) / (omr2 * omr2);
    let step = f / df;
    // keep r strictly inside (0, 0.999999)
    let rn = r - step;
    if (rn >= 0.999999) rn = 0.5 * (r + 0.999999);
    if (rn <= 0) rn = 0.5 * r;
    r = rn;
  }
  const omr2 = Math.max(1e-12, 1.0 - r * r);
  const r8 = Math.pow(r, 8);
  const dfdr = Vsat + K * (9.0 * r8 * omr2 + 2.0 * r8 * r * r) / (omr2 * omr2);
  const dudvd = (A0 * Vsat) / dfdr;
  return { u: sgn * r * Vsat, g: dudvd };
}

// Smooth diode/Zener I-V with linear continuation beyond knee so Newton never overflows
function evalDiode(vd, isZener, vz = 5.05, rz = 14) {
  const Is = 2.5e-9;
  const nVt = 0.045;
  const vCrit = 0.72;
  let i = 0, g = 1e-12;
  // Forward junction
  if (vd <= vCrit) {
    const e = Math.exp(Math.max(-30, vd / nVt));
    i += Is * (e - 1.0);
    g += (Is / nVt) * e;
  } else {
    const eCrit = Math.exp(vCrit / nVt);
    const gMax = (Is / nVt) * eCrit;
    const iCrit = Is * (eCrit - 1.0);
    i += iCrit + gMax * (vd - vCrit);
    g += gMax;
  }
  // Reverse Zener breakdown (smooth soft-knee around -vz)
  if (isZener) {
    const revVt = 0.06;
    const rev = -vd - vz;
    if (rev > -0.6) {
      // Softplus-like smooth breakdown with asymptotic slope 1/rz
      const u = rev / revVt;
      if (u < 20) {
        const eu = Math.exp(u);
        const soft = Math.log1p(eu) * revVt;
        const dsoft = eu / (1.0 + eu);
        i -= soft / rz;
        g += dsoft / rz;
      } else {
        i -= rev / rz;
        g += 1.0 / rz;
      }
    }
  }
  return { i, g };
}

function clampStep(vNew, vOld, maxDelta) {
  const d = vNew - vOld;
  if (d > maxDelta) return vOld + maxDelta;
  if (d < -maxDelta) return vOld - maxDelta;
  return vNew;
}

// Function generator waveform at time t with realistic 2us edges on square wave to prevent ringing
function evalFgWave(fg, t) {
  if (!fg || !fg.on) return 0;
  const f = Math.max(0.1, Number(fg.freq) || 500);
  const vPeak = fg.ampMode === 'vrms' ? (Number(fg.amp) || 0) * Math.SQRT2 : (Number(fg.amp) || 0) * 0.5;
  const off = Number(fg.offset) || 0;
  const T = 1.0 / f;
  const phase = ((t % T) + T) % T / T; // [0, 1)
  if (fg.wave === 'sine') {
    return off + vPeak * Math.sin(2 * Math.PI * phase);
  } else if (fg.wave === 'triangle') {
    const tri = phase < 0.25 ? 4 * phase : phase < 0.75 ? 2 - 4 * phase : 4 * phase - 4;
    return off + vPeak * tri;
  } else {
    // Square wave with 2us smooth linear edge (or 0.2% of period, whichever smaller)
    const rise = Math.min(0.004, Math.max(0.0005, 2e-6 * f));
    if (phase < rise) return off + vPeak * (2 * phase / rise - 1);
    if (phase < 0.5) return off + vPeak;
    if (phase < 0.5 + rise) return off + vPeak * (1 - 2 * (phase - 0.5) / rise);
    return off - vPeak;
  }
}

function computeMeasurements(arr, tArr, startIdx, endIdx) {
  const n = endIdx - startIdx;
  if (n < 4) return { vpp: 0, vrms: 0, vdc: 0, vmin: 0, vmax: 0, freq: 0, periodMs: 0, crest: 0 };
  let sum = 0, sumSq = 0, vmin = Infinity, vmax = -Infinity;
  for (let i = startIdx; i < endIdx; i++) {
    const v = arr[i];
    sum += v;
    sumSq += v * v;
    if (v < vmin) vmin = v;
    if (v > vmax) vmax = v;
  }
  const vdc = sum / n;
  const vrms = Math.sqrt(sumSq / n);
  const vpp = vmax - vmin;
  const acPeak = Math.max(Math.abs(vmax - vdc), Math.abs(vmin - vdc));
  const acRms = Math.sqrt(Math.max(0, sumSq / n - vdc * vdc));
  const crest = acRms > 0.01 ? acPeak / acRms : 0;

  // Hysteresis rising-edge zero-crossing frequency detection
  let freq = 0, periodMs = 0;
  if (vpp > 0.04) {
    const mid = 0.5 * (vmax + vmin);
    const hyst = Math.max(0.008, vpp * 0.12);
    let armed = arr[startIdx] < mid - hyst;
    const crossings = [];
    for (let i = startIdx + 1; i < endIdx; i++) {
      const v0 = arr[i - 1], v1 = arr[i];
      if (!armed) {
        if (v1 < mid - hyst) armed = true;
      } else if (v1 >= mid && v0 < mid) {
        const frac = (mid - v0) / Math.max(1e-12, v1 - v0);
        crossings.push(tArr[i - 1] + frac * (tArr[i] - tArr[i - 1]));
        armed = false;
      }
    }
    if (crossings.length >= 2) {
      const span = crossings[crossings.length - 1] - crossings[0];
      const periods = crossings.length - 1;
      if (span > 0) {
        const T = span / periods;
        periodMs = T * 1000;
        freq = 1 / T;
      }
    }
  }
  return { vpp, vrms, vdc, vmin, vmax, freq, periodMs, crest };
}

function computePhaseDeg(ch1, ch2, tArr, startIdx, endIdx, freq) {
  if (!freq || freq <= 0) return 0;
  const n = endIdx - startIdx;
  if (n < 10) return 0;
  let m1 = 0, m2 = 0;
  for (let i = startIdx; i < endIdx; i++) { m1 += ch1[i]; m2 += ch2[i]; }
  m1 /= n; m2 /= n;
  // Find rising mid-crossings for both channels and compute phase difference of CH2 relative to CH1
  let s1 = 0, s2 = 0;
  for (let i = startIdx; i < endIdx; i++) {
    s1 += (ch1[i] - m1) ** 2;
    s2 += (ch2[i] - m2) ** 2;
  }
  if (s1 < 1e-6 || s2 < 1e-6) return 0;
  const findCross = (a, mean) => {
    const out = [];
    for (let i = startIdx + 1; i < endIdx; i++) {
      if (a[i - 1] < mean && a[i] >= mean) {
        const frac = (mean - a[i - 1]) / Math.max(1e-12, a[i] - a[i - 1]);
        out.push(tArr[i - 1] + frac * (tArr[i] - tArr[i - 1]));
      }
    }
    return out;
  };
  const c1 = findCross(ch1, m1);
  const c2 = findCross(ch2, m2);
  if (!c1.length || !c2.length) return 0;
  const T = 1 / freq;
  const tRef = c1[Math.floor(c1.length / 2)];
  let bestDt = Infinity;
  for (const t2 of c2) {
    const dt = tRef - t2; // positive when CH2 leads CH1
    if (Math.abs(dt) < Math.abs(bestDt)) bestDt = dt;
  }
  let deg = (bestDt / T) * 360;
  while (deg > 180) deg -= 360;
  while (deg <= -180) deg += 360;
  return deg;
}

class AnalogBench {
  constructor(state) {
    this.state = state || defaultState();
    this.buildTopology();
  }

  buildTopology() {
    const uf = new UnionFind();
    const holes = BD.views.full.holes;
    for (const id of Object.keys(holes)) {
      uf.find(holes[id].group);
      uf.union(id, holes[id].group);
    }
    this.used = new Set();
    for (const w of this.state.wires || []) {
      if (holes[w.a] && holes[w.b]) {
        uf.union(w.a, w.b);
        this.used.add(w.a);
        this.used.add(w.b);
      }
    }
    this.uf = uf;
    this.rootOf = id => uf.find(id);
    this.connected = (a, b) => uf.find(a) === uf.find(b);

    // Assign compact integer node IDs for every electrical root encountered in circuit
    // Node 0 = reference chassis GND
    this.gndRoot = uf.find('GND');
    this.nodeMap = new Map();
    this.nodeMap.set(this.gndRoot, 0);
    let nextId = 1;
    const ensure = id => {
      const r = uf.find(id);
      if (!this.nodeMap.has(r)) this.nodeMap.set(r, nextId++);
      return this.nodeMap.get(r);
    };

    // Always register used holes
    for (const id of this.used) ensure(id);
    // Also register key instrument holes
    for (const id of ['GND_L', 'FG.CH1', 'FG.GND', 'OSC.CH1', 'OSC.CH2', 'OSC.GND', 'DMM.V', 'DMM.COM', 'DC.OUT1', 'DC.OUT2']) ensure(id);

    this.numNodes = nextId; // including node 0 (ground)
    this.n = nextId - 1;    // unknown voltages: indices 0..n-1 map to node 1..n
  }

  _collectDrivers(t, includeFg) {
    const s = this.state;
    const Vsup = Number(s.supplyVolt) === 15 ? 15 : 12;
    const drivers = [];
    if (!s.power) return drivers;

    const add = (id, v, label, isRail = false) => {
      if (this.used.has(id)) drivers.push({ id, node: this.nodeMap.get(this.rootOf(id)), v, label, isRail });
    };
    if (s.dcPower) {
      const clampDc = (ch) => {
        const lim = ch.range === 0.5 ? 0.5 : 5;
        return Math.max(-lim, Math.min(lim, Number(ch.val) || 0));
      };
      add('DC.OUT1', clampDc(s.dc1), 'DC OUT1');
      add('DC.OUT2', clampDc(s.dc2), 'DC OUT2');
    }
    add('PWR.+5V', 5, '+5V', true);
    add('PWR.-5V', -5, '-5V', true);
    add('PWR.+12V', Vsup, `+${Vsup}V`, true);
    add('PWR.-12V', -Vsup, `-${Vsup}V`, true);
    if (s.oaPower) {
      add('+12V_OA', Vsup, `OA +${Vsup}V`, true);
      add('-12V_OA', -Vsup, `OA -${Vsup}V`, true);
    }
    if (includeFg && s.fg && s.fg.on && this.connected('FG.GND', 'GND')) {
      add('FG.CH1', evalFgWave(s.fg, t), 'FG CH1');
    }
    return drivers;
  }

  _checkTopology() {
    const s = this.state;
    const errors = [];
    const warnings = [];
    const conflicts = new Set();

    // Check active drivers shorted to GND or to each other
    const drv = this._collectDrivers(0, true);
    const byNode = new Map();
    byNode.set(0, [{ id: 'GND', label: 'GND' }]);
    for (const d of drv) {
      if (!byNode.has(d.node)) byNode.set(d.node, []);
      byNode.get(d.node).push(d);
    }
    // Check powered op-amp outputs shorted directly to drivers or to each other
    const activeOAs = BD.opamps.filter(o =>
      this.used.has(o.id + '.2') || this.used.has(o.id + '.3') || this.used.has(o.id + '.6')
    );
    if (s.power && s.oaPower) {
      for (const o of activeOAs) {
        if (!this.used.has(o.id + '.6')) continue;
        const nOut = this.nodeMap.get(this.rootOf(o.id + '.6'));
        if (!byNode.has(nOut)) byNode.set(nOut, []);
        byNode.get(nOut).push({ id: o.id + '.6', label: o.id + ' OUT' });
      }
    }
    for (const [node, list] of byNode.entries()) {
      if (list.length > 1) {
        // Ignore identical rail duplicates like +12V_OA and PWR.+12V
        const labels = list.map(x => x.label);
        const allSameVolt = list.every(x => typeof x.v === 'number' && x.v === list[0].v);
        if (allSameVolt && node !== 0) continue;
        errors.push(`输出短路/冲突：${labels.join(' 与 ')} 直接相连`);
        for (const item of list) conflicts.add(item.id);
      }
    }

    if (!s.power) {
      if (s.dmm?.mode !== 'ohm') warnings.push('总电源未开启（右上角电源开关）');
    } else {
      if (activeOAs.length > 0 && !s.oaPower) warnings.push('运放实验板电源开关未打开（±12V 指示灯熄灭）');
      if ((this.used.has('DC.OUT1') || this.used.has('DC.OUT2')) && !s.dcPower) {
        warnings.push('直流信号源开关未打开（ON）');
      }
      if (this.used.has('FG.CH1') && !this.connected('FG.GND', 'GND')) {
        warnings.push('函数信号发生器 FG.GND 尚未接地，未形成闭合回路');
      }
      if (this.used.has('FG.CH1') && !s.fg?.on) {
        warnings.push('函数信号发生器输出 (Output) 当前关闭');
      }
      if (this.used.has('OSC.CH1') || this.used.has('OSC.CH2')) {
        if (!this.connected('OSC.GND', 'GND')) warnings.push('示波器探头地夹 OSC.GND 尚未接地');
      }
      if (this.used.has('DMM.V') && !this.used.has('DMM.COM')) {
        warnings.push('万用表黑表笔 COM 未连接参考端');
      }
      for (const o of activeOAs) {
        if (this.used.has(o.id + '.6') && !this.used.has(o.id + '.2') && !this.used.has(o.id + '.3')) {
          warnings.push(`${o.id} 输入端悬空`);
        }
      }
    }
    return { errors, warnings, conflicts: [...conflicts], activeOAs };
  }

  _activeElements() {
    const s = this.state;
    const node = id => this.nodeMap.get(this.rootOf(id));
    const res = [];
    for (const r of BD.resistors) {
      const a = node(r.id + '.a'), b = node(r.id + '.b');
      if (this.used.has(r.id + '.a') && this.used.has(r.id + '.b') && a !== b) {
        res.push({ a, b, r: r.r });
      }
    }
    for (const p of BD.pots) {
      const u0 = this.used.has(p.id + '.0');
      const uw = this.used.has(p.id + '.w');
      const u2 = this.used.has(p.id + '.2');
      if ((u0 && uw) || (uw && u2) || (u0 && u2)) {
        const pct = Math.max(0, Math.min(100, Number(s.pots?.[p.id] ?? p.initial)));
        const rMin = 50; // 50 ohm contact floor to prevent singular matrix at 0%/100%
        const frac = pct / 100;
        const r0w = Math.max(rMin, p.r * frac);
        const rw2 = Math.max(rMin, p.r * (1 - frac));
        const n0 = node(p.id + '.0'), nw = node(p.id + '.w'), n2 = node(p.id + '.2');
        if (n0 !== nw && (u0 || (u0 && u2))) res.push({ a: n0, b: nw, r: r0w });
        if (nw !== n2 && (u2 || (u0 && u2))) res.push({ a: nw, b: n2, r: rw2 });
        if (!uw && u0 && u2 && n0 !== n2) res.push({ a: n0, b: n2, r: p.r });
      }
    }
    const caps = [];
    for (const c of BD.capacitors) {
      const a = node(c.id + '.a'), b = node(c.id + '.b');
      if (this.used.has(c.id + '.a') && this.used.has(c.id + '.b') && a !== b) {
        caps.push({ id: c.id, a, b, c: c.c });
      }
    }
    const diodes = [];
    for (const z of BD.zeners) {
      const a = node(z.id + '.a'), k = node(z.id + '.k');
      if (this.used.has(z.id + '.a') && this.used.has(z.id + '.k') && a !== k) {
        diodes.push({ a, k, isZener: true, vz: z.vz, rz: z.rz });
      }
    }
    for (const d of BD.diodes) {
      const a = node(d.id + '.a'), k = node(d.id + '.k');
      if (this.used.has(d.id + '.a') && this.used.has(d.id + '.k') && a !== k) {
        diodes.push({ a, k, isZener: false });
      }
    }
    const oas = [];
    for (const o of BD.opamps) {
      const u2 = this.used.has(o.id + '.2'), u3 = this.used.has(o.id + '.3'), u6 = this.used.has(o.id + '.6');
      if (u2 || u3 || u6) {
        oas.push({ id: o.id, np: node(o.id + '.3'), nm: node(o.id + '.2'), no: node(o.id + '.6') });
      }
    }
    return { res, caps, diodes, oas };
  }

  // Solve single linear ohm-meter measurement when power is OFF
  _measureOhm() {
    const node = id => this.nodeMap.get(this.rootOf(id));
    const nPos = node('DMM.V'), nNeg = node('DMM.COM');
    if (!this.used.has('DMM.V') || !this.used.has('DMM.COM')) {
      return { text: 'OL', unit: 'Ω', value: Infinity };
    }
    if (nPos === nNeg) return { text: '0.0', unit: 'Ω', value: 0 };
    const { res } = this._activeElements();
    const n = this.n;
    const A = new Float64Array(n * n);
    const b = new Float64Array(n);
    for (let i = 0; i < n; i++) A[i * n + i] = 1e-12;
    const stampG = (p, q, g) => {
      if (p > 0) A[(p - 1) * n + (p - 1)] += g;
      if (q > 0) A[(q - 1) * n + (q - 1)] += g;
      if (p > 0 && q > 0) { A[(p - 1) * n + (q - 1)] -= g; A[(q - 1) * n + (p - 1)] -= g; }
    };
    for (const r of res) stampG(r.a, r.b, 1 / r.r);
    // Inject test current Itest = 1e-4 A from nNeg to nPos
    const Itest = 1e-4;
    if (nPos > 0) b[nPos - 1] += Itest;
    if (nNeg > 0) b[nNeg - 1] -= Itest;
    const x = solveLinear(A, b, n);
    const vp = nPos > 0 ? x[nPos - 1] : 0;
    const vn = nNeg > 0 ? x[nNeg - 1] : 0;
    const R = (vp - vn) / Itest;
    if (!Number.isFinite(R) || R > 2e7 || R < 0) return { text: 'OL', unit: 'Ω', value: Infinity };
    if (R >= 1e6) return { text: (R / 1e6).toFixed(3), unit: 'MΩ', value: R };
    if (R >= 1e3) return { text: (R / 1e3).toFixed(3), unit: 'kΩ', value: R };
    return { text: R.toFixed(1), unit: 'Ω', value: R };
  }

  _stampAndSolveStep(elem, vPrev, capIeq, oaPrevU, dt, t, theta, useCaps, includeFg, alphaPole = 1.0) {
    const s = this.state;
    const n = this.n;
    const Vsup = Number(s.supplyVolt) === 15 ? 15 : 12;
    const Vsat = Vsup - 1.4; // LM741 typical rail headroom ~1.4V -> ±10.6V on ±12V, ±13.6V on ±15V
    const A0 = 50000;
    const Ro = 75;
    const Go = 1 / Ro;
    const Gin = 1 / 2e6; // LM741 Rin = 2 MΩ
    const Vos = 0.00002; // 20 uV realistic input offset stays strictly linear at v=0 while breaking positive-feedback symmetry
    const Gsrc = 1e4; // 0.1 mΩ stiff ideal voltage source stamp (10000 S -> avoids singular short)
    const oaActive = s.power && s.oaPower;

    const drivers = this._collectDrivers(t, includeFg);
    const v = new Float64Array(vPrev);
    const A = new Float64Array(n * n);
    const b = new Float64Array(n);

    const stampG = (p, q, g) => {
      if (p > 0) A[(p - 1) * n + (p - 1)] += g;
      if (q > 0) A[(q - 1) * n + (q - 1)] += g;
      if (p > 0 && q > 0) { A[(p - 1) * n + (q - 1)] -= g; A[(q - 1) * n + (p - 1)] -= g; }
    };
    const stampI = (p, q, cur) => {
      // Current cur flows from p -> q (leaves p, enters q)
      if (p > 0) b[p - 1] -= cur;
      if (q > 0) b[q - 1] += cur;
    };

    const maxIter = (elem.diodes.length || oaActive) ? 40 : 2;
    let oaOutNow = new Float64Array(elem.oas.length);

    for (let iter = 0; iter < maxIter; iter++) {
      A.fill(0);
      b.fill(0);
      for (let i = 0; i < n; i++) A[i * n + i] = 1e-11; // Gmin

      // Resistors & pots
      for (const r of elem.res) stampG(r.a, r.b, 1 / r.r);

      // Voltage sources (stiff conductance)
      for (const d of drivers) {
        if (d.node > 0) {
          A[(d.node - 1) * n + (d.node - 1)] += Gsrc;
          b[d.node - 1] += Gsrc * d.v;
        }
      }

      // Capacitors (damped trapezoidal companion model)
      if (useCaps && dt > 0) {
        for (let ci = 0; ci < elem.caps.length; ci++) {
          const cap = elem.caps[ci];
          const geq = cap.c / (theta * dt);
          stampG(cap.a, cap.b, geq);
          stampI(cap.a, cap.b, capIeq[ci]);
        }
      }

      // Diodes & Zeners (Newton linearization)
      for (const d of elem.diodes) {
        const va = d.a > 0 ? v[d.a - 1] : 0;
        const vk = d.k > 0 ? v[d.k - 1] : 0;
        const vd = va - vk;
        const { i, g } = evalDiode(vd, d.isZener, d.vz, d.rz);
        stampG(d.a, d.k, g);
        const ieq = i - g * vd;
        stampI(d.a, d.k, ieq);
      }

      // Op-amps (LM741 soft-rail barrier with optional implicit dominant-pole relaxation for DC stability)
      if (oaActive) {
        for (let oi = 0; oi < elem.oas.length; oi++) {
          const o = elem.oas[oi];
          stampG(o.np, o.nm, Gin);
          const vp = o.np > 0 ? v[o.np - 1] : 0;
          const vm = o.nm > 0 ? v[o.nm - 1] : 0;
          const vd = vp - vm + Vos;
          const { u, g } = evalOpAmp(vd, Vsat, A0);
          const up = oaPrevU ? oaPrevU[oi] : 0;
          const uEff = (1 - alphaPole) * up + alphaPole * u;
          const gEff = alphaPole * g;
          oaOutNow[oi] = uEff;
          if (o.no > 0) {
            const rIdx = o.no - 1;
            A[rIdx * n + rIdx] += Go;
            if (o.np > 0) A[rIdx * n + (o.np - 1)] -= Go * gEff;
            if (o.nm > 0) A[rIdx * n + (o.nm - 1)] += Go * gEff;
            b[rIdx] += Go * (uEff - gEff * (vp - vm));
          }
        }
      }

      const x = solveLinear(A, b, n);
      let alpha = 1.0;
      if (oaActive && iter < 14) {
        for (let oi = 0; oi < elem.oas.length; oi++) {
          const o = elem.oas[oi];
          const vp0 = o.np > 0 ? v[o.np - 1] : 0, vm0 = o.nm > 0 ? v[o.nm - 1] : 0;
          const vp1 = o.np > 0 ? x[o.np - 1] : 0, vm1 = o.nm > 0 ? x[o.nm - 1] : 0;
          const vd0 = vp0 - vm0 + Vos, vd1 = vp1 - vm1 + Vos;
          const linLim = 0.5 * Vsat / A0;
          if (vd0 * vd1 < 0 && (Math.abs(vd0) > linLim || Math.abs(vd1) > linLim)) {
            const aCross = Math.abs(vd0) / (Math.abs(vd0) + Math.abs(vd1));
            alpha = Math.min(alpha, Math.max(0.02, Math.min(0.98, aCross)));
          }
        }
      }
      if (elem.diodes.length > 0) {
        for (const d of elem.diodes) {
          const vd0 = (d.a > 0 ? v[d.a - 1] : 0) - (d.k > 0 ? v[d.k - 1] : 0);
          const vd1 = (d.a > 0 ? x[d.a - 1] : 0) - (d.k > 0 ? x[d.k - 1] : 0);
          const jump = Math.abs(vd1 - vd0);
          if (jump > 0.35) alpha = Math.min(alpha, 0.35 / jump);
        }
      }
      let maxDiff = 0, rawDiff = 0;
      for (let i = 0; i < n; i++) {
        const raw = Math.abs(x[i] - v[i]);
        if (raw > rawDiff) rawDiff = raw;
        const nextV = v[i] + alpha * (x[i] - v[i]);
        const diff = Math.abs(nextV - v[i]);
        if (diff > maxDiff) maxDiff = diff;
        v[i] = nextV;
      }
      if (rawDiff < 1e-5) break;
    }

    // Update capacitor companion current eq for next step
    const nextCapIeq = new Float64Array(elem.caps.length);
    if (useCaps && dt > 0) {
      for (let ci = 0; ci < elem.caps.length; ci++) {
        const cap = elem.caps[ci];
        const va = cap.a > 0 ? v[cap.a - 1] : 0;
        const vb = cap.b > 0 ? v[cap.b - 1] : 0;
        const vc = va - vb;
        const geq = cap.c / (theta * dt);
        const iCap = geq * vc + capIeq[ci];
        const alpha = (1 - theta) / theta;
        nextCapIeq[ci] = -geq * vc - alpha * iCap;
      }
    }
    return { v, capIeq: nextCapIeq, oaU: oaOutNow };
  }

  simulate(options = {}) {
    const s = this.state;
    const topo = this._checkTopology();
    const elem = this._activeElements();
    const n = this.n;
    const node = id => this.nodeMap.get(this.rootOf(id));

    const emptyOsc = {
      t: new Float64Array(2),
      ch1: new Float64Array(2),
      ch2: new Float64Array(2),
      meas1: { vpp: 0, vrms: 0, vdc: 0, vmin: 0, vmax: 0, freq: 0, periodMs: 0, crest: 0 },
      meas2: { vpp: 0, vrms: 0, vdc: 0, vmin: 0, vmax: 0, freq: 0, periodMs: 0, crest: 0 },
      phaseDeg: 0
    };

    // Power-off ohmmeter shortcut
    if (!s.power) {
      const nodeStats = {};
      for (const id of Object.keys(BD.views.full.holes)) {
        nodeStats[id] = { vdc: 0, vrms: 0, vpp: 0, vmin: 0, vmax: 0 };
      }
      const dmmReading = s.dmm?.mode === 'ohm' ? this._measureOhm() : { text: '0.000', unit: 'V', value: 0 };
      return { errors: topo.errors, warnings: topo.warnings, conflicts: topo.conflicts, nodeStats, dmmReading, oscData: emptyOsc };
    }

    const fgActive = s.fg && s.fg.on && this.used.has('FG.CH1') && this.connected('FG.GND', 'GND');
    const hasCaps = elem.caps.length > 0;
    const hasActiveOsc = !fgActive && hasCaps && elem.oas.length > 0 && s.oaPower;
    const isDynamic = fgActive || hasActiveOsc;

    // 1. Fast DC operating point (for purely DC circuits OR initial state)
    const zeroV = new Float64Array(n);
    const zeroI = new Float64Array(elem.caps.length);
    const zeroOA = new Float64Array(elem.oas.length);

    if (!isDynamic) {
      // Preceding implicit-pole pseudo-transient (alpha = 2.5e-5) pushes positive-feedback circuits off saddle points cleanly
      let ptV = zeroV, ptOA = zeroOA;
      if (s.power && s.oaPower && elem.oas.length > 0) {
        const alphaPt = 2.5e-5;
        for (let k = 0; k < 45; k++) {
          const step = this._stampAndSolveStep(elem, ptV, zeroI, ptOA, 0, 0, 0.505, false, false, alphaPt);
          ptV = step.v;
          ptOA = step.oaU;
          if (step.oaU.every(u => Math.abs(u) > (Number(s.supplyVolt) === 15 ? 13.0 : 10.0))) break;
        }
      }
      const dc = this._stampAndSolveStep(elem, ptV, zeroI, ptOA, 0, 0, 0.505, false, false, 1.0);
      const nodeStats = {};
      for (const id of Object.keys(BD.views.full.holes)) {
        const nd = node(id);
        const val = nd > 0 ? dc.v[nd - 1] : 0;
        nodeStats[id] = { vdc: val, vrms: Math.abs(val), vpp: 0, vmin: val, vmax: val };
      }
      const nCH1 = node('OSC.CH1'), nCH2 = node('OSC.CH2'), nOG = node('OSC.GND');
      const oscGndOk = this.connected('OSC.GND', 'GND');
      const v1 = this.used.has('OSC.CH1') && oscGndOk ? (nCH1 > 0 ? dc.v[nCH1 - 1] : 0) : 0;
      const v2 = this.used.has('OSC.CH2') && oscGndOk ? (nCH2 > 0 ? dc.v[nCH2 - 1] : 0) : 0;
      const timeDiv = Number(s.osc?.timeDiv) || 0.0005;
      const win = timeDiv * 12;
      const pts = 240;
      const tArr = new Float64Array(pts);
      const ch1 = new Float64Array(pts);
      const ch2 = new Float64Array(pts);
      for (let i = 0; i < pts; i++) {
        tArr[i] = (i / (pts - 1)) * win;
        ch1[i] = s.osc?.ch1Cpl === 'AC' ? 0 : v1;
        ch2[i] = s.osc?.ch2Cpl === 'AC' ? 0 : v2;
      }
      const dmmV = this._computeDmm(nodeStats, node);
      return {
        errors: topo.errors, warnings: topo.warnings, conflicts: topo.conflicts,
        nodeStats, dmmReading: dmmV,
        oscData: {
          t: tArr, ch1, ch2,
          meas1: computeMeasurements(ch1, tArr, 0, pts),
          meas2: computeMeasurements(ch2, tArr, 0, pts),
          phaseDeg: 0
        }
      };
    }

    // 2. Dynamic transient simulation (adaptive timestep & warm-up)
    const minC = elem.caps.reduce((m, c) => Math.min(m, c.c), 1e-3);
    const hasSmallCapEdge = fgActive && s.fg.wave === 'square' && minC <= 20e-9;
    const theta = hasSmallCapEdge ? 0.65 : 0.505; // Gear-like damping on fast diff spikes; near-undamped for oscillators/filters
    let fRef = fgActive ? Math.max(5, Number(s.fg.freq) || 500) : 380;
    let dt, totalTime, sampleStart, statStart;

    if (fgActive) {
      const T = 1 / fRef;
      dt = hasSmallCapEdge ? Math.min(2.5e-6, T / 400) : Math.min(T / 140, 2.5e-4);
      // Ensure enough settling cycles for low/high pass filters & integrators
      const warmCycles = fRef < 60 ? 5 : fRef < 300 ? 7 : 10;
      const screenSpan = Math.max(T * 2.5, Math.min(T * 6, (Number(s.osc?.timeDiv) || 0.0005) * 12));
      const nPer = Math.max(2, Math.floor(screenSpan / T));
      totalTime = warmCycles * T + Math.max(screenSpan, nPer * T);
      sampleStart = totalTime - Math.max(screenSpan, nPer * T);
      statStart = totalTime - nPer * T; // exact integer-period RMS window
      // Cap total steps cleanly for instant interactive UI
      const estSteps = Math.ceil(totalTime / dt);
      if (estSteps > 12000) {
        dt = totalTime / 12000;
      }
    } else {
      // Autonomous oscillator (Wien-bridge / Square-Triangle generator)
      dt = minC <= 50e-9 ? 10e-6 : 16e-6;
      totalTime = hasActiveOsc ? 0.14 : 0.04;
      if (elem.diodes.length === 0 && elem.oas.length === 1) {
        dt = 14e-6;
        totalTime = 0.24;
      }
      const screenSpan = Math.min(0.018, Math.max(0.006, (Number(s.osc?.timeDiv) || 0.001) * 12));
      sampleStart = totalTime - screenSpan;
      statStart = sampleStart;
    }

    const totalSteps = Math.max(100, Math.ceil(totalTime / dt));
    let v = new Float64Array(n);
    let capIeq = new Float64Array(elem.caps.length);
    let oaU = new Float64Array(elem.oas.length);

    // Inject tiny deterministic startup perturbation for autonomous oscillators
    if (hasActiveOsc) {
      for (let i = 0; i < n; i++) v[i] = ((i % 2 === 0 ? 1 : -1) * 0.05) * (1 + (i % 3) * 0.3);
      for (let ci = 0; ci < elem.caps.length; ci++) {
        const cap = elem.caps[ci];
        const geq = cap.c / (theta * dt);
        const va = cap.a > 0 ? v[cap.a - 1] : 0;
        const vb = cap.b > 0 ? v[cap.b - 1] : 0;
        capIeq[ci] = -geq * (va - vb);
      }
    }

    const nCH1 = node('OSC.CH1'), nCH2 = node('OSC.CH2');
    const oscGndOk = this.connected('OSC.GND', 'GND');
    const ch1Live = this.used.has('OSC.CH1') && oscGndOk;
    const ch2Live = this.used.has('OSC.CH2') && oscGndOk;

    // Collect downsampled screen trace (target ~480..700 points)
    const rawT = [], raw1 = [], raw2 = [];
    const stride = Math.max(1, Math.floor(((totalTime - sampleStart) / dt) / 600));
    const statSum = new Float64Array(n);
    const statSq = new Float64Array(n);
    const statMin = new Float64Array(n); statMin.fill(Infinity);
    const statMax = new Float64Array(n); statMax.fill(-Infinity);
    let statCnt = 0;

    // Track exact-window full-res arrays for precise frequency/spike measurements on last portion
    const measT = [], meas1 = [], meas2 = [];

    for (let step = 0; step <= totalSteps; step++) {
      const t = step * dt;
      const out = this._stampAndSolveStep(elem, v, capIeq, oaU, dt, t, theta, hasCaps, fgActive);
      v = out.v;
      capIeq = out.capIeq;
      oaU = out.oaU;

      if (t >= sampleStart) {
        const v1 = ch1Live ? (nCH1 > 0 ? v[nCH1 - 1] : 0) : 0;
        const v2 = ch2Live ? (nCH2 > 0 ? v[nCH2 - 1] : 0) : 0;
        if ((step % stride) === 0) {
          rawT.push(t - sampleStart);
          raw1.push(v1);
          raw2.push(v2);
        }
        if (t >= statStart) {
          measT.push(t - statStart);
          meas1.push(v1);
          meas2.push(v2);
          for (let i = 0; i < n; i++) {
            const val = v[i];
            statSum[i] += val;
            statSq[i] += val * val;
            if (val < statMin[i]) statMin[i] = val;
            if (val > statMax[i]) statMax[i] = val;
          }
          statCnt++;
        }
      }
    }

    const nodeStats = {};
    for (const id of Object.keys(BD.views.full.holes)) {
      const nd = node(id);
      if (nd === 0 || statCnt === 0) {
        nodeStats[id] = { vdc: 0, vrms: 0, vpp: 0, vmin: 0, vmax: 0 };
      } else {
        const i = nd - 1;
        const vdc = statSum[i] / statCnt;
        const vrms = Math.sqrt(statSq[i] / statCnt);
        nodeStats[id] = { vdc, vrms, vpp: statMax[i] - statMin[i], vmin: statMin[i], vmax: statMax[i] };
      }
    }

    // Apply AC coupling offset removal only for display traces if selected
    const tArr = Float64Array.from(rawT);
    const ch1Arr = Float64Array.from(raw1);
    const ch2Arr = Float64Array.from(raw2);
    const m1 = computeMeasurements(meas1, measT, 0, measT.length);
    const m2 = computeMeasurements(meas2, measT, 0, measT.length);

    if (s.osc?.ch1Cpl === 'AC') for (let i = 0; i < ch1Arr.length; i++) ch1Arr[i] -= m1.vdc;
    if (s.osc?.ch2Cpl === 'AC') for (let i = 0; i < ch2Arr.length; i++) ch2Arr[i] -= m2.vdc;

    // Trigger align display start on CH1 rising crossing (or CH2 if CH1 idle) so waveforms stay rock-steady
    const trigArr = m1.vpp > 0.08 ? ch1Arr : ch2Arr;
    const trigMid = m1.vpp > 0.08 ? (s.osc?.ch1Cpl === 'AC' ? 0 : 0.5 * (m1.vmax + m1.vmin)) : 0.5 * (m2.vmax + m2.vmin);
    let trigIdx = 0;
    for (let i = 1; i < Math.floor(trigArr.length * 0.45); i++) {
      if (trigArr[i - 1] < trigMid && trigArr[i] >= trigMid) { trigIdx = i; break; }
    }
    const tAligned = tArr.subarray(trigIdx).map(x => x - tArr[trigIdx]);
    const c1Aligned = ch1Arr.subarray(trigIdx);
    const c2Aligned = ch2Arr.subarray(trigIdx);

    const phaseDeg = computePhaseDeg(meas1, meas2, measT, 0, measT.length, m1.freq || m2.freq);
    const dmmReading = this._computeDmm(nodeStats, node);

    return {
      errors: topo.errors, warnings: topo.warnings, conflicts: topo.conflicts,
      nodeStats, dmmReading,
      oscData: { t: tAligned, ch1: c1Aligned, ch2: c2Aligned, meas1: m1, meas2: m2, phaseDeg }
    };
  }

  _computeDmm(nodeStats) {
    const s = this.state;
    const mode = s.dmm?.mode || 'dcv';
    if (mode === 'ohm') return { text: 'Err', unit: '断电测', value: NaN };
    if (!this.used.has('DMM.V') || !this.used.has('DMM.COM')) {
      return { text: '0.000', unit: 'V', value: 0 };
    }
    const sv = nodeStats['DMM.V'] || { vdc: 0, vrms: 0 };
    const sc = nodeStats['DMM.COM'] || { vdc: 0, vrms: 0 };
    if (mode === 'dcv') {
      const val = sv.vdc - sc.vdc;
      const sign = val < -0.0005 ? '-' : '';
      return { text: sign + Math.abs(val).toFixed(3), unit: 'V DC', value: val };
    } else {
      // AC true RMS relative to COM (if COM is GND, use exact vrms)
      const val = Math.sqrt(Math.max(0, Math.pow(sv.vrms - sc.vrms, 2)));
      const useVal = this.connected('DMM.COM', 'GND') ? Math.sqrt(Math.max(0, sv.vrms * sv.vrms - sv.vdc * sv.vdc)) : val;
      return { text: useVal.toFixed(3), unit: 'V AC', value: useVal };
    }
  }
}

const api = { AnalogBench, defaultState, evalFgWave };
root.AnalogSolver = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
