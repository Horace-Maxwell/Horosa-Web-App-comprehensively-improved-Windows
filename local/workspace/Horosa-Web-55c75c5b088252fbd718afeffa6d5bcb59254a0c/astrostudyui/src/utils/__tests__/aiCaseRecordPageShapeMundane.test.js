// AI 建世俗盘事盘按世俗盘页「存为事盘」的形状落档(盘壳 extra + settings)的合同:
// ① 页面载回(盘壳真还原路径)读到建档给的盘种 / 节气 / 年份 / 规则集,以及冻结的页面判读口径与盘面字段;
// ② 挂载侧(齿轮基线展平 + 重算)读到的是同一份 —— 之后改世俗盘页设置,两边照旧按存档;齿轮再拨盘种照常覆盖。
const mockCalls = { seed: [], chart: [], solunar: [], snapshotExtra: [] };
jest.mock('../preciseCalcBridge', ()=>({
	__esModule: true,
	...jest.requireActual('../preciseCalcBridge'),
	fetchPreciseJieqiSeed: jest.fn(async (params)=>{ mockCalls.seed.push(params); return { [params.jieqis[0]]: { time: `${params.year}-09-22 21:31:00` } }; }),
}));
jest.mock('../../divination/mundane/momentPipeline', ()=>({
	__esModule: true,
	...jest.requireActual('../../divination/mundane/momentPipeline'),
	chartAtMoment: jest.fn(async (moment, opts)=>{ mockCalls.chart.push({ moment, opts }); return { chart: { objects: [] } }; }),
	// 新月:起课时间(2026-05-01 10:00)之前最近的一次 = 04-17 11:51;之后那一次 05-16 不取
	fetchMundaneEvents: jest.fn(async ()=>({ lunations: [{ phase: 'New Moon', localTime: '2026-03-19 09:23:00', sign: 'Pisces' }, { phase: 'New Moon', localTime: '2026-04-17 11:51:00', sign: 'Aries' }, { phase: 'New Moon', localTime: '2026-05-16 20:01:00', sign: 'Taurus' }] })),
}));
jest.mock('../../divination/mundane/solunar', ()=>({
	__esModule: true,
	...jest.requireActual('../../divination/mundane/solunar'),
	solveSiderealIngress: jest.fn(async (typeKey, year)=>{ mockCalls.solunar.push({ typeKey, year }); return { moment: `${year}-01-14 08:00:00` }; }),
}));

import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests } from '../aiTools/ledger';
import * as localcases from '../localcases';
import { getTechniqueSettingsSchema, payloadSegmentOf, mergeOptionsIntoPayload } from '../techniqueMountSettings';
import { MUNDANE_GEAR_KEYS } from '../techniqueMountSettings/divinationFields';
import { buildMundaneSnapshotForRecord } from '../aiAnalysisContext/regenMundane';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
const storageutil = require('../storageutil');
const userModel = require('../../models/user').default;
const Shell = require('../../components/divination/DivinationChartShell').default;
const MundaneMain = require('../../components/mundane/MundaneMain').default;
const { MUNDANE_PAGE_SETTINGS } = require('../../components/mundane/MundaneMain');

const ctx = ()=>({ origin: 'in-app', requestId: 'shape-mundane', dispatch: jest.fn(), ui: { selectSource: jest.fn(), refreshSources: jest.fn() } });
let snapSpy;
beforeEach(()=>{
	window.localStorage.clear();
	Object.keys(mockCalls).forEach((k)=>{ mockCalls[k].length = 0; });
	__resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	registerBuiltinTools();
	// 正文构建换成记下入参的桩(看的是重算解码出的口径)
	snapSpy = jest.spyOn(MundaneMain.prototype, 'buildAiSnapshot').mockImplementation((chart, fields, extra)=>{ mockCalls.snapshotExtra.push(extra); return '世俗盘正文'; });
});
afterEach(()=>{ snapSpy.mockRestore(); storageutil.setGlobalStore({}); });

let seq = 0;
async function createCase(options){
	seq += 1;
	const r = await runTool('create_case_record', { caseType: 'mundane', divTime: '2026-05-01 10:00', place: '北京', event: `世俗 ${seq}`, options, selectAsAnalysisSource: false }, ctx());
	expect([r.ok, r.code, r.data && r.data.created]).toEqual([true, undefined, true]);
	const rec = localcases.listLocalCases({}).find((x)=>x.cid === r.data.cid);
	return { rec, payload: JSON.parse(rec.payload) };
}
function runEffect(name, payload, state){
	const fx = { put: (a)=>({ __put: a }), select: (fn)=>({ __select: fn }), call: (fn, ...args)=>({ __call: [fn, args] }) };
	const puts = [];
	const it = userModel.effects[name]({ payload }, fx);
	let res = it.next();
	let guard = 0;
	while(!res.done && guard++ < 50){
		const y = res.value;
		if(y && y.__put){ puts.push(y.__put); res = it.next(); }
		else if(y && y.__select){ res = it.next(y.__select(state)); }
		else { res = it.next(); }
	}
	return puts;
}
function loadCase(rec){
	seq += 1;
	const sc = runEffect('setCurrentCase', rec, {}).find((a)=>a.type === 'save' && a.payload && a.payload.currentCase);
	storageutil.setGlobalStore({ user: { currentCase: sc.payload.currentCase, currentCaseRecord: rec, caseApplySeq: seq, appliedCaseCid: rec.cid }, astro: { fields: {} } });
}

test('齿轮字段名表与挂载表一致(展平按它认顶层齿轮键)', ()=>{
	expect(getTechniqueSettingsSchema('mundane').fields.map((f)=>f.name)).toEqual(MUNDANE_GEAR_KEYS);
});

test('🔴 入宫盘:页面载回与挂载重算同一组盘种 / 节气 / 年份 / 规则集 / 判读口径 / 宫制;之后改世俗盘页设置两边照旧按存档', async ()=>{
	MUNDANE_PAGE_SETTINGS.save({ hsys: 1, mundaneOrbScheme: 'moiety' });   // 本机现值:建档冻结它
	const { rec, payload } = await createCase({ mundaneType: 'ingress', ingressTerm: '秋分', ingressYear: 2020, mundaneRuleset: 'medieval' });
	expect(['mundaneType', 'ingressTerm', 'ingressYear', 'mundaneRuleset'].filter((k)=>Object.prototype.hasOwnProperty.call(payload, k))).toEqual([]);
	expect(payload.extra).toMatchObject({ mundaneType: 'ingress', ingressTerm: '秋分', ingressYear: 2020, mundaneRuleset: 'medieval', mundaneOrbScheme: 'moiety', regionKey: null });
	expect(payload.settings.hsys).toBe(1);
	// 建档当场起的那一次就按这组口径
	expect([mockCalls.seed[0].year, mockCalls.seed[0].jieqis, mockCalls.chart[0].opts.hsys]).toEqual(['2020', ['秋分'], 1]);
	MUNDANE_PAGE_SETTINGS.save({ hsys: 3, mundaneOrbScheme: 'by_aspect', mundaneRuleset: 'barbault' });   // 之后改了页面设置
	// 页面载回:壳里原是上一张新月图
	loadCase(rec);
	const page = new MundaneMain({});
	const sh = Object.create(Shell.prototype);
	sh.props = { saveModule: 'mundane', restoreBaseline: page._seed.restoreBaseline };
	sh.state = { fields: {}, extra: { mundaneType: 'newmoon', ingressTerm: '春分', ingressYear: 1999, mundaneRuleset: 'modern', mundaneOrbScheme: 'auto', regionKey: 'paris_1792' } };
	sh.patched = {};
	sh.patchFields = (p)=>{ Object.assign(sh.patched, p); };
	sh.setExtra = (p)=>{ sh.state = { ...sh.state, extra: { ...sh.state.extra, ...p } }; };
	sh.applyRestoreIfAny();
	expect(sh.state.extra).toMatchObject({ mundaneType: 'ingress', ingressTerm: '秋分', ingressYear: 2020, mundaneRuleset: 'medieval', mundaneOrbScheme: 'moiety', regionKey: null });
	expect(sh.patched.hsys).toBe(1);
	// 挂载:齿轮基线展平 + 重算
	expect(payloadSegmentOf(getTechniqueSettingsSchema('mundane'), payload)).toMatchObject({ mundaneType: 'ingress', ingressTerm: '秋分', ingressYear: 2020, mundaneRuleset: 'medieval' });
	Object.keys(mockCalls).forEach((k)=>{ mockCalls[k].length = 0; });
	expect(await buildMundaneSnapshotForRecord(rec, payload)).toBe('世俗盘正文');
	expect([mockCalls.seed[0].year, mockCalls.seed[0].jieqis, mockCalls.chart[0].opts.hsys]).toEqual(['2020', ['秋分'], 1]);
	expect(mockCalls.snapshotExtra[0]).toMatchObject({ mundaneType: 'ingress', mundaneRuleset: 'medieval', mundaneOrbScheme: 'moiety', ingressYear: 2020 });
});

test('🔴 恒星派入境:年份留空 = 起课那年,存进页面的入境年键;齿轮再拨盘种照常覆盖存档', async ()=>{
	const { rec, payload } = await createCase({ mundaneType: 'solunar', solunarType: 'cansolar' });
	expect(payload.extra).toMatchObject({ mundaneType: 'solunar', solunarType: 'cansolar', solunarYear: 2026 });
	expect(mockCalls.solunar[0]).toEqual({ typeKey: 'cansolar', year: 2026 });
	expect(payloadSegmentOf(getTechniqueSettingsSchema('mundane'), payload)).toMatchObject({ mundaneType: 'solunar', solunarType: 'cansolar', ingressYear: 2026 });
	// 齿轮拨回「入宫盘」(与存档不同 → 留在顶层覆盖):重算按入宫盘、年份按起课那年(入宫年键存档里没有)
	const merged = mergeOptionsIntoPayload(payload, 'mundane', { mundaneType: 'ingress' });
	expect(merged.mundaneType).toBe('ingress');
	Object.keys(mockCalls).forEach((k)=>{ mockCalls[k].length = 0; });
	await buildMundaneSnapshotForRecord(rec, merged);
	expect([mockCalls.solunar.length, mockCalls.seed[0].year]).toEqual([0, '2026']);
});

describe('起课时间按页面同一取法存成事件时刻(页面打开即同一张盘)', ()=>{
	test('🔴 入宫盘:起课时间 = 该年该节气入宫时刻,extra 带入宫时刻;页面载回的时间就是这一刻', async ()=>{
		const { rec, payload } = await createCase({ mundaneType: 'ingress', ingressTerm: '秋分', ingressYear: 2020 });
		expect(rec.divTime).toBe('2020-09-22 21:31:00');
		expect(payload.extra.ingressMoment).toBe('2020-09-22 21:31:00');
		loadCase(rec);
		const page = new MundaneMain({});
		const sh = Object.create(Shell.prototype);
		sh.props = { saveModule: 'mundane', restoreBaseline: page._seed.restoreBaseline };
		sh.state = { fields: {}, extra: {} }; sh.patched = {};
		sh.patchFields = (p)=>{ Object.assign(sh.patched, p); };
		sh.setExtra = (p)=>{ sh.state = { ...sh.state, extra: { ...sh.state.extra, ...p } }; };
		sh.applyRestoreIfAny();
		const d = sh.patched.date && (sh.patched.date.value || sh.patched.date);
		expect(d && d.format ? d.format('YYYY-MM-DD HH:mm') : null).toBe('2020-09-22 21:31');
		// 挂载重算按这一刻:取的是同一个入宫时刻
		Object.keys(mockCalls).forEach((k)=>{ mockCalls[k].length = 0; });
		await buildMundaneSnapshotForRecord(rec, payload);
		expect(mockCalls.chart[0].moment).toBe('2020-09-22 21:31:00');
	});
	test('🔴 新月图:起课时间 = 之前最近的一次新月,extra 带所选时刻;挂载重算按这一刻往回找仍是同一次;同一请求再建认出重复', async ()=>{
		const { rec, payload } = await createCase({ mundaneType: 'newmoon' });
		expect(rec.divTime).toBe('2026-04-17 11:51:00');
		expect(payload.extra.selectedMoment).toBe('2026-04-17 11:51:00');
		Object.keys(mockCalls).forEach((k)=>{ mockCalls[k].length = 0; });
		await buildMundaneSnapshotForRecord(rec, payload);
		expect(mockCalls.chart[0].moment).toBe('2026-04-17 11:51:00');
		const again = await runTool('create_case_record', { caseType: 'mundane', divTime: '2026-05-01 10:00', place: '北京', event: rec.event, options: { mundaneType: 'newmoon' }, selectAsAnalysisSource: false }, ctx());
		expect([again.ok, again.data.duplicate, again.data.cid]).toEqual([true, true, rec.cid]);
	});
	test('地区盘:起课时间与地点 = 该地区的建置时刻与地点(与页面「选地区」同形);行星周期起课时间不动', async ()=>{
		const regions = require('../../divination/data/regionCharts').allRegions();
		const key = Object.keys(regions)[0];
		const { rec } = await createCase({ mundaneType: 'region', regionKey: key });
		const R = regions[key];
		expect([rec.zone, rec.lat, rec.lon, rec.pos]).toEqual([R.zone || '+00:00', R.lat, R.lon, R.cn]);
		expect(rec.divTime.slice(0, 10)).toBe(R.date);
		const cyc = await createCase({ mundaneType: 'cycles' });
		expect(cyc.rec.divTime.slice(0, 16)).toBe('2026-05-01 10:00');
	});
});

describe('页面载入 AI 建的世俗盘事盘再另存:问事时刻对不跟着存', ()=>{
	const { mundaneCastTimeOf } = require('../mundaneCastTime');
	function loadIntoShell(rec, extraProps){
		loadCase(rec);
		const page = new MundaneMain({});
		const el = page.render();   // 世俗盘页真给壳的属性(不靠读源码)
		const sh = Object.create(Shell.prototype);
		const dispatched = [];
		// 存前补算周期表(beforeSaveCase)与这里无关,且要真后端 —— 摘掉,免得每次存案等满补算上限
		sh.props = { ...el.props, beforeSaveCase: undefined, buildAiSnapshot: undefined, dispatch: (a)=>{ dispatched.push(a); }, ...(extraProps || {}) };
		sh.state = { fields: {}, extra: {} }; sh.patched = {};
		sh._mounted = true;
		sh.patchFields = (p)=>{ Object.assign(sh.patched, p); sh.state = { ...sh.state, fields: { ...sh.state.fields, ...p } }; };
		sh.setExtra = (p)=>{ sh.state = { ...sh.state, extra: { ...sh.state.extra, ...p } }; };
		sh.applyRestoreIfAny();
		return { sh, dispatched };
	}
	test('🔴 新月图 AI 案(起课 = 事件时刻、问事时刻另存成对)→ 载入、换盘种为行星周期、不改时间再存:新记录不带这一对,挂载与页面同按起课时间', async ()=>{
		const { rec, payload } = await createCase({ mundaneType: 'newmoon' });
		expect([payload.extra.castTime, payload.extra.castTimeFor, rec.divTime]).toEqual(['2026-05-01 10:00:00', '2026-04-17 11:51:00', '2026-04-17 11:51:00']);
		const { sh, dispatched } = loadIntoShell(rec);
		expect(sh.state.extra).toMatchObject({ castTime: '2026-05-01 10:00:00', castTimeFor: '2026-04-17 11:51:00' });   // 载入的这一条自己带的那一对在页面上
		sh.setExtra({ mundaneType: 'cycles' });
		sh.state = { ...sh.state, chart: { objects: [] } };
		await sh.saveCase();
		const saved = dispatched.find((a)=>a.type === 'astro/openDrawer').payload.record;
		expect(['castTime', 'castTimeFor'].filter((k)=>Object.prototype.hasOwnProperty.call(saved.payload.extra, k))).toEqual([]);
		expect(saved.payload.extra.mundaneType).toBe('cycles');
		expect(mundaneCastTimeOf(saved.payload.extra, rec.divTime)).toBe('');   // 时间没改(仍是那个事件时刻)也不作数
		// 对照:壳不剔除时(别的页面缺省)这一对原样跟着存 —— 证明是这一项在起作用
		const ctl = loadIntoShell(rec, { saveOmitExtraKeys: undefined });
		ctl.sh.state = { ...ctl.sh.state, chart: { objects: [] } };
		await ctl.sh.saveCase();
		const ctlSaved = ctl.dispatched.find((a)=>a.type === 'astro/openDrawer').payload.record;
		expect(mundaneCastTimeOf(ctlSaved.payload.extra, rec.divTime)).toBe('2026-05-01 10:00:00');
	});
});
