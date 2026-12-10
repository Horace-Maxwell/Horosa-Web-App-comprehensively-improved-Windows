// 典籍阅读器 = 工作台:右栏五页(实体 · 笔记 · 引用 · 书内检索 · 本书)、底边状态栏、选中工具条上直接有「复制带出处」。
// 守:实体一词一行(按名录并、各处定位键与正文标注同一种写法)· 被引按段汇总(同一条引文只记一次)·
// 换成工作台版式时旧状态里当时缺省的「右栏收起 / 停在本书」改按新缺省、读者挑过的照旧 · 哪种书有哪几页 · 分页条键盘。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import DianJiEntityPanel, { chapterEntityList } from '../reader/DianJiEntityPanel';
import DianJiCitePanel, { chapterCitationList } from '../reader/DianJiCitePanel';
import { sideTabsFor, SIDE_TABS } from '../reader/DianJiSide';
import DianJiTabBar from '../reader/DianJiTabBar';
import DianJiSelectBar from '../reader/DianJiSelectBar';
import { readingLayoutOf } from '../reader/readingLayout';
import { normalizeDianjiState, DIANJI_SIDE_TABS, DIANJI_READER_REV } from '../../../utils/dianjiState';

let host;
beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); });
const $ = (sel)=>host.querySelector(sel);
const $$ = (sel)=>Array.from(host.querySelectorAll(sel));
const click = (el)=>act(()=>{ el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
const key = (el, k)=>act(()=>{ el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); });

const P = (id, kind, label, surface)=>({ id, kind, label, surface });
const ENTS = [
	[],
	[{ start: 3, ent: P('f:1', 'person', '徐子平', '子平') }, { start: 9, ent: P('t:1', 'term', '羊刃', '羊刃') }],
	[{ start: 0, ent: P('f:1', 'person', '徐子平', '徐子平') }],
	[{ start: 5, ent: P('b:7', 'book', '淵海子平', '淵海子平') }],
];

describe('实体页', ()=>{
	test('同一条名录并成一行;at 是各处「段号:字位」(与正文标注同一种键),按第一次出现的先后', ()=>{
		const rows = chapterEntityList(ENTS);
		expect(rows.map((r)=>r.label)).toEqual(['徐子平', '羊刃', '淵海子平']);
		expect(rows[0]).toMatchObject({ kind: 'person', at: ['1:3', '2:0'], surfaces: ['子平', '徐子平'] });
		expect(chapterEntityList(null)).toEqual([]);
	});
	test('点一行开第一处;正开着这一处再点 → 下一处(绕回);按种类筛,这一卷没有那一种时回到「全部」', ()=>{
		const opened = [];
		const render = (activeKey)=>act(()=>{ ReactDOM.render(<DianJiEntityPanel rows={chapterEntityList(ENTS)} enabled ready activeKey={activeKey} onOpen={(k)=>opened.push(k)} onEnable={()=>{}} />, host); });
		render('');
		expect($$('.dianji-ents-group h4').map((h)=>h.textContent)).toEqual(['人名1', '书名1', '术语1']);
		const row = ()=>$$('.dianji-ents-row').find((b)=>b.textContent.indexOf('徐子平') >= 0);
		expect(row().textContent).toContain('文中作「子平」');
		expect(row().textContent).toContain('2 处');
		click(row());
		render('1:3');
		expect(row().getAttribute('aria-current')).toBe('true');
		expect(row().textContent).toContain('第 1 / 2 处');
		click(row());
		render('2:0');
		click(row());
		expect(opened).toEqual(['1:3', '2:0', '1:3']);
	});
	test('关着标注:说清楚并给「标出来」;名录没读完:正在读', ()=>{
		let on = 0;
		act(()=>{ ReactDOM.render(<DianJiEntityPanel rows={[]} enabled={false} ready={false} activeKey="" onOpen={()=>{}} onEnable={()=>{ on += 1; }} />, host); });
		click($('button'));
		expect(on).toBe(1);
		act(()=>{ ReactDOM.render(<DianJiEntityPanel rows={[]} enabled ready={false} activeKey="" onOpen={()=>{}} onEnable={()=>{}} />, host); });
		expect(host.textContent).toContain('正在读');
	});
});

describe('引用页', ()=>{
	// 与段旁「⋯」同一批记录:一条引文一行,跨段写范围(第 3–5 段那条,第 4 段的「⋯」也算它,这里不会漏)
	const recs = { 4: [{ materialId: 'a', name: '甲', citeNo: 2, active: true }], 2: [{ materialId: 'b', name: '乙' }, { materialId: 'c', name: '丙' }], 3: [{ materialId: 'b', name: '乙' }] };
	test('一条引文一行:按头一段排(同一段起头的短的在前),跨段记范围;段号用页边段号,没有的退回块序 + 1', ()=>{
		const list = chapterCitationList(recs, { 2: 3, 3: 4, 4: 5 });
		expect(list.map((x)=>[x.id, x.from, x.to, x.fromNo, x.toNo, x.active])).toEqual([['c', 2, 2, 3, 3, false], ['b', 2, 3, 3, 4, false], ['a', 4, 4, 5, 5, true]]);
		expect(chapterCitationList({ 6: [{ materialId: 'z' }] }, { 6: 0 })[0].fromNo).toBe(7);
		expect(chapterCitationList(null)).toEqual([]);
	});
	test('行上写段号范围、引文编号与「现在在参考里」;点一行跳到头一段', ()=>{
		const went = [];
		act(()=>{ ReactDOM.render(<DianJiCitePanel whole wholeCited={false} onCiteWhole={()=>{}} citations={chapterCitationList(recs, { 2: 3, 3: 4, 4: 5 })} onOpenPara={(p)=>went.push(p)} citeFormat="short" onCiteFormat={()=>{}} preview="「天道」" />, host); });
		const rows = $$('.dianji-cites-list button');
		expect(rows.map((b)=>b.querySelector('.dianji-cites-no').textContent)).toEqual(['第 3 段', '第 3–4 段', '第 5 段']);
		expect(rows[2].textContent).toContain('〔典2〕甲');
		expect(rows[2].textContent).toContain('现在在参考里');
		click(rows[0]);
		expect(went).toEqual([2]);
		expect($('figure.dianji-cites-sample figcaption').textContent).toContain('按读着的那一段');
	});
});

describe('右栏有哪几页', ()=>{
	test('五页的键与存储里的一致;影印本只有「本书」,自己加的书没有书内检索', ()=>{
		expect(SIDE_TABS).toEqual(DIANJI_SIDE_TABS);
		expect(sideTabsFor({ layout: 'columns' }, false).map((t)=>t.label)).toEqual(['实体', '笔记', '引用', '书内检索', '本书']);
		expect(sideTabsFor({ layout: 'scan' }, false).map((t)=>t.key)).toEqual(['about']);
		expect(sideTabsFor({ layout: 'flow' }, true).map((t)=>t.key)).toEqual(['ent', 'marks', 'cite', 'about']);
	});
	test('阅读层说明一处写:状态栏的短句与「本书」页的长句出自同一张表', ()=>{
		expect(readingLayoutOf({ layout: 'columns' }).short).toBe('句读:机器初步');
		expect(readingLayoutOf({ layout: 'flow' }).short).toBe('句读:来源自带');
		expect(readingLayoutOf({ layout: 'columns' }).long).toContain('不改字');
		expect(readingLayoutOf({}, true).short).toBe('自己加的书');
		expect(readingLayoutOf(null)).toBe(null);
	});
});

describe('换成工作台版式', ()=>{
	test('旧状态(没有版式修订号):当时缺省的「收起 / 停在本书」改按新缺省 —— 开着、停在「实体」', ()=>{
		expect(normalizeDianjiState({ sidePanel: false, sideTab: 'about' })).toMatchObject({ sidePanel: true, sideTab: 'ent', readerRev: DIANJI_READER_REV });
		expect(normalizeDianjiState({})).toMatchObject({ sidePanel: true, sideTab: 'ent' });
	});
	test('读者挑过的页照旧;换版式以后再收起、换页都照记', ()=>{
		expect(normalizeDianjiState({ sidePanel: false, sideTab: 'marks' }).sideTab).toBe('marks');
		expect(normalizeDianjiState({ readerRev: DIANJI_READER_REV, sidePanel: false, sideTab: 'about' })).toMatchObject({ sidePanel: false, sideTab: 'about' });
		expect(normalizeDianjiState({ readerRev: DIANJI_READER_REV, sideTab: 'nope' }).sideTab).toBe('ent');
		expect(normalizeDianjiState({ readerRev: DIANJI_READER_REV + 3 }).readerRev).toBe(DIANJI_READER_REV + 3);   // 更新的版本存的修订号不降
		expect(normalizeDianjiState({ readerRev: 'x' }).readerRev).toBe(DIANJI_READER_REV);
	});
});

describe('分页条', ()=>{
	test('tablist;只有选中的进 Tab 序;左右键 / Home / End 换页并把焦点带过去(方向键标为已处理,阅读器不拿去翻卷);条数过 99 写 99+', ()=>{
		let value = 'a';
		const tabs = [{ key: 'a', label: '甲', count: 3 }, { key: 'b', label: '乙', count: 120 }, { key: 'c', label: '丙' }];
		const render = ()=>act(()=>{ ReactDOM.render(<DianJiTabBar tabs={tabs} value={value} onChange={(k)=>{ value = k; render(); }} idBase="t" ariaLabel="页" />, host); });
		render();
		expect($('[role="tablist"]').getAttribute('aria-label')).toBe('页');
		expect($$('[role="tab"]').map((b)=>b.tabIndex)).toEqual([0, -1, -1]);
		expect($$('[role="tab"]').map((b)=>b.firstChild.textContent)).toEqual(['甲', '乙', '丙']);
		expect($$('[role="tab"] .dianji-tab-n').map((i)=>[i.textContent, i.getAttribute('aria-hidden')])).toEqual([['3', 'true'], ['99+', 'true']]);
		expect($$('[role="tab"]')[1].textContent).toContain(',120 条');      // 读屏念的是真实条数
		expect($$('[role="tab"]').map((b)=>b.getAttribute('aria-controls'))).toEqual(['t-page-a', null, null]);   // 只有选中的那页画出来,没选中的不指向不存在的面板
		const ev = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
		act(()=>{ $('[role="tab"]').dispatchEvent(ev); });
		expect(ev.defaultPrevented).toBe(true);
		expect(value).toBe('b');
		expect(document.activeElement.id).toBe('t-tab-b');
		key($('[role="tab"][aria-selected="true"]'), 'End');
		expect(value).toBe('c');
		key($('[role="tab"][aria-selected="true"]'), 'ArrowRight');
		expect(value).toBe('a');
	});
});

describe('选中工具条', ()=>{
	test('「复制带出处」直接在条上;没有可放进 ⋯ 的(选一个字、没有批注)就不出 ⋯', ()=>{
		let copied = 0;
		const bar = (props)=>act(()=>{ ReactDOM.render(<DianJiSelectBar text={props.text} existing={props.existing || null} onColor={()=>{}} onSaveNote={()=>({ ok: true })} onAddTerm={()=>{}} onCopy={()=>{ copied += 1; }} onClose={()=>{}} onDelete={props.existing ? ()=>{} : null} />, host); });
		bar({ text: '刃' });
		const copyBtn = $$('button').find((b)=>b.textContent === '复制带出处');
		expect(copyBtn).toBeTruthy();
		click(copyBtn);
		expect(copied).toBe(1);
		expect($('button[aria-haspopup="menu"][aria-label^="更多"]')).toBeFalsy();
		bar({ text: '羊刃' });
		expect($('button[aria-label^="更多"]').getAttribute('aria-label')).toBe('更多:加进词表');
		bar({ text: '羊刃', existing: { id: 'n1', color: 'y', note: '', tags: [] } });
		expect($('button[aria-label^="更多"]').getAttribute('aria-label')).toBe('更多:加进词表、删除批注');
	});
});
