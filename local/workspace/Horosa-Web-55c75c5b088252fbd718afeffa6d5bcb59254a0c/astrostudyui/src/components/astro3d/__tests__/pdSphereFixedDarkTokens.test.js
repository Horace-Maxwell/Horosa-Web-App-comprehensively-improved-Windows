// 主限天球(恒暗域)里的控件不随 App 主题翻色 —— 源码级契约。
//
// 天球的工具条 / 时间轴 / 「扩展」弹层盖在永远暗底的星空上,字和底是成对写死的定色(fixedInkContrastGuard 登记的定色暗面板)。
// 可全站「各页输入框 / 下拉」那批实底规则(星运页也在其列)按主题令牌给下拉上底,带 !important,权重还随人改:
// 本域原先靠双写类名比它高一档压住,那批规则后来为了停用态多加一个 :not() 就与本域打平、源码又在后 →
// 亮色主题下年龄轴下拉成了宣纸底、框里浅字 1.45:1(真 WebKit 对比度扫荡实报)。
// 现在的做法不比权重:本域在下拉本体上重定义那批规则取的令牌,不论哪条赢,解析出来都是暗底。本文件锁三件事:
//   ① 凡能落到天球年龄轴下拉选择框上的 !important 底色规则(本域那条、挂在星运页上的、不挂页面的通用条),
//      按「本域令牌 → 各主题令牌」解析后,与框里的字(本域定色)对比度都 ≥ 4.5;有规则取了本域没重定义的令牌、解析成浅底 = 红
//      (该把那个令牌补进本域,而不是再去比权重)。
//   ② 天球组件自身的行内字色 / 底色 / 边色不引用 --horosa-* 主题令牌(恒暗域里它会随主题翻色;要定色就成对写死)。
//   ③ 与表格共用的扩展面板,行内引用的主题令牌在恒暗弹层(.horosa-pdsphere-ext-pop)上都有重定义。
// 真实层叠只有真机看得到:发版基线的对比度扫荡(contrast_sweep.sh,亮 / 暗 × 星运页 × 主限天球页签)是另一道闸。
import fs from 'fs';
import path from 'path';

const traverse = require('@babel/traverse').default;
const { readSource } = require('../../../utils/__tests__/helpers/sourceSet');
const { stripComments } = require('../../../utils/__tests__/helpers/lessRules');
const { parseModule } = require('../../../utils/__tests__/helpers/importSpecs');

const SRC = path.join(__dirname, '..', '..', '..');
const APPLESS = stripComments(readSource(path.join(SRC, 'layouts', 'app.less')));
const BASE = fs.readFileSync(path.join(SRC, 'layouts', 'app', '01-base.less'), 'utf8');
const SPHERE_FILE = path.join(SRC, 'components', 'astro3d', 'AstroPDSphere.js');
const PANEL_FILE = path.join(SRC, 'components', 'astro', 'PdExtensionPanel.js');

const ISLAND_SELECT = '.horosa-workspace-shell .horosa-pdsphere-chrome .ant-select';
const ISLAND_ITEM = '.horosa-workspace-shell .horosa-pdsphere-chrome .ant-select-selection-item';
const EXT_POP = '.horosa-pdsphere-ext-pop';

// ── 规则表:按括号层级切顶层逗号(:is( … , … ) 里的逗号不切);:global / @media 只当容器 ──
function splitTop(head){
	const out = [];
	let depth = 0;
	let cur = '';
	for(const ch of head){
		if(ch === '('){ depth += 1; }
		if(ch === ')'){ depth -= 1; }
		if(ch === ',' && depth === 0){ out.push(cur); cur = ''; }else{ cur += ch; }
	}
	out.push(cur);
	return out.map((s)=>s.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
function parseRules(text){
	const out = [];
	const stack = [];
	let buf = '';
	for(let i = 0; i < text.length; i += 1){
		const ch = text[i];
		if(ch === '{'){
			const head = buf.trim(); buf = '';
			if(head === '' || /^(@media|@supports|:global\s*$|@keyframes|@font-face)/.test(head)){
				stack.push({ container: true, skip: /^(@keyframes|@font-face)/.test(head) });
			}else{
				const parent = [...stack].reverse().find((x)=>!x.container);
				let sel = splitTop(head);
				if(parent){ sel = parent.sel.flatMap((p)=>sel.map((c)=>(c.indexOf('&') >= 0 ? c.replace(/&/g, p) : `${p} ${c}`))); }
				stack.push({ sel, decls: {}, skip: stack.some((x)=>x.skip) });
			}
		}else if(ch === '}'){
			const top = stack.pop();
			const last = buf.trim(); buf = '';
			if(top && !top.container){
				if(last){ addDecl(top, last); }
				if(!top.skip){ out.push(top); }
			}
		}else if(ch === ';'){
			const top = stack[stack.length - 1];
			if(top && !top.container){ addDecl(top, buf.trim()); }
			buf = '';
		}else{
			buf += ch;
		}
	}
	return out;
}
function addDecl(rule, d){
	const m = d.match(/^(--[\w-]+|[a-z-]+)\s*:\s*([\s\S]+)$/);
	if(!m){ return; }
	rule.decls[m[1]] = { v: m[2].replace(/!important\s*$/, '').trim(), imp: /!important\s*$/.test(m[2]) };
}
const RULES = parseRules(APPLESS);
const rulesFor = (sel)=>RULES.filter((r)=>r.sel.indexOf(sel) >= 0);
const tokenBlock = (sel)=>{
	const out = {};
	rulesFor(sel).forEach((r)=>Object.keys(r.decls).forEach((k)=>{ if(/^--horosa-/.test(k)){ out[k] = r.decls[k].v; } }));
	return out;
};

// ── 主题令牌(01-base 的宣纸 / 经典白 / 暗三块)──
function blockVars(selectorLine){
	const i = BASE.indexOf(selectorLine);
	if(i < 0){ throw new Error(`主题块没找到:${selectorLine}`); }
	const body = BASE.slice(i + selectorLine.length, BASE.indexOf('\n    }', i)).replace(/\/\*[\s\S]*?\*\//g, '');
	const out = {};
	const re = /(--[\w-]+)\s*:\s*([^;]+);/g;
	let m = re.exec(body);
	while(m){ out[m[1]] = m[2].trim(); m = re.exec(body); }
	return out;
}
const LIGHT = blockVars('    :root {');
const THEMES = {
	light: LIGHT,
	classic: { ...LIGHT, ...blockVars("    :root[data-horosa-light-flavor='classic'] {") },
	dark: { ...LIGHT, ...blockVars("    :root[data-horosa-appearance='dark'] {") },
};
// 选择器适用于哪几档主题(:not(…) 里的不算)
function themesOf(sel){
	const bare = sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '');
	if(/data-horosa-appearance=['"]dark['"]/.test(bare)){ return ['dark']; }
	if(/data-horosa-light-flavor=['"]classic['"]/.test(bare)){ return ['classic']; }
	if(/data-horosa-appearance=['"]light['"]/.test(bare) || /:not\(\[data-horosa-appearance=['"]dark['"]\]\)/.test(sel)){ return ['light', 'classic']; }
	return ['light', 'classic', 'dark'];
}
// 值里的 var() 先按本域令牌解析、本域没有的再按该主题取(与浏览器的继承解析同序:令牌在离元素最近的一层生效)
function resolve(value, scope, theme, depth = 0){
	return `${value}`.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (all, name, fb)=>{
		const hit = scope[name] !== undefined ? scope[name] : THEMES[theme][name];
		if(hit !== undefined && depth < 8){ return resolve(hit, scope, theme, depth + 1); }
		return fb !== undefined ? fb.trim() : all;
	});
}

// ── 对比度 ──
function parseColor(v){
	const s = `${v}`.trim().toLowerCase();
	let m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/);
	if(m){ return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] }; }
	m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
	if(m){
		let h = m[1]; if(h.length === 3){ h = h.split('').map((c)=>c + c).join(''); }
		return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
	}
	return null;
}
const lum = (c)=>{ const f = (x)=>{ const v = x / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
const ratio = (a, b)=>{ const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// 能落到天球年龄轴下拉选择框上的 !important 底色规则:选择器里有 .ant-select-selector,停用态(:not 之外写了 -disabled)不算;
// 要么挂在本域 / 星运页上,要么除壳与下拉自身的类之外不挂任何别的类(全站通用条)
const AMBIENT = new Set(['.horosa-workspace-shell', '.ant-select', '.ant-select-selector', '.ant-select-single', '.ant-select-sm', '.ant-select-show-arrow']);
function reachesIsland(sel){
	if(!/\.ant-select-selector\b/.test(sel)){ return false; }
	const bare = sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '');
	if(/-disabled\b|:hover|:focus|-focused\b|-open\b/.test(bare)){ return false; }
	if(/\.horosa-pdsphere-chrome\b|\.horosa-direction-page\b/.test(sel)){ return true; }
	if(/:is\(/.test(bare)){ return false; }
	return (bare.match(/\.[\w-]+/g) || []).every((c)=>AMBIENT.has(c));
}
function bgCandidates(){
	const out = [];
	RULES.forEach((r)=>{
		const bg = ['background', 'background-color'].map((p)=>r.decls[p]).find((d)=>d && d.imp);
		if(!bg){ return; }
		r.sel.filter(reachesIsland).forEach((sel)=>out.push({ sel, value: bg.v }));
	});
	return out;
}

describe('🔴 主限天球恒暗域:年龄轴下拉不随主题变白', ()=>{
	const island = tokenBlock(ISLAND_SELECT);
	const itemRule = rulesFor(ISLAND_ITEM).find((r)=>r.decls.color);
	const ink = itemRule ? parseColor(itemRule.decls.color.v) : null;

	it('本域在下拉本体上重定义了底 / 字 / 边三个令牌,框里的字是本域定色', ()=>{
		['--horosa-surface-solid', '--horosa-text', '--horosa-border'].forEach((k)=>expect([k, island[k] !== undefined]).toEqual([k, true]));
		expect(ink).not.toBeNull();
		expect(parseColor(island['--horosa-text'])).toEqual(ink);
	});

	it('能落到选择框上的每条 !important 底色规则,在它适用的每档主题下都是暗底(与框里的字 ≥ 4.5:1)', ()=>{
		const cands = bgCandidates();
		// 本域那条 + 星运页所在的那批实底规则(亮色那条正是出事的那条)都得认到,否则是判据自己失明
		expect(cands.some((c)=>c.sel.indexOf('.horosa-pdsphere-chrome') >= 0)).toBe(true);
		expect(cands.some((c)=>/data-horosa-appearance='light'/.test(c.sel) && c.sel.indexOf('.horosa-direction-page') >= 0)).toBe(true);
		const bad = [];
		cands.forEach(({ sel, value })=>themesOf(sel).forEach((theme)=>{
			const v = resolve(value, island, theme);
			const c = parseColor(v);
			if(!c){ bad.push(`${theme} 解析不出底色:${value} → ${v} @ ${sel.slice(0, 120)}`); return; }
			const cr = ratio(ink, c);
			if(cr < 4.5){ bad.push(`${theme} ${value} → ${v} 与框里的字只有 ${cr.toFixed(2)}:1 @ ${sel.slice(0, 120)}`); }
		}));
		expect(bad).toEqual([]);
	});

	it('判别力:不在下拉本体上重定义令牌时,亮色那条全站实底规则会把选择框解析成宣纸底(< 3:1)', ()=>{
		const lightPage = bgCandidates().find((c)=>/data-horosa-appearance='light'/.test(c.sel) && c.sel.indexOf('.horosa-direction-page') >= 0);
		expect(lightPage).toBeTruthy();
		const bare = parseColor(resolve(lightPage.value, {}, 'light'));
		expect(bare).not.toBeNull();
		expect(ratio(ink, bare)).toBeLessThan(3);
	});
});

// JS 文件里行内样式的字色 / 底色 / 边色值中引用的 --horosa-* 令牌
const INK_KEYS = new Set(['color', 'background', 'backgroundColor', 'borderColor', 'borderTopColor', 'borderBottomColor', 'fill', 'stroke']);
function inlineInkTokens(file){
	const src = readSource(file);
	const out = [];
	traverse(parseModule(src), {
		ObjectProperty(p){
			const k = p.node.key && (p.node.key.name || p.node.key.value);
			if(!INK_KEYS.has(k)){ return; }
			const text = src.slice(p.node.value.start, p.node.value.end);
			const re = /var\(\s*(--horosa-[\w-]+)/g;
			let m = re.exec(text);
			while(m){ out.push(`${k}: ${m[1]}`); m = re.exec(text); }
		},
	});
	return out;
}

describe('🔴 恒暗域里不取随主题变的令牌', ()=>{
	it('天球组件的行内字色 / 底色 / 边色不引用 --horosa-* 主题令牌', ()=>{
		expect(inlineInkTokens(SPHERE_FILE)).toEqual([]);
	});

	it('共用扩展面板行内引用的主题令牌,在恒暗弹层上都有重定义', ()=>{
		const refs = [...new Set(inlineInkTokens(PANEL_FILE).map((x)=>x.split(': ')[1]))];
		expect(refs.length).toBeGreaterThan(0);   // 目前是「全选 | 清空」的分隔竖线;认不到 = 判据失明
		const pop = tokenBlock(EXT_POP);
		refs.forEach((name)=>expect([name, pop[name] !== undefined]).toEqual([name, true]));
		// 重定义成的颜色在弹层暗底上读得清(弹层底取本文件之外 less 里写死的那条)
		const bgRule = rulesFor(`${EXT_POP} .ant-popover-inner`).find((r)=>r.decls.background);
		const bg = parseColor(bgRule.decls.background.v);
		refs.forEach((name)=>expect([name, ratio(parseColor(pop[name]), bg) >= 4.5]).toEqual([name, true]));
	});
});
