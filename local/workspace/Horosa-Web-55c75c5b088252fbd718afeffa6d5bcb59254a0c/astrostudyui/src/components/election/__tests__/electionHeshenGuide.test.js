// 择日右栏「合参」页的引导文字与左栏实际控件对得上:段数照实(四段),引导里每个「…」都是左栏真有的
// 区块名 / 按钮名 / 口径项名;主限时间钥匙有可见说明行,没选本命盘时直说用不上。
import { buildMockResult } from '../../../divination/election/__tests__/electionFixture';
import { buildFacts } from '../../../divination/engine/chartFacts';
import { ELECTION_PARAM_SPEC, ELECTION_PARAM_BY_KEY } from '../../../divination/election/electionParams';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
const ReactDOMServer = require('react-dom/server');
const ElectionJudgment = require('../ElectionJudgment').default;
const { HESHEN_GUIDE, pdTimeKeyNote } = require('../ElectionJudgment');
const ElectionMain = require('../ElectionMain').default;

const text = (html)=>html.replace(/<[^>]+>/g, '');
function heshenHtml(props){
	const tabs = new ElectionJudgment({ chart: buildMockResult(), topicId: 'marriage', ...(props || {}) }).render();
	const pane = [].concat(tabs.props.children).filter(Boolean).find((p)=>p.key === 'heshen');
	return ReactDOMServer.renderToStaticMarkup(pane.props.children);
}
// 左栏「择日设置」实际渲染出的文字(选 / 未选本命盘两态;流派口径区块默认收起,其口径项名取同一张参数表)
function leftText(natalRec, more){
	const page = new ElectionMain({});
	// 拉过主限的那一态要带上「拉的是哪一刻」(与页面拉取同一写法),否则按过期处理
	// (键里含本命盘:先挂上本命盘再取键)
	if(natalRec){ page.state = { ...page.state, natalRec, ...(more || {}) }; }
	if(natalRec && more && more.pdHits){ page.state = { ...page.state, pdFor: page.pdHitsKey() }; }
	const el = page.renderLeftExtra({ extra: { topicId: 'marriage' }, setExtra: ()=>{}, fields: {}, chart: null, setTime: ()=>{}, patchFields: ()=>{} });
	return text(ReactDOMServer.renderToStaticMarkup(el));
}

describe('合参页引导 ↔ 左栏实际控件', ()=>{
	test('段数照实:四张卡,图例写「合参四段」', ()=>{
		const html = heshenHtml();
		expect((html.match(/horosa-divi-card-head/g) || []).length).toBe(4);
		expect(HESHEN_GUIDE.legend.startsWith('合参四段')).toBe(true);
		expect(text(html)).toContain(HESHEN_GUIDE.legend);
	});
	test('引导里提到的每个「…」名字都在左栏真有(区块名 / 按钮名 / 口径项名)', ()=>{
		const natal = { cid: 'x', name: '某人', birth: '1990-01-01 08:00:00' };
		// 未选本命盘 / 已选 / 已拉过主限(按钮变「重拉主限」)三态
		const pulled = leftText(natal, { pdHits: [] });
		expect(pulled).toContain('重拉主限');   // 第三态确实是「拉过」的样子
		const left = [leftText(null), leftText(natal), pulled].join('\n');
		const labels = ELECTION_PARAM_SPEC.map((s)=>s.label);
		const names = new Set();
		Object.values(HESHEN_GUIDE).concat([pdTimeKeyNote(null, false), pdTimeKeyNote(null, true)]).forEach((s)=>{
			(s.match(/「([^」]+)」/g) || []).forEach((m)=>names.add(m.slice(1, -1)));
		});
		expect(names.size).toBeGreaterThan(6);
		[...names].forEach((n)=>expect([n, left.indexOf(n) >= 0 || labels.indexOf(n) >= 0]).toEqual([n, true]));
		// 旧引导里那几个左栏根本没有的名字不再出现
		const all = text(heshenHtml());
		['选本命盘合参', '拉时势盘合参', '流派口径 → 合参', '合参三段', '只读复用主限引擎'].forEach((old)=>expect([old, all.indexOf(old)]).toEqual([old, -1]));
	});
	test('主限时间钥匙:合参页有可见说明行(管什么、当前档);没选本命盘直说用不上,选了就说怎么生效', ()=>{
		const cur = ELECTION_PARAM_BY_KEY.pdTimeKey.options.find((o)=>o.value === ELECTION_PARAM_BY_KEY.pdTimeKey.default).label;
		const none = text(heshenHtml());
		expect(none).toContain(`主限时间钥匙（左栏「流派口径」里，当前 ${cur}）：主限弧几度折一年，只影响这里的主限命中`);
		expect(none).toContain('还没选本命盘，这一项暂时用不上');
		const withNatal = text(heshenHtml({ natalFacts: buildFacts(buildMockResult()) }));
		expect(withNatal).not.toContain('还没选本命盘');
		expect(withNatal).toContain('拉主限命中');
		// 左栏:没选本命盘时主限时间钥匙那一项旁有一句提示;选了就不出
		const page = new ElectionMain({});
		const calib = (natal)=>{ if(natal){ page.state = { ...page.state, natalRec: natal }; } return text(ReactDOMServer.renderToStaticMarkup(page.renderCalibreSection({}, ()=>{}))); };
		expect(calib(null)).toContain('需先选本命盘');
		expect(calib({ cid: 'x', birth: '1990-01-01 08:00:00' })).not.toContain('需先选本命盘');
	});
});
