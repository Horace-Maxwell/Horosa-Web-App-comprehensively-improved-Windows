// 择日页载入事盘与本命合参:事盘没存本命盘 / 存的那张取不到时,不沿用上一张本命盘(连同它拉的日 / 月返、主限命中),
// 再存档也不会把上一张写回;拉过的回归 / 主限只在拉取时用到的输入都没变时有效(拉取途中改了也作废)。
jest.mock('../../../utils/localcharts', ()=>{
	const actual = jest.requireActual('../../../utils/localcharts');
	const KEPT = {
		'chart-3': { cid: 'chart-3', name: '丙', birth: '1980-03-03 03:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' },
	};
	return { __esModule: true, ...actual, getLocalChart: (cid)=>KEPT[cid] || null };
});
import { buildMockResult } from '../../../divination/election/__tests__/electionFixture';
import { buildFacts } from '../../../divination/engine/chartFacts';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
const moment = require('moment');
const storageutil = require('../../../utils/storageutil');
const userModel = require('../../../models/user').default;
const ElectionMain = require('../ElectionMain').default;
const Shell = require('../../divination/DivinationChartShell').default;

const PD = [{ date: '2026-12-01', deltaDays: 11, significator: '上升', promissor: '木星', method: '托勒密' }];
const NATAL_A = { cid: 'chart-1', name: '甲', birth: '1990-06-15 08:30:00', zone: '+08:00', lat: '39n54', lon: '116e23' };
const flush = ()=>new Promise((r)=>setTimeout(r, 0));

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
// 「载入」一条择日事盘(与事盘列表的载入同一条路:setCurrentCase 存下 currentCase + 显式载入标记)
let applySeq = 0;
function loadCase(extra){
	const rec = { cid: `case-${applySeq}`, updateTime: `t${applySeq}`, caseType: 'election', sourceModule: 'election', divTime: '2026-11-20 10:00:00', zone: '+08:00', lon: '116e23', lat: '39n54', payload: JSON.stringify({ module: 'election', topicId: 'travel', extra }) };
	applySeq += 1;
	const sc = runEffect('setCurrentCase', rec, {}).find((a)=>a.type === 'save' && a.payload && a.payload.currentCase);
	storageutil.setGlobalStore({ user: { currentCase: sc.payload.currentCase, currentCaseRecord: rec, caseApplySeq: applySeq, appliedCaseCid: rec.cid }, astro: { fields: {} } });
}
afterEach(()=>{ storageutil.setGlobalStore({}); });

// 页面 + 盘壳:壳的还原用页面给的还原基线;壳的 extra 变了就像渲染那样把 extra 交给页面同步本命盘
function mountPage(){
	const page = new ElectionMain({});
	page.setState = function(u){ this.state = { ...this.state, ...(typeof u === 'function' ? u(this.state) : u) }; };
	const sh = Object.create(Shell.prototype);
	sh.props = { saveModule: 'election', restoreBaseline: page._seed.restoreBaseline };
	sh.state = { fields: {}, extra: { topicId: 'marriage', natalRecordId: NATAL_A.cid } };
	sh.patchFields = ()=>{};
	sh.setExtra = (p)=>{ sh.state = { ...sh.state, extra: { ...sh.state.extra, ...p } }; };
	page._setExtra = sh.setExtra;
	// 当前挂着本命盘甲,并拉过它的日 / 月返与主限
	page.state = { ...page.state, natalRec: NATAL_A, natalFacts: buildFacts(buildMockResult()), natalFor: page.natalCalibreKey(), returnSet: { solar: { facts: buildFacts(buildMockResult()), momentStr: '2026-06-15 08:30:00' } }, pdHits: PD };
	page._natalSyncTried = `${NATAL_A.cid}#${page.natalCalibreKey()}`;
	return { page, sh };
}

describe('载入事盘:不沿用上一张本命盘', ()=>{
	test('还原基线带本命盘键:事盘没存本命盘 = 回成空,不留上一张的 id', ()=>{
		const { page, sh } = mountPage();
		expect(page._seed.restoreBaseline.extra.natalRecordId).toBe('');
		loadCase({});
		expect(sh.applyRestoreIfAny()).toBe(true);
		expect(sh.state.extra.natalRecordId).toBe('');
		expect(sh.state.extra.topicId).toBe('travel');
	});
	test('事盘没存本命盘 → 本页清掉上一张本命盘与它的日 / 月返、主限;再存档的快照不带本命合参,extra 写空', async ()=>{
		const { page, sh } = mountPage();
		loadCase({});
		sh.applyRestoreIfAny();
		page.syncNatalFromExtra(sh.state.extra);
		await flush();
		expect([page.state.natalRec, page.state.natalFacts, page.state.returnSet, page.state.pdHits]).toEqual([null, null, null, null]);
		const snap = page.buildAiSnapshot(buildMockResult(), {}, sh.state.extra);
		expect(snap).not.toContain('[本命合参]');
		expect(snap).not.toContain('[回归与主限]');
		expect(sh.state.extra.natalRecordId).toBe('');
	});
	test('事盘存的本命盘取不到(已删 / 归档)→ 同样清掉上一张,事盘自己的 id 不改', async ()=>{
		const { page, sh } = mountPage();
		loadCase({ natalRecordId: 'gone' });
		sh.applyRestoreIfAny();
		page.syncNatalFromExtra(sh.state.extra);
		await flush();
		expect([page.state.natalRec, page.state.returnSet, page.state.pdHits]).toEqual([null, null, null]);
		expect(sh.state.extra.natalRecordId).toBe('gone');
	});
	test('事盘存的本命盘取得到 → 换成那一张(先前拉的回归 / 主限作废);之后载入没存本命盘的再载回来,照常再取', async ()=>{
		const { page, sh } = mountPage();
		const picked = [];
		page.selectNatal = (r)=>{ picked.push(r.cid); page.setState({ natalRec: r, natalFacts: null, returnSet: null, pdHits: null }); };
		loadCase({ natalRecordId: 'chart-3' });
		sh.applyRestoreIfAny();
		page.syncNatalFromExtra(sh.state.extra);
		await flush();
		expect(picked).toEqual(['chart-3']);
		loadCase({});
		sh.applyRestoreIfAny();
		page.syncNatalFromExtra(sh.state.extra);
		await flush();
		expect(page.state.natalRec).toBe(null);
		loadCase({ natalRecordId: 'chart-3' });
		sh.applyRestoreIfAny();
		page.syncNatalFromExtra(sh.state.extra);
		await flush();
		expect(picked).toEqual(['chart-3', 'chart-3']);
	});
	test('没在本页挂本命盘时载入没存本命盘的事盘:什么都不清(不多一次重渲)', async ()=>{
		const page = new ElectionMain({});
		const calls = [];
		page.setState = (u)=>calls.push(u);
		page.syncNatalFromExtra({ natalRecordId: '' });
		await flush();
		expect(calls).toEqual([]);
	});
});

describe('回归 / 主限作废:键带上拉取时用到的全部输入', ()=>{
	const fieldsAt = (over)=>({
		date: { value: moment('2026-11-20', 'YYYY-MM-DD') }, time: { value: moment('09:00:00', 'HH:mm:ss') },
		zone: { value: '+08:00' }, lat: { value: '39n54' }, lon: { value: '116e23' }, gpsLat: { value: 39.9 }, gpsLon: { value: 116.38 },
		hsys: { value: 0 }, zodiacal: { value: 0 }, siderealAyanamsa: { value: '' }, tradition: { value: 1 },
		...(over || {}),
	});
	const livePage = ()=>{
		const page = new ElectionMain({});
		page._fields = fieldsAt();
		page.state = { ...page.state, natalRec: NATAL_A, natalFacts: buildFacts(buildMockResult()), natalFor: page.natalCalibreKey() };
		page.state = { ...page.state, returnSet: { solar: { facts: buildFacts(buildMockResult()), momentStr: '2026-06-15 08:30:00' } }, returnFor: page.returnSetKey(), pdHits: PD, pdFor: page.pdHitsKey() };
		return page;
	};
	test.each([
		['地点', true, false, { lat: { value: '31n14' } }],
		['时区', true, false, { zone: { value: '+00:00' } }],
		['宫制', true, true, { hsys: { value: 2 } }],
		['黄道', true, true, { zodiacal: { value: 1 } }],
		['岁差', true, true, { siderealAyanamsa: { value: 'lahiri' } }],
		['时刻', true, false, { time: { value: moment('15:00:00', 'HH:mm:ss') } }],
		['日期', true, true, { date: { value: moment('2026-12-05', 'YYYY-MM-DD') } }],
	])('改%s:日 / 月返作废 = %s,主限作废 = %s', (_n, retDrop, pdDrop, over)=>{
		const page = livePage();
		expect(page.liveReturnSet()).not.toBe(null);
		expect(page.livePdHits()).not.toBe(null);
		page._fields = fieldsAt(over);
		expect(page.liveReturnSet() === null).toBe(retDrop);
		expect(page.livePdHits() === null).toBe(pdDrop);
	});
	test('改了主限时间钥匙:已拉的主限作废,左栏按钮回到「拉主限命中」—— 合参页说明照这个按钮名写', ()=>{
		const ReactDOMServer = require('react-dom/server');
		const { pdTimeKeyNote } = require('../ElectionJudgment');
		const page = livePage();
		const left = ()=>ReactDOMServer.renderToStaticMarkup(page.renderLeftExtra({ extra: { topicId: 'marriage', electionParams: page._ep || null }, setExtra: ()=>{}, fields: page._fields, chart: null, setTime: ()=>{}, patchFields: ()=>{} })).replace(/<[^>]+>/g, '');
		page.state = { ...page.state, pdFor: null };
		left();   // 先渲染一次,让页面记下当前口径,再按这份口径记「拉过」
		page.state = { ...page.state, pdFor: page.pdHitsKey() };
		expect(left()).toContain('重拉主限');
		page._ep = { pdTimeKey: 'Naibod' };
		const after = left();
		expect(page.livePdHits()).toBe(null);
		expect(after).toContain('拉主限命中');
		expect(after).not.toContain('重拉主限');
		const note = pdTimeKeyNote({ pdTimeKey: 'Naibod' }, true);
		expect(note).toContain('「拉主限命中」');
		expect(note).not.toContain('重拉主限');
	});
	test('换了本命盘:两样都作废', ()=>{
		const page = livePage();
		page.state = { ...page.state, natalRec: { ...NATAL_A, cid: 'chart-2' } };
		expect([page.liveReturnSet(), page.livePdHits()]).toEqual([null, null]);
	});
	test('拉取途中改了日期 / 时刻:回来的结果记在发请求时的键上,不当成新时刻的', async ()=>{
		const svc = require('../../../services/astro');
		const page = livePage();
		page.state = { ...page.state, returnSet: null, returnFor: null, pdHits: null, pdFor: null };
		page.setState = function(u){ this.state = { ...this.state, ...(typeof u === 'function' ? u(this.state) : u) }; };
		const spy = jest.spyOn(svc, 'fetchChart').mockImplementation(async ()=>{
			page._fields = fieldsAt({ date: { value: moment('2026-12-05', 'YYYY-MM-DD') }, time: { value: moment('15:00:00', 'HH:mm:ss') } });
			return { Result: buildMockResult() };
		});
		try{
			const pdKeyAtRequest = page.pdHitsKey();
			await page.fetchPdHits();
			expect(page.state.pdFor).toBe(pdKeyAtRequest);
			expect(page.livePdHits()).toBe(null);
			page._fields = fieldsAt();
			const retKeyAtRequest = page.returnSetKey();
			await page.fetchReturns();
			expect(page.state.returnFor).toBe(retKeyAtRequest);
			expect(page.liveReturnSet()).toBe(null);
		}finally{ spy.mockRestore(); }
	});
});

// 本命盘请求可控地挂起 / 放行 / 失败(按档案 id 认是哪一张的请求)
function deferredFetch(svc){
	const pending = [];
	const spy = jest.spyOn(svc, 'fetchChart').mockImplementation((params)=>new Promise((resolve, reject)=>{ pending.push({ params, resolve, reject }); }));
	const byBirth = (birth)=>pending.find((x)=>`${x.params.date} ${x.params.time}` === birth);
	return { spy, pending, resolve: (birth)=>byBirth(birth).resolve({ Result: buildMockResult() }), reject: (birth)=>byBirth(birth).reject(new Error('down')) };
}
const NATAL_B = { cid: 'chart-3', name: '丙', birth: '1980-03-03 03:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' };

describe('本命盘请求的先后:取回时已换了事盘 / 又选了别的 / 清除了,这次结果作废', ()=>{
	const svc = require('../../../services/astro');
	const fresh = ()=>{
		const { page, sh } = mountPage();
		page.state = { ...page.state, natalRec: null, natalFacts: null, natalFor: '', returnSet: null, pdHits: null };
		page._natalSyncTried = '';
		sh.state = { ...sh.state, extra: { topicId: 'marriage', natalRecordId: '' } };
		return { page, sh };
	};
	test('手动选甲还在取 → 载入存了丙的事盘:甲回来不写进这份事盘,页面挂的是丙', async ()=>{
		const { page, sh } = fresh();
		const d = deferredFetch(svc);
		try{
			page.selectNatal(NATAL_A);
			expect(sh.state.extra.natalRecordId).toBe('chart-1');   // 手动选:先写 extra(加载中重渲认得是这张)
			page.syncNatalFromExtra(sh.state.extra);   // 加载中重渲:正在取的就是这张,不另起
			expect(d.pending.length).toBe(1);
			loadCase({ natalRecordId: 'chart-3' });
			sh.applyRestoreIfAny();
			page.syncNatalFromExtra(sh.state.extra);
			await flush();
			expect(d.pending.length).toBe(2);   // 改取丙
			d.resolve(NATAL_A.birth); await flush();
			expect(page.state.natalRec).toBe(null);   // 甲作废
			expect(sh.state.extra.natalRecordId).toBe('chart-3');
			d.resolve(NATAL_B.birth); await flush();
			expect([page.state.natalRec.cid, page.state.natalLoading, sh.state.extra.natalRecordId]).toEqual(['chart-3', false, 'chart-3']);
		}finally{ d.spy.mockRestore(); }
	});
	test('载入存了丙的事盘还在取 → 又载入没存本命盘的:丙回来作废,页面不合参', async ()=>{
		const { page, sh } = fresh();
		const d = deferredFetch(svc);
		try{
			loadCase({ natalRecordId: 'chart-3' });
			sh.applyRestoreIfAny();
			page.syncNatalFromExtra(sh.state.extra);
			await flush();
			expect(page.state.natalLoading).toBe(true);
			loadCase({});
			sh.applyRestoreIfAny();
			page.syncNatalFromExtra(sh.state.extra);
			await flush();
			expect(page.state.natalLoading).toBe(false);
			d.resolve(NATAL_B.birth); await flush();
			expect([page.state.natalRec, page.state.natalFacts, sh.state.extra.natalRecordId]).toEqual([null, null, '']);
		}finally{ d.spy.mockRestore(); }
	});
	test('加载中点清除:取回的那张不再冒出来', async ()=>{
		const { page, sh } = fresh();
		const d = deferredFetch(svc);
		try{
			page.selectNatal(NATAL_A);
			page.clearNatal();
			d.resolve(NATAL_A.birth); await flush();
			expect([page.state.natalRec, sh.state.extra.natalRecordId, page.state.natalLoading]).toEqual([null, '', false]);
		}finally{ d.spy.mockRestore(); }
	});
	test('取盘失败:不留上一张;事盘带出的保留事盘自己的 id,手动选的把 extra 写回空', async ()=>{
		const { page, sh } = mountPage();   // 挂着甲
		const d = deferredFetch(svc);
		try{
			loadCase({ natalRecordId: 'chart-3' });
			sh.applyRestoreIfAny();
			page.syncNatalFromExtra(sh.state.extra);
			await flush();
			expect(page.state.natalRec).toBe(null);   // 换另一张:取的期间不挂上一张
			d.reject(NATAL_B.birth); await flush();
			expect([page.state.natalRec, page.state.natalFacts, page.state.natalLoading]).toEqual([null, null, false]);
			expect(sh.state.extra.natalRecordId).toBe('chart-3');
			expect(page.buildAiSnapshot(buildMockResult(), {}, sh.state.extra)).not.toContain('[本命合参]');
			page.syncNatalFromExtra(sh.state.extra); await flush();
			expect(d.pending.length).toBe(1);   // 同一张同一套口径只试一次
			page.selectNatal(NATAL_A);
			d.reject(NATAL_A.birth); await flush();
			expect(sh.state.extra.natalRecordId).toBe('');
		}finally{ d.spy.mockRestore(); }
	});
});

describe('本命盘随起盘口径:改了宫制 / 黄道 / 岁差,旧口径的本命盘不再拿来合参,按新口径重起', ()=>{
	const svc = require('../../../services/astro');
	test('切到恒星黄道:旧那张不合参、不拿去拉日 / 月返;重起回来后照常', async ()=>{
		const { page, sh } = mountPage();
		page._fields = { zodiacal: { value: 0 }, hsys: { value: 0 }, siderealAyanamsa: { value: '' } };
		page.state = { ...page.state, natalFor: page.natalCalibreKey() };
		expect(page.liveNatalFacts()).not.toBe(null);
		const d = deferredFetch(svc);
		try{
			page._fields = { zodiacal: { value: 1 }, hsys: { value: 0 }, siderealAyanamsa: { value: 'lahiri' } };
			expect(page.liveNatalFacts()).toBe(null);
			expect(page.buildAiSnapshot(buildMockResult(), {}, sh.state.extra)).not.toContain('[本命合参]');
			page.syncNatalFromExtra(sh.state.extra);
			await flush();
			expect(d.pending.length).toBe(1);
			expect([d.pending[0].params.zodiacal, d.pending[0].params.siderealAyanamsa]).toEqual([1, 'lahiri']);
			expect(page.state.natalRec.cid).toBe('chart-1');   // 同一张:名字留着,只是这期间不合参
			d.resolve(NATAL_A.birth); await flush();
			expect(page.liveNatalFacts()).not.toBe(null);
			expect(page.state.natalFor).toBe(page.natalCalibreKey());
		}finally{ d.spy.mockRestore(); }
	});
});

describe('时势盘随日期 / 地点:换了事盘或改了日期,旧那份不进判读与存档', ()=>{
	test('拉时势盘记下当时的日期地点;改日期 → 当没拉过(左栏回到「拉时势盘」)', ()=>{
		const ReactDOMServer = require('react-dom/server');
		const page = new ElectionMain({});
		page._fields = { date: { value: moment('2026-11-20', 'YYYY-MM-DD') }, time: { value: moment('09:00:00', 'HH:mm:ss') }, zone: { value: '+08:00' }, lat: { value: '39n54' }, lon: { value: '116e23' } };
		const set = { ingress: null, newMoon: buildFacts(buildMockResult()), fullMoon: null, eclipse: null };
		page.state = { ...page.state, mundaneSet: set, mundaneFor: page.mundaneSetKey() };
		const left = ()=>ReactDOMServer.renderToStaticMarkup(page.renderLeftExtra({ extra: { topicId: 'marriage' }, setExtra: ()=>{}, fields: page._fields, chart: null, setTime: ()=>{}, patchFields: ()=>{} })).replace(/<[^>]+>/g, '');
		expect(page.liveMundaneSet()).toBe(set);
		expect(left()).toContain('已拉时势盘');
		page._fields = { ...page._fields, date: { value: moment('2026-12-05', 'YYYY-MM-DD') } };
		expect(page.liveMundaneSet()).toBe(null);
		expect(left()).toContain('拉时势盘');
		expect(left()).not.toContain('已拉时势盘');
		page._fields = { ...page._fields, date: { value: moment('2026-11-20', 'YYYY-MM-DD') }, lat: { value: '31n14' } };
		expect(page.liveMundaneSet()).toBe(null);
	});
});
