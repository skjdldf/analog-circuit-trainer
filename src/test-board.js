'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const BoardData = require('./board-data.js');

describe('BoardData inventory & dual-view geometry', () => {
  it('defines identical hole IDs in both full and focus views', () => {
    const fullIds = Object.keys(BoardData.views.full.holes).sort();
    const focusIds = Object.keys(BoardData.views.focus.holes).sort();
    assert.deepEqual(fullIds, focusIds);
    assert.ok(fullIds.length >= 115, `expected >= 115 holes, got ${fullIds.length}`);
  });

  it('matches PDF op-amp board component inventory 100%', () => {
    const ids = BoardData.views.full.holes;
    const expectedRes = [
      ['R1_100K', 100000], ['R2_16K', 16000], ['R3_10K', 10000], ['R4_6K8', 6800], ['R5_3K3', 3300],
      ['R6_20K', 20000], ['R7_10K', 10000], ['R8_10K', 10000], ['R9_5K1', 5100], ['R10_1K', 1000],
      ['R11_1K', 1000], ['R12_1K', 1000],
      ['EXT_20K', 20000], ['EXT_10K_1', 10000], ['EXT_10K_2', 10000]
    ];
    for (const [name, val] of expectedRes) {
      const comp = BoardData.resistors.find(r => r.id === name);
      assert.ok(comp, `missing resistor ${name}`);
      assert.equal(comp.r, val);
      assert.ok(ids[name + '.a'] && ids[name + '.b']);
    }
    const expectedCaps = [
      ['C1_100N', 100e-9], ['C2_47N', 47e-9], ['C3_47N', 47e-9], ['C4_10N', 10e-9]
    ];
    for (const [name, val] of expectedCaps) {
      const comp = BoardData.capacitors.find(c => c.id === name);
      assert.ok(comp, `missing capacitor ${name}`);
      assert.ok(Math.abs(comp.c - val) < 1e-12);
      assert.ok(ids[name + '.a'] && ids[name + '.b']);
    }
    assert.deepEqual(BoardData.zeners.map(z => z.id), ['DZ1_5V1', 'DZ2_5V1']);
    assert.deepEqual(BoardData.diodes.map(d => d.id), ['D1_4148', 'D2_4148']);
    assert.deepEqual(BoardData.opamps.map(o => o.id), ['OA1', 'OA2', 'OA3', 'OA4']);
    for (const o of BoardData.opamps) {
      for (const p of ['1', '5', '2', '3', '6']) assert.ok(ids[`${o.id}.${p}`]);
    }
    for (const pot of ['POT_100K', 'POT_10K', 'TOP_POT_100K', 'TOP_POT_10K', 'TOP_POT_1K']) {
      assert.ok(BoardData.pots.find(p => p.id === pot));
      for (const s of ['0', 'w', '2']) assert.ok(ids[`${pot}.${s}`]);
    }
    for (const inst of ['FG.CH1', 'FG.GND', 'OSC.CH1', 'OSC.CH2', 'OSC.GND', 'DMM.V', 'DMM.COM', 'DC.OUT1', 'DC.OUT2']) {
      assert.ok(ids[inst], `missing instrument jack ${inst}`);
    }
    for (let h = 1; h <= 4; h++) {
      for (let k = 0; k < 4; k++) assert.ok(ids[`HUB${h}.${k}`], `missing HUB${h}.${k}`);
    }
  });

  it('has no overlapping holes in either view (min center distance >= 12 px)', () => {
    for (const viewName of ['full', 'focus']) {
      const view = BoardData.views[viewName];
      const entries = Object.entries(view.holes);
      for (let i = 0; i < entries.length; i++) {
        const [idA, a] = entries[i];
        assert.ok(a.x >= 0 && a.x <= view.width && a.y >= 0 && a.y <= view.height, `${viewName}:${idA} out of bounds`);
        for (let j = i + 1; j < entries.length; j++) {
          const [idB, b] = entries[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          assert.ok(d >= 12, `${viewName}: ${idA} and ${idB} too close (${d.toFixed(1)} px)`);
        }
      }
    }
  });

  it('places all internal GND terminals in the same electrical group', () => {
    const gndIds = ['GND_L', 'GND_R', 'HOOK_G1', 'HOOK_G2', 'PWR.GND', 'PWR.GND2'];
    for (const id of gndIds) {
      assert.equal(BoardData.groups[id], 'GND', `${id} should be in GND group`);
    }
    for (let h = 1; h <= 4; h++) {
      for (let k = 0; k < 4; k++) {
        assert.equal(BoardData.groups[`HUB${h}.${k}`], `HUB${h}`);
      }
    }
  });
});
