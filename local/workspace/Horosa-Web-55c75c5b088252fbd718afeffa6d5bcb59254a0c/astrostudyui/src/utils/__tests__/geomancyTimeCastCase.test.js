// 外部 AI 按起课时间建地占事盘 = 地占页「时间起卦」:起课时刻(精确到分)定种子(与页面同一 computeTimeSeed),
// 存档与页面同形(seedMode manual + 定下的种子 + 起卦法 time_seed);挂载复算按「时间起卦」回放(同一随机序列,判读如实写起卦法)。
const mockBodies = [];
jest.mock('../../services/kentangPost', ()=>({ postKentang: jest.fn(async (mod, path, payload)=>{
	mockBodies.push({ mod, path, payload });
	return { reading: { question: payload.question, questionType: 'custom', seed: payload.timeSeed !== undefined ? payload.timeSeed : payload.seed, settings: { cast_method: payload.castMethod === 'time' ? 'time' : 'manual' }, judge: { nameZh: '获得' } } };
}) }));
jest.mock('../request', ()=>({ __esModule: true, default: jest.fn(async ()=>{ throw new Error('offline'); }) }));
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests } from '../aiTools/ledger';
import { setAgentEnabled, setAgentApprovalMode } from '../aiAgent/prefs';
import { getLocalCase } from '../localcases';
import { computeTimeSeed } from '../../components/geomancy/main/tables';
import { buildFieldObject } from '../aiAnalysisContext/recordFields';
import { buildGeomancySnapshotForFields } from '../../components/geomancy/GeomancyMain';

const ctx = ()=>({ origin: 'mcp', requestId: 'turnG:0:c1', dispatch: jest.fn() });
beforeEach(()=>{
	window.localStorage.clear(); __resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	registerBuiltinTools(); setAgentEnabled(true); setAgentApprovalMode('never');
	mockBodies.length = 0;
});
afterEach(()=>{ setAgentEnabled(false); });

test('🔴 建档:种子 = 起课时刻按页面同一公式定的;存档与页面同形;复算按时间起卦回放', async ()=>{
	const r = await runTool('create_case_record', { caseType: 'geomancy', event: '地占时间起卦', divTime: '2026-05-01 10:00', place: '北京', question: '问事业', selectAsAnalysisSource: false }, ctx());
	if(!r.ok){ throw new Error(`${r.code} ${r.message}`); }
	const rec = getLocalCase(r.data.cid);
	const p = typeof rec.payload === 'string' ? JSON.parse(rec.payload) : rec.payload;
	const seed = computeTimeSeed(buildFieldObject(rec));
	expect(seed).toBe((26 * 100000000 + 5 * 1000000 + 1 * 10000 + 10 * 100 + 0) % 2147483647);
	expect(p.options).toMatchObject({ question: '问事业', seedMode: 'manual', seed, castMethod: 'time_seed' });
	expect(`${p.snapshot || ''}`.trim()).not.toBe('');
	const last = mockBodies[mockBodies.length - 1].payload;
	expect([last.castMethod, last.timeSeed, last.seed]).toEqual(['time', seed, undefined]);
	// 同一分钟同盘:同时刻再建(换个所问)种子相同
	const r2 = await runTool('create_case_record', { caseType: 'geomancy', event: '地占时间起卦二', divTime: '2026-05-01 10:00:40', place: '北京', question: '问婚姻', selectAsAnalysisSource: false }, ctx());
	const p2 = JSON.parse(getLocalCase(r2.data.cid).payload);
	expect(p2.options.seed).toBe(seed);
});

test('页面存的时间起卦事盘同样按时间起卦回放;别的起卦法照旧按手工种子', async ()=>{
	await buildGeomancySnapshotForFields({}, { question: 'x', seedMode: 'manual', seed: 123, castMethod: 'time_seed', noPageFallback: true });
	expect(mockBodies[0].payload).toMatchObject({ castMethod: 'time', timeSeed: 123, seedMode: 'time_seed' });
	expect(mockBodies[0].payload.seed).toBeUndefined();
	await buildGeomancySnapshotForFields({}, { question: 'x', seedMode: 'manual', seed: 123, castMethod: 'dice', noPageFallback: true });
	expect(mockBodies[1].payload).toMatchObject({ seedMode: 'manual', seed: 123 });
	expect(mockBodies[1].payload.castMethod).toBeUndefined();
});
