'use strict';
const fs = require('node:fs');
const path = require('node:path');

const workDir = __dirname;
const distDir = path.resolve(workDir, '..', 'dist');
const examplesDir = path.join(distDir, '接线示例');
const previewsDir = path.join(distDir, '预览图');

fs.mkdirSync(examplesDir, { recursive: true });
fs.mkdirSync(previewsDir, { recursive: true });

const tpl = fs.readFileSync(path.join(workDir, 'ui-template.html'), 'utf8');
const css = fs.readFileSync(path.join(workDir, 'ui-style.css'), 'utf8');
const boardJs = fs.readFileSync(path.join(workDir, 'board-data.js'), 'utf8');
const solverJs = fs.readFileSync(path.join(workDir, 'analog-solver.js'), 'utf8');
const lessonsJs = fs.readFileSync(path.join(workDir, 'lessons.js'), 'utf8');
const appJs = fs.readFileSync(path.join(workDir, 'ui-app.js'), 'utf8');
const imgB64 = fs.readFileSync(path.join(workDir, 'full_box_1600x1120.jpg')).toString('base64');

// Safe replacement avoiding $& special substitution patterns
const safeReplace = (str, token, val) => str.replace(token, () => val);

const bundleScript =
  `window.__FULL_BOX_IMG__="data:image/jpeg;base64,${imgB64}";\n` +
  boardJs + '\n;\n' +
  solverJs + '\n;\n' +
  lessonsJs + '\n;';

let html = tpl;
html = safeReplace(html, '/*__CSS__*/', css);
html = safeReplace(html, '/*__DATA_AND_ENGINE__*/', bundleScript);
html = safeReplace(html, '/*__APP__*/', appJs);

// Sanity checks
if (!html.includes("default-src 'none'")) throw new Error('Missing strict CSP!');
if (html.includes('/*__CSS__*/') || html.includes('/*__DATA_AND_ENGINE__*/') || html.includes('/*__APP__*/')) {
  throw new Error('Unreplaced template token!');
}

const outHtml = path.join(distDir, '模拟电子技术实验箱_离线整合版.html');
fs.writeFileSync(outHtml, html, 'utf8');

// Export all 12 JSON wiring examples
const Lessons = require(path.join(workDir, 'lessons.js'));
for (const preset of Lessons.JSON_PRESETS) {
  const payload = {
    format: 'analogbox-v1',
    lesson: preset.id,
    title: Lessons.LESSONS[preset.id].title,
    state: Lessons.getLessonState(preset.id, true)
  };
  payload.state.power = false;
  fs.writeFileSync(path.join(examplesDir, preset.file), JSON.stringify(payload, null, 2), 'utf8');
}

// Write 00_先读我.txt
const readme = `模拟电子技术实验箱  |  考前模拟离线整合版
集成运算放大器基本运算电路 + 波形产生与有源滤波（共 10 个核心实验 / 12 组工况）

一、快速开始

1. 双击打开「模拟电子技术实验箱_离线整合版.html」（推荐 Chrome 或 Edge）。
2. 无需联网、无需安装插件，支持直接双击本地 file:// 运行。
3. 顶部可在「实物整盘」（还原西工大模电实验箱实物照片 + 底部 PDF 同款仪器端子）与
   「集成运放专项」（高清矢量 SVG 电路板）间一键切换，两个视图各自独立保存接线。

二、第一次考前演练（推荐流程）

1. 左上角选择实验任务（例如「12.1 反相比例运算电路」或「综合1 RC 桥式正弦波振荡器」）。
2. 想自己练手：点击「逐根提示」，按面板黄色编号 1 → 2 依次接线。
3. 想快速看波形和结果：点击右侧「一键演示」（自动完成参考接线、开启电源并预设仪器档位）。
4. 切换到「仪器面板」调整双路直流源 OUT1/OUT2、电位器（支持 ±0.1% 微调）、
   FLUKE 17B 万用表档位（DC V / AC V / Ω）以及 RIGOL 函数信号发生器波形与频率。
5. 切换到「测量表与记录」，可手动记录或点击「采入当前读数」/「一键扫频核对」，并支持导出 CSV。

三、接线操作技巧

• 单击两孔连线；已接孔支持「一孔多线」（孔上数字显示直接连线根数）。
• 点「连续分支」固定一个起点后可连续点击多个终点。
• 单击导线拆单根；右键孔位拆本孔全部；选中已接孔点「本孔接线」逐根管理。
• 支持 Ctrl+Z / Ctrl+Y 撤销重做、淡线、滚轮缩放、拖拽平移与「全盘」复原。
• 鼠标悬停任意接线孔，可实时显示该节点的 DC 电压、RMS 有效值与 Vpp 峰峰值。

四、12 组接线示例（位于「接线示例」文件夹）

在实验箱顶部点「接线文件」→「导入接线 JSON」即可载入（默认断电，核对无误后开右上角电源）：
01_反相比例运算.json          12.1 反相比例（表 12.1，ui = ±0.5, ±1.5 V）
02_同相比例运算.json          12.2 同相比例（表 12.2，增益 +3）
03_反相加法运算.json          12.3 反相加法（表 12.3，双直流源输入）
04_差动减法器_10k.json        12.4 差动减法（R3=RF=10 kΩ）
05_差动减法器_20k.json        12.4 差动减法（R3=RF=20 kΩ，借用 EXT_20K）
06_反相积分运算.json          12.5 反相积分（500 Hz, 1 Vpp 方波 → 三角波）
07_微分运算电路.json          12.6 微分运算（500 Hz, 1 Vpp 方波 → 尖脉冲）
08_RC桥式正弦波振荡器.json    图 12-1（调 POT_10K：35% 不起振 → 42.5% 正弦 → 75% 平顶失真）
09_方波三角波产生器_100nF.json 图 12-2 工况①（R1=10k, R2=20k, C=0.1 μF, f≈500 Hz）
10_方波三角波产生器_47nF.json  图 12-2 工况②（R1=20k, R2=20k, C=0.047 μF, f≈532 Hz）
11_二阶有源低通滤波器.json    图 12-4（表 12-3，fc≈218 Hz 时 Uo≈0.707 Vrms）
12_二阶有源高通滤波器.json    图 12-5（表 12-4，fc≈526 Hz 时 Uo≈0.707 Vrms）

五、真实电路求解说明

本工具内置改进节点法（MNA）非线性时域/直流/电阻求解器，非固定预设动画。
接错正负反馈会导致真实饱和（±10.6 V @ ±12 V 供电），漏接函数发生器或示波器 GND 会触发警告且无闭合信号。
所有 μA741 芯片的 ±12 V 供电（7 脚/4 脚）已在实验板内部连通，可切换为 ±15 V 对照教材理论。
`;
fs.writeFileSync(path.join(distDir, '00_先读我.txt'), readme, 'utf8');

console.log(`Built ${outHtml}`);
console.log(`Size: ${(fs.statSync(outHtml).size / 1024).toFixed(1)} KB`);
console.log(`Exported ${Lessons.JSON_PRESETS.length} JSON presets to ${examplesDir}`);
