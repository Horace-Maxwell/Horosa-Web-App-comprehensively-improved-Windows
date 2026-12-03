// AI 建事盘按技法页「存为事盘」的形状落档(create_case_record → casePageShape)的合同:
// 每类各建一张带非缺省口径的事盘,再 ① 走技法页真还原路径(事盘列表「载入」→ 盘壳 applyRestoreIfAny / 页面 restoreFromCurrentCase)
// 看页面读到的口径;② 走挂载侧(齿轮基线展平 / 重算解码)看挂载读到的口径 —— 两边都等于建档时给的选项。
// 另锁:这些齿轮键不再留在 payload 顶层(顶层只留给之后挂载齿轮的改动)。
const mockFetchCalls = [];
let mockChartResult = null;
jest.mock('../../services/astro', ()=>({
	__esModule: true,
	fetchChart: jest.fn(async (values)=>{ mockFetchCalls.push(values); return mockChartResult ? { Result: mockChartResult } : null; }),
}));
// 报数类技法建档当场起一次正文:起盘后端换成记下入参的桩(看的是挂载重算解码出的口径,不是后端的盘)
const mockBuilderCalls = {};
function mockBuilder(key){ return jest.fn(async (fields, opts)=>{ mockBuilderCalls[key] = opts; return `${key} 正文`; }); }
jest.mock('../../components/huangji/HuangJiMain', ()=>({ __esModule: true, ...jest.requireActual('../../components/huangji/HuangJiMain'), buildHuangJiSnapshotForFields: mockBuilder('huangji') }));
jest.mock('../../components/taixuan/TaiXuanMain', ()=>({ __esModule: true, ...jest.requireActual('../../components/taixuan/TaiXuanMain'), buildTaiXuanSnapshotForFields: mockBuilder('taixuan') }));
jest.mock('../../components/jingjue/JingJueMain', ()=>({ __esModule: true, ...jest.requireActual('../../components/jingjue/JingJueMain'), buildJingJueSnapshotForFields: mockBuilder('jingjue') }));
jest.mock('../../components/wuzhao/WuZhaoMain', ()=>({ __esModule: true, ...jest.requireActual('../../components/wuzhao/WuZhaoMain'), buildWuZhaoSnapshotForFields: mockBuilder('wuzhao') }));
jest.mock('../../components/shenyishu/ShenYiShuMain', ()=>({ __esModule: true, ...jest.requireActual('../../components/shenyishu/ShenYiShuMain'), buildShenYiShuSnapshotForFields: mockBuilder('shenyishu') }));

import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests } from '../aiTools/ledger';
import { CASE_PAGE_SHAPED_TECHNIQUES } from '../aiTools/casePageShape';
import * as localcases from '../localcases';
import { getTechniqueSettingsSchema, payloadSegmentOf, saveMountTechniqueDefaults, HORARY_JUDGE_EMPTY } from '../techniqueMountSettings';
import { horaryBackendFields, horaryStoredSchool } from '../../divination/horary/horarySchools';
import { schoolOf as westernSchoolOf } from '../../divination/election/westernSchools';
import { buildMockResult } from '../../divination/election/__tests__/electionFixture';
import { regenerateHorarySnapshot, regenerateElectionSnapshot } from '../aiAnalysisContext/regenHoraryElection';
import { regenerateCaseTechniqueSnapshot, querentRunYearOf } from '../aiAnalysisContext/regenCase';
import { buildFieldObject } from '../aiAnalysisContext/recordFields';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
const storageutil = require('../storageutil');
const userModel = require('../../models/user').default;
const Shell = require('../../components/divination/DivinationChartShell').default;
const HoraryMain = require('../../components/horary/HoraryMain').default;
const ElectionMain = require('../../components/election/ElectionMain').default;
const LiuRengMain = require('../../components/lrzhan/LiuRengMain').default;
const JinKouMain = require('../../components/jinkou/JinKouMain').default;
const HuangJiMain = require('../../components/huangji/HuangJiMain').default;
const TaiXuanMain = require('../../components/taixuan/TaiXuanMain').default;
const { taixuanTimeSeed } = require('../../components/taixuan/TaiXuanMain');
const JingJueMain = require('../../components/jingjue/JingJueMain').default;
const { jingjueTimeSeed } = require('../../components/jingjue/JingJueMain');
const WuZhaoMain = require('../../components/wuzhao/WuZhaoMain').default;
const ShenYiShuMain = require('../../components/shenyishu/ShenYiShuMain').default;

const DIV_TIME = '2026-05-01 10:00';
const ctx = ()=>({ origin: 'in-app', requestId: 'shape', dispatch: jest.fn(), ui: { selectSource: jest.fn(), refreshSources: jest.fn() } });

beforeEach(()=>{
	window.localStorage.clear();
	mockFetchCalls.length = 0;
	mockChartResult = null;
	Object.keys(mockBuilderCalls).forEach((k)=>{ delete mockBuilderCalls[k]; });
	__resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	registerBuiltinTools();
});
afterEach(()=>{ storageutil.setGlobalStore({}); });

let createSeq = 0;
async function createCase(caseType, options){
	createSeq += 1;
	const r = await runTool('create_case_record', { caseType, divTime: DIV_TIME, place: '北京', event: `建档 ${caseType} ${createSeq}`, options, selectAsAnalysisSource: false }, ctx());
	expect([caseType, r.ok, r.code, r.data && r.data.created]).toEqual([caseType, true, undefined, true]);
	const rec = localcases.listLocalCases({}).find((x)=>x.cid === r.data.cid);
	return { rec, payload: JSON.parse(rec.payload) };
}

// 「载入」一条事盘:与事盘列表的载入同一条路(user 模型 setCurrentCase 存下 currentCase + 显式载入标记)
function runEffect(name, payload, state){
	const puts = [];
	const fx = { put: (a)=>({ __put: a }), select: (fn)=>({ __select: fn }), call: (fn, ...args)=>({ __call: [fn, args] }) };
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
let applySeq = 0;
function loadCase(rec){
	applySeq += 1;
	const sc = runEffect('setCurrentCase', rec, {}).find((a)=>a.type === 'save' && a.payload && a.payload.currentCase);
	storageutil.setGlobalStore({ user: { currentCase: sc.payload.currentCase, currentCaseRecord: rec, caseApplySeq: applySeq, appliedCaseCid: rec.cid }, astro: { fields: {} } });
}

// 卜卦 / 择日 / 世俗盘的盘壳:用页面给的还原基线;壳里先放着「上一张盘」的选择,看载入后是否被事盘的值换掉
function mountShell(saveModule, restoreBaseline, staleExtra){
	const sh = Object.create(Shell.prototype);
	sh.props = { saveModule, restoreBaseline };
	sh.state = { fields: {}, extra: { ...(staleExtra || {}) } };
	sh.patched = {};
	sh.patchFields = (p)=>{ Object.assign(sh.patched, p); };
	sh.setExtra = (p)=>{ sh.state = { ...sh.state, extra: { ...sh.state.extra, ...p } }; };
	return sh;
}
// 页面实例:setState 只并状态(不跑回调里的快照落槽 / 取数)
function pageOf(Comp, rec){
	const page = new Comp({ fields: buildFieldObject(rec) });
	page.setState = function(u){ this.state = { ...this.state, ...(typeof u === 'function' ? u(this.state) : u) }; };
	return page;
}
const caseRecord = (rec, payload)=>({ ...rec, payload: JSON.stringify(payload) });
const gearKeysOnTop = (technique, payload, keep)=>(getTechniqueSettingsSchema(technique).fields || []).map((f)=>f.name).filter((k)=>(keep || []).indexOf(k) < 0 && Object.prototype.hasOwnProperty.call(payload, k));

test('登记了页面存档形状的技法 = 齿轮落在顶层、页面却不读顶层(或另有标记)的那几类,加流派六轴存成对象的太乙 / 三式合一', ()=>{
	expect(CASE_PAGE_SHAPED_TECHNIQUES.slice().sort()).toEqual(['election', 'horary', 'huangji', 'jingjue', 'jinkou', 'liureng', 'mundane', 'sanshiunited', 'shenyishu', 'taixuan', 'taiyi', 'wuzhao']);   // 世俗盘另见 aiCaseRecordPageShapeMundane
	CASE_PAGE_SHAPED_TECHNIQUES.forEach((t)=>{ expect([t, getTechniqueSettingsSchema(t).optionsPath]).toEqual([t, ['taiyi', 'sanshiunited'].indexOf(t) >= 0 ? 'options' : '']); });
});

describe('卜卦', ()=>{
	const OPTIONS = { horarySchool: 'medieval', topicId: 'marriage', hp_personScope: 'spouse', hp_querentGender: 'female', hp_receptionPerfection: 1, hp_onePlanetBoth: HORARY_JUDGE_EMPTY, zodiacal: 1, siderealAyanamsa: 'lahiri' };
	const EXPECT_OVERRIDES = { personScope: 'spouse', querentGender: 'female', receptionPerfection: true, onePlanetBoth: '' };
	test('🔴 页面载入:流派 / 判读参数 / 问题类别 / 盘面字段都是建档给的(不沿用上一张盘的,也不按出厂经典主流开)', async ()=>{
		const { rec, payload } = await createCase('horary', OPTIONS);
		expect(gearKeysOnTop('horary', payload, ['topicId'])).toEqual([]);
		expect(payload.topicId).toBe(null);
		loadCase(rec);
		const page = new HoraryMain({});
		const sh = mountShell('horary', page._seed.restoreBaseline, { horarySchool: 'modern', horaryOverrides: { includeOuter: true }, questionCategory: 'career' });
		expect(sh.applyRestoreIfAny()).toBe(true);
		expect(sh.state.extra.horarySchool).toBe('medieval');
		expect(sh.state.extra.horaryOverrides).toEqual(EXPECT_OVERRIDES);
		expect(sh.state.extra.questionCategory).toBe('marriage');
		// 盘面:该流派的后端字段 + 显式给的黄道 / 岁差(页面换派时写进盘面的同一组)
		expect(sh.patched).toMatchObject({ ...horaryBackendFields('medieval', EXPECT_OVERRIDES), zodiacal: 1, siderealAyanamsa: 'lahiri' });
	});
	test('🔴 挂载:齿轮基线展平与重算读到的是同一组口径', async ()=>{
		const { rec, payload } = await createCase('horary', OPTIONS);
		const flat = payloadSegmentOf(getTechniqueSettingsSchema('horary'), payload);
		expect(flat).toMatchObject({ topicId: 'marriage', horarySchool: 'medieval', hp_personScope: 'spouse', hp_querentGender: 'female', hp_receptionPerfection: true, hp_onePlanetBoth: HORARY_JUDGE_EMPTY, zodiacal: 1, siderealAyanamsa: 'lahiri' });
		expect(horaryStoredSchool(payload)).toBe('medieval');
		await regenerateHorarySnapshot(caseRecord(rec, payload), payload);
		expect(Number(mockFetchCalls[0].hsys)).toBe(horaryBackendFields('medieval').hsys);
		expect(Number(mockFetchCalls[0].zodiacal)).toBe(1);
	});
	test('缺省建档:页面与挂载同按经典主流(此前盘面落整宫,页面反推成希腊化、挂载按经典主流)', async ()=>{
		const { rec, payload } = await createCase('horary', {});
		loadCase(rec);
		const sh = mountShell('horary', new HoraryMain({})._seed.restoreBaseline, {});
		sh.applyRestoreIfAny();
		expect([sh.state.extra.horarySchool, sh.patched.hsys]).toEqual(['classical', horaryBackendFields('classical').hsys]);
		expect(horaryStoredSchool(payload)).toBe('classical');
		await regenerateHorarySnapshot(caseRecord(rec, payload), payload);
		expect(Number(mockFetchCalls[0].hsys)).toBe(horaryBackendFields('classical').hsys);
	});
});

describe('择日', ()=>{
	const OPTIONS = { topicId: 'surgery', westSchool: 'renaissance', ep_tripSystem: 'ptolemaic', surgeryPart: 'aries', surgeryPartOpposite: 1, natalRecordId: 'chart-natal-1' };
	test('🔴 页面载入:用事 / 流派 / 流派口径 / 事类专项 / 本命合参都是建档给的,盘面宫制随流派', async ()=>{
		const { rec, payload } = await createCase('election', OPTIONS);
		expect(gearKeysOnTop('election', payload, ['topicId'])).toEqual([]);
		expect(payload.topicId).toBe('surgery');
		loadCase(rec);
		const page = new ElectionMain({});
		const sh = mountShell('election', page._seed.restoreBaseline, { westSchool: 'persian', electionParams: { vocMode: 'x' }, tradeSide: 'sell', talismanStar: 'sun', natalRecordId: 'chart-old' });
		sh.applyRestoreIfAny();
		expect(sh.state.extra).toMatchObject({ topicId: 'surgery', westSchool: 'renaissance', electionParams: { tripSystem: 'ptolemaic' }, surgeryPart: 'aries', surgeryPartOpposite: true, natalRecordId: 'chart-natal-1', tradeSide: '', talismanStar: null, crisisBase: null });
		expect(sh.patched.hsys).toBe(westernSchoolOf('renaissance').hsys);
	});
	test('🔴 挂载:齿轮基线展平与重算读到的是同一组口径;「不合参」存成空串(两边都不合参)', async ()=>{
		const { rec, payload } = await createCase('election', OPTIONS);
		const flat = payloadSegmentOf(getTechniqueSettingsSchema('election'), payload);
		expect(flat).toMatchObject({ topicId: 'surgery', westSchool: 'renaissance', ep_tripSystem: 'ptolemaic', surgeryPart: 'aries', surgeryPartOpposite: 1, natalRecordId: 'chart-natal-1', hsys: westernSchoolOf('renaissance').hsys });
		await regenerateElectionSnapshot(caseRecord(rec, payload), payload);
		expect(Number(mockFetchCalls[0].hsys)).toBe(westernSchoolOf('renaissance').hsys);
		const none = await createCase('election', { ...OPTIONS, natalRecordId: '不合参' });
		expect(none.payload.extra.natalRecordId).toBe('');
		expect(payloadSegmentOf(getTechniqueSettingsSchema('election'), none.payload).natalRecordId).toBeUndefined();
	});
	test('病始日期 → 危象日参照(当日正午同地点取月位,与页面同形);取不到盘 = 可重试失败、零写入', async ()=>{
		const off = await runTool('create_case_record', { caseType: 'election', divTime: DIV_TIME, place: '北京', event: '手术', options: { topicId: 'surgery', crisisDate: '2026-04-20' } }, ctx());
		expect([off.ok, off.code, off.retryable]).toEqual([false, 'E_CAST_BACKEND_FAILED', true]);
		expect(localcases.listLocalCases({}).length).toBe(0);
		mockChartResult = buildMockResult();
		const { payload } = await createCase('election', { topicId: 'surgery', crisisDate: '2026-04-20' });
		expect(payload.extra.crisisBase).toEqual({ date: '2026-04-20', moonLon: 97 });
		expect(mockFetchCalls.some((c)=>`${c.date || ''}`.replace(/\//g, '-').indexOf('2026-04-20') === 0 && `${c.time}`.indexOf('12:00') === 0)).toBe(true);
		expect(payloadSegmentOf(getTechniqueSettingsSchema('election'), payload).crisisDate).toBe('2026-04-20');
	});
});

describe('六壬 / 金口诀', ()=>{
	test('🔴 六壬:口径键页面本来就读顶层;「自动」十二长生载回页面 = 随日干(不当成手选的「auto」);问测人出生载回为出生档与行年', async ()=>{
		const { rec, payload } = await createCase('liureng', { castMethod: 'tsjs', fenZhouYe: 'maoyou', querentBirth: '1990-05-03', querentGender: 'female' });
		loadCase(rec);
		const page = pageOf(LiuRengMain, rec);
		page.state = { ...page.state, wuxing: '水', wuxingUserSet: true };   // 本页上一次手选过五行
		expect(page.restoreFromCurrentCase(true)).toBe(true);
		expect([page.state.castMethod, page.state.fenZhouYe]).toEqual(['tsjs', 'maoyou']);
		expect(page.state.wuxingUserSet).toBe(false);
		expect(page.state.birth.date.value.format('YYYY-MM-DD')).toBe('1990-05-03');
		expect(page.state.birth.gender.value).toBe(0);
		// 挂载:存档有行年 → 按存档行年(不再现推);存的就是挂载按同一出生现推的那一份
		const derived = querentRunYearOf(rec, { querentBirth: '1990-05-03', querentGender: 'female' });
		expect(payload.runyear).toEqual(derived.runyear);
		expect([payload.benmingZhi, payload.xingnianZhi]).toEqual([derived.benmingZhi, derived.xingnianZhi]);
		expect(querentRunYearOf(rec, payload)).toBe(null);
		expect(payloadSegmentOf(getTechniqueSettingsSchema('liureng'), payload)).toMatchObject({ castMethod: 'tsjs', fenZhouYe: 'maoyou', wuxing: 'auto' });
	});
	test('六壬:同类默认里手选的十二长生载回页面照旧钉住', async ()=>{
		saveMountTechniqueDefaults('liureng', { wuxing: '水' });
		const { rec } = await createCase('liureng', {});
		loadCase(rec);
		const page = pageOf(LiuRengMain, rec);
		page.restoreFromCurrentCase(true);
		expect([page.state.wuxing, page.state.wuxingUserSet]).toEqual(['水', true]);
	});
	test('🔴 金口诀:地分 / 十二长生带「是否自动」标记(页面按它随占时 / 日干);流派口径与问测人出生同样载回', async ()=>{
		const { rec, payload } = await createCase('jinkou', { panShi: 'yin', schoolGuiTable: 'liuren', querentBirth: '1990-05-03' });
		expect([payload.diFenAuto, payload.wuxingAuto]).toEqual([true, true]);
		loadCase(rec);
		const page = pageOf(JinKouMain, rec);
		page.state = { ...page.state, diFenAuto: false, diFen: '午', wuxingAuto: false, wuxing: '金' };   // 本页上一课手选过
		page.restoreFromCurrentCase(true);
		expect([page.state.diFenAuto, page.state.wuxingAuto, page.state.panShi, page.state.schoolGuiTable]).toEqual([true, true, 'yin', 'liuren']);
		expect(page.state.birth.date.value.format('YYYY-MM-DD')).toBe('1990-05-03');
		expect(payload.runyear).toEqual(querentRunYearOf(rec, { querentBirth: '1990-05-03', querentGender: 'male' }).runyear);
		expect(payloadSegmentOf(getTechniqueSettingsSchema('jinkou'), payload)).toMatchObject({ diFen: 'auto', wuxing: 'auto', panShi: 'yin', schoolGuiTable: 'liuren' });
		saveMountTechniqueDefaults('jinkou', { diFen: '午', wuxing: '金' });
		const pinned = await createCase('jinkou', {});
		expect([pinned.payload.diFen, pinned.payload.diFenAuto, pinned.payload.wuxing, pinned.payload.wuxingAuto]).toEqual(['午', false, '金', false]);
	});
});

describe('报数类(建档当场起好正文)', ()=>{
	test('🔴 皇极经世:典籍 / 所推之年 / 心易起法存进 options,页面载回与挂载重算同一组', async ()=>{
		saveMountTechniqueDefaults('huangji', { xinyiMethod: 'number', upperNum: 3, lowerNum: 7 });
		const { rec, payload } = await createCase('huangji', { classicKey: 'xinyi_fawei' });
		expect(gearKeysOnTop('huangji', payload)).toEqual([]);
		expect(mockBuilderCalls.huangji).toMatchObject({ classicKey: 'xinyi_fawei', historyYear: 2026, xinyiMethod: 'number', upperNum: 3, lowerNum: 7 });
		loadCase(rec);
		const page = pageOf(HuangJiMain, rec);
		page.state = { ...page.state, classicKey: 'guanwu_yanyi', historyYear: 1900 };   // 本页上一张盘
		page.restoreFromCurrentCase(true);
		expect([page.state.classicKey, page.state.historyYear, page.state.xinyiOptions.method, page.state.xinyiOptions.upperNum, page.state.xinyiOptions.lowerNum]).toEqual(['xinyi_fawei', 2026, 'number', 3, 7]);
		delete mockBuilderCalls.huangji;
		await regenerateCaseTechniqueSnapshot(rec, 'huangji', payload);
		expect(mockBuilderCalls.huangji).toMatchObject({ classicKey: 'xinyi_fawei', historyYear: 2026, xinyiMethod: 'number', upperNum: 3, lowerNum: 7 });
		expect(payloadSegmentOf(getTechniqueSettingsSchema('huangji'), payload)).toMatchObject({ classicKey: 'xinyi_fawei', historyYear: 2026, xinyiMethod: 'number', upperNum: 3, lowerNum: 7 });
	});
	test.each([
		['taixuan', TaiXuanMain, taixuanTimeSeed],
		['jingjue', JingJueMain, jingjueTimeSeed],
	])('🔴 %s:按起课时间派生的种子写进存档 options.seed —— 页面载回用它起(不再用页面自己的随机种子),与挂载同一卦', async (key, Comp, timeSeed)=>{
		const { rec, payload } = await createCase(key, {});
		const seed = timeSeed(buildFieldObject(rec));
		expect(Number.isFinite(seed)).toBe(true);
		expect(payload.options.seed).toBe(seed);
		expect(gearKeysOnTop(key, payload)).toEqual([]);
		loadCase(rec);
		const page = pageOf(Comp, rec);
		page.restoreFromCurrentCase(true);
		expect(page.state.seed).toBe(seed);
		delete mockBuilderCalls[key];
		await regenerateCaseTechniqueSnapshot(rec, key, payload);
		expect(mockBuilderCalls[key]).toEqual({ seed });
	});
	test('🔴 五兆:起例与断法口径存进 options,页面载回与挂载重算同一组', async ()=>{
		const { rec, payload } = await createCase('wuzhao', { xingshenMonth: 'jieqi', mingZhi: '寅', gender: 'female' });
		expect(gearKeysOnTop('wuzhao', payload)).toEqual([]);
		loadCase(rec);
		const page = pageOf(WuZhaoMain, rec);
		page.state = { ...page.state, xingshenMonth: 'lunar', mingZhi: '亥', gender: 'male', mode: 'qian' };
		page.restoreFromCurrentCase(true);
		expect([page.state.mode, page.state.xingshenMonth, page.state.mingZhi, page.state.gender]).toEqual(['ganzhi', 'jieqi', '寅', 'female']);
		delete mockBuilderCalls.wuzhao;
		await regenerateCaseTechniqueSnapshot(rec, 'wuzhao', payload);
		expect(mockBuilderCalls.wuzhao).toMatchObject({ mode: 'ganzhi', xingshenMonth: 'jieqi', mingZhi: '寅', gender: 'female' });
		expect(payloadSegmentOf(getTechniqueSettingsSchema('wuzhao'), payload)).toMatchObject({ xingshenMonth: 'jieqi', mingZhi: '寅', gender: 'female' });
	});
	test('🔴 神易数:入式时辰 / 季令(同类默认里手设的)存进 options,页面载回与挂载重算同一组', async ()=>{
		saveMountTechniqueDefaults('shenyishu', { hourSource: 'manual', manualHour: 5, seasonSource: 'manual', manualSeason: '冬' });
		const { rec, payload } = await createCase('shenyishu', {});
		expect(gearKeysOnTop('shenyishu', payload)).toEqual([]);
		loadCase(rec);
		const page = pageOf(ShenYiShuMain, rec);
		page.restoreFromCurrentCase(true);
		expect([page.state.hourSource, page.state.manualHour, page.state.seasonSource, page.state.manualSeason]).toEqual(['manual', 5, 'manual', '冬']);
		delete mockBuilderCalls.shenyishu;
		await regenerateCaseTechniqueSnapshot(rec, 'shenyishu', payload);
		expect(mockBuilderCalls.shenyishu).toEqual({ hourSource: 'manual', manualHour: 5, seasonSource: 'manual', manualSeason: '冬' });
		expect(payloadSegmentOf(getTechniqueSettingsSchema('shenyishu'), payload)).toMatchObject({ hourSource: 'manual', manualHour: 5, seasonSource: 'manual', manualSeason: '冬' });
	});
});

describe('太乙 / 三式合一:流派六轴存成页面用的对象', ()=>{
	test('🔴 太乙:建档给的流派轴折进 options.school(扁平键去掉),页面载回与挂载基线同一组', async ()=>{
		const TaiYiMain = require('../../components/taiyi/TaiYiMain').default;
		const { rec, payload } = await createCase('taiyi', { school_jishen: '逆', school_sanji: '金镜' });
		expect(payload.options.school).toMatchObject({ jishen: '逆', sanji: '金镜', wenchang: 'default' });
		expect(Object.keys(payload.options).filter((k)=>k.indexOf('school_') === 0)).toEqual([]);
		loadCase(rec);
		const page = pageOf(TaiYiMain, rec);
		page.restoreFromCurrentCase(true);
		expect([page.state.options.school.jishen, page.state.options.school.sanji]).toEqual(['逆', '金镜']);
		expect(payloadSegmentOf(getTechniqueSettingsSchema('taiyi'), payload)).toMatchObject({ school_jishen: '逆', school_sanji: '金镜' });
	});
	test('三式合一:折进 options.taiyiSchool(options.school 是奇门盘式,不动)', async ()=>{
		const { payload } = await createCase('sanshiunited', { taiyiSchool_youshen: '逆' });
		expect(payload.options.taiyiSchool).toMatchObject({ youshen: '逆' });
		expect(Object.keys(payload.options).filter((k)=>k.indexOf('taiyiSchool_') === 0)).toEqual([]);
		expect(typeof payload.options.school === 'object' && payload.options.school && payload.options.school.youshen).toBeFalsy();
		expect(payloadSegmentOf(getTechniqueSettingsSchema('sanshiunited'), payload)).toMatchObject({ taiyiSchool_youshen: '逆' });
	});
});
