(function(root) {
'use strict';

const BD = typeof window !== 'undefined' && window.BoardData ? window.BoardData : require('./board-data.js');
const AS = typeof window !== 'undefined' && window.AnalogSolver ? window.AnalogSolver : require('./analog-solver.js');

function mkState(overrides = {}) {
  const b = AS.defaultState();
  return {
    ...b,
    power: true,
    oaPower: true,
    dcPower: true,
    ...overrides,
    dc1: { ...b.dc1, ...(overrides.dc1 || {}) },
    dc2: { ...b.dc2, ...(overrides.dc2 || {}) },
    pots: { ...b.pots, ...(overrides.pots || {}) },
    fg: { ...b.fg, ...(overrides.fg || {}) },
    dmm: { ...b.dmm, ...(overrides.dmm || {}) },
    osc: { ...b.osc, ...(overrides.osc || {}) }
  };
}

// Compact crisp inline SVG circuit diagrams (viewBox="0 0 280 132")
const S = (body) => `<svg viewBox="0 0 280 132" class="schem-svg" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#183645" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const opSym = (x, y) => `<polygon points="${x},${y-24} ${x},${y+24} ${x+42},${y}" fill="#eff6f7" stroke="#00695c" stroke-width="1.8"/><text x="${x+7}" y="${y-8}" font-size="11" fill="#183645" stroke="none">−</text><text x="${x+7}" y="${y+13}" font-size="11" fill="#183645" stroke="none">+</text><text x="${x+21}" y="${y+3}" font-size="8" fill="#00695c" stroke="none">∞</text>`;
const resH = (x, y, lab = '') => `<rect x="${x}" y="${y-5}" width="26" height="10" fill="#fff" rx="1"/>${lab ? `<text x="${x+13}" y="${y-9}" text-anchor="middle" font-size="9" fill="#0f3c4c" stroke="none">${lab}</text>` : ''}`;
const resV = (x, y, lab = '') => `<rect x="${x-5}" y="${y}" width="10" height="24" fill="#fff" rx="1"/>${lab ? `<text x="${x+9}" y="${y+15}" font-size="9" fill="#0f3c4c" stroke="none">${lab}</text>` : ''}`;
const capH = (x, y, lab = '') => `<path d="M${x} ${y-8}V${y+8}M${x+6} ${y-8}V${y+8}"/>${lab ? `<text x="${x+3}" y="${y-11}" text-anchor="middle" font-size="9" fill="#0f3c4c" stroke="none">${lab}</text>` : ''}`;
const capV = (x, y, lab = '') => `<path d="M${x-8} ${y}H${x+8}M${x-8} ${y+6}H${x+8}"/>${lab ? `<text x="${x+11}" y="${y+6}" font-size="9" fill="#0f3c4c" stroke="none">${lab}</text>` : ''}`;
const gnd = (x, y) => `<path d="M${x} ${y}v7M${x-8} ${y+7}h16M${x-5} ${y+10}h10M${x-2} ${y+13}h4"/>`;
const txt = (x, y, t, a = 'start', c = '#0b4f4a') => `<text x="${x}" y="${y}" text-anchor="${a}" font-size="9.5" font-weight="600" fill="${c}" stroke="none">${t}</text>`;

const SCHEMATICS = {
  op_inv: S(
    `<path d="M18 54H48M74 54H118M96 54V22H128M154 22H208V64M160 64H238M96 78H118M60 78H70M48 78H36V96"/>` +
    resH(48, 54, 'R1 10k') + resH(128, 22, 'RF 20k') + resH(70, 78, 'R2 6.8k') + opSym(118, 66) + gnd(36, 96) +
    txt(16, 50, 'ui') + txt(242, 67, 'uo') + `<circle cx="96" cy="54" r="2" fill="#00695c"/><circle cx="208" cy="64" r="2" fill="#00695c"/>`
  ),
  op_noninv: S(
    `<path d="M18 78H48M74 78H118M96 54H118M48 54H36V96M74 54H96V22H128M154 22H208V64M160 64H238"/>` +
    resH(48, 54, 'R1 10k') + resH(128, 22, 'RF 20k') + resH(48, 78, 'R2 6.8k') + opSym(118, 66) + gnd(36, 96) +
    txt(16, 74, 'ui') + txt(242, 67, 'uo')
  ),
  op_add: S(
    `<path d="M18 36H48M74 36H96V54H118M18 62H48M74 62H96V54M96 54V22H128M154 22H208V64M160 64H238M96 82H118M48 82H70M36 82H48M36 82V98"/>` +
    resH(48, 36, 'R11 10k') + resH(48, 62, 'R12 10k') + resH(128, 22, 'RF 10k') + resH(70, 82, 'R2 3.3k') + opSym(118, 66) + gnd(36, 98) +
    txt(14, 34, 'ui1') + txt(14, 60, 'ui2') + txt(242, 67, 'uo')
  ),
  op_sub: S(
    `<path d="M18 46H48M74 46H96V54H118M96 54V20H128M154 20H208V64M160 64H238M18 80H48M74 80H118M94 80V88M94 112V116"/>` +
    resH(48, 46, 'R1 10k') + resH(128, 20, 'RF') + resH(48, 80, 'R2 10k') + resV(94, 88, 'R3') + opSym(118, 66) + gnd(94, 114) +
    txt(14, 43, 'ui1') + txt(14, 78, 'ui2') + txt(242, 67, 'uo')
  ),
  op_int: S(
    `<path d="M18 54H48M74 54H118M96 54V16H132M158 16H208V64M96 36H138M144 36H208M160 64H238M96 78H118M48 78H70M36 78H48M36 78V98"/>` +
    resH(48, 54, 'R1 10k') + resH(132, 16, 'R2 100k') + capH(138, 36, '') + `<text x="160" y="45" font-size="8.8" fill="#0f3c4c" stroke="none">C 47n</text>` + resH(70, 78, 'R3 10k') + opSym(118, 66) + gnd(36, 98) +
    txt(16, 50, 'ui') + txt(242, 67, 'uo')
  ),
  op_diff: S(
    `<path d="M18 54H36M62 54H82M88 54H118M102 54V22H132M158 22H208V64M160 64H238M96 78H118M48 78H70M36 78H48M36 78V98"/>` +
    resH(36, 54, 'R1 1k') + capH(82, 54, 'C 10n') + resH(132, 22, 'RF 10k') + resH(70, 78, 'R2 10k') + opSym(118, 66) + gnd(36, 98) +
    txt(14, 50, 'ui') + txt(242, 67, 'uo')
  ),
  app_wien: S(
    `<path d="M214 54H244M132 42H112V16H126M152 16H172M198 16H214V54M112 42H92M66 42H52V78M214 54V92H178M172 92H154M128 92H106V66H132M106 92V106M106 106H88M106 106H124M88 106V110M124 106V112"/>` +
    resH(126, 16, 'R4 10kW') + resH(172, 16, 'R5 16k') + resH(66, 42, 'R3 10k') + capH(172, 92, '47n') + resH(128, 92, '10k') + resV(88, 100, '') + capV(124, 108, '') + opSym(132, 54) + gnd(52, 78) +
    txt(248, 57, 'uo') + txt(146, 125, 'RC 串并联 10k / 47n', 'middle', '#54707c')
  ),
  app_sqtri: S(
    `<path d="M18 42H46M18 42V76M46 42H46M88 54H112M112 54V82M112 54H142M168 54H188M230 66H258M188 54V22H204M210 22H242V66M188 78H176V98M112 82V102M112 102H80M54 102H34V66H46M112 102H128M154 102H242V66"/>` +
    opSym(46, 54) + resH(142, 54, 'R') + opSym(188, 66) + capH(204, 22, 'C') + resH(54, 102, 'R2 20k') + resH(128, 102, 'R1') + gnd(18, 76) + gnd(176, 98) +
    txt(109, 44, 'uo1', 'middle') + txt(262, 69, 'uo2')
  ),
  app_lpf: S(
    `<path d="M16 54H44M70 54H102M128 54H162M86 54V24H142M148 24H218V66M146 54V78M146 84V104M162 78H146V104M204 66H244M162 42H146V18"/>` +
    resH(44, 54, '10k') + resH(102, 54, '10k') + capH(142, 24, '47n') + capV(146, 78, '47n') + opSym(162, 66) + gnd(146, 104) +
    `<path d="M162 78H146M162 54H152V34H218V66" stroke="#00695c" stroke-dasharray="3 2"/>` +
    txt(14, 50, 'ui') + txt(248, 69, 'uo')
  ),
  app_hpf: S(
    `<path d="M16 54H54M60 54H104M110 54H162M82 54V20H122M148 20H218V66M138 54V78M138 102V106M162 78H146M204 66H244"/>` +
    capH(54, 54, '47n') + capH(104, 54, '47n') + resH(122, 20, '10k') + resV(138, 78, '10k') + opSym(162, 66) + gnd(138, 104) +
    `<path d="M162 54H152V34H218V66" stroke="#00695c" stroke-dasharray="3 2"/>` +
    txt(14, 50, 'ui') + txt(248, 69, 'uo')
  )
};

// Reference net definition helper
const net = (name, a, b) => ({ name, a, b });

const LESSONS = {
  free: {
    id: 'free', code: '自由', title: '自由接线', group: '练习与自由',
    desc: '可任意搭建集成运放电路、跨区借用 555 面板电阻或公共转接排，悬停任意孔位实时读电位。',
    formula: 'MNA 实时求解任意合法网络',
    tips: '先确认右上角总电源、子板电源以及外部仪器接地夹（FG.GND / OSC.GND / DMM.COM）。',
    schematicSvg: SCHEMATICS.op_inv,
    nets: [],
    defaultState: mkState({ power: false }),
    tableSchema: null
  },

  fan: {
    id: 'fan', code: '练习', title: '一孔多线与万用表测压', group: '练习与自由',
    desc: '练习「一孔多线」与「连续分支」：从直流信号源 OUT1 同时引出两路，分别测节点电压。',
    formula: 'U_mid = U_i × R2 / (R1 + R2) = U_i / 2',
    tips: '点「连续分支」，先选 R3_10K.b，再依次点 R7_10K.a 与 DMM.V。',
    schematicSvg: '',
    nets: [
      net('信号输入', 'DC.OUT1', 'R3_10K.a'),
      net('分压串联', 'R3_10K.b', 'R7_10K.a'),
      net('下臂接地', 'R7_10K.b', 'GND_L'),
      net('红表笔测中点', 'R3_10K.b', 'DMM.V'),
      net('黑表笔接地', 'GND_L', 'DMM.COM')
    ],
    defaultState: mkState({ dc1: { range: 5, val: 2.0 }, dmm: { mode: 'dcv' } }),
    tableSchema: null
  },

  op_inv: {
    id: 'op_inv', code: '12.1', title: '反相比例运算电路', group: '基础运算电路（PDF 实验 12）',
    desc: 'PDF 实验 12.1：R1=10 kΩ，RF=20 kΩ，平衡电阻 R2=6.8 kΩ。调节直流信号源 OUT1，用 FLUKE 万用表测输出 uo。',
    formula: 'u_o = −(R_F / R_1) · u_i = −2 u_i',
    tips: '注意平衡电阻 R2=R1//RF≈6.8 kΩ 接同相端与地之间。',
    schematicSvg: SCHEMATICS.op_inv,
    nets: [
      net('输入电阻 R1 左', 'DC.OUT1', 'R3_10K.a'),
      net('R1 接反相端', 'R3_10K.b', 'OA1.2'),
      net('反馈 RF 左', 'OA1.2', 'R6_20K.a'),
      net('反馈 RF 右', 'R6_20K.b', 'OA1.6'),
      net('平衡 R2 接地', 'GND_L', 'R4_6K8.a'),
      net('平衡 R2 接同相端', 'R4_6K8.b', 'OA1.3'),
      net('万用表测 uo', 'OA1.6', 'DMM.V'),
      net('万用表接地', 'GND_L', 'DMM.COM')
    ],
    defaultState: mkState({ dc1: { range: 5, val: 0.5 }, dmm: { mode: 'dcv' } }),
    tableSchema: {
      title: '表 12.1 反相直流比例运算电路测量',
      kind: 'dc_single',
      inputs: [0.5, 1.5, -0.5, -1.5],
      theoryFn: ui => -2 * ui,
      columns: ['ui / V', '实测 uo / V', '理论 uo / V', 'Auf = uo/ui']
    }
  },

  op_noninv: {
    id: 'op_noninv', code: '12.2', title: '同相比例运算电路', group: '基础运算电路（PDF 实验 12）',
    desc: 'PDF 实验 12.2：R1=10 kΩ，RF=20 kΩ，R2=6.8 kΩ。输入加在同相端，理论闭环增益 +3。',
    formula: 'u_o = (1 + R_F / R_1) · u_i = 3 u_i',
    tips: '将 OUT1 接至 R2(6.8 kΩ) 左端，R1(10 kΩ) 左端接地。',
    schematicSvg: SCHEMATICS.op_noninv,
    nets: [
      net('R1 左端接地', 'GND_L', 'R3_10K.a'),
      net('R1 接反相端', 'R3_10K.b', 'OA1.2'),
      net('反馈 RF 左', 'OA1.2', 'R6_20K.a'),
      net('反馈 RF 右', 'R6_20K.b', 'OA1.6'),
      net('输入接 R2 左', 'DC.OUT1', 'R4_6K8.a'),
      net('R2 接同相端', 'R4_6K8.b', 'OA1.3'),
      net('万用表测 uo', 'OA1.6', 'DMM.V'),
      net('万用表接地', 'GND_L', 'DMM.COM')
    ],
    defaultState: mkState({ dc1: { range: 5, val: 0.5 }, dmm: { mode: 'dcv' } }),
    tableSchema: {
      title: '表 12.2 同相直流比例运算电路测量',
      kind: 'dc_single',
      inputs: [0.5, 1.5, -0.5, -1.5],
      theoryFn: ui => 3 * ui,
      columns: ['ui / V', '实测 uo / V', '理论 uo / V', 'Auf = uo/ui']
    }
  },

  op_add: {
    id: 'op_add', code: '12.3', title: '反相加法运算电路', group: '基础运算电路（PDF 实验 12）',
    desc: 'PDF 实验 12.3：R11=R12=RF=10 kΩ，R2=3.3 kΩ。使用直流信号源 OUT1 和 OUT2 双路同时输入。',
    formula: 'u_o = −(u_i1 + u_i2)',
    tips: '两路输入电阻右端同时汇接到 OA1.2（一孔多线）。',
    schematicSvg: SCHEMATICS.op_add,
    nets: [
      net('OUT1 接 R11', 'DC.OUT1', 'R3_10K.a'),
      net('R11 接反相端', 'R3_10K.b', 'OA1.2'),
      net('OUT2 接 R12', 'DC.OUT2', 'R7_10K.a'),
      net('R12 接反相端', 'R7_10K.b', 'OA1.2'),
      net('反馈 RF 左', 'OA1.2', 'R8_10K.a'),
      net('反馈 RF 右', 'R8_10K.b', 'OA1.6'),
      net('平衡 R2 接地', 'GND_L', 'R5_3K3.a'),
      net('平衡 R2 接同相端', 'R5_3K3.b', 'OA1.3'),
      net('万用表测 uo', 'OA1.6', 'DMM.V'),
      net('万用表接地', 'GND_L', 'DMM.COM')
    ],
    defaultState: mkState({ dc1: { range: 5, val: 0.5 }, dc2: { range: 5, val: 1.0 }, dmm: { mode: 'dcv' } }),
    tableSchema: {
      title: '表 12.3 反相加法运算电路测量',
      kind: 'dc_dual',
      inputs: [[0.5, 1.0], [-2.0, 1.0], [-2.0, -0.5]],
      theoryFn: (u1, u2) => -(u1 + u2),
      columns: ['ui1 / V', 'ui2 / V', '实测 uo / V', '计算值 uo / V']
    }
  },

  op_sub_10k: {
    id: 'op_sub_10k', code: '12.4', subLabel: 'R3=RF=10k', title: '差动放大与减法器（10 kΩ）', group: '基础运算电路（PDF 实验 12）',
    desc: 'PDF 实验 12.4 第一组：R1=R2=R3=RF=10 kΩ，实现 uo = ui2 − ui1。',
    formula: 'u_o = (R_F / R_1)(u_i2 − u_i1) = u_i2 − u_i1',
    tips: 'R3 借用左下 555 区的 EXT_10K_1 (10 kΩ)。',
    schematicSvg: SCHEMATICS.op_sub,
    nets: [
      net('OUT1 接 R1', 'DC.OUT1', 'R3_10K.a'),
      net('R1 接反相端', 'R3_10K.b', 'OA1.2'),
      net('反馈 RF 左', 'OA1.2', 'R7_10K.a'),
      net('反馈 RF 右', 'R7_10K.b', 'OA1.6'),
      net('OUT2 接 R2', 'DC.OUT2', 'R8_10K.a'),
      net('R2 接同相端', 'R8_10K.b', 'OA1.3'),
      net('R3 上端接同相端', 'OA1.3', 'EXT_10K_1.a'),
      net('R3 下端接地', 'EXT_10K_1.b', 'GND_L'),
      net('万用表测 uo', 'OA1.6', 'DMM.V'),
      net('万用表接地', 'GND_L', 'DMM.COM')
    ],
    defaultState: mkState({ dc1: { range: 5, val: 1.0 }, dc2: { range: 5, val: 0.5 }, dmm: { mode: 'dcv' } }),
    tableSchema: {
      title: '表 12.4 差动放大与减法器测量（10k / 20k）',
      kind: 'dc_dual',
      inputs: [[1.0, 0.5]],
      theoryFn: (u1, u2) => u2 - u1,
      columns: ['ui1 / V', 'ui2 / V', '实测 uo / V', '计算值 uo / V']
    }
  },

  op_sub_20k: {
    id: 'op_sub_20k', code: '12.4', subLabel: 'R3=RF=20k', title: '差动放大与减法器（20 kΩ）', group: '基础运算电路（PDF 实验 12）',
    desc: 'PDF 实验 12.4 第二组：R1=R2=10 kΩ，R3=RF=20 kΩ（借用邻板备用 EXT_20K），实现 uo = 2(ui2 − ui1)。',
    formula: 'u_o = (20/10)(u_i2 − u_i1) = 2(u_i2 − u_i1)',
    tips: '也可用 555 区两只 10 kΩ（EXT_10K_1 与 EXT_10K_2）串联替代 EXT_20K！',
    schematicSvg: SCHEMATICS.op_sub,
    nets: [
      net('OUT1 接 R1', 'DC.OUT1', 'R3_10K.a'),
      net('R1 接反相端', 'R3_10K.b', 'OA1.2'),
      net('反馈 RF(20k) 左', 'OA1.2', 'R6_20K.a'),
      net('反馈 RF(20k) 右', 'R6_20K.b', 'OA1.6'),
      net('OUT2 接 R2', 'DC.OUT2', 'R8_10K.a'),
      net('R2 接同相端', 'R8_10K.b', 'OA1.3'),
      net('R3(备用20k) 接同相端', 'OA1.3', 'EXT_20K.a'),
      net('R3(备用20k) 接地', 'EXT_20K.b', 'GND_L'),
      net('万用表测 uo', 'OA1.6', 'DMM.V'),
      net('万用表接地', 'GND_L', 'DMM.COM')
    ],
    defaultState: mkState({ dc1: { range: 5, val: -1.0 }, dc2: { range: 5, val: 0.5 }, dmm: { mode: 'dcv' } }),
    tableSchema: {
      title: '表 12.4 差动放大与减法器测量（20k 工况）',
      kind: 'dc_dual',
      inputs: [[-1.0, 0.5]],
      theoryFn: (u1, u2) => 2 * (u2 - u1),
      columns: ['ui1 / V', 'ui2 / V', '实测 uo / V', '计算值 uo / V']
    }
  },

  op_int: {
    id: 'op_int', code: '12.5', title: '反相积分运算电路', group: '基础运算电路（PDF 实验 12）',
    desc: 'PDF 实验 12.5：R1=10 kΩ，C=0.047 μF，泄放电阻 R2=100 kΩ，R3=10 kΩ。输入 500 Hz, 1 Vpp 方波，双踪观察三角波。',
    formula: 'u_o = −(1 / R_1C) ∫ u_i dt，U_o(p-p) ≈ 1.06 V',
    tips: '记得把函数发生器 FG.GND 与示波器 OSC.GND 都接到实验箱 GND！',
    schematicSvg: SCHEMATICS.op_int,
    nets: [
      net('信号源接 R1', 'FG.CH1', 'R3_10K.a'),
      net('R1 接反相端', 'R3_10K.b', 'OA1.2'),
      net('信号源接地', 'FG.GND', 'GND_L'),
      net('积分电容 C 左', 'OA1.2', 'C2_47N.a'),
      net('积分电容 C 右', 'C2_47N.b', 'OA1.6'),
      net('泄放电阻 100k 左', 'OA1.2', 'R1_100K.a'),
      net('泄放电阻 100k 右', 'R1_100K.b', 'OA1.6'),
      net('平衡电阻 R3 接地', 'GND_L', 'R7_10K.a'),
      net('平衡电阻 R3 接同相端', 'R7_10K.b', 'OA1.3'),
      net('示波器 CH1 测 ui', 'FG.CH1', 'OSC.CH1'),
      net('示波器 CH2 测 uo', 'OA1.6', 'OSC.CH2'),
      net('示波器接地', 'GND_L', 'OSC.GND')
    ],
    defaultState: mkState({
      fg: { on: true, wave: 'square', freq: 500, ampMode: 'vpp', amp: 1.0, offset: 0 },
      osc: { ch1Scale: 0.5, ch2Scale: 0.5, timeDiv: 0.0005, ch1Cpl: 'DC', ch2Cpl: 'DC' }
    }),
    tableSchema: {
      title: '反相积分运算电路波形记录',
      kind: 'scope_wave',
      fields: ['CH1 ui 峰峰值 (V)', 'CH2 uo 峰峰值 (V)', '周期 T (ms)', '频率 f (Hz)', '相位/斜率关系']
    }
  },

  op_diff: {
    id: 'op_diff', code: '12.6', title: '微分运算电路', group: '基础运算电路（PDF 实验 12）',
    desc: 'PDF 实验 12.6：R1=1 kΩ，C=0.01 μF，RF=10 kΩ，R2=10 kΩ。输入 500 Hz, 1 Vpp 方波，观察正负尖脉冲。',
    formula: 'u_o = −R_F C (du_i / dt)',
    tips: '输入方波上升沿对应负尖脉冲，下降沿对应正尖脉冲。',
    schematicSvg: SCHEMATICS.op_diff,
    nets: [
      net('信号源接 R1(1k)', 'FG.CH1', 'R10_1K.a'),
      net('R1 串接 C(10n)', 'R10_1K.b', 'C4_10N.a'),
      net('C 接反相端', 'C4_10N.b', 'OA1.2'),
      net('信号源接地', 'FG.GND', 'GND_L'),
      net('反馈 RF(10k) 左', 'OA1.2', 'R3_10K.a'),
      net('反馈 RF(10k) 右', 'R3_10K.b', 'OA1.6'),
      net('平衡 R2(10k) 接地', 'GND_L', 'R7_10K.a'),
      net('平衡 R2(10k) 接同相端', 'R7_10K.b', 'OA1.3'),
      net('示波器 CH1 测 ui', 'FG.CH1', 'OSC.CH1'),
      net('示波器 CH2 测 uo', 'OA1.6', 'OSC.CH2'),
      net('示波器接地', 'GND_L', 'OSC.GND')
    ],
    defaultState: mkState({
      fg: { on: true, wave: 'square', freq: 500, ampMode: 'vpp', amp: 1.0, offset: 0 },
      osc: { ch1Scale: 0.5, ch2Scale: 5, timeDiv: 0.0005, ch1Cpl: 'DC', ch2Cpl: 'DC' }
    }),
    tableSchema: {
      title: '微分运算电路波形记录',
      kind: 'scope_wave',
      fields: ['CH1 ui 峰峰值 (V)', 'CH2 uo 尖峰峰峰值 (V)', '周期 T (ms)', '频率 f (Hz)', '边缘极性']
    }
  },

  app_wien: {
    id: 'app_wien', code: '综合1', title: 'RC 桥式正弦波振荡器（图 12-1）', group: '综合应用电路（教材 p.53–57）',
    desc: '教材图 12-1：正反馈串并联 10 kΩ / 0.047 μF，负反馈 R3=10 kΩ，R4=10 kΩ 电位器，R5=16 kΩ。细调 POT_10K 观察「不起振 → 临界正弦 → 平顶饱和失真」。',
    formula: 'f_0 = 1 / (2πRC) ≈ 338.6 Hz，起振条件 R4+R5 > 2R3',
    tips: '先调到 35%（不起振），再调到 75%（平顶失真），最后回调至 42.0%～42.8% 观察最大不失真正弦波！',
    schematicSvg: SCHEMATICS.app_wien,
    nets: [
      net('串联选频 R1 左', 'OA1.6', 'R3_10K.a'),
      net('串联选频 R1–C1', 'R3_10K.b', 'C2_47N.a'),
      net('串联 C1 接同相端', 'C2_47N.b', 'OA1.3'),
      net('并联 R2 上端', 'OA1.3', 'R7_10K.a'),
      net('并联 R2 接地', 'R7_10K.b', 'GND_L'),
      net('并联 C2 上端', 'OA1.3', 'C3_47N.a'),
      net('并联 C2 接地', 'C3_47N.b', 'GND_L'),
      net('负反馈 R3 接地', 'GND_L', 'R8_10K.a'),
      net('负反馈 R3 接反相端', 'R8_10K.b', 'OA1.2'),
      net('电位器 R4 左端', 'OA1.2', 'POT_10K.0'),
      net('电位器滑动端串 R5', 'POT_10K.w', 'R2_16K.a'),
      net('R5 接输出端', 'R2_16K.b', 'OA1.6'),
      net('示波器 CH1 测 uo', 'OA1.6', 'OSC.CH1'),
      net('示波器接地', 'GND_L', 'OSC.GND')
    ],
    defaultState: mkState({
      pots: { POT_10K: 42.5 },
      osc: { ch1Scale: 5, ch2Scale: 5, timeDiv: 0.001, ch1Cpl: 'DC', ch2Cpl: 'DC' },
      dmm: { mode: 'acv' }
    }),
    tableSchema: {
      title: '表 12-1 RC 桥式正弦波振荡器的测量（不失真波形）',
      kind: 'scope_wave',
      fields: ['Uo(p-p) / V', '有效值 Uo / V', '周期 T / ms', '实测频率 f / Hz', '波形状态(波峰因数)']
    }
  },

  app_sqtri_100n: {
    id: 'app_sqtri_100n', code: '综合2', subLabel: '工况① 100nF', title: '方波—三角波产生器（图 12-2 ①）', group: '综合应用电路（教材 p.54–57）',
    desc: '教材图 12-2 工况①：R=10 kΩ(电位器)，R1=10 kΩ(接 uo2)，R2=20 kΩ(接 uo1)，C=0.1 μF，两只 5.1V 稳压管反向串联限幅。',
    formula: 'f_0 = R_2 / (4 R_1 R C) = 500 Hz，U_o2m = ±(R_1/R_2) U_Z',
    tips: '注意教材图 12-2 中 R2=20 kΩ 接方波端 uo1，R1=10 kΩ 接三角波端 uo2！',
    schematicSvg: SCHEMATICS.app_sqtri,
    nets: [
      net('A1 反相端接地', 'GND_L', 'OA1.2'),
      net('限流 R3(1k) 左', 'OA1.6', 'R10_1K.a'),
      net('稳压管 DZ1 阴极接 uo1', 'R10_1K.b', 'DZ1_5V1.k'),
      net('双稳压管反向串联', 'DZ1_5V1.a', 'DZ2_5V1.a'),
      net('稳压管 DZ2 阴极接地', 'DZ2_5V1.k', 'GND_L'),
      net('R2(20k) 自 uo1 反馈', 'R10_1K.b', 'R6_20K.a'),
      net('R2 接 A1 同相端', 'R6_20K.b', 'OA1.3'),
      net('R1(10k) 自 uo2 反馈', 'OA2.6', 'R3_10K.a'),
      net('R1 接 A1 同相端', 'R3_10K.b', 'OA1.3'),
      net('积分电位器 R 输入', 'R10_1K.b', 'POT_10K.0'),
      net('电位器滑动端接 A2.IN−', 'POT_10K.w', 'OA2.2'),
      net('积分电容 100nF 左', 'OA2.2', 'C1_100N.a'),
      net('积分电容 100nF 右', 'C1_100N.b', 'OA2.6'),
      net('A2 同相端接地', 'GND_L', 'OA2.3'),
      net('示波器 CH1 测 uo1', 'R10_1K.b', 'OSC.CH1'),
      net('示波器 CH2 测 uo2', 'OA2.6', 'OSC.CH2'),
      net('示波器接地', 'GND_L', 'OSC.GND')
    ],
    defaultState: mkState({
      pots: { POT_10K: 100 },
      osc: { ch1Scale: 5, ch2Scale: 2, timeDiv: 0.0005, ch1Cpl: 'DC', ch2Cpl: 'DC' }
    }),
    tableSchema: {
      title: '表 12-2 方波—三角波产生器测量（工况①: R1=10k, C=0.1μF）',
      kind: 'scope_wave',
      fields: ['Uo1(p-p) / V', 'Uo2(p-p) / V', '周期 T / ms', '实测 f / Hz', '计算值 f = 500 Hz']
    }
  },

  app_sqtri_47n: {
    id: 'app_sqtri_47n', code: '综合2', subLabel: '工况② 47nF', title: '方波—三角波产生器（图 12-2 ②）', group: '综合应用电路（教材 p.54–57）',
    desc: '教材图 12-2 工况②：R=10 kΩ，R1=20 kΩ（借用 EXT_20K），R2=20 kΩ，C=0.047 μF，三角波幅值加倍与方波近似等幅。',
    formula: 'f_0 = R_2 / (4 R_1 R C) ≈ 531.9 Hz，U_o2m = ±U_Z',
    tips: '可拖动 POT_10K 实时观察频率与周期变化（保持幅值不变）。',
    schematicSvg: SCHEMATICS.app_sqtri,
    nets: [
      net('A1 反相端接地', 'GND_L', 'OA1.2'),
      net('限流 R3(1k) 左', 'OA1.6', 'R10_1K.a'),
      net('稳压管 DZ1 阴极接 uo1', 'R10_1K.b', 'DZ1_5V1.k'),
      net('双稳压管反向串联', 'DZ1_5V1.a', 'DZ2_5V1.a'),
      net('稳压管 DZ2 阴极接地', 'DZ2_5V1.k', 'GND_L'),
      net('R2(20k) 自 uo1 反馈', 'R10_1K.b', 'R6_20K.a'),
      net('R2 接 A1 同相端', 'R6_20K.b', 'OA1.3'),
      net('R1(备用20k) 自 uo2 反馈', 'OA2.6', 'EXT_20K.a'),
      net('R1 接 A1 同相端', 'EXT_20K.b', 'OA1.3'),
      net('积分电位器 R 输入', 'R10_1K.b', 'POT_10K.0'),
      net('电位器滑动端接 A2.IN−', 'POT_10K.w', 'OA2.2'),
      net('积分电容 47nF 左', 'OA2.2', 'C2_47N.a'),
      net('积分电容 47nF 右', 'C2_47N.b', 'OA2.6'),
      net('A2 同相端接地', 'GND_L', 'OA2.3'),
      net('示波器 CH1 测 uo1', 'R10_1K.b', 'OSC.CH1'),
      net('示波器 CH2 测 uo2', 'OA2.6', 'OSC.CH2'),
      net('示波器接地', 'GND_L', 'OSC.GND')
    ],
    defaultState: mkState({
      pots: { POT_10K: 100 },
      osc: { ch1Scale: 5, ch2Scale: 5, timeDiv: 0.0005, ch1Cpl: 'DC', ch2Cpl: 'DC' }
    }),
    tableSchema: {
      title: '表 12-2 方波—三角波产生器测量（工况②: R1=20k, C=0.047μF）',
      kind: 'scope_wave',
      fields: ['Uo1(p-p) / V', 'Uo2(p-p) / V', '周期 T / ms', '实测 f / Hz', '计算值 f = 531.9 Hz']
    }
  },

  app_lpf: {
    id: 'app_lpf', code: '综合3', title: '二阶有源低通滤波器（图 12-4）', group: '综合应用电路（教材 p.55–57）',
    desc: '教材图 12-4：同相跟随 Sallen-Key 二阶低通，R=10 kΩ×2，C=0.047 μF×2。输入正弦波 Ui=1.000 Vrms，按表 12-3 扫频并寻找 Uo=0.707 V 的上限截止频率。',
    formula: '|H(jω)| = 1 / [1 + (ω/ω_0)²]，fc ≈ 217.9 Hz',
    tips: '切换到「仪器面板」点击表 12-3 快捷频点，或直接点「测量表与记录 → 一键扫频核对」。',
    schematicSvg: SCHEMATICS.app_lpf,
    nets: [
      net('信号源接第一级 R', 'FG.CH1', 'R3_10K.a'),
      net('两级 R 串联', 'R3_10K.b', 'R7_10K.a'),
      net('第二级 R 接同相端', 'R7_10K.b', 'OA1.3'),
      net('自举电容 C1 左', 'R3_10K.b', 'C2_47N.a'),
      net('自举电容 C1 接输出', 'C2_47N.b', 'OA1.6'),
      net('电容 C2 上端接同相端', 'OA1.3', 'C3_47N.a'),
      net('电容 C2 接地', 'C3_47N.b', 'GND_L'),
      net('电压跟随反馈', 'OA1.2', 'OA1.6'),
      net('信号源接地', 'FG.GND', 'GND_L'),
      net('万用表 ACV 测 Uo', 'OA1.6', 'DMM.V'),
      net('万用表接地', 'GND_L', 'DMM.COM'),
      net('示波器 CH1 测 ui', 'FG.CH1', 'OSC.CH1'),
      net('示波器 CH2 测 uo', 'OA1.6', 'OSC.CH2'),
      net('示波器接地', 'GND_L', 'OSC.GND')
    ],
    defaultState: mkState({
      supplyVolt: 15,
      fg: { on: true, wave: 'sine', freq: 218, ampMode: 'vrms', amp: 1.0, offset: 0 },
      dmm: { mode: 'acv' },
      osc: { ch1Scale: 1, ch2Scale: 1, timeDiv: 0.001, ch1Cpl: 'DC', ch2Cpl: 'DC' }
    }),
    tableSchema: {
      title: '表 12-3 低通滤波器的测量（Ui = 1 Vrms）',
      kind: 'freq_sweep',
      freqs: [20, 50, 70, 150, 218, 300, 800, 1200],
      cutoffFreq: 218,
      columns: ['f / Hz', '实测 Uo / V', 'lg f', '理论 Uo / V']
    }
  },

  app_hpf: {
    id: 'app_hpf', code: '综合4', title: '二阶有源高通滤波器（图 12-5）', group: '综合应用电路（教材 p.55–57）',
    desc: '教材图 12-5：同相跟随 Sallen-Key 二阶高通，C=0.047 μF×2，R=10 kΩ×2。输入正弦波 Ui=1.000 Vrms，按表 12-4 扫频并寻找 Uo=0.707 V 的下限截止频率。',
    formula: '|H(jω)| = (ω/ω_0)² / [1 + (ω/ω_0)²]，fc ≈ 526.2 Hz',
    tips: '可把面板供电在 ±12V / ±15V 之间切换对比，线性区内幅频特性一致。',
    schematicSvg: SCHEMATICS.app_hpf,
    nets: [
      net('信号源接第一级 C', 'FG.CH1', 'C2_47N.a'),
      net('两级 C 串联', 'C2_47N.b', 'C3_47N.a'),
      net('第二级 C 接同相端', 'C3_47N.b', 'OA1.3'),
      net('自举电阻 R1 左', 'C2_47N.b', 'R3_10K.a'),
      net('自举电阻 R1 接输出', 'R3_10K.b', 'OA1.6'),
      net('电阻 R2 上端接同相端', 'OA1.3', 'R7_10K.a'),
      net('电阻 R2 接地', 'R7_10K.b', 'GND_L'),
      net('电压跟随反馈', 'OA1.2', 'OA1.6'),
      net('信号源接地', 'FG.GND', 'GND_L'),
      net('万用表 ACV 测 Uo', 'OA1.6', 'DMM.V'),
      net('万用表接地', 'GND_L', 'DMM.COM'),
      net('示波器 CH1 测 ui', 'FG.CH1', 'OSC.CH1'),
      net('示波器 CH2 测 uo', 'OA1.6', 'OSC.CH2'),
      net('示波器接地', 'GND_L', 'OSC.GND')
    ],
    defaultState: mkState({
      supplyVolt: 15,
      fg: { on: true, wave: 'sine', freq: 526, ampMode: 'vrms', amp: 1.0, offset: 0 },
      dmm: { mode: 'acv' },
      osc: { ch1Scale: 1, ch2Scale: 1, timeDiv: 0.0005, ch1Cpl: 'DC', ch2Cpl: 'DC' }
    }),
    tableSchema: {
      title: '表 12-4 高通滤波器的测量（Ui = 1 Vrms）',
      kind: 'freq_sweep',
      freqs: [300, 450, 500, 526, 600, 800, 2000, 5000],
      cutoffFreq: 526,
      columns: ['f / Hz', '实测 Uo / V', 'lg f', '理论 Uo / V']
    }
  }
};

const ORDER = [
  'op_inv', 'op_noninv', 'op_add', 'op_sub_10k', 'op_sub_20k', 'op_int', 'op_diff',
  'app_wien', 'app_sqtri_100n', 'app_sqtri_47n', 'app_lpf', 'app_hpf',
  'fan', 'free'
];

const JSON_PRESETS = [
  { file: '01_反相比例运算.json', id: 'op_inv' },
  { file: '02_同相比例运算.json', id: 'op_noninv' },
  { file: '03_反相加法运算.json', id: 'op_add' },
  { file: '04_差动减法器_10k.json', id: 'op_sub_10k' },
  { file: '05_差动减法器_20k.json', id: 'op_sub_20k' },
  { file: '06_反相积分运算.json', id: 'op_int' },
  { file: '07_微分运算电路.json', id: 'op_diff' },
  { file: '08_RC桥式正弦波振荡器.json', id: 'app_wien' },
  { file: '09_方波三角波产生器_100nF.json', id: 'app_sqtri_100n' },
  { file: '10_方波三角波产生器_47nF.json', id: 'app_sqtri_47n' },
  { file: '11_二阶有源低通滤波器.json', id: 'app_lpf' },
  { file: '12_二阶有源高通滤波器.json', id: 'app_hpf' }
];

function getLessonWires(id) {
  const l = LESSONS[id];
  return l ? l.nets.map(n => ({ a: n.a, b: n.b })) : [];
}

function getLessonState(id, includeWires = true) {
  const l = LESSONS[id] || LESSONS.free;
  const s = JSON.parse(JSON.stringify(l.defaultState));
  s.wires = includeWires ? getLessonWires(id) : [];
  return s;
}

const api = { LESSONS, ORDER, JSON_PRESETS, getLessonWires, getLessonState, SCHEMATICS };
root.AnalogLessons = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
