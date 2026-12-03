// AI「报数起卦存档」(cast_divination_case)与「建事盘」(create_case_record)同一做法:冻结后按技法页「存为事盘」的形状落档 ——
// 报数类(皇极经世 / 太玄 …)报出的输入进页面读的那一层;金口诀报出的地分是手选值(diFenAuto: false),来源与原话照页面键名存。
// 页面走真还原路径载回,读到的就是报出的那一组。
const mockRegen = [];
jest.mock('../aiAnalysisContext', ()=>({ __esModule: true, ...jest.requireActual('../aiAnalysisContext'),
	regenerateCaseTechniqueSnapshot: jest.fn(async (record, technique, options)=>{ mockRegen.push({ technique, options }); return `${technique} 正文`; }) }));
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests } from '../aiTools/ledger';
import * as localcases from '../localcases';
import { buildFieldObject } from '../aiAnalysisContext/recordFields';

global.React = global.React || require('react');   // 组件文件靠打包注入 React,单测里补上
const storageutil = require('../storageutil');
const userModel = require('../../models/user').default;
const HuangJiMain = require('../../components/huangji/HuangJiMain').default;
const TaiXuanMain = require('../../components/taixuan/TaiXuanMain').default;
const JinKouMain = require('../../components/jinkou/JinKouMain').default;
const { resolveDiFenBySource } = require('../../components/jinkou/JinKouCalc');

const ctx = ()=>({ origin: 'in-app', requestId: 'cast-shape', dispatch: jest.fn(), ui: { selectSource: jest.fn(), refreshSources: jest.fn() } });
beforeEach(()=>{
	window.localStorage.clear(); mockRegen.length = 0;
	__resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	registerBuiltinTools();
});
afterEach(()=>{ storageutil.setGlobalStore({}); });

let seq = 0;
async function cast(caseType, inputs){
	seq += 1;
	const r = await runTool('cast_divination_case', { caseType, divTime: '2026-05-01 10:00', place: '北京', event: `报数 ${caseType} ${seq}`, inputs, selectAsAnalysisSource: false }, ctx());
	expect([caseType, r.ok, r.code]).toEqual([caseType, true, undefined]);
	const rec = localcases.listLocalCases({}).find((x)=>x.cid === r.data.cid);
	return { rec, payload: JSON.parse(rec.payload) };
}
function runEffect(name, payload){
	const fx = { put: (a)=>({ __put: a }), select: (fn)=>({ __select: fn }), call: (fn, ...args)=>({ __call: [fn, args] }) };
	const it = userModel.effects[name]({ payload }, fx);
	const puts = []; let res = it.next(); let guard = 0;
	while(!res.done && guard++ < 50){ const y = res.value; if(y && y.__put){ puts.push(y.__put); res = it.next(); } else if(y && y.__select){ res = it.next(y.__select({})); } else { res = it.next(); } }
	return puts;
}
let applySeq = 0;
function loadCase(rec){
	applySeq += 1;
	const sc = runEffect('setCurrentCase', rec).find((a)=>a.type === 'save' && a.payload && a.payload.currentCase);
	storageutil.setGlobalStore({ user: { currentCase: sc.payload.currentCase, currentCaseRecord: rec, caseApplySeq: applySeq, appliedCaseCid: rec.cid }, astro: { fields: {} } });
}
function pageOf(Comp, rec){
	const page = new Comp({ fields: buildFieldObject(rec) });
	page.setState = function(u){ this.state = { ...this.state, ...(typeof u === 'function' ? u(this.state) : u) }; };
	return page;
}

describe('报数起卦存档按页面存档形状落档', ()=>{
	test('🔴 皇极经世:报的心易起法与上下卦数进 options.xinyiOptions,页面载回就是这一卦;挂载重算读同一份', async ()=>{
		const { rec, payload } = await cast('huangji', { xinyiMethod: 'number', upperNum: 3, lowerNum: 5 });
		expect(payload.options && payload.options.xinyiOptions).toMatchObject({ method: 'number', upperNum: 3, lowerNum: 5 });
		expect(['xinyiMethod', 'upperNum', 'lowerNum'].filter((k)=>Object.prototype.hasOwnProperty.call(payload, k))).toEqual([]);
		loadCase(rec);
		const page = pageOf(HuangJiMain, rec);
		page.state = { ...page.state, xinyiOptions: { method: 'time' } };   // 本页上一卦
		page.restoreFromCurrentCase(true);
		expect([page.state.xinyiOptions.method, page.state.xinyiOptions.upperNum, page.state.xinyiOptions.lowerNum]).toEqual(['number', 3, 5]);
		expect(mockRegen[0].options.options.xinyiOptions).toMatchObject({ method: 'number', upperNum: 3, lowerNum: 5 });   // 正文按同一份起
	});
	test('🔴 太玄:报的种子进 options.seed,页面载回用它起(不另起一卦)', async ()=>{
		const { rec, payload } = await cast('taixuan', { seed: '12345' });
		expect(`${payload.options.seed}`).toBe('12345');
		loadCase(rec);
		const page = pageOf(TaiXuanMain, rec);
		page.restoreFromCurrentCase(true);
		expect(`${page.state.seed}`).toBe('12345');
	});
	test('🔴 金口诀:报出的地分是手选值(diFenAuto: false);来源与原话照页面键名存,页面载回照原样', async ()=>{
		const { rec, payload } = await cast('jinkou', { method: 'number', value: 27 });
		const zhi = resolveDiFenBySource('number', 27);
		expect([payload.diFen, payload.diFenAuto, payload.diFenSource, payload.diFenSourceInput]).toEqual([zhi, false, 'number', '27']);
		expect(Object.prototype.hasOwnProperty.call(payload, 'diFenInput')).toBe(false);
		loadCase(rec);
		const page = pageOf(JinKouMain, rec);
		page.state = { ...page.state, diFenAuto: true };
		page.restoreFromCurrentCase(true);
		expect([page.state.diFen, page.state.diFenAuto, page.state.diFenSource, page.state.diFenSourceInput]).toEqual([zhi, false, 'number', '27']);
	});
});
