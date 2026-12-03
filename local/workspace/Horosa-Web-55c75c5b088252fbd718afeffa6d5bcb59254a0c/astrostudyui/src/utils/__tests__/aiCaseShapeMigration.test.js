// 早先 AI 建的事盘(选项按挂载齿轮落在 payload 顶层)开机补整形一次:只动建档后没改过的;改前留一版历史、不改更新时刻;
// 整形结果 = 今天用同一组选项新建事盘落档的形状(同一个整形函数),页面载回与挂载同口径;打上记号后不再碰;
// 页面建的 / 改过的 / 要计算服务而没取到的不动。
// 世俗盘起盘时刻:桩成「计算服务没取到」(测试机上本机服务可能正开着,不能靠它不在)
jest.mock('../aiAnalysisContext/regenMundane', ()=>({ __esModule: true, ...jest.requireActual('../aiAnalysisContext/regenMundane'), resolveMundaneMoment: jest.fn(async ()=>null) }));
import * as localcases from '../localcases';
import { freezeCaseOptions } from '../aiTools/tools/createCaseRecord';
import { migrateLegacyAiCases, legacyAiCaseOf } from '../aiCaseShapeMigration';
import { CASE_PAGE_SHAPE_MARK, shapeCasePayloadLikePage } from '../aiTools/casePageShape';
import { getTechniqueSettingsSchema, payloadSegmentOf } from '../techniqueMountSettings';
import { listRecordRevisions, __resetRevisionsForTests } from '../recordRevisions';

global.React = global.React || require('react');

beforeEach(()=>{ window.localStorage.clear(); __resetRevisionsForTests(); });

// 按旧版 create_case_record 同一冻结路径造一条「早先 AI 建的」事盘
function legacyCase(technique, options, extra){
	const base = ['horary', 'election', 'mundane'].indexOf(technique) >= 0
		? { module: technique, version: 1, settings: { zodiacal: 0, siderealAyanamsa: '', hsys: 0, tradition: 1 }, extra: {}, questionCategory: null, topicId: null }
		: { module: technique, version: 1 };
	const payload = freezeCaseOptions(base, technique, options);
	const saved = localcases.upsertLocalCase({ event: `旧 AI ${technique}`, caseType: technique, sourceModule: technique, divTime: '2026-05-01 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23',
		payload: JSON.stringify(payload), aiOrigin: { tool: 'create_case_record', at: new Date().toISOString(), origin: 'in-app' }, ...(extra || {}) });
	return localcases.getLocalCase(saved.cid);
}
const payloadOf = (cid)=>JSON.parse(localcases.getLocalCase(cid).payload);

describe('早先 AI 建的事盘补整形', ()=>{
	test('🔴 卜卦 / 太乙:整形成今天新建事盘的同一形状、打记号;流派 / 判读参数 / 流派轴读到的值不变;更新时刻不变、改前留一版历史', async ()=>{
		const h = legacyCase('horary', { horarySchool: 'renaissance', topicId: 'career' });
		const t = legacyCase('taiyi', { school_jishen: '逆' });
		const h0 = JSON.parse(h.payload);
		const t0 = JSON.parse(t.payload);
		const expectH = (await shapeCasePayloadLikePage('horary', h0, h)).payload;
		const expectT = (await shapeCasePayloadLikePage('taiyi', t0, t)).payload;
		expect([legacyAiCaseOf(h) && legacyAiCaseOf(h).technique, legacyAiCaseOf(t) && legacyAiCaseOf(t).technique]).toEqual(['horary', 'taiyi']);
		const r = await migrateLegacyAiCases();
		expect(r.migrated).toBe(2);
		const hp = payloadOf(h.cid);
		expect(hp).toEqual(expectH);
		expect(hp[CASE_PAGE_SHAPE_MARK]).toBe(1);
		expect([hp.extra.horarySchool, Object.prototype.hasOwnProperty.call(hp, 'horarySchool')]).toEqual(['renaissance', false]);
		// 挂载基线读到的流派与问题类别与整形前相同(之前在顶层,现在在存档层)
		const seg = (t1, p)=>payloadSegmentOf(getTechniqueSettingsSchema(t1), p);
		expect([seg('horary', hp).horarySchool, seg('horary', hp).topicId]).toEqual([seg('horary', h0).horarySchool, seg('horary', h0).topicId]);
		const tp = payloadOf(t.cid);
		expect(tp).toEqual(expectT);
		expect([tp.options.school.jishen, seg('taiyi', tp).school_jishen]).toEqual(['逆', seg('taiyi', t0).school_jishen]);
		expect(localcases.getLocalCase(h.cid).updateTime).toBe(h.updateTime);
		const revs = await listRecordRevisions('case', h.cid);
		expect(revs.length).toBeGreaterThan(0);
		expect(JSON.parse(revs[0].record.payload).horarySchool).toBe('renaissance');   // 历史里是整形前那一版
		// 再跑一次:有记号的不再碰
		expect((await migrateLegacyAiCases()).migrated).toBe(0);
	});
	test('建档之后改过的、页面建的不动', async ()=>{
		const edited = legacyCase('horary', { horarySchool: 'renaissance' }, {});
		// 建档时刻改成两小时前 = 之后又改过
		localcases.upsertLocalCase({ ...localcases.getLocalCase(edited.cid), aiOrigin: { tool: 'create_case_record', at: new Date(Date.now() - 2 * 3600 * 1000).toISOString() }, preserveUpdateTime: true, updateTime: edited.updateTime });
		const pageMade = localcases.upsertLocalCase({ event: '页面存的', caseType: 'horary', sourceModule: 'horary', divTime: '2026-05-01 10:00:00', zone: '+08:00', payload: JSON.stringify({ module: 'horary', horarySchool: 'renaissance', extra: {} }) });
		const before = [localcases.getLocalCase(edited.cid).payload, localcases.getLocalCase(pageMade.cid).payload];
		expect((await migrateLegacyAiCases()).migrated).toBe(0);
		expect([localcases.getLocalCase(edited.cid).payload, localcases.getLocalCase(pageMade.cid).payload]).toEqual(before);
	});
	test('要本机计算服务的那一步没取到(世俗盘事件时刻):这条不动、计「下次再试」', async ()=>{
		const m = legacyCase('mundane', { mundaneType: 'newmoon' });
		const before = localcases.getLocalCase(m.cid).payload;
		const r = await migrateLegacyAiCases({ });
		expect([r.migrated, r.failed]).toEqual([0, 1]);
		expect(localcases.getLocalCase(m.cid).payload).toBe(before);
		expect(legacyAiCaseOf(localcases.getLocalCase(m.cid))).toBeTruthy();   // 下次开机仍会再试
	});
});
