// AI 建事盘三件工具(create_case_record / cast_divination_case / cast_random_case)不给标题时,缺省标题与该技法页「存为事盘」同式:
// 「<名称>占断 <起课时间到秒>」(六爻 / 太玄等走 kentangCaseSave 的页面);同一分钟里早先 AI 建档只写到分的缺省标题,
// 与现行写法都算「没起标题」的同一条 —— 查重仍认得出,不因写法换过就重复新建。
jest.mock('../aiAnalysisContext', ()=>({ __esModule: true, ...jest.requireActual('../aiAnalysisContext'),
	regenerateCaseTechniqueSnapshot: jest.fn(async (record, technique)=>`${technique} 正文`) }));
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests } from '../aiTools/ledger';
import { setAgentEnabled } from '../aiAgent/prefs';
import { getLocalCase, upsertLocalCase } from '../localcases';

const ctx = ()=>({ origin: 'in-app', requestId: 'case-title', dispatch: jest.fn(), ui: { selectSource: jest.fn(), refreshSources: jest.fn() } });
beforeEach(()=>{
	window.localStorage.clear(); __resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	setAgentEnabled(true);
	registerBuiltinTools();
});

test('按报出的结果建事盘(cast_divination_case)不给标题:「太玄占断 2026-05-01 10:00:00」(到秒,与太玄页存的同式)', async ()=>{
	const r = await runTool('cast_divination_case', { caseType: 'taixuan', divTime: '2026-05-01 10:00', place: '北京', inputs: { seed: '12345' }, selectAsAnalysisSource: false }, ctx());
	expect([r.ok, r.code]).toEqual([true, undefined]);
	expect(getLocalCase(r.data.cid).event).toBe('太玄占断 2026-05-01 10:00:00');
});

test('软件代摇建事盘(cast_random_case)不给标题:「六爻占断 2026-03-01 10:00:00」', async ()=>{
	const r = await runTool('cast_random_case', { caseType: 'liuyao', question: '这次面试能过吗', divTime: '2026-03-01 10:00', place: '北京' }, ctx());
	expect(r.ok).toBe(true);
	expect(getLocalCase(r.data.cid).event).toBe('六爻占断 2026-03-01 10:00:00');
});

test('查重:同一分钟、同一组报出结果,早先只写到分的缺省标题与现行写法认作同一条;自己起的标题照旧按字面比', async ()=>{
	const args = { caseType: 'taixuan', divTime: '2026-05-01 10:00', place: '北京', inputs: { seed: '12345' }, selectAsAnalysisSource: false };
	const first = await runTool('cast_divination_case', args, ctx());
	const rec = getLocalCase(first.data.cid);
	upsertLocalCase({ ...rec, event: '太玄占断 2026-05-01 10:00' });   // 早先 AI 建档那一版缺省标题
	const again = await runTool('cast_divination_case', args, ctx());
	expect([again.ok, again.data.duplicate, again.data.cid]).toEqual([true, true, first.data.cid]);
	upsertLocalCase({ ...getLocalCase(first.data.cid), event: '我起的标题' });
	const third = await runTool('cast_divination_case', args, ctx());
	expect([third.ok, third.data.duplicate === true]).toEqual([true, false]);
});

test('查重:两边都是现行到秒的缺省标题时仍要求逐字相同 —— 同一分钟里只差秒 / 地点的两次建档各成一条', async ()=>{
	const a = await runTool('create_case_record', { caseType: 'liureng', divTime: '2026-05-01 10:00:10', place: '北京', selectAsAnalysisSource: false }, ctx());
	const b = await runTool('create_case_record', { caseType: 'liureng', divTime: '2026-05-01 10:00:40', place: '上海', selectAsAnalysisSource: false }, ctx());
	expect([a.ok, b.ok]).toEqual([true, true]);
	expect(b.data.duplicate === true).toBe(false);
	expect(b.data.cid).not.toBe(a.data.cid);
	// 同一秒、同一请求照旧认出重复(重试不重建)
	const again = await runTool('create_case_record', { caseType: 'liureng', divTime: '2026-05-01 10:00:40', place: '上海', selectAsAnalysisSource: false }, ctx());
	expect([again.data.duplicate, again.data.cid]).toEqual([true, b.data.cid]);
});

