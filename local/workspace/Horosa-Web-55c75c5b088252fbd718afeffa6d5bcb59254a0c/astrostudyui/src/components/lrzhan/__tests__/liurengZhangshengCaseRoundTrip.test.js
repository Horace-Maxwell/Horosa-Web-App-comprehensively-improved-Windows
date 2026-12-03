// 六壬「十二长生」存为事盘 → 载回往返:「自动」档存 'auto'、载回仍是自动(不锁定、之后随日干);手选的存具体五行、载回仍是手选。
// 此前「自动」存的是已按日干解析出的五行,载回就成了手选、改起课时间也不再随日干(挂载齿轮基线也显示成那一行)。
// 挂载侧 resolveZhangshengElem 认 'auto' 按存下的课的日干取 —— 同一张课结果不变。
let mockSaved = null;
let seq = 0;
jest.mock('../../../utils/kentangCaseSave', ()=>({
	getKentangSavedCasePayload: ()=>mockSaved,
	getKentangSavedCaseFieldsPatch: ()=>({}),
	caseFieldSnapshot: ()=>({}),
}));
jest.mock('../../../utils/moduleSnapshotRefresh', ()=>({ loadFreshModuleAISnapshot: ()=>'快照' }));
jest.mock('../../../utils/moduleAiSnapshot', ()=>({ saveModuleAISnapshot: ()=>{} }));
jest.mock('../main/birthRunYear', ()=>({
	buildBirthFields: ()=>null, getSolarYearFromField: ()=>2026, resolveDisplayRunYear: ()=>null,
}));
jest.mock('../main/panData', ()=>({
	serializeBirthDraft: ()=>null, deserializeBirthDraft: ()=>null, getAppliedBirth: ()=>null,
	liurengCaseGender: ()=>1, liurengBenmingXingnian: ()=>({}),
}));

import { caseStateMethods } from '../main/caseState';
import { resolveZhangshengElem } from '../../../utils/aiAnalysisContext/catalog';

const fmt = (s)=>({ format: ()=>s });
const fields = { date: { value: fmt('2026-05-01') }, time: { value: fmt('10:00:00') }, zone: { value: '+08:00' }, lat: { value: '31n14' }, lon: { value: '121e28' }, gpsLat: { value: 31.2 }, gpsLon: { value: 121.4 } };
const LIURENG = { nongli: { dayGanZi: '庚申' } };

function host(state){
	const h = { state: { ...state }, props: { fields }, dispatched: [] };
	h.props.dispatch = (a)=>{ h.dispatched.push(a); };
	h.setState = (patch, cb)=>{ h.state = { ...h.state, ...patch }; if(cb){ cb(); } };
	return h;
}
function saveThenLoad(state){
	const a = host({ liureng: LIURENG, calcFields: fields, ...state });
	caseStateMethods.clickSaveCase.call(a);
	const payload = a.dispatched[0].payload.record.payload;
	mockSaved = { payload: JSON.parse(JSON.stringify(payload)), caseVersion: `v-${++seq}` };
	const b = host({ wuxing: '火', wuxingUserSet: true });   // 本页上一次手选过别的
	caseStateMethods.restoreFromCurrentCase.call(b, true);
	return { payload, state: b.state };
}

test('「自动」档:存 auto,载回不锁定(不沿用本页上一次手选),挂载按课的日干取', ()=>{
	const { payload, state } = saveThenLoad({ wuxing: '金', wuxingUserSet: false });
	expect(payload.wuxing).toBe('auto');
	expect(state.wuxingUserSet).toBe(false);
	expect(state.wuxing).toBe('金');   // 页面当场按课的日干回算,不留载入前的「火」—— 右栏长生表与挂载同一张
	expect(resolveZhangshengElem(payload.wuxing, payload.liureng)).toBe(state.wuxing);   // 庚日 = 金,与存档那一刻页面同
});

test('没带五行的旧档:同「自动」—— 不锁定、按课的日干回算;连课也没带时保留本页现值', ()=>{
	mockSaved = { payload: { liureng: LIURENG }, caseVersion: `v-${++seq}` };
	const b = host({ wuxing: '火', wuxingUserSet: true });
	caseStateMethods.restoreFromCurrentCase.call(b, true);
	expect(b.state).toMatchObject({ wuxing: '金', wuxingUserSet: false });
	mockSaved = { payload: { wuxing: 'auto' }, caseVersion: `v-${++seq}` };
	const c = host({ wuxing: '火', wuxingUserSet: true });
	caseStateMethods.restoreFromCurrentCase.call(c, true);
	expect(c.state).toMatchObject({ wuxing: '火', wuxingUserSet: false });
});

test('手选:存具体五行,载回仍是手选那一行', ()=>{
	const { payload, state } = saveThenLoad({ wuxing: '水', wuxingUserSet: true });
	expect(payload.wuxing).toBe('水');
	expect(state).toMatchObject({ wuxing: '水', wuxingUserSet: true });
	expect(resolveZhangshengElem(payload.wuxing, payload.liureng)).toBe('水');
});
