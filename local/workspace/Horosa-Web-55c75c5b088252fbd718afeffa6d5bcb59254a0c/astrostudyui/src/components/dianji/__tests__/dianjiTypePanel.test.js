// 「Aa」排版与显示面板:分三页(外观 / 版式 / 显示)、分页条左右键换页、记得上次那一页;
// 预设 / 底色 / 字体是 role=radio 的卡片组(一组一个 Tab 停顿、方向键换项即生效);底色色块与阅读器各档同色。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import DianJiTypePanel, { DIANJI_TYPE_TABS } from '../reader/DianJiTypePanel';
import { normalizeTypography } from '../../../utils/dianjiTypography';

const fs = require('fs');
const path = require('path');

let host;
let prefs;
const typo = ()=>normalizeTypography({});
const render = (extra = {})=>act(()=>{ ReactDOM.render(<DianJiTypePanel typo={typo()} onPrefs={(p)=>prefs.push(p)} getRoot={()=>null} showParaNo showPages zhupi={false} citeFormat="short" onManageTerms={()=>{}} {...extra} />, host); });
const $ = (sel)=>host.querySelector(sel);
const $$ = (sel)=>Array.from(host.querySelectorAll(sel));
const key = (el, k)=>act(()=>{ el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });
const click = (el)=>act(()=>{ el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
const tabText = ()=>$('[role="tab"][aria-selected="true"]').textContent;
const page = ()=>$('.dianji-type-page.is-on');

beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); prefs = []; });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); });

test('分三页:分页条是 tablist,选中的分页一个 Tab 停顿、与分页互指;左右键 / Home / End 换页', ()=>{
	render();
	expect(DIANJI_TYPE_TABS.map((t)=>t.label)).toEqual(['外观', '版式', '显示']);
	const tabs = $$('[role="tab"]');
	expect(tabs.map((t)=>t.tabIndex)).toEqual([0, -1, -1]);
	expect(page().getAttribute('aria-labelledby')).toBe(tabs[0].id);
	expect(tabs[0].getAttribute('aria-controls')).toBe(page().id);
	// 三页叠在一格里:只有看着的那页对读屏可见,另两页 aria-hidden(换页时面板高度不跳)
	expect($$('[role="tabpanel"]').map((p)=>p.getAttribute('aria-hidden'))).toEqual([null, 'true', 'true']);
	// 外观页:预设 / 字号 / 底色 / 字体 / 字形
	expect(Array.from(page().querySelectorAll('[role="radiogroup"]')).map((g)=>g.getAttribute('aria-label'))).toEqual(['预设', '底色', '字体', '字形']);
	tabs[0].focus();
	key(tabs[0], 'ArrowRight');
	expect(tabText()).toBe('版式');
	expect(document.activeElement.textContent).toBe('版式');
	expect(page().textContent).toContain('看清度');
	expect(page().getAttribute('aria-hidden')).toBe(null);
	key(document.activeElement, 'End');
	expect(tabText()).toBe('显示');
	expect(page().textContent).toContain('复制出处的写法');
	key(document.activeElement, 'ArrowRight');   // 末页再右 = 回首页
	expect(tabText()).toBe('外观');
	key(document.activeElement, 'ArrowLeft');
	expect(tabText()).toBe('显示');
});

test('关掉再开回到上次那一页', ()=>{
	render();
	click($$('[role="tab"]')[1]);
	expect(tabText()).toBe('版式');
	act(()=>{ ReactDOM.unmountComponentAtNode(host); });
	render();
	expect(tabText()).toBe('版式');
	click($$('[role="tab"]')[0]);   // 复原,别影响后面的用例
});

test('🔴 卡片组:选中的那张一个 Tab 停顿;方向键换项即生效(焦点跟着走);点一下也生效', ()=>{
	render();
	click($$('[role="tab"]')[0]);
	const sw = $('[role="radiogroup"][aria-label="底色"]');
	const cards = Array.from(sw.querySelectorAll('[role="radio"]'));
	expect(cards.map((c)=>c.textContent)).toEqual(['跟随', '文纸', '文夜', '文墨', '文黑白']);
	expect(cards.map((c)=>c.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false', 'false']);
	expect(cards.map((c)=>c.tabIndex)).toEqual([0, -1, -1, -1, -1]);
	cards[0].focus();
	key(cards[0], 'ArrowRight');
	expect(prefs.pop()).toEqual({ readTheme: 'paper' });
	expect(document.activeElement).toBe(cards[1]);
	key(cards[1], 'Home');
	expect(prefs.pop()).toEqual({ readTheme: 'auto' });
	click(cards[3]);
	expect(prefs.pop()).toEqual({ readTheme: 'ink' });
	// 预设:点「大字」= 整档设置一起给
	const big = Array.from($('[role="radiogroup"][aria-label="预设"]').querySelectorAll('[role="radio"]')).find((c)=>/大字/.test(c.textContent));
	click(big);
	expect(prefs.pop()).toMatchObject({ fontPx: 24 });
	// 字体卡片:每张用各自的字体写样字
	const fonts = Array.from($('[role="radiogroup"][aria-label="字体"]').querySelectorAll('.dianji-type-cardface'));
	expect(new Set(fonts.map((f)=>f.style.fontFamily)).size).toBe(4);
});

test('字号两头的「字」一次一号,到头置灰', ()=>{
	render();
	click($$('[role="tab"]')[0]);
	click($('[aria-label="字大一号"]'));
	expect(prefs.pop()).toEqual({ fontPx: 18 });
	click($('[aria-label="字小一号"]'));
	expect(prefs.pop()).toEqual({ fontPx: 16 });
	act(()=>{ ReactDOM.render(<DianJiTypePanel typo={{ ...typo(), fontPx: 14 }} onPrefs={(p)=>prefs.push(p)} getRoot={()=>null} citeFormat="short" />, host); });
	expect($('[aria-label="字小一号"]').disabled).toBe(true);
});

test('🔴 底色色块与阅读器各档同色(样子看到的就是点了以后的底与字)', ()=>{
	const panel = fs.readFileSync(path.join(__dirname, '../dianjiTypePanel.less'), 'utf8');
	const theme = fs.readFileSync(path.join(__dirname, '../dianjiTheme.less'), 'utf8');
	['paper', 'night', 'ink', 'contrast'].forEach((k)=>{
		const sw = (new RegExp(`\\.is-sw-${k} \\{ --sw-bg: (#[0-9a-f]{6}); --sw-fg: (#[0-9a-f]{6});`)).exec(panel);
		// 亮色那一套(暗色界面下「黑白」另有一套反色,色块按亮色画)
		const line = theme.split('\n').find((l)=>l.indexOf(`.dianji-reader.is-theme-${k} {`) >= 0 && l.indexOf(':root[data-horosa-appearance') < 0);
		expect([k, !!sw, !!line]).toEqual([k, true, true]);
		expect([k, sw[1], sw[2]]).toEqual([k, (/--horosa-bg: (#[0-9a-f]{6})/.exec(line) || [])[1], (/--horosa-text: (#[0-9a-f]{6})/.exec(line) || [])[1]]);
	});
});
