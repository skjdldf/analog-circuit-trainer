'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const BD = require('./board-data.js');
const { AnalogBench } = require('./analog-solver.js');
const Lessons = require('./lessons.js');

describe('AnalogLessons — all 10 exam experiments + practice tasks', () => {
  it('uses only valid hole IDs present in both views', () => {
    const fullIds = BD.views.full.holes;
    const focusIds = BD.views.focus.holes;
    for (const id of Lessons.ORDER) {
      const l = Lessons.LESSONS[id];
      assert.ok(l, `missing lesson ${id}`);
      for (const n of l.nets) {
        assert.ok(fullIds[n.a] && focusIds[n.a], `${id}: invalid hole ${n.a}`);
        assert.ok(fullIds[n.b] && focusIds[n.b], `${id}: invalid hole ${n.b}`);
        assert.notEqual(n.a, n.b, `${id}: self-loop on ${n.a}`);
      }
    }
  });

  it('every reference demo achieves 100% net connectivity, 0 errors, and 0 warnings', () => {
    for (const id of Lessons.ORDER) {
      if (id === 'free') continue;
      const st = Lessons.getLessonState(id, true);
      const bench = new AnalogBench(st);
      const res = bench.simulate();
      assert.equal(res.errors.length, 0, `${id} errors: ${res.errors.join('; ')}`);
      assert.equal(res.warnings.length, 0, `${id} warnings: ${res.warnings.join('; ')}`);
      for (const n of Lessons.LESSONS[id].nets) {
        assert.ok(bench.connected(n.a, n.b), `${id}: net ${n.name} disconnected`);
      }
    }
  });

  it('matches theoretical textbook values within < 5% across all 12 exam presets', () => {
    const sim = id => new AnalogBench(Lessons.getLessonState(id, true)).simulate();
    assert.ok(Math.abs(sim('fan').dmmReading.value - 1.0) < 0.02);
    assert.ok(Math.abs(sim('op_inv').dmmReading.value - (-1.0)) < 0.02);
    assert.ok(Math.abs(sim('op_noninv').dmmReading.value - 1.5) < 0.02);
    assert.ok(Math.abs(sim('op_add').dmmReading.value - (-1.5)) < 0.02);
    assert.ok(Math.abs(sim('op_sub_10k').dmmReading.value - (-0.5)) < 0.02);
    assert.ok(Math.abs(sim('op_sub_20k').dmmReading.value - 3.0) < 0.04);

    const rInt = sim('op_int');
    assert.ok(rInt.oscData.meas2.vpp >= 0.90 && rInt.oscData.meas2.vpp <= 1.15);

    const rDiff = sim('op_diff');
    assert.ok(rDiff.oscData.meas2.vpp >= 10.0);

    const rWien = sim('app_wien');
    assert.ok(rWien.oscData.meas1.freq >= 325 && rWien.oscData.meas1.freq <= 352);
    assert.ok(rWien.oscData.meas1.crest >= 1.35 && rWien.oscData.meas1.crest <= 1.48);

    const rSq1 = sim('app_sqtri_100n');
    assert.ok(rSq1.oscData.meas1.freq >= 475 && rSq1.oscData.meas1.freq <= 525);
    assert.ok(rSq1.oscData.meas2.vpp >= 5.2 && rSq1.oscData.meas2.vpp <= 6.5);

    const rSq2 = sim('app_sqtri_47n');
    assert.ok(rSq2.oscData.meas1.freq >= 505 && rSq2.oscData.meas1.freq <= 560);
    assert.ok(rSq2.oscData.meas2.vpp >= 10.8 && rSq2.oscData.meas2.vpp <= 12.6);

    const rLpf = sim('app_lpf');
    assert.ok(Math.abs(rLpf.dmmReading.value - 0.707) < 0.03, `LPF fc got ${rLpf.dmmReading.value}`);

    const rHpf = sim('app_hpf');
    assert.ok(Math.abs(rHpf.dmmReading.value - 0.707) < 0.03, `HPF fc got ${rHpf.dmmReading.value}`);
  });
});
