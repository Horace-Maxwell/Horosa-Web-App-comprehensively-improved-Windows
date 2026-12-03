// AI 工具「择优扫描」与页面扫描同一排名口径:每行带 vetoed(判据 scoring.vetoedByTopic),
// 被本用事红线一票否决的时刻排在可用时刻之后;窗口内全被否决时推荐语直说。
jest.mock('../aiTools/tools/castTechnique', ()=>({ __esModule: true, buildSourceFromArgs: async ()=>({ source: { record: { divTime: '2026-11-20 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' } } }) }));
const mockVetoTopic = { id: 'marriage', must_avoid: ['moon_void_of_course'] };
const mockVoc = { id: 'moon_void_of_course', severity: 'critical' };
let mockScoreOf = ()=>50;
let mockVetoAt = ()=>false;
jest.mock('../aiAnalysisContext/regenHoraryElection', ()=>({ __esModule: true, runElectionForRecord: async (rec)=>({ report: {
	topic: mockVetoTopic, overall: { score: mockScoreOf(rec.birth), gradeCn: '中' }, hard_flags: mockVetoAt(rec.birth) ? [mockVoc] : [],
} }) }));
const tool = require('../aiTools/tools/scanElectionMoments').default;

describe('scan_election_moments 排名认一票否决', ()=>{
	test('分最高的那一刻被否决 → 排在后面,行上标 vetoed', async ()=>{
		mockScoreOf = (t)=>(t.endsWith('08:00:00') ? 95 : 50);
		mockVetoAt = (t)=>t.endsWith('08:00:00');
		const out = await tool.run({ source: {}, mode: 'hours', limit: 17 }, {});
		expect(out.ok).toBe(true);
		const rows = out.data.ranked;
		expect(rows[0].vetoed).toBe(false);
		expect(rows[0].time.endsWith('08:00:00')).toBe(false);
		const last = rows[rows.length - 1];
		expect([last.time.endsWith('08:00:00'), last.vetoed, last.score]).toEqual([true, true, 95]);
		// 摘要写「排第一的是…」(被否决的 95 分排在后面,不能写成「最高 50 分」)
		expect(out.summary).toContain(`排第一的是 ${rows[0].time}(50 分)`);
		expect(out.summary).not.toContain('最高');
	});
	test('窗口内每一刻都被否决 → 推荐语直说换时间窗', async ()=>{
		mockScoreOf = ()=>70;
		mockVetoAt = ()=>true;
		const out = await tool.run({ source: {}, mode: 'hours' }, {});
		expect(out.data.recommendation).toContain(`已评出的 ${out.data.total} 个时刻都被本用事的红线一票否决`);
		expect(out.summary).toContain('但被本用事一票否决');
		expect(out.data.ranked.every((r)=>r.vetoed)).toBe(true);
	});
});
