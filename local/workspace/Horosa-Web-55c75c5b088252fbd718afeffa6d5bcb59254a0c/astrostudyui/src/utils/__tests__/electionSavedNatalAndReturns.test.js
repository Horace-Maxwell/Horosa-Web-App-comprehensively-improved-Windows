// 择日「存为事盘」:页面按需拉的回归盘与主限命中随存档快照一起存;选的本命盘存成 extra.natalRecordId
// (与 AI 挂载齿轮「本命合参」同键),挂载重算时齿轮没给就照存档这张盘合参。
jest.mock('../aiAnalysisSources', ()=>{
	const actual = jest.requireActual('../aiAnalysisSources');
	return { __esModule: true, ...actual, findAnalysisSourceById: (id)=>(id === 'chart-1' || id === 'chart-2' ? { id, sourceType: 'chart', record: { cid: id, birth: id === 'chart-1' ? '1990-06-15 08:30:00' : '1985-01-02 20:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' } } : actual.findAnalysisSourceById(id)) };
});
import { buildMockResult } from '../../divination/election/__tests__/electionFixture';
import { buildFacts } from '../../divination/engine/chartFacts';
import { runElectionForRecord } from '../aiAnalysisContext/regenHoraryElection';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上

const rec = { cid: 'c1', divTime: '2026-11-20 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' };
const natalBirths = (calls)=>calls.slice(1).map((c)=>c.birth);

describe('挂载重算:本命合参缺齿轮值就读存档 extra.natalRecordId', ()=>{
	const run = async (options)=>{
		const calls = [];
		const fetchChartResult = async (r)=>{ calls.push(r); return buildMockResult(); };
		const out = await runElectionForRecord(rec, options, { fetchChartResult, skipPdHits: true });
		return { out, calls };
	};
	test('齿轮没给、存档存了本命盘 → 照存档这张起本命盘合参', async ()=>{
		const { out, calls } = await run({ topicId: 'marriage', extra: { natalRecordId: 'chart-1' } });
		expect(out.natal).toBe(true);
		expect(natalBirths(calls)).toEqual(['1990-06-15 08:30:00']);
		expect(out.report.natal && out.report.natal.available).toBe(true);
	});
	test('齿轮给了另一张 → 齿轮为准;齿轮留空(= 随存档)→ 仍照存档', async ()=>{
		const a = await run({ topicId: 'marriage', natalRecordId: 'chart-2', extra: { natalRecordId: 'chart-1' } });
		expect(natalBirths(a.calls)).toEqual(['1985-01-02 20:00:00']);
		const b = await run({ topicId: 'marriage', natalRecordId: '', extra: { natalRecordId: 'chart-1' } });
		expect(natalBirths(b.calls)).toEqual(['1990-06-15 08:30:00']);
	});
	test('存档没存本命盘(或存了空)→ 不合参', async ()=>{
		expect((await run({ topicId: 'marriage', extra: {} })).out.natal).toBe(false);
		expect((await run({ topicId: 'marriage', extra: { natalRecordId: '' } })).out.natal).toBe(false);
	});
});

describe('择日页存档:快照带上已拉的回归盘与主限命中;本命盘写进 extra', ()=>{
	const ElectionMain = require('../../components/election/ElectionMain').default;
	const PD = [{ date: '2026-12-01', deltaDays: 11, significator: '上升', promissor: '木星', method: '托勒密' }];
	test('拉过主限 / 日月返 → 存档快照有 [回归与主限] 段,与右栏同一份数据;没拉过 → 不出该段', ()=>{
		const page = new ElectionMain({});
		const chart = buildMockResult();
		const none = page.buildAiSnapshot(chart, {}, { topicId: 'marriage' });
		expect(none).not.toContain('[回归与主限]');
		// 拉取时记下的是当时用到的输入(主限:本命盘 + 日期 + 时间钥匙 + 宫制等;回归:本命盘 + 时刻 + 地点 / 时区 / 宫制等),与页面拉取同一写法
		const moment = require('moment');
		page._fields = { date: { value: moment('2026-11-20', 'YYYY-MM-DD') }, time: { value: moment('09:00:00', 'HH:mm:ss') } };
		page.state = { ...page.state, pdHits: PD, pdFor: page.pdHitsKey(), returnSet: { solar: { facts: buildFacts(buildMockResult()), momentStr: '2026-06-15 08:30:00' } }, returnFor: page.returnSetKey() };
		const t = page.buildAiSnapshot(chart, {}, { topicId: 'marriage' });
		expect(t).toContain('[回归与主限]');
		expect(t).toContain('2026-12-01（+11 日）：上升 ← 木星（托勒密）');
		expect(t).toContain('日返时刻 2026-06-15 08:30:00');
		// 之后改了择日日期:旧时刻拉的回归 / 主限不再进快照(当没拉过;按钮回到「拉…」)
		page._fields = { ...page._fields, date: { value: moment('2026-12-05', 'YYYY-MM-DD') } };
		expect(page.liveReturnSet()).toBe(null);
		expect(page.livePdHits()).toBe(null);
		expect(page.buildAiSnapshot(chart, {}, { topicId: 'marriage' })).not.toContain('[回归与主限]');
	});
	test('选本命盘 → extra.natalRecordId = 命盘档案 id;清除 → 置空;换一张 → 先前拉的回归 / 主限作废', async ()=>{
		const page = new ElectionMain({});
		const patches = [];
		page._setExtra = (p)=>patches.push(p);
		page.setState = function(u){ this.state = { ...this.state, ...(typeof u === 'function' ? u(this.state) : u) }; };
		const svc = require('../../services/astro');
		const spy = jest.spyOn(svc, 'fetchChart').mockImplementation(async ()=>({ Result: buildMockResult() }));
		try{
			await page.selectNatal({ cid: 'chart-1', birth: '1990-06-15 08:30:00', zone: '+08:00', lat: '39n54', lon: '116e23' });
			expect(patches[patches.length - 1]).toEqual({ natalRecordId: 'chart-1' });
			expect(page.state.natalRec.cid).toBe('chart-1');
			page.state = { ...page.state, pdHits: PD };
			await page.selectNatal({ cid: 'chart-2', birth: '1985-01-02 20:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' });
			expect(patches[patches.length - 1]).toEqual({ natalRecordId: 'chart-2' });
			expect(page.state.pdHits).toBe(null);
			page.clearNatal();
			expect(patches[patches.length - 1]).toEqual({ natalRecordId: '' });
			expect(page.state.natalRec).toBe(null);
		}finally{ spy.mockRestore(); }
	});
});
