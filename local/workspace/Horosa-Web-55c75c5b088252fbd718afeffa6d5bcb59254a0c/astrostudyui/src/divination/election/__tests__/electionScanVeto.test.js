// 择优扫描排名认一票否决:被本用事红线否决的时刻排在未被否决的之后(分数再高也不排前);
// 否决判据与总评定档同一个函数(scoring.vetoedByTopic);页面扫描的每一行带上 vetoed。
import { rankResults, buildScanRecommendation } from '../workflow';
import { vetoedByTopic, scoreReport, GRADE_CN } from '../scoring';
import { TOPIC_MASTER } from '../../data/topicMaster';
import { buildMockResult } from './electionFixture';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上

const VOC = { id: 'moon_void_of_course', severity: 'critical', text: '月亮空亡' };

describe('排名:一票否决的排在后面', ()=>{
	test('否决的 80 分排在没否决的 50 分之后;同组内仍按分数 → 红线数 → 时间', ()=>{
		const rows = [
			{ label: 'A', idx: 0, score: 80, crit: 1, high: 0, vetoed: true },
			{ label: 'B', idx: 1, score: 50, crit: 0, high: 2, vetoed: false },
			{ label: 'C', idx: 2, score: 62, crit: 0, high: 0, vetoed: false },
			{ label: 'D', idx: 3, score: 90, crit: 1, high: 0, vetoed: true },
			{ label: 'E', idx: 4, score: 50, crit: 0, high: 1 },
			null,
		];
		expect(rankResults(rows).map((r)=>r.label)).toEqual(['C', 'E', 'B', 'D', 'A']);
	});
	test('没有否决信息的旧行 = 按原规则排(分数先)', ()=>{
		const rows = [{ label: 'x', idx: 0, score: 40 }, { label: 'y', idx: 1, score: 70 }];
		expect(rankResults(rows).map((r)=>r.label)).toEqual(['y', 'x']);
	});
	test('窗口内全被否决:推荐语直说没有可用时刻,不说「较优」', ()=>{
		const t = buildScanRecommendation(rankResults([{ label: '09:00', idx: 0, score: 75, grade: GRADE_CN.disqualified, crit: 1, vetoed: true }]));
		expect(t).toContain('都被本用事的红线一票否决');
		expect(t).not.toContain('较优');
		expect(buildScanRecommendation([{ label: '10:00', score: 60, grade: '中等' }])).toContain('窗口内较优：10:00');
	});
});

describe('否决判据单一来源', ()=>{
	test('vetoedByTopic 与总评定档一致:登记了月空的用事,月空 critical → 否决(高分也定「不宜」);没登记的用事只罚分', ()=>{
		expect(vetoedByTopic([VOC], TOPIC_MASTER.marriage)).toBe(true);
		expect(vetoedByTopic([VOC], TOPIC_MASTER.move_in)).toBe(false);
		expect(vetoedByTopic([{ ...VOC, severity: 'high' }], TOPIC_MASTER.marriage)).toBe(false);
		expect(vetoedByTopic([VOC], null)).toBe(false);
		// 规则包写法 moon_voc 同样认
		expect(vetoedByTopic([VOC], { must_avoid: ['moon_voc'] })).toBe(true);
		const hi = [{ key: 'moon', score: 100 }];   // 模块满分:扣了月空罚分仍在「不宜」线之上,只有否决才定「不宜」
		expect(scoreReport(hi, [VOC], null, TOPIC_MASTER.marriage).grade).toBe('disqualified');
		expect(scoreReport(hi, [VOC], null, TOPIC_MASTER.move_in).grade).not.toBe('disqualified');
	});
	test('页面「本日逐时择优」:每行带 vetoed,被否决的排在可用时刻之后', async ()=>{
		const DateTime = require('../../../components/comp/DateTime').default;
		const svc = require('../../../services/astro');
		const engine = require('../electionEngine');
		const ElectionMain = require('../../../components/election/ElectionMain').default;
		const page = new ElectionMain({});
		page.setState = function(u){ this.state = { ...this.state, ...(typeof u === 'function' ? u(this.state) : u) }; };
		page._fields = { date: { value: new DateTime() } };
		page._topicId = 'marriage';
		let n = 0;
		const fetchSpy = jest.spyOn(svc, 'fetchChart').mockImplementation(async ()=>({ Result: buildMockResult() }));
		// 头两个候选时刻被月空否决(分数更高),其余不否决
		const runSpy = jest.spyOn(engine, 'runElection').mockImplementation(()=>{
			const vetoed = n < 2;
			n += 1;
			return { topic: TOPIC_MASTER.marriage, hard_flags: vetoed ? [VOC] : [], overall: { score: vetoed ? 90 : 50, gradeCn: vetoed ? GRADE_CN.disqualified : '欠佳' } };
		});
		try{
			page.runScan('hours');
			for(let i = 0; i < 20 && !page.state.scanResults; i++){ await new Promise((r)=>setTimeout(r, 0)); }
			const rows = page.state.scanResults;
			expect(rows.length).toBe(17);
			expect(rows.slice(0, 15).every((r)=>r.vetoed === false)).toBe(true);
			expect(rows.slice(15).map((r)=>[r.vetoed, r.score])).toEqual([[true, 90], [true, 90]]);
		}finally{ fetchSpy.mockRestore(); runSpy.mockRestore(); }
	});
});
