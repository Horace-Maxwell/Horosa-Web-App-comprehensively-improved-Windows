// 出处卡(引文芯片〔典N〕悬停 / 聚焦弹出)按 WCAG 2.2 SC 1.4.13:可移上去、可 Esc 收起、不自己消失;键盘聚焦同样出;
// 芯片不再带原生 title(原生提示移不上去、键盘看不到),卡的内容取芯片上的 data-cite-*。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import DianJiCiteCard, { CITE_CARD_ID, citeCardPlacement, citeCardDataOf } from '../DianJiCiteCard';
import { linkDianjiCiteChips, citeCardExcerpt, CITE_CARD_EXCERPT } from '../../../utils/dianjiCiteLinks';

let host;
let msg;
beforeEach(()=>{
	jest.useFakeTimers();
	host = document.createElement('div');
	document.body.appendChild(host);
	msg = document.createElement('div');
	const nos = { 1: { key: 'dianji:sm:2:3-3', name: '《三命通會》卷三 第 4 段', text: '羊刃逢冲主有血光。'.repeat(3) }, 2: { key: '', name: '笔记', text: '乙' } };
	msg.innerHTML = linkDianjiCiteChips('<p>书上说「羊刃逢冲主有血光」〔典1〕又〔典2〕再〔典9〕</p>', '', nos);
	document.body.appendChild(msg);
	act(()=>{ ReactDOM.render(<DianJiCiteCard />, host); });
});
afterEach(()=>{
	act(()=>{ ReactDOM.unmountComponentAtNode(host); });
	host.remove();
	msg.remove();
	jest.useRealTimers();
});

const chip = (n)=>msg.querySelector(`[data-cite-n="${n}"]`);
const card = ()=>document.getElementById(CITE_CARD_ID);
const fire = (el, type, init)=>act(()=>{ el.dispatchEvent(new (type.startsWith('focus') ? FocusEvent : MouseEvent)(type, { bubbles: true, ...(init || {}) })); });
const tick = (ms)=>act(()=>{ jest.advanceTimersByTime(ms); });

test('芯片:没有原生 title;卡的内容写在 data-cite-*;不可点的芯片也能 Tab 到', ()=>{
	const a = chip(1);
	expect(a.getAttribute('title')).toBe(null);
	expect(a.tagName).toBe('A');
	expect(citeCardDataOf(a)).toMatchObject({ n: '1', state: 'ok', name: '《三命通會》卷三 第 4 段', open: true });
	expect(citeCardDataOf(a).note).toContain('逐字一致');
	const plain = chip(2);
	expect(plain.tagName).toBe('SPAN');
	expect(plain.getAttribute('tabindex')).toBe('0');
	expect(citeCardDataOf(plain).open).toBe(false);
	expect(chip(9).getAttribute('data-cite-note')).toContain('不是你引过的');
	expect(chip(9).getAttribute('tabindex')).toBe('0');
});

test('摘录:空白折一格,超长截断加「…」', ()=>{
	expect(citeCardExcerpt(' 甲\n\n乙 ')).toBe('甲 乙');
	const long = '字'.repeat(CITE_CARD_EXCERPT + 10);
	expect(citeCardExcerpt(long)).toBe(`${'字'.repeat(CITE_CARD_EXCERPT)}…`);
});

test('🔴 悬停:等一拍才出(掠过不弹);出了芯片 aria-describedby 指向卡,role=tooltip', ()=>{
	fire(chip(1), 'mouseover');
	expect(card()).toBe(null);
	tick(299);
	expect(card()).toBe(null);
	tick(1);
	expect(card()).not.toBe(null);
	expect(card().getAttribute('role')).toBe('tooltip');
	expect(chip(1).getAttribute('aria-describedby')).toBe(CITE_CARD_ID);
	expect(card().textContent).toContain('三命通會');
	expect(card().textContent).toContain('逐字一致');
	expect(card().textContent).toContain('羊刃逢冲');
});

test('🔴 可移上去:离开芯片挪到卡上不消失;离开卡过了宽限才收;不自己消失', ()=>{
	fire(chip(1), 'mouseover');
	tick(300);
	fire(chip(1), 'mouseout', { relatedTarget: document.body });
	tick(100);
	act(()=>{ card().dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
	// React 的 onMouseEnter 由 mouseover / mouseout 合成:从外面移到卡上
	act(()=>{ require('react-dom/test-utils').Simulate.mouseEnter(card()); });
	tick(5000);
	expect(card()).not.toBe(null);   // 停在卡上:一直在
	act(()=>{ require('react-dom/test-utils').Simulate.mouseLeave(card()); });
	tick(249);
	expect(card()).not.toBe(null);
	tick(1);
	expect(card()).toBe(null);
	expect(chip(1).getAttribute('aria-describedby')).toBe(null);
});

test('🔴 Esc 收起、不挪焦点;同一芯片焦点离开前不再弹', ()=>{
	act(()=>{ chip(1).focus(); });   // jsdom 的 focus() 自带 focusin
	expect(card()).not.toBe(null);   // 键盘聚焦立即出
	act(()=>{ window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
	expect(card()).toBe(null);
	expect(document.activeElement === chip(1)).toBe(true);
	fire(chip(1), 'mouseover');
	tick(1000);
	expect(card()).toBe(null);
	fire(chip(1), 'focusout');
	fire(chip(1), 'mouseout', { relatedTarget: document.body });
	fire(chip(1), 'focusin');
	expect(card()).not.toBe(null);
});

test('点芯片打开原文:卡先收起;在芯片之间移动直接换卡', ()=>{
	fire(chip(2), 'mouseover');
	tick(300);
	expect(card().textContent).toContain('笔记');
	fire(chip(2), 'mouseout', { relatedTarget: chip(9) });
	fire(chip(9), 'mouseover', { relatedTarget: chip(2) });
	expect(card().textContent).toContain('不是你引过的');   // 不再等
	fire(chip(9), 'mousedown');
	expect(card()).toBe(null);
});

test('芯片不在了(回答重渲染,不发任何事件):卡收起', async ()=>{
	fire(chip(1), 'focusin');
	expect(card()).not.toBe(null);
	await act(async ()=>{ msg.innerHTML = '<p>新的</p>'; await Promise.resolve(); });
	expect(card()).toBe(null);
});

test('落位:默认在下方左对齐;下方放不下翻到上方;左右夹在视口内', ()=>{
	const vp = { width: 800, height: 600 };
	const c = { width: 340, height: 120 };
	expect(citeCardPlacement({ left: 100, top: 100, bottom: 120 }, c, vp)).toEqual({ left: 100, top: 126, side: 'below' });
	expect(citeCardPlacement({ left: 100, top: 520, bottom: 540 }, c, vp)).toEqual({ left: 100, top: 394, side: 'above' });
	expect(citeCardPlacement({ left: 700, top: 100, bottom: 120 }, c, vp).left).toBe(800 - 340 - 12);
	expect(citeCardPlacement({ left: -50, top: 100, bottom: 120 }, c, vp).left).toBe(12);
	// 上下都放不下:贴底夹住
	expect(citeCardPlacement({ left: 0, top: 40, bottom: 560 }, { width: 340, height: 500 }, vp)).toMatchObject({ top: 88, side: 'below' });
});

test('🔴 焦点在芯片 A、指针在芯片 B 上晃过又离开:卡回到 A(不是留着 B 的)', ()=>{
	act(()=>{ chip(1).focus(); });
	expect(card().textContent).toContain('三命通會');
	fire(chip(2), 'mouseover');
	expect(card().textContent).toContain('笔记');
	fire(chip(2), 'mouseout', { relatedTarget: document.body });
	tick(300);
	expect(card().textContent).toContain('三命通會');
	expect(chip(1).getAttribute('aria-describedby')).toBe(CITE_CARD_ID);
	expect(chip(2).getAttribute('aria-describedby')).toBe(null);
});
