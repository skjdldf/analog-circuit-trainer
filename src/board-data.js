(function(root) {
'use strict';

// Exact calibrated hole coordinates for the 1600x1120 full physical box view
const FULL_COORDS = {
  'R1_100K.a': [876.6, 613.6], 'R1_100K.b': [943.9, 613.6],
  'R2_16K.a':  [876.6, 653.0], 'R2_16K.b':  [943.9, 653.0],
  'R3_10K.a':  [876.6, 692.5], 'R3_10K.b':  [943.9, 692.5],
  'R4_6K8.a':  [876.6, 731.9], 'R4_6K8.b':  [943.9, 731.9],
  'R5_3K3.a':  [876.6, 771.3], 'R5_3K3.b':  [943.9, 771.3],

  'R6_20K.a':  [984.9, 613.6], 'R6_20K.b':  [1052.2, 613.6],
  'R7_10K.a':  [984.9, 653.0], 'R7_10K.b':  [1052.2, 653.0],
  'R8_10K.a':  [984.9, 692.5], 'R8_10K.b':  [1052.2, 692.5],
  'R9_5K1.a':  [984.9, 731.9], 'R9_5K1.b':  [1052.2, 731.9],
  'R10_1K.a':  [984.9, 771.3], 'R10_1K.b':  [1052.2, 771.3],

  'C1_100N.a': [1091.7, 613.6], 'C1_100N.b': [1158.2, 613.6],
  'C2_47N.a':  [1091.7, 653.0], 'C2_47N.b':  [1158.2, 653.0],
  'C3_47N.a':  [1091.7, 692.5], 'C3_47N.b':  [1158.2, 692.5],
  'C4_10N.a':  [1091.7, 731.9], 'C4_10N.b':  [1158.2, 731.9],
  'R11_1K.a':  [1091.7, 771.3], 'R11_1K.b':  [1158.2, 771.3],

  'DZ1_5V1.k': [1197.7, 613.6], 'DZ1_5V1.a': [1264.3, 613.6],
  'DZ2_5V1.k': [1197.7, 653.0], 'DZ2_5V1.a': [1264.3, 653.0],
  'D1_4148.k': [1197.7, 692.5], 'D1_4148.a': [1264.3, 692.5],
  'D2_4148.k': [1197.7, 731.9], 'D2_4148.a': [1264.3, 731.9],
  'R12_1K.a':  [1197.7, 771.3], 'R12_1K.b':  [1264.3, 771.3],

  'POT_100K.0': [1305.3, 627.5], 'POT_100K.w': [1305.3, 653.0], 'POT_100K.2': [1305.3, 679.3],
  'POT_10K.0':  [1305.3, 712.6], 'POT_10K.w':  [1305.3, 742.0], 'POT_10K.2':  [1305.3, 771.3],

  '+12V_OA': [1422.9, 614.3], '-12V_OA': [1422.9, 692.5],
  'HOOK_G1': [834.8, 672.3],  'HOOK_G2': [834.8, 770.6],
  'GND_L':   [834.8, 925.3],  'GND_R':   [1422.9, 925.3],

  'OA1.1': [872.0, 810.8], 'OA1.5': [902.9, 810.8], 'OA1.2': [834.8, 848.7], 'OA1.3': [834.8, 891.2], 'OA1.6': [943.1, 870.0],
  'OA2.1': [1032.9, 810.8], 'OA2.5': [1063.9, 810.8], 'OA2.2': [995.8, 848.7], 'OA2.3': [995.8, 891.2], 'OA2.6': [1104.1, 870.0],
  'OA3.1': [1193.8, 810.8], 'OA3.5': [1224.8, 810.8], 'OA3.2': [1156.7, 848.7], 'OA3.3': [1156.7, 891.2], 'OA3.6': [1265.0, 870.0],
  'OA4.1': [1354.8, 810.8], 'OA4.5': [1385.7, 810.8], 'OA4.2': [1317.6, 848.7], 'OA4.3': [1317.6, 891.2], 'OA4.6': [1426.0, 870.0],

  'PWR.+5V':  [236.5, 73.0],  'PWR.GND':  [236.7, 120.6], 'PWR.-5V':  [237.2, 158.5],
  'PWR.+12V': [302.0, 73.0],  'PWR.GND2': [301.4, 120.6], 'PWR.-12V': [302.0, 158.5],
  'DC.OUT1':  [723.6, 88.0],  'DC.OUT2':  [723.1, 152.2],

  'TOP_POT_100K.0': [779.3, 158.0], 'TOP_POT_100K.w': [807.9, 158.3], 'TOP_POT_100K.2': [836.7, 158.7],
  'TOP_POT_10K.0':  [868.4, 158.7], 'TOP_POT_10K.w':  [897.3, 158.8], 'TOP_POT_10K.2':  [925.2, 159.6],
  'TOP_POT_1K.0':   [956.8, 159.4], 'TOP_POT_1K.w':   [985.2, 159.4], 'TOP_POT_1K.2':   [1013.1, 159.3],

  'EXT_10K_1.a': [186.9, 619.0], 'EXT_10K_1.b': [254.3, 618.4],
  'EXT_10K_2.a': [186.9, 657.8], 'EXT_10K_2.b': [254.8, 657.8],

  'HUB1.0': [1063.9, 70.6],  'HUB1.1': [1110.3, 70.6],  'HUB1.2': [1155.2, 70.6],  'HUB1.3': [1200.8, 70.6],
  'HUB2.0': [1063.9, 114.0], 'HUB2.1': [1110.3, 114.0], 'HUB2.2': [1155.2, 114.0], 'HUB2.3': [1200.8, 114.0],
  'HUB3.0': [1063.9, 158.0], 'HUB3.1': [1110.3, 158.0], 'HUB3.2': [1155.2, 158.0], 'HUB3.3': [1200.8, 158.0],

  'FG.CH1':  [268.0, 1044.0], 'FG.GND':  [348.0, 1044.0],
  'DMM.V':   [538.0, 1044.0], 'DMM.COM': [622.0, 1044.0],
  'OSC.CH1': [954.0, 1044.0], 'OSC.CH2': [1038.0, 1044.0], 'OSC.GND': [1122.0, 1044.0],
  'EXT_20K.a': [1244.0, 1026.0], 'EXT_20K.b': [1384.0, 1026.0],
  'HUB4.0': [1424.0, 1046.0], 'HUB4.1': [1464.0, 1046.0], 'HUB4.2': [1504.0, 1046.0], 'HUB4.3': [1544.0, 1046.0]
};

// Crisp vector SVG focus view (1280 x 760)
const FOCUS_COORDS = {};
// Main Op-Amp Experimental Board (x: 24..952, y: 20..610)
const fCols = [[94, 212], [260, 378], [426, 544], [592, 710]];
const fRows = [78, 140, 202, 264, 326];
const colSpecs = [
  ['R1_100K', 'R2_16K', 'R3_10K', 'R4_6K8', 'R5_3K3'],
  ['R6_20K', 'R7_10K', 'R8_10K', 'R9_5K1', 'R10_1K'],
  ['C1_100N', 'C2_47N', 'C3_47N', 'C4_10N', 'R11_1K'],
  ['DZ1_5V1', 'DZ2_5V1', 'D1_4148', 'D2_4148', 'R12_1K']
];
for (let c = 0; c < 4; c++) {
  for (let r = 0; r < 5; r++) {
    const id = colSpecs[c][r];
    const isD = (c === 3 && r < 4);
    FOCUS_COORDS[id + (isD ? '.k' : '.a')] = [fCols[c][0], fRows[r]];
    FOCUS_COORDS[id + (isD ? '.a' : '.b')] = [fCols[c][1], fRows[r]];
  }
}
FOCUS_COORDS['HOOK_G1'] = [54, 170];
FOCUS_COORDS['HOOK_G2'] = [54, 326];
FOCUS_COORDS['POT_100K.0'] = [772, 92];
FOCUS_COORDS['POT_100K.w'] = [772, 138];
FOCUS_COORDS['POT_100K.2'] = [772, 184];
FOCUS_COORDS['POT_10K.0']  = [772, 238];
FOCUS_COORDS['POT_10K.w']  = [772, 282];
FOCUS_COORDS['POT_10K.2']  = [772, 326];
FOCUS_COORDS['+12V_OA'] = [910, 92];
FOCUS_COORDS['-12V_OA'] = [910, 210];
FOCUS_COORDS['GND_L']   = [62, 578];
FOCUS_COORDS['GND_R']   = [900, 578];

// 4x uA741 sockets (well spaced across x: 112..896, y: 404..544)
const fOaBaseX = [120, 336, 552, 768];
for (let i = 0; i < 4; i++) {
  const n = i + 1;
  const bx = fOaBaseX[i];
  FOCUS_COORDS[`OA${n}.1`] = [bx + 30, 404];
  FOCUS_COORDS[`OA${n}.5`] = [bx + 76, 404];
  FOCUS_COORDS[`OA${n}.2`] = [bx - 14, 454];
  FOCUS_COORDS[`OA${n}.3`] = [bx - 14, 514];
  FOCUS_COORDS[`OA${n}.6`] = [bx + 122, 484];
}

// Right-side panel: Borrowed Neighbor Elements + On-Board Power/DC Source + Bridge Hubs (x: 968..1258, y: 20..610)
FOCUS_COORDS['PWR.+12V'] = [1014, 92];
FOCUS_COORDS['PWR.GND2'] = [1014, 134];
FOCUS_COORDS['PWR.-12V'] = [1014, 176];
FOCUS_COORDS['PWR.+5V']  = [1082, 92];
FOCUS_COORDS['PWR.GND']  = [1082, 134];
FOCUS_COORDS['PWR.-5V']  = [1082, 176];
FOCUS_COORDS['DC.OUT1']  = [1182, 98];
FOCUS_COORDS['DC.OUT2']  = [1182, 166];

FOCUS_COORDS['EXT_20K.a']   = [1016, 260]; FOCUS_COORDS['EXT_20K.b']   = [1198, 260];
FOCUS_COORDS['EXT_10K_1.a'] = [1016, 306]; FOCUS_COORDS['EXT_10K_1.b'] = [1198, 306];
FOCUS_COORDS['EXT_10K_2.a'] = [1016, 352]; FOCUS_COORDS['EXT_10K_2.b'] = [1198, 352];

// Top potentiometers (extra spare pots on right side card)
FOCUS_COORDS['TOP_POT_100K.0'] = [1006, 418]; FOCUS_COORDS['TOP_POT_100K.w'] = [1040, 418]; FOCUS_COORDS['TOP_POT_100K.2'] = [1074, 418];
FOCUS_COORDS['TOP_POT_10K.0']  = [1132, 418]; FOCUS_COORDS['TOP_POT_10K.w']  = [1166, 418]; FOCUS_COORDS['TOP_POT_10K.2']  = [1200, 418];
FOCUS_COORDS['TOP_POT_1K.0']   = [1066, 462]; FOCUS_COORDS['TOP_POT_1K.w']   = [1106, 462]; FOCUS_COORDS['TOP_POT_1K.2']   = [1146, 462];

// 4 multi-hole bridge hubs (HUB1..HUB4)
for (let h = 0; h < 4; h++) {
  const hy = 508 + h * 26;
  for (let k = 0; k < 4; k++) {
    FOCUS_COORDS[`HUB${h+1}.${k}`] = [1038 + k * 48, hy];
  }
}

// Bottom strip: External PDF-styled bench instruments (y: 626..744)
FOCUS_COORDS['FG.CH1']    = [236, 694];
FOCUS_COORDS['FG.GND']    = [322, 694];
FOCUS_COORDS['DMM.V']     = [538, 694];
FOCUS_COORDS['DMM.COM']   = [624, 694];
FOCUS_COORDS['OSC.CH1']   = [936, 694];
FOCUS_COORDS['OSC.CH2']   = [1028, 694];
FOCUS_COORDS['OSC.GND']   = [1120, 694];

// Component definitions
const resistors = [
  { id: 'R1_100K',   r: 100000, label: '100 kΩ', short: '100K', board: 'oa',  note: '积分漂移泄放电阻' },
  { id: 'R2_16K',    r: 16000,  label: '16 kΩ',  short: '16K',  board: 'oa',  note: '文氏桥 R5 负反馈电阻' },
  { id: 'R3_10K',    r: 10000,  label: '10 kΩ',  short: '10K',  board: 'oa',  note: '常用 10 kΩ 精密电阻' },
  { id: 'R4_6K8',    r: 6800,   label: '6.8 kΩ', short: '6.8K', board: 'oa',  note: '反相/同相比例平衡电阻' },
  { id: 'R5_3K3',    r: 3300,   label: '3.3 kΩ', short: '3.3K', board: 'oa',  note: '反相加法平衡电阻' },

  { id: 'R6_20K',    r: 20000,  label: '20 kΩ',  short: '20K',  board: 'oa',  note: '比例放大反馈 / 滞回反馈' },
  { id: 'R7_10K',    r: 10000,  label: '10 kΩ',  short: '10K',  board: 'oa',  note: '常用 10 kΩ 精密电阻' },
  { id: 'R8_10K',    r: 10000,  label: '10 kΩ',  short: '10K',  board: 'oa',  note: '常用 10 kΩ 精密电阻' },
  { id: 'R9_5K1',    r: 5100,   label: '5.1 kΩ', short: '5.1K', board: 'oa',  note: '辅助阻值' },
  { id: 'R10_1K',    r: 1000,   label: '1 kΩ',   short: '1K',   board: 'oa',  note: '微分输入限幅 / 稳压管限流' },
  { id: 'R11_1K',    r: 1000,   label: '1 kΩ',   short: '1K',   board: 'oa',  note: '备用 1 kΩ' },
  { id: 'R12_1K',    r: 1000,   label: '1 kΩ',   short: '1K',   board: 'oa',  note: '备用 1 kΩ' },

  { id: 'EXT_20K',   r: 20000,  label: '20 kΩ',  short: '20K(备)', board: 'ext', note: '邻板借用 20 kΩ（减法器/三角波）' },
  { id: 'EXT_10K_1', r: 10000,  label: '10 kΩ',  short: '10K(555)', board: 'ext', note: '555 区借用 10 kΩ（两只串联=20k）' },
  { id: 'EXT_10K_2', r: 10000,  label: '10 kΩ',  short: '10K(555)', board: 'ext', note: '555 区借用 10 kΩ（两只串联=20k）' }
];

const capacitors = [
  { id: 'C1_100N', c: 100e-9, label: '0.1 μF (100n)',  short: '100n', note: '方波—三角波工况①积分电容' },
  { id: 'C2_47N',  c: 47e-9,  label: '0.047 μF (47n)', short: '47n',  note: '积分/文氏桥/有源滤波电容' },
  { id: 'C3_47N',  c: 47e-9,  label: '0.047 μF (47n)', short: '47n',  note: '文氏桥/二阶有源滤波配对电容' },
  { id: 'C4_10N',  c: 10e-9,  label: '0.01 μF (10n)',  short: '10n',  note: '微分运算电路输入电容' }
];

// On photo (raw_6_65189.jpg): cathode band is on the LEFT (`.k`), anode on the RIGHT (`.a`)
const zeners = [
  { id: 'DZ1_5V1', vz: 5.05, rz: 14, vf: 0.72, label: '5.1V 稳压管 1', short: '5.1V' },
  { id: 'DZ2_5V1', vz: 5.05, rz: 14, vf: 0.72, label: '5.1V 稳压管 2', short: '5.1V' }
];

const diodes = [
  { id: 'D1_4148', label: '1N4148 二极管 1', short: '4148' },
  { id: 'D2_4148', label: '1N4148 二极管 2', short: '4148' }
];

const pots = [
  { id: 'POT_100K',     r: 100000, label: '运放板 100 kΩ 电位器', short: '100K', initial: 50, board: 'oa' },
  { id: 'POT_10K',      r: 10000,  label: '运放板 10 kΩ 电位器',  short: '10K',  initial: 50, board: 'oa' },
  { id: 'TOP_POT_100K', r: 100000, label: '顶栏 100 kΩ 电位器',   short: '100K', initial: 50, board: 'top' },
  { id: 'TOP_POT_10K',  r: 10000,  label: '顶栏 10 kΩ 电位器',    short: '10K',  initial: 50, board: 'top' },
  { id: 'TOP_POT_1K',   r: 1000,   label: '顶栏 1 kΩ 电位器',     short: '1K',   initial: 50, board: 'top' }
];

const opamps = [
  { id: 'OA1', label: '运放 A1 (μA741)' },
  { id: 'OA2', label: '运放 A2 (μA741)' },
  { id: 'OA3', label: '运放 A3 (μA741)' },
  { id: 'OA4', label: '运放 A4 (μA741)' }
];

// Human-readable titles for every hole
const TITLES = {};
for (const r of resistors) {
  TITLES[r.id + '.a'] = `${r.id} (${r.label}) 左端`;
  TITLES[r.id + '.b'] = `${r.id} (${r.label}) 右端`;
}
for (const c of capacitors) {
  TITLES[c.id + '.a'] = `${c.id} (${c.label}) 左端`;
  TITLES[c.id + '.b'] = `${c.id} (${c.label}) 右端`;
}
for (const z of zeners) {
  TITLES[z.id + '.k'] = `${z.id} (5.1V稳压) 阴极 K`;
  TITLES[z.id + '.a'] = `${z.id} (5.1V稳压) 阳极 A`;
}
for (const d of diodes) {
  TITLES[d.id + '.k'] = `${d.id} (1N4148) 阴极 K`;
  TITLES[d.id + '.a'] = `${d.id} (1N4148) 阳极 A`;
}
for (const p of pots) {
  TITLES[p.id + '.0'] = `${p.label} 端 1`;
  TITLES[p.id + '.w'] = `${p.label} 滑动端 W`;
  TITLES[p.id + '.2'] = `${p.label} 端 2`;
}
for (const o of opamps) {
  TITLES[o.id + '.1'] = `${o.id} · 1 脚 调零 OA1`;
  TITLES[o.id + '.5'] = `${o.id} · 5 脚 调零 OA2`;
  TITLES[o.id + '.2'] = `${o.id} · 2 脚 反相输入 IN−`;
  TITLES[o.id + '.3'] = `${o.id} · 3 脚 同相输入 IN+`;
  TITLES[o.id + '.6'] = `${o.id} · 6 脚 输出 OUT`;
}
Object.assign(TITLES, {
  '+12V_OA': '运放板 +12V 电源孔',
  '-12V_OA': '运放板 −12V 电源孔',
  'HOOK_G1': '运放板 接地钩 G1 (GND)',
  'HOOK_G2': '运放板 接地钩 G2 (GND)',
  'GND_L':   '运放板 左接地端 (GND)',
  'GND_R':   '运放板 右接地端 (GND)',
  'PWR.+5V': '固定电源 +5 V',
  'PWR.GND': '固定电源 GND',
  'PWR.-5V': '固定电源 −5 V',
  'PWR.+12V': '固定电源 +12 V',
  'PWR.GND2': '固定电源 GND (12V组)',
  'PWR.-12V': '固定电源 −12 V',
  'DC.OUT1': '直流信号源 OUT1',
  'DC.OUT2': '直流信号源 OUT2',
  'FG.CH1':  '函数信号发生器 CH1 输出',
  'FG.GND':  '函数信号发生器 GND (黑夹)',
  'OSC.CH1': '示波器 CH1 探头 (黄)',
  'OSC.CH2': '示波器 CH2 探头 (青)',
  'OSC.GND': '示波器 GND 地夹 (黑)',
  'DMM.V':   '万用表 VΩ 红表笔',
  'DMM.COM': '万用表 COM 黑表笔'
});
for (let h = 1; h <= 4; h++) {
  for (let k = 0; k < 4; k++) {
    TITLES[`HUB${h}.${k}`] = `公共转接排 HUB${h} · 孔 ${k + 1}`;
  }
}

// Internal electrical connections (groups)
const groups = {};
for (const id of Object.keys(FULL_COORDS)) groups[id] = id;
for (const g of ['GND_L', 'GND_R', 'HOOK_G1', 'HOOK_G2', 'PWR.GND', 'PWR.GND2']) groups[g] = 'GND';
for (let h = 1; h <= 4; h++) {
  for (let k = 0; k < 4; k++) groups[`HUB${h}.${k}`] = `HUB${h}`;
}

function buildViewHoles(coordMap) {
  const holes = {};
  for (const [id, [x, y]] of Object.entries(coordMap)) {
    holes[id] = { id, x, y, title: TITLES[id] || id, group: groups[id] || id };
  }
  return holes;
}

const BoardData = {
  views: {
    full:  { width: 1600, height: 1120, holes: buildViewHoles(FULL_COORDS) },
    focus: { width: 1280, height: 760,  holes: buildViewHoles(FOCUS_COORDS) }
  },
  groups,
  resistors,
  capacitors,
  zeners,
  diodes,
  pots,
  opamps,
  titles: TITLES,
  sources: ['DC.OUT1', 'DC.OUT2', 'PWR.+5V', 'PWR.-5V', 'PWR.+12V', 'PWR.-12V', '+12V_OA', '-12V_OA', 'FG.CH1'],
  instrumentJacks: ['FG.CH1', 'FG.GND', 'OSC.CH1', 'OSC.CH2', 'OSC.GND', 'DMM.V', 'DMM.COM'],
  holeCount: Object.keys(FULL_COORDS).length
};

root.BoardData = BoardData;
if (typeof module !== 'undefined' && module.exports) module.exports = BoardData;
})(typeof globalThis !== 'undefined' ? globalThis : this);
