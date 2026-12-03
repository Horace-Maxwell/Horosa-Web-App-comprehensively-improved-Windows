// AI 建事盘按页面形状落档 / 开机补整形的加固合同:
//   ① 整形幂等(全部登记技法):整形两次 = 整形一次,已是页面形状的再整形一字不改、不改记录字段;
//   ② 补整形只认「整形真会改东西」的档:已是页面形状、只缺记号的只补记号(不留历史、不算迁移);
//   ③ 写前紧挨着再读:留历史那几拍里用户存过这一条 → 跳过,用户的改动不被盖回;
//   ④ 维护性写入不广播「存了事盘」给自动化;写完广播一次档案变动(当前载入的那条按库里新版重设);留的历史标「自动整理前」;
//   ⑤ 世俗盘:原起课时刻另存(extra.castTime),地区盘推运目标年 = 起课那年(盘龄 = 起课年 − 建置年),改盘种时
//     「起课之前最近一次」按问事那一刻找;新满月 / 日月食的扫描年 = 事件那年;页面存的地区盘(起课时间即建置时刻)目标年取今年;
//     建档时整形与冻结正文同一窗口的事件表只取一次;缺省标题随事件时刻、说明写明盘种与原起课时刻、换了地点照实说;
//   ⑥ 报数起卦的金口诀经同一出口打记号;早先存的原话键 diFenInput 补整形时换成页面键 diFenSourceInput。
const mockCalls = { seed: [], chart: [], events: [], host: [], extra: [] };
const mockLunations = { list: [] };
jest.mock('../preciseCalcBridge', ()=>({
	__esModule: true,
	...jest.requireActual('../preciseCalcBridge'),
	fetchPreciseJieqiSeed: jest.fn(async (params)=>{ mockCalls.seed.push(params); return { [params.jieqis[0]]: { time: `${params.year}-03-20 22:01:00` } }; }),
}));
jest.mock('../../divination/mundane/momentPipeline', ()=>({
	__esModule: true,
	...jest.requireActual('../../divination/mundane/momentPipeline'),
	chartAtMoment: jest.fn(async (moment, opts)=>{ mockCalls.chart.push({ moment, opts }); return { chart: { objects: [] } }; }),
	fetchMundaneEvents: jest.fn(async (opts)=>{ mockCalls.events.push(opts); return { lunations: mockLunations.list, eclipses: [] }; }),
}));
const mockSolunar = { calls: 0 };
jest.mock('../../divination/mundane/solunar', ()=>{
	const actual = jest.requireActual('../../divination/mundane/solunar');
	return { __esModule: true, ...actual, solveSiderealIngress: jest.fn(async (typeKey, year)=>{ mockSolunar.calls += 1; return { moment: `${year}-01-14 08:30:00` }; }) };
});
const mockRev = { hook: null, calls: [] };
jest.mock('../recordRevisions', ()=>{
	const actual = jest.requireActual('../recordRevisions');
	return { __esModule: true, ...actual, pushRecordRevision: jest.fn(async (label, rec, opts)=>{
		mockRev.calls.push({ cid: rec && rec.cid, opts: opts || {} });
		if(typeof mockRev.hook === 'function'){ await Promise.resolve(); mockRev.hook(rec); }
		return actual.pushRecordRevision(label, rec, opts);
	}) };
});
// 开机触发入口 runLegacyAiCaseMigration 发给系统提示条的事件(提示条组件另有测试)
const mockNotify = [];
window.addEventListener('horosa:ai-case-shape-notice', (e)=>mockNotify.push(e.detail));
const mockSnap = { fake: false };
jest.mock('../aiAnalysisContext', ()=>{
	const actual = jest.requireActual('../aiAnalysisContext');
	return { __esModule: true, ...actual, regenerateCaseTechniqueSnapshot: jest.fn((...a)=>(mockSnap.fake ? Promise.resolve('金口诀正文') : actual.regenerateCaseTechniqueSnapshot(...a))) };
});
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests } from '../aiTools/ledger';
import * as localcases from '../localcases';
import { freezeCaseOptions } from '../aiTools/tools/createCaseRecord';
import { shapeCasePayloadLikePage, CASE_PAGE_SHAPED_TECHNIQUES, CASE_PAGE_SHAPE_MARK } from '../aiTools/casePageShape';
import { migrateLegacyAiCases, runLegacyAiCaseMigration, legacyAiCaseOf, pageShapeChanges, legacyAiCaseMigrationNotice, AI_CASE_SHAPE_REVISION_REASON } from '../aiCaseShapeMigration';
import { buildMundaneSnapshotForRecord, __resetMundaneEventsMemoForTests } from '../aiAnalysisContext/regenMundane';
import { mergeOptionsIntoPayload } from '../techniqueMountSettings';
import { subscribeAutomationEvents } from '../aiAgent/automation/events';
import { listRecordRevisions, __resetRevisionsForTests } from '../recordRevisions';
import { RECORDS_CHANGED_EVENT } from '../recordStoreNotice';

global.React = global.React || require('react');
const MundaneMain = require('../../components/mundane/MundaneMain').default;

const LUNATIONS_2026 = [
	{ phase: 'Full Moon', localTime: '2026-04-02 10:12:00', sign: 'Libra' },
	{ phase: 'New Moon', localTime: '2026-04-17 11:51:00', sign: 'Aries' },
	{ phase: 'Full Moon', localTime: '2026-05-01 01:23:00', sign: 'Scorpio' },
];
const ctx = ()=>({ origin: 'in-app', requestId: 'hardening', dispatch: jest.fn(), ui: { selectSource: jest.fn(), refreshSources: jest.fn() } });
let snapSpy;
beforeEach(()=>{
	window.localStorage.clear();
	__resetRevisionsForTests();
	__resetMundaneEventsMemoForTests();
	Object.keys(mockCalls).forEach((k)=>{ mockCalls[k].length = 0; });
	mockLunations.list = LUNATIONS_2026;
	mockRev.hook = null; mockRev.calls.length = 0; mockSnap.fake = false; mockSolunar.calls = 0;
	__resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	registerBuiltinTools();
	snapSpy = jest.spyOn(MundaneMain.prototype, 'buildAiSnapshot').mockImplementation(function(chart, fields, extra){
		mockCalls.host.push({ ...this.state }); mockCalls.extra.push(extra); return '世俗盘正文';
	});
});
afterEach(()=>{ snapSpy.mockRestore(); });

const RECORD = { cid: 'shape-rec', event: '测试', divTime: '2026-05-01 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23', gpsLat: 39.9, gpsLon: 116.38 };
const baseOf = (technique)=>(['horary', 'election', 'mundane'].indexOf(technique) >= 0
	? { module: technique, version: 1, settings: { zodiacal: 0, siderealAyanamsa: '', hsys: 0, tradition: 1 }, extra: {}, questionCategory: null, topicId: null }
	: { module: technique, version: 1 });
const withoutMark = (p)=>{ const o = { ...(p || {}) }; delete o[CASE_PAGE_SHAPE_MARK]; return o; };

// 每个登记技法一组非缺省口径(要计算服务 / 别的档案的键不放:病始日期、本命合参)
const NON_DEFAULT = {
	horary: { horarySchool: 'renaissance', topicId: 'career', hsys: 3 },
	election: { westSchool: 'hellenistic', tradeSide: 'buy' },
	liureng: { querentBirth: '1990-05-01', querentGender: 'female' },
	jinkou: { diFen: '午' },
	huangji: { historyYear: 1999, xinyiMethod: 'number', upperNum: 3, lowerNum: 5 },
	taixuan: { seed: '12345' },
	jingjue: {},
	wuzhao: {},
	shenyishu: {},
	mundane: { mundaneType: 'newmoon' },
	taiyi: { school_jishen: '逆' },
	sanshiunited: { taiyiSchool_jishen: '逆' },
};

describe('① 整形幂等(全部登记技法)', ()=>{
	test('登记表每一类都有用例', ()=>{
		expect(CASE_PAGE_SHAPED_TECHNIQUES.slice().sort()).toEqual(Object.keys(NON_DEFAULT).sort());
	});
	CASE_PAGE_SHAPED_TECHNIQUES.forEach((t)=>{
		test(`${t}:整形两次 = 整形一次(不改存档层、不改记录字段)`, async ()=>{
			const legacy = freezeCaseOptions(baseOf(t), t, NON_DEFAULT[t]);
			const once = await shapeCasePayloadLikePage(t, legacy, RECORD);
			expect([t, once.ok]).toEqual([t, true]);
			expect(pageShapeChanges(legacy, once)).toBe(true);   // 早先的档:整形会改东西
			const rec2 = { ...RECORD, ...(once.record || {}) };
			const twice = await shapeCasePayloadLikePage(t, withoutMark(once.payload), rec2);
			expect([t, twice.ok]).toEqual([t, true]);
			expect([t, twice.record || null]).toEqual([t, null]);
			expect([t, pageShapeChanges(withoutMark(once.payload), twice)]).toEqual([t, false]);
		});
	});
	test('卜卦再整形不把建档时显式给的宫制换回流派缺省;择日不把流派换回现代主流', async ()=>{
		const h = await shapeCasePayloadLikePage('horary', freezeCaseOptions(baseOf('horary'), 'horary', NON_DEFAULT.horary), RECORD);
		expect(h.payload.settings.hsys).toBe(3);
		const h2 = await shapeCasePayloadLikePage('horary', withoutMark(h.payload), RECORD);
		expect([h2.payload.settings.hsys, h2.payload.extra.horarySchool, h2.payload.extra.questionCategory]).toEqual([3, 'renaissance', 'career']);
		const e = await shapeCasePayloadLikePage('election', freezeCaseOptions(baseOf('election'), 'election', NON_DEFAULT.election), RECORD);
		const e2 = await shapeCasePayloadLikePage('election', withoutMark(e.payload), RECORD);
		expect([e2.payload.extra.westSchool, e2.payload.extra.tradeSide]).toEqual(['hellenistic', 'buy']);
	});
});

function mkCase(technique, payload, extra){
	const saved = localcases.upsertLocalCase({ event: `AI ${technique}`, caseType: technique, sourceModule: technique, divTime: RECORD.divTime, zone: RECORD.zone, lat: RECORD.lat, lon: RECORD.lon,
		payload: JSON.stringify(payload), memo: '原问事', aiOrigin: { tool: 'create_case_record', at: new Date().toISOString(), origin: 'in-app' }, ...(extra || {}) });
	return localcases.getLocalCase(saved.cid);
}
const legacyCase = (t, extra)=>mkCase(t, freezeCaseOptions(baseOf(t), t, NON_DEFAULT[t]), extra);
const payloadOf = (cid)=>JSON.parse(localcases.getLocalCase(cid).payload);

describe('② 只认「整形真会改东西」的档', ()=>{
	test('已是页面形状、只缺记号:只补记号,内容一字不改、不留历史、不算迁移(卜卦 / 择日 / 世俗盘 / 皇极经世 / 太玄)', async ()=>{
		const cids = [];
		for(const t of ['horary', 'election', 'mundane', 'huangji', 'taixuan']){
			// eslint-disable-next-line no-await-in-loop
			const once = await shapeCasePayloadLikePage(t, freezeCaseOptions(baseOf(t), t, NON_DEFAULT[t]), RECORD);
			const rec = mkCase(t, withoutMark(once.payload), once.record || {});
			cids.push([t, rec.cid, withoutMark(once.payload), rec.divTime]);
		}
		const r = await migrateLegacyAiCases();
		expect([r.migrated, r.marked]).toEqual([0, 5]);
		cids.forEach(([t, cid, before, divTime])=>{
			const now = payloadOf(cid);
			expect([t, now[CASE_PAGE_SHAPE_MARK]]).toEqual([t, 1]);
			expect([t, JSON.stringify(withoutMark(now))]).toEqual([t, JSON.stringify(before)]);
			expect([t, localcases.getLocalCase(cid).divTime]).toEqual([t, divTime]);
		});
		// 补记号这一步自己不强制留历史(库在内容有变时照常按去抖留一版,那是存储层的通则)
		expect(mockRev.calls.filter((c)=>c.opts.force).length).toBe(0);
	});
});

describe('③④ 写库:紧挨着再读、维护性写入、广播与历史标注', ()=>{
	test('开机触发入口:真整理了就给系统提示条发一条提示(与提示函数同一份内容);再跑一遍没有可整理的不再发', async ()=>{
		legacyCase('horary');
		mockNotify.length = 0;
		const r = await runLegacyAiCaseMigration();
		expect(r.migrated).toBe(1);
		expect(mockNotify).toEqual([legacyAiCaseMigrationNotice(r)]);
		const again = await runLegacyAiCaseMigration();
		expect(again.migrated).toBe(0);
		expect(mockNotify.length).toBe(1);
	});
	test('留历史那几拍里用户存过这一条 → 这条跳过,用户的改动不被盖回', async ()=>{
		const h = legacyCase('horary');
		mockRev.hook = (rec)=>{ localcases.upsertLocalCase({ cid: rec.cid, memo: '用户刚改的问事', event: '用户刚改的标题' }); };
		const r = await migrateLegacyAiCases();
		const now = localcases.getLocalCase(h.cid);
		expect([r.migrated, r.skipped]).toEqual([0, 1]);
		expect([now.memo, now.event]).toEqual(['用户刚改的问事', '用户刚改的标题']);
	});
	test('不广播「存了事盘」给自动化;写完广播一次档案变动(带改了的那几条);历史标「自动整理前」;只写改了的键;提示列出哪几条、与历史同一说法', async ()=>{
		const a = legacyCase('horary');
		const b = legacyCase('huangji');
		const seen = [];
		const un = subscribeAutomationEvents((ev)=>{ if(ev && ev.event === 'record.saved'){ seen.push(ev); } });
		const changed = [];
		const onChanged = (e)=>changed.push(e.detail);
		window.addEventListener(RECORDS_CHANGED_EVENT, onChanged);
		const r = await migrateLegacyAiCases();
		window.removeEventListener(RECORDS_CHANGED_EVENT, onChanged);
		if(typeof un === 'function'){ un(); }
		expect(r.migrated).toBe(2);
		expect(seen.length).toBe(0);
		expect(changed.length).toBe(1);
		expect(changed[0].store).toBe('case');
		expect(changed[0].cids.slice().sort()).toEqual([a.cid, b.cid].sort());
		expect(changed[0].fieldsByCid[a.cid]).toEqual(['payload']);
		const revs = await listRecordRevisions('case', a.cid);
		expect(revs[0].reason).toBe(AI_CASE_SHAPE_REVISION_REASON);
		expect(localcases.getLocalCase(a.cid).memo).toBe('原问事');
		expect(Object.prototype.hasOwnProperty.call(localcases.getLocalCase(a.cid), 'maintenanceWrite')).toBe(false);
		const notice = legacyAiCaseMigrationNotice(r);
		expect(notice.message).toBe('已自动整理 2 条早先由 AI 建的事盘');
		expect(notice.description).toContain('「AI horary」');   // 列出是哪几条
		expect(notice.description).toContain('「历史版本」');
		expect(notice.description).toContain(`「${AI_CASE_SHAPE_REVISION_REASON}」`);   // 提示与历史版本同一个说法
		expect(`${notice.message}${notice.description}`).not.toMatch(/存档格式|整形|随时找回/);   // 历史版本只留最近 10 版,不许说「可随时找回」
		expect(notice.description).toContain('只留最近 10 版');
		expect(legacyAiCaseMigrationNotice({ migrated: 0, marked: 3 })).toBe(null);
		expect(legacyAiCaseMigrationNotice({ migrated: 5, names: ['a', 'b', 'c', 'd', 'e'] }).description).toMatch(/^「a」「b」「c」等，/);
	});
	test('普通保存照旧广播「存了事盘」(控制标志只在维护性写入时剔除)', ()=>{
		const seen = [];
		const un = subscribeAutomationEvents((ev)=>{ if(ev && ev.event === 'record.saved'){ seen.push(ev); } });
		localcases.upsertLocalCase({ event: 'x', caseType: 'horary', divTime: RECORD.divTime });
		if(typeof un === 'function'){ un(); }
		expect(seen.length).toBe(1);
	});
});

describe('⑤ 世俗盘:原起课时刻、推运目标年、改盘种、扫描年、取数一次、标题与说明', ()=>{
	test('地区盘:建档冻结的正文盘龄 = 起课年 − 建置年;之后挂载重算同样按起课那年;换了地点照实说', async ()=>{
		const r = await runTool('create_case_record', { caseType: 'mundane', divTime: '2026-05-01 10:00', place: '北京', options: { mundaneType: 'region', regionKey: 'philadelphia_1776' }, selectAsAnalysisSource: false }, ctx());
		expect(r.ok).toBe(true);
		const rec = localcases.getLocalCase(r.data.cid);
		const payload = JSON.parse(rec.payload);
		expect(rec.divTime.slice(0, 10)).toBe('1776-07-04');
		expect(payload.extra.castTime).toBe('2026-05-01 10:00:00');
		const atCreate = mockCalls.host[mockCalls.host.length - 1];
		expect([atCreate.progTargetYear, mockCalls.extra[mockCalls.extra.length - 1].regionFoundingYear]).toEqual([2026, 1776]);
		mockCalls.host.length = 0;
		await buildMundaneSnapshotForRecord(rec, payload);
		expect(mockCalls.host[0].progTargetYear).toBe(2026);
		expect(r.assumptions.some((a)=>/已替换你给的地点「北京」/.test(a))).toBe(true);
		expect(r.assumptions.some((a)=>/地区盘 · /.test(a) && /2026-05-01 10:00/.test(a))).toBe(true);
	});
	test('页面存的地区盘(起课时间就是建置时刻,没有另存的起课时刻):推运目标年取今年(与页面缺省同),不是盘龄 0', async ()=>{
		const pagePayload = { module: 'mundane', version: 1, settings: { hsys: 0, zodiacal: 0 }, extra: { mundaneType: 'region', regionKey: 'philadelphia_1776' } };
		const rec = { divTime: '1776-07-04 17:10:00', zone: '-05:00', lat: '39n57', lon: '75w09', gpsLat: 39.95, gpsLon: -75.16 };
		await buildMundaneSnapshotForRecord(rec, pagePayload);
		expect(mockCalls.host[0].progTargetYear).toBe(new Date().getFullYear());
	});
	test('新月盘:改盘种为满月盘时按问事那一刻往回找(05-01 那次),不是按新月时刻(04-02 那次);缺省标题随事件时刻', async ()=>{
		const r = await runTool('create_case_record', { caseType: 'mundane', divTime: '2026-05-01 10:00', place: '北京', options: { mundaneType: 'newmoon' }, selectAsAnalysisSource: false }, ctx());
		const rec = localcases.getLocalCase(r.data.cid);
		expect(rec.divTime).toBe('2026-04-17 11:51:00');
		expect(rec.event).toBe('世俗盘 2026-04-17 11:51:00');   // 与世俗盘页「存为事盘」的缺省标题同式(名称 + 起课时间到秒)
		const merged = mergeOptionsIntoPayload(JSON.parse(rec.payload), 'mundane', { mundaneType: 'fullmoon' });
		mockCalls.chart.length = 0;
		await buildMundaneSnapshotForRecord(rec, merged);
		expect(mockCalls.chart[0].moment).toBe('2026-05-01 01:23:00');
		// 说明里不再同时出现两种互相打架的「起课时间」
		expect(r.assumptions.filter((a)=>/起课时间按世俗盘页同一取法/.test(a)).length).toBe(0);
		expect(r.assumptions.some((a)=>/新月图/.test(a) && /2026-04-17 11:51:00/.test(a))).toBe(true);
	});
	test('新满月 / 日月食的扫描年 = 事件那一年(年初起课、最近一次在上一年)', async ()=>{
		mockLunations.list = [{ phase: 'New Moon', localTime: '2025-12-20 09:43:00', sign: 'Sagittarius' }];
		const r = await runTool('create_case_record', { caseType: 'mundane', divTime: '2026-01-05 10:00', place: '北京', event: '年初新月', options: { mundaneType: 'newmoon' }, selectAsAnalysisSource: false }, ctx());
		const payload = JSON.parse(localcases.getLocalCase(r.data.cid).payload);
		expect([payload.extra.scanYear, payload.extra.selectedMoment]).toEqual([2025, '2025-12-20 09:43:00']);
		expect(localcases.getLocalCase(r.data.cid).event).toBe('年初新月');   // 给了标题的不动
	});
	test('建档时整形与冻结正文同一窗口的事件表只取一次;恒星派入境求根同样只求一次', async ()=>{
		await runTool('create_case_record', { caseType: 'mundane', divTime: '2026-05-01 10:00', place: '北京', options: { mundaneType: 'newmoon' }, selectAsAnalysisSource: false }, ctx());
		expect(mockCalls.events.length).toBe(1);
		const r = await runTool('create_case_record', { caseType: 'mundane', divTime: '2026-05-01 10:00', place: '北京', event: '恒星派', options: { mundaneType: 'solunar' }, selectAsAnalysisSource: false }, ctx());
		expect(r.ok).toBe(true);
		expect(mockSolunar.calls).toBe(1);
	});
	test('地区不认(自定义地区已删):照实说、不可重试,不当成计算服务没取到(在任何请求之前判)', async ()=>{
		const legacy = freezeCaseOptions(baseOf('mundane'), 'mundane', { mundaneType: 'region' });
		const r = await shapeCasePayloadLikePage('mundane', { ...legacy, regionKey: 'custom_gone_1' }, RECORD);
		expect([r.ok, r.retryable]).toEqual([false, false]);
		expect(r.message).toMatch(/custom_gone_1.*事盘未建/);
		expect(mockCalls.events.length + mockCalls.seed.length).toBe(0);
	});
	test('补整形早先的世俗盘事盘:缺省标题随新的起课时间换;原起课时刻另存', async ()=>{
		const m = mkCase('mundane', freezeCaseOptions(baseOf('mundane'), 'mundane', { mundaneType: 'newmoon' }), { event: '世俗盘占断 2026-05-01 10:00' });
		const r = await migrateLegacyAiCases();
		expect(r.migrated).toBe(1);
		const now = localcases.getLocalCase(m.cid);
		expect([now.divTime, now.event, JSON.parse(now.payload).extra.castTime]).toEqual(['2026-04-17 11:51:00', '世俗盘 2026-04-17 11:51:00', '2026-05-01 10:00:00']);   // 早先到分的缺省标题也认得、换成页面同式
	});
});

describe('⑥ 金口诀报数起卦打记号;早先的原话键换成页面键', ()=>{
	test('cast_divination_case 金口诀存下的带记号,补整形不再碰', async ()=>{
		mockSnap.fake = true;
		const r = await runTool('cast_divination_case', { caseType: 'jinkou', inputs: { method: 'number', value: 27 }, divTime: '2026-05-01 10:00', place: '北京', selectAsAnalysisSource: false }, ctx());
		expect(r.ok).toBe(true);
		const rec = localcases.getLocalCase(r.data.cid);
		const p = JSON.parse(rec.payload);
		expect([p[CASE_PAGE_SHAPE_MARK], p.diFenAuto, p.diFenSource, p.diFenSourceInput]).toEqual([1, false, 'number', '27']);
		expect(legacyAiCaseOf(rec)).toBe(null);
	});
	test('早先报数存的 diFenInput 补整形后成 diFenSourceInput(页面「地分来源」读得到)', async ()=>{
		const old = mkCase('jinkou', { module: 'jinkou', version: 1, diFen: '午', diFenSource: 'number', diFenInput: 27, snapshot: '旧正文' }, { aiOrigin: { tool: 'cast_divination_case', at: new Date().toISOString(), origin: 'in-app' } });
		const r = await migrateLegacyAiCases();
		expect(r.migrated).toBe(1);
		const p = payloadOf(old.cid);
		expect([p.diFenSourceInput, Object.prototype.hasOwnProperty.call(p, 'diFenInput'), p.diFenAuto, p.snapshot]).toEqual(['27', false, false, '旧正文']);
	});
});

describe('⑦ 问事时刻成对存:只在记录起课时间仍是它替换掉的那个事件时刻时作数', ()=>{
	const AUG = [...LUNATIONS_2026, { phase: 'Full Moon', localTime: '2026-07-29 23:36:00', sign: 'Aquarius' }, { phase: 'New Moon', localTime: '2026-08-12 17:37:00', sign: 'Leo' }];
	test('建档存成对:castTime = 问事那一刻、castTimeFor = 换上去的事件时刻(= 记录起课时间)', async ()=>{
		const r = await runTool('create_case_record', { caseType: 'mundane', divTime: '2026-05-01 10:00', place: '北京', options: { mundaneType: 'newmoon' }, selectAsAnalysisSource: false }, ctx());
		const rec = localcases.getLocalCase(r.data.cid);
		const ex = JSON.parse(rec.payload).extra;
		expect([ex.castTime, ex.castTimeFor, rec.divTime]).toEqual(['2026-05-01 10:00:00', '2026-04-17 11:51:00', '2026-04-17 11:51:00']);
	});
	test('建档后改了起课时间:问事时刻不再作数,挂载按记录里的新起课时间往回找', async ()=>{
		mockLunations.list = AUG;
		const r = await runTool('create_case_record', { caseType: 'mundane', divTime: '2026-05-01 10:00', place: '北京', options: { mundaneType: 'newmoon' }, selectAsAnalysisSource: false }, ctx());
		const rec = localcases.getLocalCase(r.data.cid);
		const edited = { ...rec, divTime: '2026-08-20 12:00:00' };   // 编辑表单 / AI 改档 / 副本改过起课时间
		mockCalls.chart.length = 0;
		await buildMundaneSnapshotForRecord(edited, JSON.parse(rec.payload));
		expect(mockCalls.chart[0].moment).toBe('2026-08-12 17:37:00');   // 此前仍取 04-17 那次
		// 没改过的照旧按问事那一刻:改盘种为满月时取 05-01 那次
		mockCalls.chart.length = 0;
		await buildMundaneSnapshotForRecord(rec, mergeOptionsIntoPayload(JSON.parse(rec.payload), 'mundane', { mundaneType: 'fullmoon' }));
		expect(mockCalls.chart[0].moment).toBe('2026-05-01 01:23:00');
	});
	test('页面载 AI 案后存成别的时刻(extra 带着遗留的那一对):不作数,按记录起课时间算', async ()=>{
		mockLunations.list = AUG;
		const leaked = { module: 'mundane', version: 1, settings: { hsys: 0, zodiacal: 0 }, extra: { mundaneType: 'newmoon', castTime: '2026-05-01 10:00:00', castTimeFor: '2026-04-17 11:51:00' } };
		mockCalls.chart.length = 0;
		await buildMundaneSnapshotForRecord({ divTime: '2026-08-12 17:37:00', zone: '+08:00', lat: '39n54', lon: '116e23', gpsLat: 39.9, gpsLon: 116.38 }, mergeOptionsIntoPayload(leaked, 'mundane', { mundaneType: 'fullmoon' }));
		expect(mockCalls.chart[0].moment).toBe('2026-07-29 23:36:00');   // 08-12 之前最近的满月,不是 05-01 之前那次
		// 世运卜卦:整张盘按记录起课时间起,不按遗留的问事时刻
		mockCalls.chart.length = 0;
		await buildMundaneSnapshotForRecord({ divTime: '2030-01-01 12:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' }, { ...leaked, extra: { ...leaked.extra, mundaneType: 'mundanehorary' } });
		expect(mockCalls.chart[0].moment).toBe('2030-01-01 12:00:00');
	});
	test('只有 castTime、没有 castTimeFor 的不作数(页面存的地区盘目标年照旧取今年)', async ()=>{
		const pagePayload = { module: 'mundane', version: 1, settings: { hsys: 0, zodiacal: 0 }, extra: { mundaneType: 'region', regionKey: 'philadelphia_1776', castTime: '2020-05-01 10:00:00' } };
		await buildMundaneSnapshotForRecord({ divTime: '1776-07-04 17:10:00', zone: '-05:00', lat: '39n57', lon: '75w09', gpsLat: 39.95, gpsLon: -75.16 }, pagePayload);
		expect(mockCalls.host[0].progTargetYear).toBe(new Date().getFullYear());
	});
	test('世俗盘页载入事盘时清掉上一条留下的那一对(壳的 extra 合并写,不清就会跟着之后存的事盘存下去)', ()=>{
		const m = new MundaneMain({});
		const ex = m._seed.restoreBaseline.extra;
		expect(['castTime', 'castTimeFor'].map((k)=>[Object.prototype.hasOwnProperty.call(ex, k), ex[k]])).toEqual([[true, undefined], [true, undefined]]);
	});
	test('事件表取到的是空回包(后端以业务错误回 200):不记进 2 分钟缓存,下一次照取', async ()=>{
		mockLunations.list = [];
		const legacy = freezeCaseOptions(baseOf('mundane'), 'mundane', { mundaneType: 'newmoon' });
		const r1 = await shapeCasePayloadLikePage('mundane', legacy, RECORD);
		expect([r1.ok, r1.retryable]).toEqual([false, true]);
		mockLunations.list = LUNATIONS_2026;
		const r2 = await shapeCasePayloadLikePage('mundane', legacy, RECORD);
		expect(r2.ok).toBe(true);
		expect(mockCalls.events.length).toBe(2);
	});
});
