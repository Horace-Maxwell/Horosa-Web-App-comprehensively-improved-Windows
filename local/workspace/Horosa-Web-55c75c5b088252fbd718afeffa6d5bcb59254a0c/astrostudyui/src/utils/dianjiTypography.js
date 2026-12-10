// 典籍阅读器的排版设置(单一出处):字体、字号、行距、字距、版心宽度、底色、两端对齐、夹注加深。
// 一键档按无障碍标准定(WCAG 2.2 · 1.4.8 视觉呈现:行距至少 1.5 倍、每行不超过 40 个中日韩字、可不两端对齐、
// 用户可选前景背景色;1.4.3 文字对比 4.5:1);面板做法同主流电子书阅读器的「主题与设置」/「Aa」面板。
// 存在典籍页状态 horosa.dianji.state.v1 里(settings,随备份走),字段平铺,旧状态没有这些字段时按「标准」档补。

import { normalizeScriptView } from './dianjiScriptView';

export const DIANJI_FONT_FAMILIES = Object.freeze([
	{ value: 'song', label: '宋', css: '"Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", "SimSun", "HorosaRareCJK", serif' },
	{ value: 'kai', label: '楷', css: '"Kaiti SC", "STKaiti", "KaiTi", "BiauKai", "HorosaRareCJK", serif' },
	{ value: 'fangsong', label: '仿宋', css: '"STFangsong", "FangSong", "FangSong_GB2312", "Songti SC", "HorosaRareCJK", serif' },
	{ value: 'hei', label: '黑', css: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "HorosaRareCJK", sans-serif' },
]);
export const DIANJI_READ_THEMES = Object.freeze([
	{ value: 'auto', label: '跟随' },
	{ value: 'paper', label: '纸' },
	{ value: 'night', label: '夜' },
	{ value: 'ink', label: '墨' },
	{ value: 'contrast', label: '黑白' },   // 底色这一项叫「黑白」,与一键档的「高对比」(还改字号行距)分开
]);
export const DIANJI_TYPO_RANGE = Object.freeze({
	fontPx: [14, 30, 1],
	lineHeight: [1.5, 2.6, 0.05],
	letterSpacing: [0, 0.16, 0.01],
	measure: [22, 48, 1],
});
export const DIANJI_TYPO_DEFAULT = Object.freeze({ fontFamily: 'song', fontPx: 17, lineHeight: 1.95, letterSpacing: 0.02, measure: 36, readTheme: 'auto', justify: true, noteBoost: false, scriptView: 'orig', writing: 'h' });

// 一键档
export const DIANJI_TYPO_PRESETS = Object.freeze([
	{ value: 'standard', label: '标准', set: { fontPx: 17, lineHeight: 1.95, letterSpacing: 0.02, measure: 36, justify: true, noteBoost: false, readTheme: 'auto' } },
	{ value: 'comfort', label: '舒适', set: { fontPx: 19, lineHeight: 2.1, letterSpacing: 0.04, measure: 32, justify: false, noteBoost: true, readTheme: 'auto' } },
	{ value: 'large', label: '大字', set: { fontPx: 24, lineHeight: 2.0, letterSpacing: 0.04, measure: 26, justify: false, noteBoost: true, readTheme: 'auto' } },
	{ value: 'contrast', label: '高对比', set: { fontPx: 19, lineHeight: 2.0, letterSpacing: 0.03, measure: 32, justify: false, noteBoost: true, readTheme: 'contrast' } },
]);

const clampStep = (v, [min, max, step], d)=>{
	const n = Number(v);
	if(v === undefined || v === null || v === '' || !Number.isFinite(n)){ return d; }
	const snapped = Math.round(Math.max(min, Math.min(max, n)) / step) * step;
	return Number(Math.max(min, Math.min(max, snapped)).toFixed(3));
};

// 状态里的原始字段 → 规范排版;legacyFontPx = 旧「字号四档」折出的字号(没存过新字号时用它)
export function normalizeTypography(r, legacyFontPx){
	const x = r && typeof r === 'object' ? r : {};
	const D = DIANJI_TYPO_DEFAULT;
	return {
		fontFamily: DIANJI_FONT_FAMILIES.some((f)=>f.value === x.fontFamily) ? x.fontFamily : D.fontFamily,
		fontPx: clampStep(x.fontPx === undefined ? (legacyFontPx || D.fontPx) : x.fontPx, DIANJI_TYPO_RANGE.fontPx, D.fontPx),
		lineHeight: clampStep(x.lineHeight, DIANJI_TYPO_RANGE.lineHeight, D.lineHeight),
		letterSpacing: clampStep(x.letterSpacing, DIANJI_TYPO_RANGE.letterSpacing, D.letterSpacing),
		measure: clampStep(x.measure, DIANJI_TYPO_RANGE.measure, D.measure),
		readTheme: DIANJI_READ_THEMES.some((t)=>t.value === x.readTheme) ? x.readTheme : D.readTheme,
		justify: x.justify === undefined ? D.justify : x.justify === true,
		noteBoost: x.noteBoost === true,
		// 正文字形(原文 / 简体 / 繁体;只换屏上显示,见 dianjiScriptView)
		scriptView: normalizeScriptView(x.scriptView),
		// 排式:h 横排(缺省)/ v 竖排(阅读层自右向左;底本层本就竖排)
		writing: x.writing === 'v' ? 'v' : 'h',
	};
}

// 现在的设置正好是哪一档(都不是 = 'custom')
export function presetOf(t){
	const hit = DIANJI_TYPO_PRESETS.find((p)=>Object.keys(p.set).every((k)=>t[k] === p.set[k]));
	return hit ? hit.value : 'custom';
}

export function fontCssOf(family){ return (DIANJI_FONT_FAMILIES.find((f)=>f.value === family) || DIANJI_FONT_FAMILIES[0]).css; }

// 阅读区的样式变量
export function typographyStyle(t){
	return {
		'--dianji-fs': `${t.fontPx}px`,
		'--dj-lh': `${t.lineHeight}`,
		'--dj-ls': `${t.letterSpacing}em`,
		'--dj-measure': `${t.measure}em`,
		'--dj-read-font': fontCssOf(t.fontFamily),
		'--dj-text-w': `${Math.round(t.measure * t.fontPx)}px`,   // 版心宽(不含页边段号列与段旁按钮列)
	};
}

// 每行大约几个字(版心宽 ÷ 一个字连字距的宽)
export function charsPerLine(t){ return Math.floor(t.measure / (1 + t.letterSpacing)); }

// ── 对比度(WCAG 2.x 相对亮度公式)──
// 认 rgb() / rgba() / color(srgb …)(浏览器把 color-mix 的计算值写成后者)/ #rgb / #rrggbb;认不出回 null
export function parseCssColor(s){
	const t = `${s || ''}`.trim();
	let m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(t);
	if(m){ return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]) }; }
	m = /^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i.exec(t);
	if(m){ return { r: +m[1] * 255, g: +m[2] * 255, b: +m[3] * 255, a: m[4] === undefined ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]) }; }
	m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(t);
	if(m){ const h = m[1].length === 3 ? m[1].split('').map((c)=>c + c).join('') : m[1]; return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 }; }
	return null;
}
const lin = (c)=>{ const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
export function luminance(c){ return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b); }
// 前景(可半透明)叠在不透明背景上的对比度
export function contrastRatio(fg, bg){
	if(!fg || !bg){ return null; }
	const a = fg.a === undefined ? 1 : fg.a;
	const mix = { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) };
	const l1 = luminance(mix);
	const l2 = luminance(bg);
	return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
