// 页头随可用宽逐级收紧:升 / 退档判据(纯函数)与样式接线。
import fs from 'fs';
import path from 'path';
import { nextHeaderDensity, HEADER_DENSITY_MAX } from '../headerDensity';

describe('nextHeaderDensity', ()=>{
	test('放得下不动;内容比可用宽宽就升一档并记下这一档要的宽', ()=>{
		expect(nextHeaderDensity(0, 1440, 1440, [])).toEqual({ level: 0, needAt: [] });
		expect(nextHeaderDensity(0, 853, 980, [])).toEqual({ level: 1, needAt: [980] });
		expect(nextHeaderDensity(1, 711, 860, [980])).toEqual({ level: 2, needAt: [980, 860] });
	});
	test('1px 以内的取整差不升档', ()=>{
		expect(nextHeaderDensity(1, 853, 854, [980]).level).toBe(1);
	});
	test('退档只在可用宽够上一档要的宽时(不来回跳)', ()=>{
		expect(nextHeaderDensity(2, 859, 859, [980, 860]).level).toBe(2);
		expect(nextHeaderDensity(2, 860, 860, [980, 860]).level).toBe(1);
		expect(nextHeaderDensity(1, 979, 979, [980]).level).toBe(1);
		expect(nextHeaderDensity(1, 980, 980, [980]).level).toBe(0);
	});
	test('最紧一档封顶;量不到宽时不动', ()=>{
		expect(nextHeaderDensity(HEADER_DENSITY_MAX, 300, 900, [1, 2, 3]).level).toBe(HEADER_DENSITY_MAX);
		expect(nextHeaderDensity(1, 0, 0, [980]).level).toBe(1);
	});
});

describe('接线', ()=>{
	const read = (rel)=>fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8');
	test('页头挂 data-density、按统一 RO 入口量自己的宽;收成图标的按钮有读屏名', ()=>{
		const src = read('components/homepage/PageHeader.js');
		expect(src).toMatch(/attachHeaderDensity\(headerBoxRef\.current, setHeaderDensity, createDeferredResizeObserver\)/);
		expect(src).toMatch(/data-density=\{headerDensity\}/);
		['AI导出', '设置', '帮助', '新命盘'].forEach((name)=>{ expect(src).toContain(`aria-label="${name}"`); });
	});
	test('当前模块不再绝对定位压在正中,三列 1fr auto 1fr 排', ()=>{
		const less = read('components/homepage/PageHeader.less');
		expect(less).toMatch(/grid-template-columns: minmax\(max-content, 1fr\) auto minmax\(max-content, 1fr\);/);
		expect(less).toMatch(/\.astroUserbox \.astroCurrentModule \{\s*position: relative;[\s\S]*?transform: none;/);
	});
});

describe('attachHeaderDensity:页头盒宽不变、内容变宽也重判', ()=>{
	it('加进一枚钮把内容撑宽 → 升档', async ()=>{
		const { attachHeaderDensity } = require('../headerDensity');
		const el = document.createElement('div');
		document.body.appendChild(el);
		let content = 800;
		Object.defineProperty(el, 'clientWidth', { get: ()=>872 });
		Object.defineProperty(el, 'scrollWidth', { get: ()=>content });
		const levels = [];
		const off = attachHeaderDensity(el, (lv)=>levels.push(lv), ()=>({ observe(){}, disconnect(){} }));
		expect(levels).toEqual([]);
		content = 923;
		el.appendChild(document.createElement('button'));   // 换亮色多出「切换配色」钮
		await new Promise((r)=>setTimeout(r, 50));
		expect(levels.length).toBeGreaterThan(0);
		off();
	});
});
