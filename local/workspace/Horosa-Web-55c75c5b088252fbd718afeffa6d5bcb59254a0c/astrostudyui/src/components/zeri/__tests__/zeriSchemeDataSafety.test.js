// 择日工作台的条件与方案数据管理(九家共用壳 + 天星征象搜索同一套):
//   替换选中留住连接门;删除 / 清空可一步撤销、清空先确认;
//   方案:同名覆盖 / 满额挤掉先确认、做完回一句做了什么;导入撞 id 换新 id(删一条不再两条一起没);
//   删除方案与清空最近记录先确认;方案与记录的时刻按本机时区显示;条件数数全部叶;记录写条件摘要。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { makeSchemeStore } from '../../../divination/zeri/schemeStore';
import { SCHEME_MAX } from '../../../divination/zeri/schemeIdentity';
import { localStampText, countLeaves, dateStrOf, pad2 } from '../zeriTreeOps';
import { saveResultText, importResultText, savePlanText, treeSummary } from '../ZeriSchemeKit';
import * as stores from '../../../divination/zeri/schemeStore';
import { newBaziLeaf } from '../../../divination/zeri/baziZeriConditionTypes';

global.React = React;

// 用已登记的存储键(本机存储只收登记过的键)
const FMT = 'horosa-bazi-zeri-schemes';
const mk = ()=>makeSchemeStore({ storageKey: 'horosa.zeri.bazi.schemes.v1', exportFormat: FMT, mismatchMsg: '不是八字择日方案文件' });
const T = (v)=>({ kind: 'group', children: [{ kind: 'leaf', type: 'x', params: { v } }] });

beforeEach(()=>{ window.localStorage.clear(); });

describe('方案库', ()=>{
	test('🔴 导入的方案 id 已被本机另一条(不同名)占用 → 换新 id;删其中一条不再两条一起没', ()=>{
		const st = mk();
		st.saveScheme('婚期', {}, T(1));
		const exported = JSON.parse(st.exportSchemes());
		exported.schemes[0].name = '婚期-改';
		const r = st.importSchemes(JSON.stringify(exported));
		expect(r).toMatchObject({ ok: true, added: 1, replaced: [], evicted: [] });
		const list = st.listSchemes();
		expect(list.map((s)=>s.name).sort()).toEqual(['婚期', '婚期-改']);
		expect(new Set(list.map((s)=>s.id)).size).toBe(2);
		st.deleteScheme(list.find((s)=>s.name === '婚期-改').id);
		expect(st.listSchemes().map((s)=>s.name)).toEqual(['婚期']);
	});
	test('同名再导入同一条:id 不变、算覆盖;回执分开写新增 / 覆盖 / 因满额移除', ()=>{
		const st = mk();
		st.saveScheme('甲', {}, T(1));
		const file = st.exportSchemes();
		const id0 = st.listSchemes()[0].id;
		const r = st.importSchemes(file);
		expect(r).toMatchObject({ ok: true, added: 0, replaced: ['甲'], evicted: [] });
		expect(st.listSchemes()[0].id).toBe(id0);
		expect(importResultText(r)).toBe('已导入:新增 0 个;覆盖 1 个(「甲」)');
	});
	test('🔴 保存前能预知:同名覆盖哪条、满额挤掉哪几条;保存回执写明', ()=>{
		const st = mk();
		for(let i = 0; i < SCHEME_MAX; i++){ st.saveScheme(`方案${i}`, {}, T(i)); }
		expect(st.planSave('方案5')).toEqual({ replaced: '方案5', evicted: [] });
		const plan = st.planSave('新的');
		expect(plan.replaced).toBe(null);
		expect(plan.evicted).toEqual(['方案0']);   // 最旧的
		expect(savePlanText(plan)).toContain('移除最旧的「方案0」');
		const r = st.saveScheme('新的', {}, T('n'));
		expect(r).toMatchObject({ ok: true, replaced: null, evicted: ['方案0'] });
		expect(saveResultText('新的', r)).toContain('移除了最旧的「方案0」');
		expect(st.planImport(JSON.stringify({ format: FMT, schemes: [{ name: '再来', tree: T(9) }] })).evicted).toEqual(['方案1']);
	});
	test('改名撞名先能预知顶掉哪条;写不进本机存储明说没存成', ()=>{
		const st = mk();
		st.saveScheme('甲', {}, T(1));
		st.saveScheme('乙', {}, T(2));
		const idA = st.listSchemes().find((s)=>s.name === '甲').id;
		expect(st.planRename(idA, '乙')).toEqual({ replaced: '乙' });
		expect(st.planRename(idA, '丙')).toEqual({ replaced: null });
		expect(st.renameScheme(idA, '乙')).toEqual({ ok: true, replaced: '乙' });
		const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(()=>{ throw new Error('QuotaExceededError'); });
		const r = st.saveScheme('丁', {}, T(4));
		spy.mockRestore();
		expect(r.ok).toBe(false);
		expect(r.msg).toContain('没能写进本机存储');
	});
	test('清空最近记录', ()=>{
		const st = mk();
		st.pushHistory({}, T(1));
		expect(st.listHistory().length).toBe(1);
		st.clearHistory();
		expect(st.listHistory()).toEqual([]);
	});
});

describe('显示', ()=>{
	test('🔴 存下的 UTC 时刻按本机时区显示(此前直接截 ISO 串,显示的是 UTC)', ()=>{
		const iso = '2026-03-04T22:12:00.000Z';
		const d = new Date(iso);
		expect(localStampText(iso)).toBe(`${dateStrOf(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`);
		expect(localStampText('')).toBe('');
		expect(localStampText('坏')).toBe('');
	});
	test('条件数数全部叶(含分组里的);记录摘要 = 前两条 + 共几条', ()=>{
		const tree = { kind: 'group', children: [{ kind: 'leaf', type: 'a' }, { kind: 'group', children: [{ kind: 'leaf', type: 'b' }, { kind: 'leaf', type: 'c' }] }] };
		expect(countLeaves(tree)).toBe(3);
		expect(treeSummary(tree, (l)=>l.type)).toBe('a;b 等 3 条');
		expect(treeSummary({ kind: 'group', children: [] }, (l)=>l.type)).toBe('');
	});
});

describe('工作台(八字为例,九家同一套壳)', ()=>{
	let host = null;
	beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); });
	afterEach(()=>{ ReactDOM.unmountComponentAtNode(host); host.remove(); document.body.innerHTML = ''; jest.restoreAllMocks(); });
	const leafA = { ...newBaziLeaf('shensha_has') };
	const leafB = { ...newBaziLeaf('shensha_has'), joiner: 'any' };
	const tree2 = { kind: 'group', negate: false, joiner: 'all', children: [leafA, leafB] };
	const props = (over)=>({
		open: true, onClose: jest.fn(),
		cfg: { startDate: '2026-01-01', startTime: '00:00', endDate: '2026-01-02', endTime: '23:59' }, onCfgChange: jest.fn(),
		geo: { gpsLat: 30, gpsLon: 120, zone: '+08:00', pos: '杭州' }, onGeoChange: jest.fn(),
		options: {}, onOptionsChange: jest.fn(), optionDefaults: {},
		natal: null, natalInput: { date: '', time: '12:00', gender: 1 }, onNatalInputChange: jest.fn(), onResolveNatal: jest.fn(), onClearNatal: jest.fn(), onRestoreNatal: jest.fn(),
		tree: tree2, onTreeChange: jest.fn(), onRun: jest.fn(), onCancelScan: jest.fn(), onPickInterval: jest.fn(), onExplain: jest.fn(),
		scanning: false, progress: null, results: null, truncated: false, scanErr: '',
		...over,
	});
	const Cmp = ()=>require('../BaziZeriWorkbench').default;
	const render = (p)=>act(()=>{ ReactDOM.render(React.createElement(Cmp(), p), host); });
	const btn = (text, root)=>[...(root || document.body).querySelectorAll('button')].find((b)=>b.textContent.replace(/\s/g, '') === text);

	test('🔴 替换选中:换条件本身,这一行的连接门「或」留着(此前悄悄变回「且」)', ()=>{
		const p = props();
		render(p);
		const picks = host.querySelectorAll('button.horosa-zeri-cond-pick');
		act(()=>{ picks[1].click(); });
		act(()=>{ btn('替换选中').click(); });
		const next = p.onTreeChange.mock.calls[0][0];
		expect(next.children[1].joiner).toBe('any');
	});
	test('🔴 删除一行后可「撤销删除」一步回去;外面换了树撤销自动失效', ()=>{
		const p = props();
		render(p);
		const delBtns = [...host.querySelectorAll('button')].filter((b)=>b.textContent.replace(/\s/g, '') === '删除');
		act(()=>{ delBtns[0].click(); });
		const after = p.onTreeChange.mock.calls[0][0];
		expect(after.children.length).toBe(1);
		render({ ...p, tree: after });
		act(()=>{ btn('撤销删除').click(); });
		expect(p.onTreeChange).toHaveBeenLastCalledWith(tree2);
		render({ ...p, tree: { ...after } });   // 外面换了一棵(不是这一步改出来的那棵)
		expect(btn('撤销删除')).toBeFalsy();
	});
	test('🔴 清空全部先确认(确认后才清;清空后可撤销)', ()=>{
		const p = props();
		render(p);
		act(()=>{ btn('清空全部').click(); });
		expect(p.onTreeChange).not.toHaveBeenCalled();
		expect(document.body.textContent).toContain('清空全部 2 条条件?');
		act(()=>{ btn('清空', document.body).click(); });
		expect(p.onTreeChange).toHaveBeenCalledWith({ ...tree2, children: [] });
	});
	test('🔴 保存撞同名:先确认再覆盖;不撞名直接存并回一句', ()=>{
		const store = stores.baziZeriSchemeStore;
		store.saveScheme('婚期', {}, tree2);
		const spy = jest.spyOn(store, 'saveScheme');
		const p = props();
		render(p);
		const input = host.querySelector('input[placeholder="给方案取名…"]');
		const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
		act(()=>{ setter.call(input, '婚期'); input.dispatchEvent(new Event('input', { bubbles: true })); });
		act(()=>{ btn('保存方案').click(); });
		expect(spy).not.toHaveBeenCalled();
		expect(document.body.textContent).toContain('已有同名方案「婚期」,保存会覆盖它。');
		act(()=>{ btn('仍然保存', document.body).click(); });
		expect(spy).toHaveBeenCalledTimes(1);
		act(()=>{ setter.call(input, '新方案'); input.dispatchEvent(new Event('input', { bubbles: true })); });
		act(()=>{ btn('保存方案').click(); });
		expect(spy).toHaveBeenCalledTimes(2);
		expect(document.body.textContent).toContain('已保存方案「新方案」');
	});
	test('🔴 方案管理:删除先确认;列出存下的时间范围与地点、全部条件数;最近记录写条件摘要、可清空(先确认)', ()=>{
		const store = stores.baziZeriSchemeStore;
		store.saveScheme('甲', { cfg: { startDate: '2025-05-01', endDate: '2025-05-31' }, geo: { pos: '杭州' } }, { kind: 'group', children: [leafA, { kind: 'group', children: [leafB] }] });
		store.pushHistory({ cfg: { startDate: '2025-06-01', endDate: '2025-06-02' } }, tree2);
		const p = props();
		render(p);
		act(()=>{ btn('方案管理…').click(); });
		const text = host.textContent;
		expect(text).toContain('2025-05-01 ~ 2025-05-31');
		expect(text).toContain('杭州');
		const row = [...host.querySelectorAll('div')].find((d)=>d.textContent.startsWith('甲') && d.textContent.includes('载入条件'));
		expect(row.textContent).toMatch(/2载入条件/);   // 条件数 2(含分组里那条)
		expect(text).toContain('· 吉神在柱');   // 记录摘要写出条件
		act(()=>{ btn('删除').click(); });
		expect(store.listSchemes().length).toBe(1);
		expect(document.body.textContent).toContain('删除方案「甲」?删除后无法恢复');
		act(()=>{ [...document.body.querySelectorAll('.ant-popover button')].find((b)=>b.textContent.replace(/\s/g, '') === '删除').click(); });
		expect(store.listSchemes().length).toBe(0);
		act(()=>{ btn('清空记录').click(); });
		expect(store.listHistory().length).toBe(1);
		act(()=>{ btn('清空', document.body).click(); });
		expect(store.listHistory().length).toBe(0);
	});
	test('改名:回车存、Esc 只取消改名(不关工作台)', ()=>{
		const store = stores.baziZeriSchemeStore;
		store.saveScheme('甲', {}, tree2);
		const p = props();
		render(p);
		act(()=>{ btn('方案管理…').click(); });
		act(()=>{ btn('改名').click(); });
		const input = host.querySelector('input[aria-label="方案的新名字"]');
		const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
		act(()=>{ setter.call(input, '甲改'); input.dispatchEvent(new Event('input', { bubbles: true })); });
		act(()=>{ input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
		expect(store.listSchemes()[0].name).toBe('甲改');
		act(()=>{ btn('改名').click(); });
		const input2 = host.querySelector('input[aria-label="方案的新名字"]');
		act(()=>{ input2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
		expect(host.querySelector('input[aria-label="方案的新名字"]')).toBe(null);
		expect(p.onClose).not.toHaveBeenCalled();
	});
});
