// 择日 [应期]:页面「应期」页签与 AI 快照 [应期] 是同一份集合(引擎 j.timing)——
// 只收月亮将成(入相 / 此刻正合)的托勒密主相位、对象是行星;出相已过、45° 次相位、阿拉伯点都不算「越紧越近发动」。
import { buildMockResult } from './electionFixture';
import { runElection, electionTimingAspects, ELECTION_TIMING_EMPTY } from '../electionEngine';
import { buildElectionSnapshot } from '../electionSnapshot';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
const ReactDOMServer = require('react-dom/server');

// 月亮那一栏:入相土星 120°(差 1.5)、正合木星 60°(差 0.2)、出相火星 0°(差 3)、入相金星 45°(次相位)、入相福点 60°(点位)
function mkChart(patch){
	const r = buildMockResult();
	r.aspects.normalAsp.Moon = {
		Applicative: [{ id: 'Saturn', asp: 120, orb: 1.5 }, { id: 'Venus', asp: 45, orb: 0.8 }, { id: 'Pars Fortuna', asp: 60, orb: 0.5 }, { id: 'Uranus', asp: 90, orb: 2.5 }],
		Separative: [{ id: 'Mars', asp: 0, orb: 3.0 }],
		Exact: [{ id: 'Jupiter', asp: 60, orb: 0.2 }], None: [], Obvious: [],
	};
	if(patch){ patch(r); }
	return r;
}
const timingRows = (snap)=>{
	const lines = snap.split('\n');
	const at = lines.indexOf('[应期]');
	const out = [];
	for(let i = at + 1; i < lines.length && !/^\[.+\]$/.test(lines[i]); i++){ out.push(lines[i]); }
	return out;
};
// 页面「应期」页签:取 render() 出的页签组里 key=timing 那一页,渲染其内容
function pageTimingHtml(chart, props){
	const ElectionJudgment = require('../../../components/election/ElectionJudgment').default;
	const tabs = new ElectionJudgment({ chart, topicId: 'marriage', ...(props || {}) }).render();
	const panes = [].concat(tabs.props.children).filter(Boolean);
	const pane = panes.find((p)=>p.key === 'timing');
	return ReactDOMServer.renderToStaticMarkup(pane.props.children);
}

describe('择日应期:页面与快照同一份「将成的主相位」', ()=>{
	test('只收入相 / 正合的托勒密相位,对象是行星;按距精确升序', ()=>{
		const j = runElection(mkChart(), 'marriage');
		expect(j.timing.map((t)=>[t.otherCn, t.angle])).toEqual([['木星', 60], ['土星', 120], ['天王星', 90]]);
		expect(electionTimingAspects(j.facts).map((a)=>a.other)).toEqual(['jupiter', 'saturn', 'uranus']);
	});
	test('快照 [应期] 表头「月亮相位」,行 = j.timing 逐条;不再列出相与次相位', ()=>{
		const j = runElection(mkChart(), 'marriage');
		const rows = timingRows(buildElectionSnapshot(j));
		expect(rows[0]).toBe('| 月亮相位 | 目标 | 误差 |');
		const body = rows.slice(2);
		expect(body.map((l)=>l.split('|')[2].trim())).toEqual(j.timing.map((t)=>t.otherCn));
		expect(rows.join('\n')).not.toMatch(/火星|金星|福点/);
	});
	test('页面「应期」页签列的就是这一份(同集同序)', ()=>{
		const chart = mkChart();
		const j = runElection(chart, 'marriage');
		const html = pageTimingHtml(chart);
		const names = (html.match(/月 → ([^ <]+) /g) || []).map((s)=>s.replace(/^月 → /, '').trim());
		expect(names).toEqual(j.timing.map((t)=>t.otherCn));
		expect(html).not.toMatch(/火星|pars|福点/i);
	});
	test('用星集「七曜为纲」:三王星不作应期星,页面与快照同步少这一条', ()=>{
		const chart = mkChart();
		const j = runElection(chart, 'marriage', null, null, { electionParams: { bodySet: 'classical7' } });
		expect(j.timing.map((t)=>t.otherCn)).toEqual(['木星', '土星']);
		const html = pageTimingHtml(chart, { electionParams: { bodySet: 'classical7' } });
		expect(html).not.toContain('天王星');
	});
	test('没有将成的主相位:页面与快照同一句空态', ()=>{
		const chart = mkChart((r)=>{ r.aspects.normalAsp.Moon = { Applicative: [], Separative: [{ id: 'Mars', asp: 0, orb: 3 }], Exact: [], None: [], Obvious: [] }; });
		const j = runElection(chart, 'marriage');
		expect(j.timing).toEqual([]);
		expect(timingRows(buildElectionSnapshot(j))).toEqual([ELECTION_TIMING_EMPTY]);
		expect(pageTimingHtml(chart)).toContain(ELECTION_TIMING_EMPTY);
	});
});
