// 天星征象搜索与九家工作台的同一套行为(替换留住连接门 / 撤销 / 清空确认 / 方案统一件 / 警示 / 时段预设 / 类型分组 /
// 颜色走主题变量 / 已选行键盘);天星 AI 快照取扫描冻结的口径与条件树;
// 六壬 / 三式 / 太乙择日的事盘带工作台、载入还原工作台(盘由内嵌页复原,不动点选时刻与覆盖层);
// 八字「农历日 / 月 / 闰月」取值随判面换值域。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import fs from 'fs';
import path from 'path';
import { CONDITION_TYPES, newLeaf } from '../../../divination/zeri/conditionTypes';
import { tianxingTypeGroups } from '../ConditionBuilderModal';
import { BAZI_CONDITION_TYPES } from '../../../divination/zeri/baziZeriConditionTypes';
import { auditTreeAgainstRegistry } from '../../../divination/zeri/conditionTypes';
import { restoreZeriWorkbenchFromCase } from '../zeriCaseRestore';
import { setGlobalStore } from '../../../utils/storageutil';

global.React = React;
const DIR = path.join(__dirname, '..');

describe('天星征象搜索', ()=>{
	let host = null;
	beforeEach(()=>{ window.localStorage.clear(); host = document.createElement('div'); document.body.appendChild(host); });
	afterEach(()=>{ ReactDOM.unmountComponentAtNode(host); host.remove(); document.body.innerHTML = ''; });
	const tree2 = { kind: 'group', op: 'all', children: [newLeaf('aspect'), { ...newLeaf('aspect'), joiner: 'xor' }] };
	const props = (over)=>({
		open: true, onClose: jest.fn(),
		cfg: { startDate: '2026-01-01', startTime: '00:00', endDate: '2026-01-02', endTime: '23:59', zone: '+08:00', gpsLat: 30, gpsLon: 120, pos: '杭州' }, onCfgChange: jest.fn(),
		tree: tree2, onTreeChange: jest.fn(), onRun: jest.fn(), onCancelScan: jest.fn(), onPickInterval: jest.fn(), onExplain: jest.fn(),
		scanning: false, progress: null, results: null, truncated: false, scanErr: '',
		...over,
	});
	const Cmp = ()=>require('../ConditionBuilderModal').default;
	const render = (p)=>act(()=>{ ReactDOM.render(React.createElement(Cmp(), p), host); });
	const btn = (text, root)=>[...(root || document.body).querySelectorAll('button')].find((b)=>b.textContent.replace(/\s/g, '') === text);

	test('🔴 替换选中留住连接门「异或」;删除可撤销;清空先确认', ()=>{
		const p = props();
		render(p);
		act(()=>{ host.querySelectorAll('button.horosa-zeri-cond-pick')[1].click(); });
		act(()=>{ btn('替换选中').click(); });
		expect(p.onTreeChange.mock.calls[0][0].children[1].joiner).toBe('xor');
		act(()=>{ btn('清空全部').click(); });
		expect(p.onTreeChange).toHaveBeenCalledTimes(1);
		act(()=>{ btn('清空', document.body).click(); });
		const cleared = p.onTreeChange.mock.calls[1][0];
		expect(cleared.children).toEqual([]);
		render({ ...p, tree: cleared });
		act(()=>{ btn('撤销清空').click(); });
		expect(p.onTreeChange).toHaveBeenLastCalledWith(tree2);
	});
	test('🔴 标题带免责警示;有时段预设;征象类型分组(新增的类型自动进「其他」)', ()=>{
		render(props());
		expect(host.textContent).toContain('结果为星盘征象的机械筛选');
		['今日', '3天', '7天', '30天'].forEach((t)=>{ expect(btn(t)).toBeTruthy(); });
		const groups = tianxingTypeGroups(CONDITION_TYPES);
		const listed = groups.flatMap(([, keys])=>keys);
		expect(listed.slice().sort()).toEqual(Object.keys(CONDITION_TYPES).sort());
		expect(groups.find(([l])=>l === '其他')).toBeFalsy();
		const withNew = tianxingTypeGroups({ ...CONDITION_TYPES, brand_new: { label: '新' } });
		expect(withNew[withNew.length - 1]).toEqual(['其他', ['brand_new']]);
	});
	test('🔴 方案:导入走统一按钮(键盘可达,不是手写 span.ant-btn);载入条件不改时间段与地点,连时间地点载入才改', ()=>{
		const { tianxingSchemeStore } = require('../../../divination/zeri/schemeStore');
		tianxingSchemeStore.saveScheme('旧', { startDate: '2025-01-01', endDate: '2025-01-02', pos: '北京', gpsLat: 39.9, gpsLon: 116.4, zone: '+08:00', hsys: 3 }, tree2);
		const p = props();
		render(p);
		act(()=>{ btn('方案管理…').click(); });
		expect(host.querySelector('span.ant-btn')).toBe(null);
		expect(btn('导入方案(JSON)')).toBeTruthy();
		act(()=>{ btn('载入条件').click(); });
		const conf = p.onCfgChange.mock.calls[0][0];
		expect(conf.startDate).toBe('2026-01-01');
		expect(conf.pos).toBe('杭州');
		expect(conf.hsys).toBe(3);
		act(()=>{ btn('方案管理…').click(); });
		act(()=>{ btn('连时间地点载入').click(); });
		expect(p.onCfgChange.mock.calls[1][0]).toMatchObject({ startDate: '2025-01-01', pos: '北京' });
	});
	test('源码:颜色走主题变量(不写死亮金 / 亮红)', ()=>{
		['ConditionBuilderModal.js', 'ZeriRowBadge.js', 'ZeriWorkbenchShell.js', 'ZeriSchemeKit.js'].forEach((f)=>{
			const src = fs.readFileSync(path.join(DIR, f), 'utf8');
			expect([f, /rgba\(212,\s*175,\s*55/.test(src)]).toEqual([f, false]);
			expect([f, /rgba\(229,\s*72,\s*77/.test(src)]).toEqual([f, false]);
		});
	});
	test('🔴 AI 快照取扫描冻结的口径与条件树(扫完改了条件 / 时段,命中区间仍配当时那一份)', ()=>{
		const Host = require('../TianxingElectionMain').default;
		const h = new Host({});
		const frozenTree = { kind: 'group', children: [newLeaf('aspect')] };
		h._scanUiTree = frozenTree;
		h._scanCfg = { startDate: '2026-01-01' };
		h.state = { ...h.state, results: [{ start: 'a', end: 'b', durationMin: 1 }], tree: { kind: 'group', children: [] }, cfg: { startDate: '2030-01-01' } };
		const ctx = h.aiSnapshotCtx();
		expect(ctx.tree).toBe(frozenTree);
		expect(ctx.cfg.startDate).toBe('2026-01-01');
		h.state = { ...h.state, results: null };
		expect(h.aiSnapshotCtx().cfg.startDate).toBe('2030-01-01');
	});
});

describe('六壬 / 三式 / 太乙择日:事盘带工作台,载入还原工作台', ()=>{
	afterEach(()=>{ setGlobalStore({}); });
	test.each([['LiurengZeriMain', 'liurengzeri'], ['SanshiZeriMain', 'sanshizeri'], ['TaiyiZeriMain', 'taiyizeri']])('🔴 %s', (name, scope)=>{
		const Host = require(`../${name}`).default;
		const h = new Host({});
		h.setState = function(p, cb){ const patch = typeof p === 'function' ? p(this.state) : p; if(patch){ this.state = { ...this.state, ...patch }; } if(cb){ cb(); } };
		const tree = { kind: 'group', joiner: 'all', negate: false, children: [] };
		h.state = { ...h.state, results: [{ start: 's', end: 'e', durationMin: 5 }], tree, cfg: { ...h.state.cfg, startDate: '2026-05-05' } };
		const extra = h.casePayloadExtra();
		expect(extra.zeri.results.length).toBe(1);
		expect(extra.zeri.tree).toBe(tree);
		expect(extra.zeri.pickText).toBeUndefined();
		expect(extra.zeri.embedPatch).toBeUndefined();
		// 载入:工作台还原,点选时刻 / 覆盖层不动(盘由内嵌页复原)
		const fresh = new Host({});
		fresh.setState = h.setState;
		const pick0 = fresh.state.pickText;
		const patch0 = fresh.state.embedPatch;
		setGlobalStore({ user: { caseApplySeq: 1, appliedCaseCid: `c-${scope}`, currentCase: {
			cid: { value: `c-${scope}` }, updateTime: { value: 't' }, caseType: { value: scope }, sourceModule: { value: scope },
			payload: { value: JSON.stringify({ module: scope, zeri: { ...extra.zeri, pickText: '2000-01-01 00:00:00' } }) } } } });
		fresh.restoreWorkbench();
		expect(fresh.state.results.length).toBe(1);
		expect(fresh.state.cfg.startDate).toBe('2026-05-05');
		expect(fresh.state.pickText).toBe(pick0);
		expect(fresh.state.embedPatch).toBe(patch0);
	});
	test('源码:内嵌太乙 / 六壬 / 三式页存事盘时铺上宿主附加负载(本页的键后置覆盖)', ()=>{
		[['taiyi/TaiYiMain.js'], ['lrzhan/main/caseState.js'], ['sanshi/main/caseState.js']].forEach(([rel])=>{
			const src = fs.readFileSync(path.join(DIR, '..', rel), 'utf8');
			expect([rel, src.includes("typeof this.props.casePayloadExtra === 'function' ? (this.props.casePayloadExtra() || {}) : {}")]).toEqual([rel, true]);
		});
	});
	test('restoreZeriWorkbenchFromCase 的 workbenchOnly 不重排', ()=>{
		const h = { state: { cfg: {}, tree: null, results: null, pickText: 'p', embedPatch: {} }, setState(p, cb){ this.state = { ...this.state, ...p }; if(cb){ cb(); } }, replotAfterRestore: jest.fn() };
		setGlobalStore({ user: { caseApplySeq: 2, appliedCaseCid: 'w', currentCase: {
			cid: { value: 'w' }, updateTime: { value: 't' }, caseType: { value: 'xz' }, sourceModule: { value: 'xz' },
			payload: { value: JSON.stringify({ module: 'xz', zeri: { cfg: { startDate: '2026-01-01' }, results: [] } }) } } } });
		expect(restoreZeriWorkbenchFromCase(h, 'xz', { workbenchOnly: true })).toBe(true);
		expect(h.replotAfterRestore).not.toHaveBeenCalled();
		expect(h.state.pickText).toBe('p');
	});
});

describe('八字「农历日 / 月 / 闰月」', ()=>{
	const spec = BAZI_CONDITION_TYPES.lunar_date;
	test('🔴 切判面时取值重置成新判面的合法值;取值不属于当前判面的拒(此前切到闰月后永不命中且不报错)', ()=>{
		const dim = spec.fields.find((f)=>f.key === 'dim');
		expect(dim.resetsByValue.leap).toEqual({ values: ['leap_yes'] });
		expect(spec.validate({ dim: 'leap', values: ['1'] })).toContain('不属于「闰月」');
		expect(spec.validate({ dim: 'month', values: ['13'] })).toContain('不属于「农历月」');
		expect(spec.validate({ dim: 'day', values: ['30'] })).toBe('');
		expect(spec.validate({ dim: 'leap', values: ['leap_yes'] })).toBe('');
		const leapPan = { nongli: { leap: true, monthNum: 6, dayNum: 3 } };
		expect(spec.evaluate(leapPan, { dim: 'leap', values: ['leap_yes'] }).pass).toBe(true);
	});
	test('三个同键字段按判面只出一个;审值域按当时那一个判', ()=>{
		const shown = (p)=>spec.fields.filter((f)=>f.key === 'values' && f.showIf(p)).map((f)=>f.options.length);
		expect(shown({ dim: 'day' })).toEqual([30]);
		expect(shown({ dim: 'month' })).toEqual([12]);
		expect(shown({ dim: 'leap' })).toEqual([2]);
		const tree = (params)=>({ kind: 'group', children: [{ kind: 'leaf', type: 'lunar_date', params }] });
		expect(auditTreeAgainstRegistry(tree({ dim: 'leap', values: ['leap_no'] }), BAZI_CONDITION_TYPES)).toEqual([]);
		expect(auditTreeAgainstRegistry(tree({ dim: 'leap', values: ['5'] }), BAZI_CONDITION_TYPES).length).toBe(1);
	});
});
