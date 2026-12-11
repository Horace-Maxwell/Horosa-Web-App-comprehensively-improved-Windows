import fs from 'fs';
import path from 'path';
import { sgStyle } from '../StartupGate';
import { renderArmillary, ARMILLARY_VIEW } from '../startupArmillary';

// horosa_sg_orbit_compositor_v1(Windows overlay 用例):启动骨架 / 页面代码块占位 / 启动等待层上那段绕圈的金光,
// 由样式里的旋转动画驱动(只动合成层),不再起 SVG 自带动画。
// SVG 自带动画每一帧都在页面主线程上算一次并重画;这三层正盖在主界面启动的那两三秒上 —— 主线程在挂载整个应用,
// 本机服务也在同时启动。打包版同机交替实测:自带动画把温启到就绪拖慢约 6%(进主界面晚约 0.2 秒),换成样式旋转后回到与上一版持平。
// 本用例钉三件事:样式动画在、三处都不再起自带动画、「绕盒子中心转 = 绕仪器中心转」这个前提成立。
const UI = path.resolve(__dirname, '../../../..');
const read = (rel)=>fs.readFileSync(path.join(UI, rel), 'utf8');
const RULES = [
	'.horosa-sg-art .lx-arm-svg, .horosa-sg-art .lx-arm-over { will-change: transform; }',
	'.horosa-sg-art .lx-arm-over { transform-origin: 50% 50%; animation: horosa-sg-orbit 2.2s linear infinite; }',
	'@keyframes horosa-sg-orbit { to { transform: rotate(360deg); } }',
	'@media (prefers-reduced-motion: reduce) { .horosa-sg-art .lx-arm-over { animation: none; } }',
];

describe('启动等待层的绕圈动画只动合成层', ()=>{
	it('样式里有旋转动画、两层各自成层、「减少动态效果」时停住', ()=>{
		const css = sgStyle('x.png');
		expect(css).toContain('horosa_sg_orbit_compositor_v1');
		RULES.forEach((rule)=>{ expect(css).toContain(rule); });
	});

	it('HTML 模板里的启动骨架用的是同一组规则(逐字)', ()=>{
		const doc = read('src/pages/document.ejs');
		expect(doc).toContain('horosa_sg_orbit_compositor_v1');
		RULES.forEach((rule)=>{ expect(doc).toContain(rule); });
	});

	it('三处都不再起 SVG 自带动画', ()=>{
		['src/components/common/StartupGate.js', 'src/pages/document.ejs', 'src/components/common/BootRouteLoading.js'].forEach((rel)=>{
			expect(read(rel)).not.toMatch(/beginElement/);
		});
	});

	it('绕盒子中心转 = 绕仪器中心转;转一圈的时长与仪器自带动画同一个数;被转的那一层里只有外圈', ()=>{
		// 样式旋转的轴心写的是 50% 50%:仪器的圆心必须正在视图框正中,否则金光会绕偏
		expect(ARMILLARY_VIEW.cx * 2).toBe(ARMILLARY_VIEW.w);
		expect(ARMILLARY_VIEW.cy * 2).toBe(ARMILLARY_VIEW.h);
		const html = renderArmillary({ uid: 't' });
		const dur = /<animateTransform class="lx-orbit"[^>]*dur="([^"]+)"/.exec(html);
		expect(dur).toBeTruthy();
		expect(RULES[1]).toContain(`horosa-sg-orbit ${dur[1]} linear infinite`);
		// 被整体旋转的是 .lx-arm-over 这一层:里面只许有外圈那段弧、端点与停止标记(后两样在等待层里不显示),没有仪器本体
		const over = /<svg class="lx-arm-over"[\s\S]*?<\/svg>/.exec(html);
		expect(over).toBeTruthy();
		expect(over[0]).toContain('class="lx-arc"');
		expect(over[0]).not.toMatch(/class="a[lg]\b/);
		const groups = (over[0].match(/<g class="([^"]+)"/g) || []).map((s)=>s.replace(/^<g class="|"$/g, ''));
		expect(groups.sort()).toEqual(['lx-arc-g', 'lx-head', 'lx-stop']);
	});
});
