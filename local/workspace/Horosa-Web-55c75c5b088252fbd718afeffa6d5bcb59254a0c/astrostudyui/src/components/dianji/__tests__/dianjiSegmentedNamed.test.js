// 典籍页的分段控件(XQSegmented)必须带 name 与组名(aria-label):不带的话每个选项各占一个 Tab 停顿、方向键不动、
// 读屏念「第 1 项,共 1 项」且整组没有名字(WCAG 1.3.1 / 4.1.2;W3C APG Radio Group)。antd 4 的 Radio.Group 不会自动给 name。
const fs = require('fs');
const path = require('path');
const { jsxElements } = require('../../../utils/__tests__/helpers/jsxProps');

const DIR = path.join(__dirname, '..');
const files = [];
(function walk(d){ fs.readdirSync(d).forEach((f)=>{ const p = path.join(d, f); if(fs.statSync(p).isDirectory()){ if(f !== '__tests__'){ walk(p); } }else if(/\.js$/.test(f)){ files.push(p); } }); })(DIR);

test('🔴 典籍页每个 XQSegmented 都带 name 与 aria-label', ()=>{
	const bad = [];
	let n = 0;
	files.forEach((f)=>{
		jsxElements(fs.readFileSync(f, 'utf8'), 'XQSegmented').forEach((a)=>{
			n += 1;
			if(!a.name || !(a['aria-label'] || a['aria-labelledby'])){ bad.push(`${path.relative(DIR, f)}: ${JSON.stringify(Object.keys(a))}`); }
		});
	});
	expect(n).toBeGreaterThan(10);
	expect(bad).toEqual([]);
});

test('判别力:少了 name 即认得出', ()=>{
	const a = jsxElements('const x = <XQSegmented aria-label="排序" value={v} options={o} />;', 'XQSegmented')[0];
	expect(!!a.name).toBe(false);
});
