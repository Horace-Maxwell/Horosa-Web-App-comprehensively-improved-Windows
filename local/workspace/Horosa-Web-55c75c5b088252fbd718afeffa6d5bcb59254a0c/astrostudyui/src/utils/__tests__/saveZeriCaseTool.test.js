// save_zeri_case:把一次择日搜索的结果存成该派择日事盘(与各择日页「存为事盘」同形)——
// 同一搜索取第 pick 个命中的安全取样时刻作起课时间;payload.zeri 与页面存档同形(载入还原工作台与点选时刻);正文 = 母技法 + 择时段。
jest.mock('../request', ()=>({ __esModule: true, default: jest.fn(async ()=>{ throw new Error('offline'); }) }));
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests, undoAction } from '../aiTools/ledger';
import { setAgentEnabled, setAgentApprovalMode } from '../aiAgent/prefs';
import { getLocalCase, listLocalCases } from '../localcases';
import { pickTextOf } from '../aiTools/tools/saveZeriCase';
import { zeriPayloadToStatePatch } from '../../components/zeri/zeriCaseRestore';

jest.setTimeout(120000);
const ctx = ()=>({ origin: 'mcp', requestId: 'turnZ:0:c1', dispatch: jest.fn() });
// 恒真树(x 或 非 x)/ 恒假树(x 且 非 x):不依赖某一天的黄历内容
const ALWAYS = (type)=>({ op: 'any', conditions: [{ type }, { type, negate: true }] });
const NEVER = (type)=>({ op: 'all', conditions: [{ type }, { type, negate: true }] });
// 建除逢「成」(每十二日一遇):两个月里有好几段,不连成一片
const CHENG = { op: 'all', conditions: [{ type: 'jianchu' }] };
const payloadOf = (cid)=>{ const p = getLocalCase(cid).payload; return typeof p === 'string' ? JSON.parse(p) : p; };
beforeEach(()=>{
	window.localStorage.clear(); __resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	registerBuiltinTools(); setAgentEnabled(true); setAgentApprovalMode('never');
});
afterEach(()=>{ setAgentEnabled(false); });

test('点选时刻取法与页面同:安全取样时刻优先、只到分补秒、按日取正午', ()=>{
	expect(pickTextOf({ start: '2026-05-01 10:00', pick: '2026-05-01 10:07' })).toBe('2026-05-01 10:07:00');
	expect(pickTextOf({ start: '2026-05-01 10:00' })).toBe('2026-05-01 10:00:00');
	expect(pickTextOf({ start: '2026-05-03' })).toBe('2026-05-03 12:00:00');
	// 公元前 / 五位年:不按定长认
	expect(pickTextOf({ start: '-0300-03-10' })).toBe('-0300-03-10 12:00:00');
	expect(pickTextOf({ start: '-0300-03-10 10:00' })).toBe('-0300-03-10 10:00:00');
	expect(pickTextOf({ start: '12000-01-01 08:30' })).toBe('12000-01-01 08:30:00');
});

test('🔴 黄历择日:存第 2 个命中;起课时间 = 点选时刻;payload.zeri 与页面同形,载入还原工作台与点选时刻;撤销进回收站', async ()=>{
	const s = await runTool('search_zeri', { school: 'huangli', start: '2026-05-01', end: '2026-06-30', conditions: CHENG }, ctx());
	if(!s.ok){ throw new Error(`${s.code} ${s.message}`); }
	expect(s.data.total).toBeGreaterThan(2);
	const r = await runTool('save_zeri_case', { school: 'huangli', start: '2026-05-01', end: '2026-06-30', conditions: CHENG, pick: 2, question: '开业', selectAsAnalysisSource: false }, ctx());
	if(!r.ok){ throw new Error(`${r.code} ${r.message}`); }
	const rec = getLocalCase(r.data.cid);
	const p = payloadOf(r.data.cid);
	const second = pickTextOf(s.data.intervals[1]);
	expect([rec.caseType, rec.sourceModule, p.module]).toEqual(['huanglizeri', 'huanglizeri', 'huanglizeri']);
	expect(rec.divTime).toBe(second);
	expect(p.zeri.pickText).toBe(second);
	expect(p.zeri.cfg).toMatchObject({ startDate: '2026-05-01', endDate: '2026-06-30' });
	expect(p.zeri.results.length).toBe(s.data.total);
	expect(`${p.snapshot}`).toContain(second.slice(0, 10));
	expect(rec.memo).toBe('开业');
	// 页面载入:页面同一个还原件(zeriPayloadToStatePatch)读得回工作台 —— 时间段 / 条件树 / 命中表 / 点选时刻
	const patch = zeriPayloadToStatePatch(p.zeri, { cfg: {}, geo: {}, results: null, pickText: '' }, {});
	expect(patch.pickText).toBe(second);
	expect(patch.cfg.startDate).toBe('2026-05-01');
	expect(Array.isArray(patch.tree.children)).toBe(true);
	expect(patch.results.length).toBe(s.data.total);
	// 撤销 = 移入回收站
	expect(r.undo).toMatchObject({ kind: 'trash-record' });
	const u = await undoAction(r.undo.actionId);
	expect(u && u.ok).toBe(true);
	expect(listLocalCases({}).some((x)=>x.cid === r.data.cid)).toBe(false);   // 进回收站,不在列表里
});

test('没命中不建档(E_NO_MATCH);pick 超出命中数拒;未知流派拒', async ()=>{
	const before = listLocalCases({}).length;
	const none = await runTool('save_zeri_case', { school: 'huangli', start: '2026-05-01', end: '2026-05-03', conditions: NEVER('ji_not'), selectAsAnalysisSource: false }, ctx());
	expect(none).toMatchObject({ ok: false, code: 'E_NO_MATCH' });
	const far = await runTool('save_zeri_case', { school: 'huangli', start: '2026-05-01', end: '2026-05-03', conditions: ALWAYS('ji_not'), pick: 99, selectAsAnalysisSource: false }, ctx());
	expect(far).toMatchObject({ ok: false, code: 'E_ARGS_INVALID' });
	expect(listLocalCases({}).length).toBe(before);
});

test('奇门择日:另存奇门口径(payload.options);正文含择时段', async ()=>{
	const r = await runTool('save_zeri_case', { school: 'qimen', start: '2026-05-01 08:00', end: '2026-05-01 12:00', conditions: ALWAYS('door'), place: '北京', selectAsAnalysisSource: false }, ctx());
	if(!r.ok){ throw new Error(`${r.code} ${r.message}`); }
	const p = payloadOf(r.data.cid);
	expect(p.module).toBe('qimenzeri');
	expect(typeof p.options).toBe('object');
	expect(p.zeri.geo).toMatchObject({ pos: expect.any(String) });
	expect(`${p.snapshot}`.length).toBeGreaterThan(40);
});

describe('天星择日:与天星择日页存案同形(aiSnapshot + 盘面口径)', ()=>{
	const orch = require('../../divination/zeri/scanOrchestrator');
	const svc = require('../../services/electionScan');
	let scanSpy; let explainSpy;
	beforeEach(()=>{
		scanSpy = jest.spyOn(orch, 'runScan').mockImplementation(async ()=>({ intervals: [{ start: '2026-05-01 09:00', end: '2026-05-01 09:40', pick: '2026-05-01 09:20', durationMin: 40 }, { start: '2026-05-02 10:00', end: '2026-05-02 10:30', pick: '2026-05-02 10:15', durationMin: 30 }], truncated: false }));
		explainSpy = jest.spyOn(svc, 'fetchElectionExplain').mockImplementation(async ()=>({ pass: true, tree: { pass: true, kind: 'group', children: [] } }));
	});
	afterEach(()=>{ scanSpy.mockRestore(); explainSpy.mockRestore(); });
	it('🔴 第 2 个命中:起课时间 = 点选时刻;aiSnapshot 有征象搜索段;settings 记盘面口径', async ()=>{
		const r = await runTool('save_zeri_case', { school: 'tianxing', start: '2026-05-01', end: '2026-05-31', conditions: { op: 'all', conditions: [{ type: 'aspect' }] }, place: '北京', hsys: 1, pick: 2, selectAsAnalysisSource: false }, ctx());
		if(!r.ok){ throw new Error(`${r.code} ${r.message}`); }
		const rec = getLocalCase(r.data.cid);
		const p = payloadOf(r.data.cid);
		expect([rec.caseType, p.module]).toEqual(['tianxing', 'tianxing']);
		expect(rec.divTime).toBe('2026-05-02 10:15:00');
		expect(p.settings).toMatchObject({ hsys: 1, zodiacal: 0, tradition: 1 });
		expect(`${p.aiSnapshot}`).toContain('[征象搜索配置]');
		expect(`${p.aiSnapshot}`).toContain('[命中区间]');
	});
});

test('标题时刻只到分(公元前 / 五位年也认);判重连同用事人 / 地点 / 工作台参数一起比', ()=>{
	const { minuteTextOf, FINGERPRINT_ARG_KEYS } = require('../aiTools/tools/saveZeriCase');
	expect(minuteTextOf('-0500-03-01 12:00:00')).toBe('-0500-03-01 12:00');
	expect(minuteTextOf('2026-05-01 10:07:00')).toBe('2026-05-01 10:07');
	expect(minuteTextOf('12000-01-01 08:30')).toBe('12000-01-01 08:30');
	['natalRecordId', 'natalBirth', 'place', 'gpsLat', 'gpsLon', 'zone', 'options'].forEach((k)=>{ expect(FINGERPRINT_ARG_KEYS).toContain(k); });
});
