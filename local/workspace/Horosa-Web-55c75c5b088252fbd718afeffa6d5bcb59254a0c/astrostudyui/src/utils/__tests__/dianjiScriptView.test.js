// 典籍正文字形:只换屏上显示,字数不变(划线 / 查找高亮 / 段内字位按原文数);繁 → 简护住乾卦之「乾」、用香港档保住「著龜」。
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadDianjiScriptView, lengthSafe, normalizeScriptView, __resetDianjiScriptViewForTests } from '../dianjiScriptView';
import { renderInline } from '../../components/dianji/reader/blocks';
import { normalizeTypography } from '../dianjiTypography';

afterEach(()=>__resetDianjiScriptViewForTests());

test('🔴 繁 → 简:书里本就有的私用区字原样留着,不被当成「乾」的占位换掉', async ()=>{
	const t2s = await loadDianjiScriptView('hans');
	const src = '\uE000字\uE001乾為天';
	const out = t2s(src);
	expect(out.length).toBe(src.length);
	expect(out.charAt(0)).toBe('\uE000');
	expect(out.charAt(2)).toBe('\uE001');
	expect(out.indexOf('乾')).toBe(3);
});

test('繁 → 简:乾卦之乾不转(OpenCC 会转成干)、著龜不成着龟;字数不变', async ()=>{
	const t2s = await loadDianjiScriptView('hans');
	const src = '乾為天,坤為地,巽為風。著龜之法,後天八卦。';
	const out = t2s(src);
	expect(out).toBe('乾为天,坤为地,巽为风。著龟之法,后天八卦。');
	expect(out.length).toBe(src.length);
});

test('简 → 繁:古籍档;字数不变;原文 / 非法档 = 不换', async ()=>{
	const s2t = await loadDianjiScriptView('hant');
	const src = '后天八卦,于是乎著于竹帛';
	expect(s2t(src).length).toBe(src.length);
	expect(s2t(src)).toContain('後天');
	expect(await loadDianjiScriptView('orig')).toBeNull();
	expect(normalizeScriptView('xx')).toBe('orig');
	expect(normalizeTypography({}).scriptView).toBe('orig');
	expect(normalizeTypography({ scriptView: 'hans' }).scriptView).toBe('hans');
});

test('长度兜底:整段换出来长度不等就逐字换,换出来不是一个字的留原字', ()=>{
	const conv = (s)=>(s.length > 1 ? `${s}X` : (s === '甲' ? '乙' : s));
	expect(lengthSafe(conv)('甲丙')).toBe('乙丙');
});

test('渲染:换字只改显示,划线与查找高亮仍落在原文同一字位', async ()=>{
	const t2s = await loadDianjiScriptView('hans');
	const text = '乾為天坤為地';
	const r = renderInline(text, { queries: ['坤為'], highlights: [{ id: 'h1', start: 0, end: 3, color: 'yellow' }], view: t2s });
	const html = renderToStaticMarkup(<div>{r.nodes}</div>);
	expect(html).toContain('乾为天');
	expect(html).toMatch(/<mark[^>]*>坤为<\/mark>/);
	expect(html).toMatch(/data-ann="h1"[^>]*>乾为天</);
	expect(r.hits).toBe(1);
});

test('🔴 竖排:书写方向放在滚动盒本身(只放在里面的正文上,滚动盒仍左起 → 一打开落在卷末、滚轮方向反;WebKit 实测)', ()=>{
	const fs = require('fs');
	const path = require('path');
	const less = fs.readFileSync(path.join(__dirname, '../../components/dianji/dianjiTheme.less'), 'utf8');
	const i = less.indexOf('.dianji-reader-text.is-vertical {');
	expect(i).toBeGreaterThan(0);
	const head = less.slice(i, less.indexOf('.dianji-text', i));
	expect(head).toMatch(/writing-mode:\s*vertical-rl/);
});
