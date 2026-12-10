// 典籍正文里的扩展区汉字:本机画不出时登记过的叠通行写法 / 拆字说明显示,原字留在文本里(选区字位、复制都按原字);
// 没登记的不乱猜、原样画并给悬停说明;画得出时一个字都不动。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { renderInline } from '../reader/blocks';
import { setRareGlyphProbe } from '../../../utils/rareChars';
import { sourceOffsetIn } from '../reader/selection';

let host;
beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); setRareGlyphProbe(null); });
const draw = (text, opts)=>act(()=>{ ReactDOM.render(<p>{renderInline(text, opts).nodes}</p>, host); });
// 原文视图:去掉 [data-skip](代显字 / 朱批 / 页码)后的字 —— 选区字位、复制带出处都按这个算
const plain = (el)=>{ const c = el.cloneNode(true); c.querySelectorAll('[data-skip]').forEach((n)=>n.remove()); return c.textContent; };

describe('扩展区汉字', ()=>{
	test('画不出:登记过的叠通行写法,原字留在文本里且对读屏隐藏;没登记的原样画并说明是本机缺字', ()=>{
		setRareGlyphProbe(()=>false);
		draw('天𤣥地𫝊人');
		expect(plain(host)).toBe('天𤣥地𫝊人');
		const same = host.querySelector('.dianji-rare.is-same');
		const sub = same.querySelector('.dianji-rare-sub');
		// 代显字是真实子元素(不靠 CSS 生成字:那样不经界面简繁显示层),带 data-skip、不算字位
		expect(sub.textContent).toBe('玄');
		expect(sub.getAttribute('data-skip')).toBe('1');
		expect(same.hasAttribute('data-sub')).toBe(false);
		expect(same.querySelector('.dianji-rare-orig').getAttribute('aria-hidden')).toBe('true');
		expect(same.getAttribute('title')).toContain('复制、检索、导出都用原字');
		const miss = host.querySelector('.dianji-rare.is-missing');
		expect(miss.textContent).toBe('𫝊');
		expect(miss.getAttribute('title')).toContain('U+2B74A');
	});
	test('拆字说明(没有通行写法的):走拆字档', ()=>{
		setRareGlyphProbe(()=>false);
		draw('其𠹑');
		expect(host.querySelector('.dianji-rare.is-parts .dianji-rare-sub').textContent).toBe('〔左口右臬〕');
		expect(plain(host)).toBe('其𠹑');
	});
	test('划线 / 人名标注的字位照原文算:罕见字在划线里,划线框住的正是原字', ()=>{
		setRareGlyphProbe(()=>false);
		draw('天𤣥地', { highlights: [{ id: 'h', start: 1, end: 3, color: 'y' }] });
		const hl = host.querySelector('.dianji-hl');
		expect(plain(hl)).toBe('𤣥');
		expect(hl.querySelector('.dianji-rare')).toBeTruthy();
	});
	test('选区字位跳过代显字:代显字后面的字仍按原文数', ()=>{
		setRareGlyphProbe(()=>false);
		draw('天𤣥地');
		const p = host.querySelector('p');
		const last = p.lastChild;   // 「地」的文本节点
		expect(last.nodeValue).toBe('地');
		// 天(1) + 𤣥(UTF-16 两位) = 3;代显的「玄」不算
		expect(sourceOffsetIn(p, last, 0)).toBe(3);
	});
	test('代显字跟着正文字形:阅读器切到简体时写简体;原字与字位不变', ()=>{
		setRareGlyphProbe(()=>false);
		draw('天𡻕', { view: (t)=>t.replace(/歲/g, '岁') });
		expect(host.querySelector('.dianji-rare-sub').textContent).toBe('岁');
		expect(plain(host)).toBe('天𡻕');
		draw('天𡻕');
		expect(host.querySelector('.dianji-rare-sub').textContent).toBe('歲');
	});
	test('代显的样式不只在典籍页里:AI 分析页的「典籍」抽屉(弹层,不在 .dianji-app 之内)同样隐藏原字、代显字不可选', ()=>{
		const fs = require('fs');
		const path = require('path');
		const less = fs.readFileSync(path.join(__dirname, '../dianjiWorkbench.less'), 'utf8');
		const rules = less.split('\n').filter((l)=>/^\s*\.dianji-rare\b/.test(l));
		expect(rules.length).toBe(4);
		// 只缩进一层 = 直接在 :global 之下,不在 .dianji-app 里面
		rules.forEach((l)=>expect(l.match(/^\t*/)[0]).toBe('\t'));
		expect(rules.some((l)=>/\.dianji-rare-orig\s*\{[^}]*position:\s*absolute/.test(l))).toBe(true);
		expect(rules.some((l)=>/\.dianji-rare-sub\s*\{[^}]*user-select:\s*none/.test(l))).toBe(true);
	});
	test('画得出:一个字都不动', ()=>{
		setRareGlyphProbe(()=>true);
		draw('天𤣥地𫝊人');
		expect(host.querySelector('.dianji-rare')).toBeFalsy();
		expect(host.textContent).toBe('天𤣥地𫝊人');
	});
});
