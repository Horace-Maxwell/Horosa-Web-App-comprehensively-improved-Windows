// 择日挂载重算的「回归与主限」与存档快照同一口径:有本命盘时主限命中与日 / 月返两样都补拉、都写进快照;
// 齿轮本命合参:空 = 随存档,填「不合参」= 这次不合参(存档存过本命盘也不用);逐刻扫描两样都不拉。
jest.mock('../aiAnalysisSources', ()=>{
	const actual = jest.requireActual('../aiAnalysisSources');
	return { __esModule: true, ...actual, findAnalysisSourceById: jest.fn((id)=>(id === 'chart-1' ? { id, sourceType: 'chart', record: { cid: id, birth: '1990-06-15 08:30:00', zone: '+08:00', lat: '39n54', lon: '116e23' } } : actual.findAnalysisSourceById(id))) };
});
import { buildMockResult } from '../../divination/election/__tests__/electionFixture';
import { buildFacts } from '../../divination/engine/chartFacts';
import { runElectionForRecord, regenerateElectionSnapshot } from '../aiAnalysisContext/regenHoraryElection';
import { getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { ELECTION_NATAL_NONE, isElectionNatalNone } from '../techniqueMountSettings/divinationFields';

const rec = { cid: 'c1', divTime: '2026-11-20 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23', payload: JSON.stringify({ settings: { hsys: 2 } }) };
const PD = [{ date: '2026-12-01', deltaDays: 11, significator: '上升', promissor: '木星', method: '托勒密' }];

function seams(){
	const seen = { returns: [], pd: [] };
	return {
		seen,
		deps: {
			fetchChartResult: async ()=>buildMockResult(),
			fetchReturnSet: async (natalFacts, at, fieldsLike)=>{ seen.returns.push({ at, fieldsLike, natal: !!natalFacts }); return { solar: { facts: buildFacts(buildMockResult()), momentStr: '2026-06-15 08:30:00' }, lunar: { facts: buildFacts(buildMockResult()), momentStr: '2026-11-02 04:00:00' } }; },
			fetchPdHits: async (natalParams, date, o)=>{ seen.pd.push({ natalParams, date, o }); return PD; },
		},
	};
}

describe('挂载重算:有本命盘 → 主限与日 / 月返两样都拉、都带', ()=>{
	test('存档存了本命盘、齿轮改了设置要重算:快照 [回归与主限] 同时有日返 / 月返与主限命中', async ()=>{
		const { seen, deps } = seams();
		const text = await regenerateElectionSnapshot(rec, { topicId: 'marriage', westSchool: 'hellenistic', extra: { natalRecordId: 'chart-1' } }, deps);
		expect(seen.pd.length).toBe(1);
		expect(seen.returns.length).toBe(1);
		expect(text).toContain('[回归与主限]');
		expect(text).toContain('日返时刻 2026-06-15 08:30:00');
		expect(text).toContain('月返时刻 2026-11-02 04:00:00');
		expect(text).toContain('2026-12-01（+11 日）：上升 ← 木星（托勒密）');
	});
	test('日 / 月返按这张择日盘的时刻、地点 / 时区 / 宫制 / 黄道起(与页面「拉日/月返盘」同一组输入)', async ()=>{
		const { seen, deps } = seams();
		await runElectionForRecord(rec, { topicId: 'marriage', extra: { natalRecordId: 'chart-1' } }, deps);
		const r = seen.returns[0];
		expect(r.at).toBe('2026-11-20 10:00:00');
		expect([r.fieldsLike.zone, r.fieldsLike.lat, r.fieldsLike.lon, Number(r.fieldsLike.hsys), Number(r.fieldsLike.zodiacal)]).toEqual(['+08:00', '39n54', '116e23', 2, 0]);
		expect(r.natal).toBe(true);
	});
	test('没本命盘 → 两样都不拉;逐刻扫描(skipPdHits)→ 两样都不拉', async ()=>{
		const a = seams();
		const none = await runElectionForRecord(rec, { topicId: 'marriage' }, a.deps);
		expect([a.seen.pd.length, a.seen.returns.length, none.pdHits, none.returnSet]).toEqual([0, 0, undefined, undefined]);
		const b = seams();
		await runElectionForRecord(rec, { topicId: 'marriage', extra: { natalRecordId: 'chart-1' } }, { ...b.deps, skipPdHits: true });
		expect([b.seen.pd.length, b.seen.returns.length]).toEqual([0, 0]);
	});
});

describe('齿轮本命合参:空 = 随存档,「不合参」= 这次不合参', ()=>{
	test('标签照实说:空 = 随存档,另有显式「不合参」值(不再写「空=不合参」)', ()=>{
		const f = getTechniqueSettingsSchema('election').fields.find((x)=>x.name === 'natalRecordId');
		expect(f.label).toBe('本命合参·命盘档案 id(空=随存档;填「不合参」=这次不用本命盘)');
		expect(f.label).toContain(`「${ELECTION_NATAL_NONE}」`);
		expect([f.default, f.blankFollowsBaseline]).toEqual(['', true]);
	});
	test('填「不合参」:存档存过本命盘也不合参、不拉回归与主限;繁体写法同认;空 = 照存档', async ()=>{
		expect(['不合参', ' 不合參 '].map(isElectionNatalNone)).toEqual([true, true]);
		expect(['', 'chart-1', '不合参了'].map(isElectionNatalNone)).toEqual([false, false, false]);
		const lookup = require('../aiAnalysisSources').findAnalysisSourceById;
		lookup.mockClear();
		const a = seams();
		const off = await runElectionForRecord(rec, { topicId: 'marriage', natalRecordId: ELECTION_NATAL_NONE, extra: { natalRecordId: 'chart-1' } }, a.deps);
		expect([off.natal, a.seen.pd.length, a.seen.returns.length]).toEqual([false, 0, 0]);
		expect(lookup).not.toHaveBeenCalled();   // 不合参 = 不去取任何命盘(既不取存档那张,也不把这三个字当档案 id 去查)
		const b = seams();
		const follow = await runElectionForRecord(rec, { topicId: 'marriage', natalRecordId: '', extra: { natalRecordId: 'chart-1' } }, b.deps);
		expect(follow.natal).toBe(true);
	});
});
