// 典籍排版设置:旧状态的字号档折算、越界收拢、一键档识别、对比度计算与四套底色的达标
import { normalizeTypography, presetOf, DIANJI_TYPO_PRESETS, DIANJI_TYPO_DEFAULT, typographyStyle, charsPerLine, parseCssColor, contrastRatio } from '../../../utils/dianjiTypography';
import { normalizeDianjiState } from '../../../utils/dianjiState';
import fs from 'fs';
import path from 'path';

test('🔴 旧状态只有字号四档:按那一档折成字号;其余排版取标准档;越界收拢到范围、按步长取整', ()=>{
	expect(normalizeDianjiState({ fontStep: 3 }).fontPx).toBe(22);
	expect(normalizeDianjiState({}).fontPx).toBe(17);
	const t = normalizeTypography({ fontPx: 99, lineHeight: 0.2, letterSpacing: '0.033', measure: 'x', fontFamily: 'comic', readTheme: 'neon', justify: 'yes' });
	expect(t).toEqual({ ...DIANJI_TYPO_DEFAULT, fontPx: 30, lineHeight: 1.5, letterSpacing: 0.03, justify: false });
});

test('一键档:设成哪一档就认出哪一档;改了任何一项 = 自定义;舒适档符合 WCAG 1.4.8(行距 ≥ 1.5、每行 ≤ 40 字、不两端对齐)', ()=>{
	DIANJI_TYPO_PRESETS.forEach((p)=>expect(presetOf(normalizeTypography({ ...p.set, fontFamily: 'kai' }))).toBe(p.value));
	expect(presetOf(normalizeTypography({ ...DIANJI_TYPO_PRESETS[1].set, fontPx: 20 }))).toBe('custom');
	const c = normalizeTypography(DIANJI_TYPO_PRESETS.find((p)=>p.value === 'comfort').set);
	expect(c.lineHeight).toBeGreaterThanOrEqual(1.5);
	expect(charsPerLine(c)).toBeLessThanOrEqual(40);
	expect(c.justify).toBe(false);
	expect(typographyStyle(c)).toMatchObject({ '--dianji-fs': '19px', '--dj-lh': '2.1', '--dj-text-w': '608px' });
});

test('对比度:认 rgb / rgba / color(srgb) / #hex;半透明前景先叠到底色上再算', ()=>{
	expect(parseCssColor('rgb(0, 0, 0)')).toEqual({ r: 0, g: 0, b: 0, a: 1 });
	expect(parseCssColor('color(srgb 1 1 1 / 0.5)')).toEqual({ r: 255, g: 255, b: 255, a: 0.5 });
	expect(parseCssColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
	expect(parseCssColor('var(--x)')).toBe(null);
	expect(contrastRatio(parseCssColor('#000'), parseCssColor('#fff'))).toBeCloseTo(21, 5);
	expect(contrastRatio(parseCssColor('rgba(0,0,0,0)'), parseCssColor('#fff'))).toBeCloseTo(1, 5);
});

test('🔴 四套阅读底色是整个阅读器的一整套:正文 ≥ 7 : 1;淡字、强调色字、警示 / 朱 / 蓝 ≥ 4.5 : 1;强调色(焦点环)≥ 3 : 1 —— 在底色与面色上都算', ()=>{
	const less = fs.readFileSync(path.join(__dirname, '../dianjiTheme.less'), 'utf8');
	const rules = less.split('\n').filter((l)=>/\.dianji-reader\.is-theme-[a-z]+ \{ --horosa-bg/.test(l));
	expect(rules.length).toBeGreaterThanOrEqual(5);   // 纸 / 夜 / 墨 / 高对比(亮、暗两套)
	rules.forEach((l)=>{
		const v = (k)=>{ const m = (new RegExp(`--horosa-${k}: (#[0-9a-f]{6})`)).exec(l); expect([k, !!m]).toEqual([k, true]); return parseCssColor(m[1]); };
		[v('bg'), v('surface-solid')].forEach((bg)=>{
			expect(contrastRatio(v('text'), bg)).toBeGreaterThanOrEqual(7);
			['text-soft', 'muted', 'placeholder', 'accent-strong', 'warn', 'danger', 'cinnabar', 'info'].forEach((k)=>{ expect([k, contrastRatio(v(k), bg) >= 4.5]).toEqual([k, true]); });
			expect(contrastRatio(v('accent'), bg)).toBeGreaterThanOrEqual(3);
		});
		// 明暗两族里的线色、分段控件、焦点环、页内派生色一并给(在同一个元素上重算)
		expect(/\.dianji-scope-(light|dark)\(\);/.test(l)).toBe(true);
	});
	['.dianji-scope-light() {', '.dianji-scope-dark() {', '.dianji-scope-common() {'].forEach((s)=>{ expect(less.indexOf(s) >= 0).toBe(true); });
	const common = less.slice(less.indexOf('.dianji-scope-common() {'), less.indexOf('.dianji-scope-light() {'));
	['--horosa-focus-ring', '--horosa-focus-outline', '.dianji-derived();', '.dianji-hl-colors();', 'background: var(--horosa-bg)'].forEach((s)=>{ expect([s, common.indexOf(s) >= 0]).toEqual([s, true]); });
});
