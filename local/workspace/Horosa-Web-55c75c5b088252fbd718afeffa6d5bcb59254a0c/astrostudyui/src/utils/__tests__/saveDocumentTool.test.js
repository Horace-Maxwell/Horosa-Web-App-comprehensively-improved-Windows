// save_document只写固定导出目录(经桥上的 exportWrite)、软件定名(ASCII + 时间戳 + 随机后缀)不覆盖;
// 对话属私人内容(外部要「私人内容可读」);没有可写导出口时工具不进目录。
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests, listTools } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests } from '../aiTools/ledger';
import { setAgentEnabled, setPrivateReadEnabled, setToolPolicy } from '../aiAgent/prefs';
import { AI_ANALYSIS_STORES, putStoreRecord } from '../aiAnalysisStore';
import { exportFileName } from '../aiTools/tools/saveDocument';

let written;
const ctx = (origin)=>({ origin: origin || 'in-app', requestId: 'sd', dispatch: jest.fn() });
beforeEach(()=>{
	window.localStorage.clear(); __resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	written = [];
	registerWorkspaceBridge({ exportWrite: (name, b64)=>{ written.push({ name, b64 }); return { ok: true, path: `/exports/${name}` }; } });
	setAgentEnabled(true);
	registerBuiltinTools();
});

test('文件名:只含 ASCII、带后缀、两次不重名', ()=>{
	const a = exportFileName('horosa_八字bazi', 'md'); const b = exportFileName('horosa_八字bazi', 'md');
	expect(a).toMatch(/^horosa_bazi-\d{8}-\d{6}-[a-z0-9]{1,5}\.md$/);
	expect(a).not.toBe(b);
});
test('对话导出 md:内容是对话全文;外部且私人内容关着 → 拒', async ()=>{
	const conv = await putStoreRecord(AI_ANALYSIS_STORES.conversations, { title: '问事业', createdAt: '2026-11-15T00:00:00Z', updatedAt: '2026-11-15T00:00:00Z' }, 'conv');
	await putStoreRecord(AI_ANALYSIS_STORES.messages, { conversationId: conv.id, role: 'user', content: '今年事业如何', createdAt: '2026-11-15T00:00:01Z' }, 'msg');
	await putStoreRecord(AI_ANALYSIS_STORES.messages, { conversationId: conv.id, role: 'assistant', content: '上半年稳', createdAt: '2026-11-15T00:00:02Z', streamStatus: 'done' }, 'msg');
	setPrivateReadEnabled(false);
	expect((await runTool('save_document', { kind: 'conversation', format: 'md', conversationId: conv.id }, ctx('mcp'))).ok).toBe(false);
	const r = await runTool('save_document', { kind: 'conversation', format: 'md', conversationId: conv.id }, ctx());
	expect(r.ok).toBe(true);
	const text = Buffer.from(written[0].b64, 'base64').toString('utf8');
	expect(text).toContain('# 问事业');
	expect(text).toContain('今年事业如何');
	expect(text).toContain('上半年稳');
	expect(r.data.path).toBe(`/exports/${written[0].name}`);
});
test('落盘口拒(同名已存在等)→ 如实失败;没有导出口 → 不可用', async ()=>{
	registerWorkspaceBridge({ exportWrite: ()=>({ ok: false, message: '同名文件已存在,不覆盖' }) });
	const conv = await putStoreRecord(AI_ANALYSIS_STORES.conversations, { title: 'x' }, 'conv');
	await putStoreRecord(AI_ANALYSIS_STORES.messages, { conversationId: conv.id, role: 'user', content: 'y' }, 'msg');
	const r = await runTool('save_document', { kind: 'conversation', format: 'md', conversationId: conv.id }, ctx());
	expect([r.ok, /不覆盖/.test(r.message)]).toEqual([false, true]);
	registerWorkspaceBridge({ exportWrite: undefined });
	expect(listTools().find((d)=>d.name === 'save_document').enabled()).toBe(false);
});
test('txt:与 md 同一份正文、后缀 .txt;pdf:走应用内导出同一矢量引擎,产物是 PDF 字节', async ()=>{
	const conv = await putStoreRecord(AI_ANALYSIS_STORES.conversations, { title: '问财运' }, 'conv');
	await putStoreRecord(AI_ANALYSIS_STORES.messages, { conversationId: conv.id, role: 'user', content: '明年财运' }, 'msg');
	const t = await runTool('save_document', { kind: 'conversation', format: 'txt', conversationId: conv.id }, ctx());
	expect(t.ok).toBe(true);
	expect(written[0].name).toMatch(/\.txt$/);
	expect(Buffer.from(written[0].b64, 'base64').toString('utf8')).toContain('明年财运');
	jest.doMock('../aiExportPdfVector', ()=>({ buildExportPdfVectorBlob: async ({ tech })=>new Uint8Array(Buffer.from(`%PDF-1.7 ${tech}`)) }));
	const p = await runTool('save_document', { kind: 'conversation', format: 'pdf', conversationId: conv.id }, ctx());
	expect(p.ok).toBe(true);
	expect(p.data.mime).toBe('application/pdf');
	expect(written[1].name).toMatch(/\.pdf$/);
	expect(Buffer.from(written[1].b64, 'base64').toString('utf8')).toMatch(/^%PDF-1\.7 问财运/);
	expect((await runTool('save_document', { kind: 'conversation', format: 'html', conversationId: conv.id }, ctx())).code).toBe('E_ARGS_INVALID');
});

test('🔴 用户按工具名禁用了 cast_technique:save_document kind=technique 同样拿不到那份正文(不落盘)', async ()=>{
	setToolPolicy({ deny: ['cast_technique'] });
	const r = await runTool('save_document', { kind: 'technique', format: 'md', technique: 'bazi', source: { kind: 'natal', birth: '1990-01-01 08:00', zone: '+08:00', gpsLat: 39.9, gpsLon: 116.4, gender: 'male' } }, ctx('mcp'));
	expect([r.ok, r.code]).toEqual([false, 'E_APPROVAL_DENIED']);
	expect(written).toEqual([]);
});

describe('档案与对话的数据格式', ()=>{
	const localcharts = require('../localcharts');
	const localcases = require('../localcases');
	const textOf = (i)=>Buffer.from(written[i].b64, 'base64').toString('utf8');
	test('命盘存 csv / ndjson / json / md:内容是选中的那几条;json 是档案页「导出备份」的同一信封', async ()=>{
		const a = localcharts.upsertLocalChart({ name: '导出甲', birth: '1990-01-01 08:00:00', zone: '+08:00', memo: '备注甲' });
		const b = localcharts.upsertLocalChart({ name: '导出乙', birth: '1991-02-02 09:00:00', zone: '+08:00' });
		const csv = await runTool('save_document', { kind: 'records', format: 'csv' }, ctx());
		expect([csv.ok, csv.data.records, /\.csv$/.test(csv.data.fileName)]).toEqual([true, 2, true]);
		expect(textOf(0)).toContain('导出甲'); expect(textOf(0)).toContain('备注甲'); expect(textOf(0)).toContain('导出乙');
		const nd = await runTool('save_document', { kind: 'records', format: 'ndjson', recordIds: [b.cid] }, ctx());
		expect(nd.data.records).toBe(1);
		expect(textOf(1).split('\n').map((l)=>JSON.parse(l).name)).toEqual(['导出乙']);
		await runTool('save_document', { kind: 'records', format: 'json', recordIds: [a.cid] }, ctx());
		const env = JSON.parse(textOf(2));
		expect([env.format, env.total, env.charts.map((r)=>r.cid)]).toEqual([localcharts.exportLocalChartsBackup().format, 1, [a.cid]]);
		expect(localcharts.validateLocalChartsBackup(env).ok).toBe(true);   // 能在档案页导回
		await runTool('save_document', { kind: 'records', format: 'md' }, ctx());
		expect(textOf(3)).toContain('# 命盘档案');
	});
	test('事盘分开导;编号不在这一类里 / 没有档案 / 格式配不上 → 如实拒', async ()=>{
		const c = localcases.upsertLocalCase({ event: '问面试', caseType: 'liureng', divTime: '2026-11-20 10:00:00', zone: '+08:00' });
		const ok = await runTool('save_document', { kind: 'records', format: 'csv', recordKind: 'case' }, ctx());
		expect(ok.ok).toBe(true);
		expect(textOf(0)).toContain('问面试');
		const cross = await runTool('save_document', { kind: 'records', format: 'csv', recordIds: [c.cid] }, ctx());
		expect([cross.ok, cross.code]).toEqual([false, 'E_RECORD_NOT_FOUND']);
		expect((await runTool('save_document', { kind: 'records', format: 'docx' }, ctx())).code).toBe('E_ARGS_INVALID');
		expect((await runTool('save_document', { kind: 'technique', format: 'csv', technique: 'bazi', source: { kind: 'timepoint' } }, ctx())).code).toBe('E_ARGS_INVALID');
		expect(written.length).toBe(1);
	});
	test('档案含备注:外部客户端要先开「私人内容可读」', async ()=>{
		localcharts.upsertLocalChart({ name: '私', birth: '1990-01-01 08:00:00', zone: '+08:00' });
		setPrivateReadEnabled(false);
		const r = await runTool('save_document', { kind: 'records', format: 'csv' }, ctx('mcp'));
		expect([r.ok, r.code, written.length]).toEqual([false, 'E_TOOL_DISABLED', 0]);
		setPrivateReadEnabled(true);
		expect((await runTool('save_document', { kind: 'records', format: 'csv' }, ctx('mcp'))).ok).toBe(true);
	});
	test('对话存 json:对话信息与消息原样', async ()=>{
		const conv = await putStoreRecord(AI_ANALYSIS_STORES.conversations, { title: '问感情', techniqueKeys: ['bazi'], sourceRef: { id: 'local-x', sourceType: 'chart', title: '张三' } }, 'conv');
		await putStoreRecord(AI_ANALYSIS_STORES.messages, { conversationId: conv.id, role: 'user', content: '何时结婚', createdAt: '2026-11-15T00:00:01Z' }, 'msg');
		await putStoreRecord(AI_ANALYSIS_STORES.messages, { conversationId: conv.id, role: 'assistant', content: '后年', createdAt: '2026-11-15T00:00:02Z', streamStatus: 'done' }, 'msg');
		const r = await runTool('save_document', { kind: 'conversation', format: 'json', conversationId: conv.id }, ctx());
		expect(r.ok).toBe(true);
		const j = JSON.parse(textOf(0));
		expect([j.format, j.conversation.title, j.conversation.techniques, j.conversation.source.recordId, j.messages.map((m)=>m.content)]).toEqual(['horosa-conversation', '问感情', ['bazi'], 'local-x', ['何时结婚', '后年']]);
	});
});
