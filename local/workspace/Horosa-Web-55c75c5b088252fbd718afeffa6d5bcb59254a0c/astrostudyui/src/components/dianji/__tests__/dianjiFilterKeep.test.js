// 筛选不能变成「看不见、也清不掉」:
// ① 笔记页在本书里选了只在别卷出现的标签 / 颜色,换回本卷时那个芯片不画了 → 筛选一并取消(否则列表空着、看不出筛着什么);
// ② 检索页「按书」找书框里有字时,别的筛选让书数降到阈值以下,框也要留着(否则字还在筛、却没处清)。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import DianJiNotesPanel from '../reader/DianJiNotesPanel';
import DianJiSearchCharts, { DIST_SHOW } from '../search/DianJiSearchCharts';

let host;
beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); document.body.removeChild(host); });
const $$ = (sel)=>Array.from(host.querySelectorAll(sel));
const btnExact = (text)=>$$('button').find((b)=>b.textContent === text);
const btnHas = (text)=>$$('button').find((b)=>b.textContent.indexOf(text) >= 0);
const click = (el)=>act(()=>{ el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });

const note = (id, exact, extra)=>({ id, book: 'b1', chapter: 0, title: '滴天髓', chapterTitle: '天干', color: 'yellow', note: '', tags: [], anchor: { exact, para: 1, start: 5, end: 9 }, updatedAt: 1, ...extra });
const renderPanel = (props)=>act(()=>{ ReactDOM.render(<DianJiNotesPanel notes={[]} marks={[]} chapter={0} lost={[]} moved={[]} onOpen={()=>{}} onSave={()=>({ ok: true })} onRemove={()=>{}} onExport={()=>{}} {...props} />, host); });
// 分段按钮(antd 单选按钮组):按标签字找那一项里的单选框
const scopeInput = (v)=>{ const w = $$('.ant-radio-button-wrapper').find((x)=>x.textContent.indexOf(v === 'book' ? '本书' : '本卷') === 0); return w ? w.querySelector('input') : null; };
const pickScope = (v)=>click(scopeInput(v));
// reader 态由 study 决定(读书页侧栏):给个空桩
const STUDY = { claimFor: ()=>null, chapterClaims: ()=>[], claimNote: ()=>({ ok: true }), openClaim: ()=>{}, copy: ()=>{}, askElsewhere: ()=>{}, saveAnswer: ()=>{}, ask: async ()=>({ ok: false }) };
const cards = ()=>$$('.dianji-notes-list > li').length;

describe('笔记页:换看本卷 / 本书后,看不见的筛选一并取消', ()=>{
	test('标签:本书里选了只在别卷出现的标签,换回本卷即取消,本卷的笔记照常列出', ()=>{
		const notes = [note('n1', '脫胎要火', { chapter: 0 }), note('n2', '春不容金', { chapter: 1, tags: ['别卷'] })];
		renderPanel({ notes, study: STUDY, chapter: 0 });
		expect(scopeInput('book')).toBeTruthy();
		pickScope('book');
		click(btnHas('#别卷'));
		expect(btnExact('全部 2').getAttribute('aria-pressed')).toBe('false');
		pickScope('chapter');
		expect(btnHas('#别卷')).toBeUndefined();
		expect(btnExact('全部 1').getAttribute('aria-pressed')).toBe('true');
		expect(cards()).toBe(1);
	});
	test('颜色同理', ()=>{
		const notes = [note('n1', '脫胎要火', { chapter: 0 }), note('n2', '春不容金', { chapter: 1, color: 'red' })];
		renderPanel({ notes, study: STUDY, chapter: 0 });
		pickScope('book');
		click($$('.dianji-notes-filter button').find((b)=>b.querySelector('.dianji-dot.is-red')));
		expect(btnExact('全部 2').getAttribute('aria-pressed')).toBe('false');
		pickScope('chapter');
		expect(btnExact('全部 1').getAttribute('aria-pressed')).toBe('true');
		expect(cards()).toBe(1);
	});
	test('两边都有的标签换范围后照旧筛着(只取消看不见的)', ()=>{
		const notes = [note('n1', '脫胎要火', { chapter: 0, tags: ['都有'] }), note('n2', '春不容金', { chapter: 1, tags: ['都有'] }), note('n3', '秋不容土', { chapter: 0 })];
		renderPanel({ notes, study: STUDY, chapter: 0 });
		pickScope('book');
		click(btnHas('#都有'));
		pickScope('chapter');
		expect(btnHas('#都有').getAttribute('aria-pressed')).toBe('true');
		expect(cards()).toBe(1);
	});
	test('正在筛的标签排到 12 名以外(改了别的笔记的标签):芯片补列出来、照旧筛着', ()=>{
		// 先:「要筛」2 条排第一;后:另有 12 个标签各 2 条,「要筛」剩 1 条 → 第 13 名
		const before = [note('a1', '脫胎要火', { tags: ['要筛'] }), note('a2', '春不容金', { tags: ['要筛'] }), note('a3', '秋不容土')];
		renderPanel({ notes: before, study: STUDY, chapter: 0 });
		click(btnHas('#要筛'));
		expect(cards()).toBe(2);
		const others = Array.from({ length: 12 }, (_, i)=>[note(`o${i}a`, `甲${i}`, { tags: [`标${i}`] }), note(`o${i}b`, `乙${i}`, { tags: [`标${i}`] })]).flat();
		renderPanel({ notes: [note('a1', '脫胎要火', { tags: ['要筛'] }), note('a2', '春不容金'), ...others], study: STUDY, chapter: 0 });
		expect(btnHas('#要筛')).toBeTruthy();
		expect(btnHas('#要筛').getAttribute('aria-pressed')).toBe('true');
		expect(cards()).toBe(1);
		// 不在筛的第 13 名照旧不列
		click(btnHas('#要筛'));
		expect(btnHas('#要筛')).toBeFalsy();
	});
});

describe('检索页「按书」找书框', ()=>{
	const books = (n)=>Array.from({ length: n }, (_, i)=>({ id: `b${i}`, title: `书${i}`, count: 1 }));
	const renderCharts = (book, word)=>act(()=>{ ReactDOM.render(<DianJiSearchCharts facets={{ category: [], era: [], book }} opts={{ categories: [], eras: [], books: [] }} onToggle={()=>{}} ui={{ distWord: word }} onUi={()=>{}} />, host); });
	const box = ()=>host.querySelector('input[aria-label="在按书里找"]');
	test('书多于阈值才出找书框;框里有字时,书数降到阈值以下框也留着', ()=>{
		renderCharts(books(DIST_SHOW + 4), '');
		expect(box()).toBeTruthy();
		renderCharts(books(DIST_SHOW - 3), '');
		expect(box()).toBeNull();
		renderCharts(books(DIST_SHOW - 3), '书9');
		expect(box()).toBeTruthy();
		expect(host.textContent).toContain('没有书名含「书9」的');
	});
	test('书少于阈值、在框里把字删光:框不在手底下消失;移开焦点后才收起', ()=>{
		renderCharts(books(DIST_SHOW - 3), '书9');
		act(()=>{ box().focus(); });
		renderCharts(books(DIST_SHOW - 3), '');
		expect(box()).toBeTruthy();
		expect(document.activeElement).toBe(box());
		act(()=>{ box().blur(); });
		expect(box()).toBeNull();
	});
});
