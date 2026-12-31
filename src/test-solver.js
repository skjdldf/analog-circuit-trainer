'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { AnalogBench, defaultState } = require('./analog-solver.js');

function wireList(pairs) {
  return pairs.map(([a, b]) => ({ a, b }));
}

function makeState(overrides = {}) {
  const base = defaultState();
  return {
    ...base,
    power: true,
    oaPower: true,
    dcPower: true,
    ...overrides,
    dc1: { ...base.dc1, ...(overrides.dc1 || {}) },
    dc2: { ...base.dc2, ...(overrides.dc2 || {}) },
    pots: { ...base.pots, ...(overrides.pots || {}) },
    fg: { ...base.fg, ...(overrides.fg || {}) },
    dmm: { ...base.dmm, ...(overrides.dmm || {}) },
    osc: { ...base.osc, ...(overrides.osc || {}) }
  };
}

describe('AnalogBench MNA solver — core op-amp circuits', () => {
  it('12.1 inverting amplifier gives exact -Rf/R1 gain across DC points', () => {
    const wires = wireList([
      ['DC.OUT1', 'R3_10K.a'],
      ['R3_10K.b', 'OA1.2'],
      ['OA1.2', 'R6_20K.a'],
      ['R6_20K.b', 'OA1.6'],
      ['GND_L', 'R4_6K8.a'],
      ['R4_6K8.b', 'OA1.3'],
      ['OA1.6', 'DMM.V'],
      ['GND_L', 'DMM.COM']
    ]);
    for (const [ui, expected] of [[0.5, -1.0], [1.5, -3.0], [-0.5, 1.0], [-1.5, 3.0]]) {
      const bench = new AnalogBench(makeState({ wires, dc1: { range: 5, val: ui }, dmm: { mode: 'dcv' } }));
      const res = bench.simulate();
      assert.equal(res.errors.length, 0, res.errors.join('; '));
      assert.ok(Math.abs(res.dmmReading.value - expected) < 0.015, `ui=${ui}: got ${res.dmmReading.value}, expected ${expected}`);
    }
  });

  it('12.2 non-inverting amplifier gives exact (1 + Rf/R1) gain', () => {
    const wires = wireList([
      ['GND_L', 'R3_10K.a'],
      ['R3_10K.b', 'OA1.2'],
      ['OA1.2', 'R6_20K.a'],
      ['R6_20K.b', 'OA1.6'],
      ['DC.OUT1', 'R4_6K8.a'],
      ['R4_6K8.b', 'OA1.3'],
      ['OA1.6', 'DMM.V'],
      ['GND_L', 'DMM.COM']
    ]);
    const res = new AnalogBench(makeState({ wires, dc1: { range: 5, val: 1.5 }, dmm: { mode: 'dcv' } })).simulate();
    assert.equal(res.errors.length, 0);
    assert.ok(Math.abs(res.dmmReading.value - 4.5) < 0.02, `got ${res.dmmReading.value}`);
  });

  it('12.3 inverting summer adds two DC inputs accurately', () => {
    const wires = wireList([
      ['DC.OUT1', 'R3_10K.a'], ['R3_10K.b', 'OA1.2'],
      ['DC.OUT2', 'R7_10K.a'], ['R7_10K.b', 'OA1.2'],
      ['OA1.2', 'R8_10K.a'], ['R8_10K.b', 'OA1.6'],
      ['GND_L', 'R5_3K3.a'], ['R5_3K3.b', 'OA1.3'],
      ['OA1.6', 'DMM.V'], ['GND_L', 'DMM.COM']
    ]);
    const res = new AnalogBench(makeState({ wires, dc1: { range: 5, val: -2.0 }, dc2: { range: 5, val: 1.0 } })).simulate();
    assert.equal(res.errors.length, 0);
    assert.ok(Math.abs(res.dmmReading.value - 1.0) < 0.02, `got ${res.dmmReading.value}`);
  });

  it('12.4 difference amplifier works for both 10k and 20k cases', () => {
    const w10 = wireList([
      ['DC.OUT1', 'R3_10K.a'], ['R3_10K.b', 'OA1.2'],
      ['OA1.2', 'R7_10K.a'], ['R7_10K.b', 'OA1.6'],
      ['DC.OUT2', 'R8_10K.a'], ['R8_10K.b', 'OA1.3'],
      ['OA1.3', 'EXT_10K_1.a'], ['EXT_10K_1.b', 'GND_L'],
      ['OA1.6', 'DMM.V'], ['GND_L', 'DMM.COM']
    ]);
    const r1 = new AnalogBench(makeState({ wires: w10, dc1: { range: 5, val: 1.0 }, dc2: { range: 5, val: 0.5 } })).simulate();
    assert.ok(Math.abs(r1.dmmReading.value - (-0.5)) < 0.02, `10k case got ${r1.dmmReading.value}`);

    const w20 = wireList([
      ['DC.OUT1', 'R3_10K.a'], ['R3_10K.b', 'OA1.2'],
      ['OA1.2', 'R6_20K.a'], ['R6_20K.b', 'OA1.6'],
      ['DC.OUT2', 'R8_10K.a'], ['R8_10K.b', 'OA1.3'],
      ['OA1.3', 'EXT_20K.a'], ['EXT_20K.b', 'GND_L'],
      ['OA1.6', 'DMM.V'], ['GND_L', 'DMM.COM']
    ]);
    const r2 = new AnalogBench(makeState({ wires: w20, dc1: { range: 5, val: -1.0 }, dc2: { range: 5, val: 0.5 } })).simulate();
    assert.ok(Math.abs(r2.dmmReading.value - 3.0) < 0.03, `20k case got ${r2.dmmReading.value}`);
  });
});

describe('AnalogBench MNA solver — Review Focus edge & fault modes', () => {
  it('swapped positive feedback (RF on IN+) saturates cleanly near ±Vsat without NaN', () => {
    const wires = wireList([
      ['DC.OUT1', 'R3_10K.a'], ['R3_10K.b', 'OA1.3'],
      ['OA1.3', 'R6_20K.a'], ['R6_20K.b', 'OA1.6'],
      ['GND_L', 'R4_6K8.a'], ['R4_6K8.b', 'OA1.2'],
      ['OA1.6', 'DMM.V'], ['GND_L', 'DMM.COM']
    ]);
    const res = new AnalogBench(makeState({ wires, dc1: { range: 5, val: 0.5 } })).simulate();
    assert.ok(Number.isFinite(res.dmmReading.value), 'must not be NaN/Inf');
    assert.ok(Math.abs(res.dmmReading.value) > 10.0, `expected rail saturation, got ${res.dmmReading.value}`);
  });

  it('shorted DC.OUT1 to GND flags conflict & error without NaN', () => {
    const wires = wireList([
      ['DC.OUT1', 'GND_L'],
      ['DC.OUT1', 'DMM.V'],
      ['GND_L', 'DMM.COM']
    ]);
    const res = new AnalogBench(makeState({ wires, dc1: { range: 5, val: 2.0 } })).simulate();
    assert.ok(res.errors.length > 0, 'expected short-circuit error');
    assert.ok(res.conflicts.length > 0, 'expected conflicted nodes');
    assert.ok(!Number.isNaN(res.dmmReading.value || 0));
  });

  it('ungrounded FG.CH1 emits warning and yields ~0 V signal across load', () => {
    const wires = wireList([
      ['FG.CH1', 'R3_10K.a'], ['R3_10K.b', 'GND_L'],
      ['R3_10K.a', 'OSC.CH1'], ['GND_L', 'OSC.GND']
    ]);
    const res = new AnalogBench(makeState({
      wires,
      fg: { on: true, wave: 'sine', freq: 500, ampMode: 'vpp', amp: 2.0, offset: 0 }
    })).simulate();
    assert.ok(res.warnings.some(w => w.includes('GND') || w.includes('接地')), `expected ground warning, got ${JSON.stringify(res.warnings)}`);
    assert.ok(res.oscData.meas1.vpp < 0.01, `expected near-zero signal without FG.GND, got ${res.oscData.meas1.vpp}`);
  });

  it('unpowered main power or op-amp sub-board power outputs 0 V with warning', () => {
    const wires = wireList([
      ['DC.OUT1', 'R3_10K.a'], ['R3_10K.b', 'OA1.2'],
      ['OA1.2', 'R6_20K.a'], ['R6_20K.b', 'OA1.6'],
      ['GND_L', 'R4_6K8.a'], ['R4_6K8.b', 'OA1.3'],
      ['OA1.6', 'DMM.V'], ['GND_L', 'DMM.COM']
    ]);
    const resOff = new AnalogBench(makeState({ wires, power: false, dc1: { range: 5, val: 1.0 } })).simulate();
    assert.equal(resOff.dmmReading.value, 0);
    const resOaOff = new AnalogBench(makeState({ wires, oaPower: false, dc1: { range: 5, val: 1.0 } })).simulate();
    assert.ok(resOaOff.warnings.some(w => w.includes('电源')), `expected power warning, got ${JSON.stringify(resOaOff.warnings)}`);
    assert.ok(Math.abs(resOaOff.dmmReading.value - (-2.0)) > 2.5, `unpowered OA must not actively amplify to -2V, got ${resOaOff.dmmReading.value}`);
  });

  it('measures resistance via DMM ohm mode when power is off, including pot 0%/100%', () => {
    const w0 = wireList([['POT_10K.0', 'DMM.V'], ['POT_10K.w', 'DMM.COM']]);
    const r0 = new AnalogBench(makeState({ wires: w0, power: false, pots: { POT_10K: 0 }, dmm: { mode: 'ohm' } })).simulate();
    assert.ok(r0.dmmReading.value >= 45 && r0.dmmReading.value <= 55, `0% pot got ${r0.dmmReading.value} ohm`);
    const r100 = new AnalogBench(makeState({ wires: w0, power: false, pots: { POT_10K: 100 }, dmm: { mode: 'ohm' } })).simulate();
    assert.ok(Math.abs(r100.dmmReading.value - 10000) < 100, `100% pot got ${r100.dmmReading.value} ohm`);
  });
});

describe('AnalogBench MNA solver — dynamic, oscillators, and filters', () => {
  it('12.5 integrator converts 500 Hz 1 Vpp square wave to ~1.06 Vpp inverted triangle wave', () => {
    const wires = wireList([
      ['FG.CH1', 'R3_10K.a'], ['R3_10K.b', 'OA1.2'],
      ['FG.GND', 'GND_L'],
      ['OA1.2', 'C2_47N.a'], ['C2_47N.b', 'OA1.6'],
      ['OA1.2', 'R1_100K.a'], ['R1_100K.b', 'OA1.6'],
      ['GND_L', 'R7_10K.a'], ['R7_10K.b', 'OA1.3'],
      ['FG.CH1', 'OSC.CH1'], ['OA1.6', 'OSC.CH2'], ['GND_L', 'OSC.GND']
    ]);
    const res = new AnalogBench(makeState({
      wires,
      fg: { on: true, wave: 'square', freq: 500, ampMode: 'vpp', amp: 1.0, offset: 0 },
      osc: { timeDiv: 0.0005, ch1Cpl: 'DC', ch2Cpl: 'DC' }
    })).simulate();
    assert.ok(res.oscData.meas2.vpp >= 0.90 && res.oscData.meas2.vpp <= 1.15, `got Vpp=${res.oscData.meas2.vpp}`);
    // Verify negative slope when input is positive (inverting integrator)
    let negSlopes = 0, posInputs = 0;
    for (let i = 10; i < res.oscData.t.length - 10; i++) {
      if (res.oscData.ch1[i] > 0.35 && res.oscData.ch1[i - 1] > 0.35) {
        posInputs++;
        if (res.oscData.ch2[i] < res.oscData.ch2[i - 1]) negSlopes++;
      }
    }
    assert.ok(posInputs > 20 && negSlopes / posInputs > 0.9, `expected inverted integration slope (${negSlopes}/${posInputs})`);
  });

  it('12.6 differentiator creates clean alternating spikes without numerical ringing', () => {
    const wires = wireList([
      ['FG.CH1', 'R10_1K.a'], ['R10_1K.b', 'C4_10N.a'], ['C4_10N.b', 'OA1.2'],
      ['FG.GND', 'GND_L'],
      ['OA1.2', 'R3_10K.a'], ['R3_10K.b', 'OA1.6'],
      ['GND_L', 'R7_10K.a'], ['R7_10K.b', 'OA1.3'],
      ['FG.CH1', 'OSC.CH1'], ['OA1.6', 'OSC.CH2'], ['GND_L', 'OSC.GND']
    ]);
    const res = new AnalogBench(makeState({
      wires,
      fg: { on: true, wave: 'square', freq: 500, ampMode: 'vpp', amp: 1.0, offset: 0 },
      osc: { timeDiv: 0.0005 }
    })).simulate();
    assert.ok(res.oscData.meas2.vpp >= 8.0, `expected strong differentiator spikes, got ${res.oscData.meas2.vpp}`);
    // Check no alternating sawtooth sign flips in flat region
    let flips = 0;
    for (let i = 3; i < res.oscData.ch2.length - 3; i++) {
      const d1 = res.oscData.ch2[i] - res.oscData.ch2[i - 1];
      const d2 = res.oscData.ch2[i - 1] - res.oscData.ch2[i - 2];
      if (d1 * d2 < -0.5) flips++;
    }
    assert.ok(flips < 6, `detected numerical ringing (${flips} sharp sign reversals)`);
  });

  it('Fig 12-1 Wien-bridge oscillator sweeps cleanly: off -> pure sine -> flat-top', () => {
    const wienWires = wireList([
      // Positive feedback RC series-parallel (f0 = 338.6 Hz)
      ['OA1.6', 'R3_10K.a'], ['R3_10K.b', 'C2_47N.a'], ['C2_47N.b', 'OA1.3'],
      ['OA1.3', 'R7_10K.a'], ['R7_10K.b', 'GND_L'],
      ['OA1.3', 'C3_47N.a'], ['C3_47N.b', 'GND_L'],
      // Negative feedback: R3=10k (GND->IN-), R4=POT_10K + R5=16k (IN- -> OUT)
      ['GND_L', 'R8_10K.a'], ['R8_10K.b', 'OA1.2'],
      ['OA1.2', 'POT_10K.0'], ['POT_10K.w', 'R2_16K.a'], ['R2_16K.b', 'OA1.6'],
      ['OA1.6', 'OSC.CH1'], ['GND_L', 'OSC.GND']
    ]);

    const low = new AnalogBench(makeState({ wires: wienWires, pots: { POT_10K: 35 }, osc: { timeDiv: 0.001 } })).simulate();
    assert.ok(low.oscData.meas1.vpp < 0.08, `R4=3.5k should not oscillate, got ${low.oscData.meas1.vpp}`);

    const mid = new AnalogBench(makeState({ wires: wienWires, pots: { POT_10K: 42.5 }, osc: { timeDiv: 0.001 } })).simulate();
    assert.ok(mid.oscData.meas1.vpp > 3.5, `R4=4.25k should oscillate strongly, got ${mid.oscData.meas1.vpp}`);
    assert.ok(mid.oscData.meas1.freq >= 320 && mid.oscData.meas1.freq <= 358, `expected ~339 Hz, got ${mid.oscData.meas1.freq}`);
    assert.ok(mid.oscData.meas1.crest >= 1.35 && mid.oscData.meas1.crest <= 1.48, `expected sine crest factor, got ${mid.oscData.meas1.crest}`);

    const high = new AnalogBench(makeState({ wires: wienWires, pots: { POT_10K: 75 }, osc: { timeDiv: 0.001 } })).simulate();
    assert.ok(high.oscData.meas1.vpp > 18.0, `R4=7.5k should saturate, got ${high.oscData.meas1.vpp}`);
    assert.ok(high.oscData.meas1.crest < 1.32, `R4=7.5k should flat-top clip, got crest=${high.oscData.meas1.crest}`);
  });

  it('Fig 12-2 square-triangle generator matches textbook amplitudes & frequencies (both cases)', () => {
    // Verified on textbook Fig 12-2: R2=20k connects uo1 -> A1.IN+, R1 connects uo2 -> A1.IN+
    // Case 1: R1=10k, R2=20k, C=100n, R=POT_10K(100%=10k) -> f0 = 20/(4*10*10*0.1u) = 500 Hz, uo2m = ±(10/20)*Uz
    const w1 = wireList([
      ['GND_L', 'OA1.2'],
      ['OA1.6', 'R10_1K.a'],
      // Bidirectional Zener clamp: two 5.1V zeners back-to-back between uo1 and GND
      ['R10_1K.b', 'DZ1_5V1.k'], ['DZ1_5V1.a', 'DZ2_5V1.a'], ['DZ2_5V1.k', 'GND_L'],
      // Hysteresis feedback to A1.IN+: R2=20k from uo1, R1=10k from uo2
      ['R10_1K.b', 'R6_20K.a'], ['R6_20K.b', 'OA1.3'],
      ['OA2.6', 'R3_10K.a'], ['R3_10K.b', 'OA1.3'],
      // Integrator A2
      ['R10_1K.b', 'POT_10K.0'], ['POT_10K.w', 'OA2.2'],
      ['OA2.2', 'C1_100N.a'], ['C1_100N.b', 'OA2.6'],
      ['GND_L', 'OA2.3'],
      ['R10_1K.b', 'OSC.CH1'], ['OA2.6', 'OSC.CH2'], ['GND_L', 'OSC.GND']
    ]);
    const c1 = new AnalogBench(makeState({ wires: w1, pots: { POT_10K: 100 }, osc: { timeDiv: 0.0005 } })).simulate();
    assert.ok(c1.oscData.meas1.vpp >= 10.6 && c1.oscData.meas1.vpp <= 12.6, `Case1 uo1 Vpp=${c1.oscData.meas1.vpp}`);
    assert.ok(c1.oscData.meas2.vpp >= 5.2 && c1.oscData.meas2.vpp <= 6.6, `Case1 uo2 Vpp=${c1.oscData.meas2.vpp}`);
    assert.ok(c1.oscData.meas1.freq >= 460 && c1.oscData.meas1.freq <= 540, `Case1 f=${c1.oscData.meas1.freq}`);

    // Case 2: R1=20k (EXT_20K) from uo2, R2=20k (R6_20K) from uo1, C=47n (C2_47N), R=10k -> f0 = 20/(4*20*10*0.047u) = 531.9 Hz
    const w2 = wireList([
      ['GND_L', 'OA1.2'],
      ['OA1.6', 'R10_1K.a'],
      ['R10_1K.b', 'DZ1_5V1.k'], ['DZ1_5V1.a', 'DZ2_5V1.a'], ['DZ2_5V1.k', 'GND_L'],
      ['R10_1K.b', 'R6_20K.a'], ['R6_20K.b', 'OA1.3'],
      ['OA2.6', 'EXT_20K.a'], ['EXT_20K.b', 'OA1.3'],
      ['R10_1K.b', 'POT_10K.0'], ['POT_10K.w', 'OA2.2'],
      ['OA2.2', 'C2_47N.a'], ['C2_47N.b', 'OA2.6'],
      ['GND_L', 'OA2.3'],
      ['R10_1K.b', 'OSC.CH1'], ['OA2.6', 'OSC.CH2'], ['GND_L', 'OSC.GND']
    ]);
    const c2 = new AnalogBench(makeState({ wires: w2, pots: { POT_10K: 100 }, osc: { timeDiv: 0.0005 } })).simulate();
    assert.ok(c2.oscData.meas2.vpp >= 10.6 && c2.oscData.meas2.vpp <= 12.6, `Case2 uo2 Vpp=${c2.oscData.meas2.vpp}`);
    assert.ok(c2.oscData.meas1.freq >= 490 && c2.oscData.meas1.freq <= 575, `Case2 f=${c2.oscData.meas1.freq}`);
  });

  it('Fig 12-4 Sallen-Key LPF passes low freq and hits 0.707 Vrms at ~218 Hz', () => {
    const lpf = wireList([
      ['FG.CH1', 'R3_10K.a'], ['R3_10K.b', 'R7_10K.a'], ['R7_10K.b', 'OA1.3'],
      ['R3_10K.b', 'C2_47N.a'], ['C2_47N.b', 'OA1.6'],
      ['OA1.3', 'C3_47N.a'], ['C3_47N.b', 'GND_L'],
      ['OA1.2', 'OA1.6'],
      ['FG.GND', 'GND_L'],
      ['OA1.6', 'DMM.V'], ['GND_L', 'DMM.COM'],
      ['FG.CH1', 'OSC.CH1'], ['OA1.6', 'OSC.CH2'], ['GND_L', 'OSC.GND']
    ]);
    const checkFreq = (f) => new AnalogBench(makeState({
      wires: lpf,
      supplyVolt: 15,
      fg: { on: true, wave: 'sine', freq: f, ampMode: 'vrms', amp: 1.0, offset: 0 },
      dmm: { mode: 'acv' }
    })).simulate().dmmReading.value;

    const u20 = checkFreq(20);
    const u218 = checkFreq(218);
    const u1200 = checkFreq(1200);
    assert.ok(u20 >= 0.98 && u20 <= 1.02, `LPF 20Hz got ${u20}`);
    assert.ok(u218 >= 0.68 && u218 <= 0.735, `LPF 218Hz got ${u218}`);
    assert.ok(u1200 < 0.09, `LPF 1200Hz got ${u1200}`);
  });

  it('Fig 12-5 Sallen-Key HPF blocks low freq and hits 0.707 Vrms at ~526 Hz', () => {
    const hpf = wireList([
      ['FG.CH1', 'C2_47N.a'], ['C2_47N.b', 'C3_47N.a'], ['C3_47N.b', 'OA1.3'],
      ['C2_47N.b', 'R3_10K.a'], ['R3_10K.b', 'OA1.6'],
      ['OA1.3', 'R7_10K.a'], ['R7_10K.b', 'GND_L'],
      ['OA1.2', 'OA1.6'],
      ['FG.GND', 'GND_L'],
      ['OA1.6', 'DMM.V'], ['GND_L', 'DMM.COM'],
      ['FG.CH1', 'OSC.CH1'], ['OA1.6', 'OSC.CH2'], ['GND_L', 'OSC.GND']
    ]);
    const checkFreq = (f) => new AnalogBench(makeState({
      wires: hpf,
      supplyVolt: 15,
      fg: { on: true, wave: 'sine', freq: f, ampMode: 'vrms', amp: 1.0, offset: 0 },
      dmm: { mode: 'acv' }
    })).simulate().dmmReading.value;

    const u300 = checkFreq(300);
    const u526 = checkFreq(526);
    const u5000 = checkFreq(5000);
    assert.ok(u300 >= 0.22 && u300 <= 0.50, `HPF 300Hz got ${u300}`);
    assert.ok(u526 >= 0.68 && u526 <= 0.735, `HPF 526Hz got ${u526}`);
    assert.ok(u5000 >= 0.97 && u5000 <= 1.02, `HPF 5000Hz got ${u5000}`);
  });
});
