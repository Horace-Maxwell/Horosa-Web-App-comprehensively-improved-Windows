// 列表类工具:翻页单源(总数 + 下一页起点)、筛选与全库排序;长内容分段读;无头模式下的下一步提示。
jest.mock('../aiAgent/goalRunner', ()=>({
	resolveHeadlessProfile: jest.fn(async ()=>({ profile: { id: 'p1', providerType: 'openai' }, model: 'gpt-a' })),
	runHeadlessTurn: jest.fn(async ({ conversationId, userText, deps })=>{
		await deps.saveConversationMessage({ conversationId, role: 'user', content: userText, streamStatus: 'done' });
		return { content: '答复', usage: { total: 1 } };
	}),
}));
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests } from '../aiTools/ledger';
import { setAgentEnabled, setPrivateReadEnabled, setHeadlessEnabled } from '../aiAgent/prefs';
import { AI_ANALYSIS_STORES, putStoreRecord } from '../aiAnalysisStore';
import { pageOf } from '../aiTools/tools/_shared';
import { detailOfTask } from '../aiTools/tools/listTasks';
import { resolveNamedStars, skyStateText } from '../aiTools/tools/skyAt';
import { splitResourceOffset, sliceResourceText } from '../aiAgent/mcpBridge';
import { nextStepHint, HEADLESS_ACT, TOOL_ERROR_CODES } from '../aiTools/errorCodes';
import { addCandidates, confirmMemory, toggleMemory } from '../aiChat/memory';
import * as goalRunner from '../aiAgent/goalRunner';
import * as localcharts from '../localcharts';

const ctx = (origin)=>({ origin: origin || 'mcp', requestId: 'r9', clientName: 'codex', dispatch: jest.fn() });
beforeEach(()=>{
	window.localStorage.clear(); __resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	setAgentEnabled(true);
	registerBuiltinTools();
});
afterEach(()=>{ delete globalThis.__HOROSA_HEADLESS_STORE__; });

describe('翻页单源', ()=>{
	test('pageOf:这一页 + 总数 + 下一页起点;末页与越界回 null', ()=>{
		const list = [1, 2, 3, 4, 5];
		expect(pageOf(list, 2, 0)).toEqual({ rows: [1, 2], total: 5, offset: 0, nextOffset: 2 });
		expect(pageOf(list, 2, 4)).toEqual({ rows: [5], total: 5, offset: 4, nextOffset: null });
		expect(pageOf(list, 2, 99)).toEqual({ rows: [], total: 5, offset: 5, nextOffset: null });
		expect(pageOf(null, 2, undefined)).toEqual({ rows: [], total: 0, offset: 0, nextOffset: null });
	});
	test('列记忆:按状态 / 主体 / 关键词 / 只看在用的筛,并能翻页', async ()=>{
		setPrivateReadEnabled(true);
		const made = await addCandidates([
			{ text: '用户偏好真太阳时', subject: { type: 'global', cid: '' } },
			{ text: '张三属龙', subject: { type: 'chart', cid: 'local-abc' } },
			{ text: '张三怕热', subject: { type: 'chart', cid: 'local-abc' } },
			{ text: '李四住上海', subject: { type: 'chart', cid: 'local-xyz' } },
		], 'test');
		await confirmMemory(made[0].id); await confirmMemory(made[1].id); await confirmMemory(made[2].id);
		await toggleMemory(made[2].id, false);
		const all = await runTool('list_memories', {}, ctx());
		expect([all.data.total, all.data.confirmed, all.data.candidates]).toEqual([4, 3, 1]);
		const mine = await runTool('list_memories', { subjectRecordId: 'local-abc' }, ctx());
		expect(mine.data.items.map((m)=>m.text).sort()).toEqual(['张三属龙', '张三怕热'].sort());
		const live = await runTool('list_memories', { subjectRecordId: 'local-abc', enabledOnly: true }, ctx());
		expect(live.data.items.map((m)=>m.text)).toEqual(['张三属龙']);
		expect((await runTool('list_memories', { query: '上海' }, ctx())).data.items.map((m)=>m.status)).toEqual(['candidate']);
		expect((await runTool('list_memories', { subjectType: 'global' }, ctx())).data.total).toBe(1);
		const p1 = await runTool('list_memories', { limit: 3 }, ctx());
		expect([p1.data.items.length, p1.data.nextOffset]).toEqual([3, 3]);
		const p2 = await runTool('list_memories', { limit: 3, offset: p1.data.nextOffset }, ctx());
		expect([p2.data.items.length, p2.data.nextOffset]).toEqual([1, null]);
	});
});

describe('档案列表全库排序', ()=>{
	const seed = ()=>{
		localcharts.upsertLocalChart({ name: '丙', birth: '1990-05-01 08:00:00', zone: '+08:00' });
		localcharts.upsertLocalChart({ name: '甲', birth: '-0044-03-15 12:00:00', zone: '+08:00' });
		localcharts.upsertLocalChart({ name: '乙', birth: '0618-06-18 06:00:00', zone: '+08:00' });
	};
	test('按出生时间:公元前 < 三位数年 < 现代;升降序都对', async ()=>{
		seed();
		const asc = await runTool('list_records', { kind: 'chart', orderBy: 'time', order: 'asc', fields: 'brief' }, ctx('in-app'));
		expect(asc.data.items.map((x)=>x.title)).toEqual(['甲', '乙', '丙']);
		const desc = await runTool('list_records', { kind: 'chart', orderBy: 'time', fields: 'brief' }, ctx('in-app'));
		expect(desc.data.items.map((x)=>x.title)).toEqual(['丙', '乙', '甲']);
	});
	test('按标题;排序在翻页之前', async ()=>{
		seed();
		const p1 = await runTool('list_records', { kind: 'chart', orderBy: 'title', limit: 2, fields: 'brief' }, ctx('in-app'));
		const p2 = await runTool('list_records', { kind: 'chart', orderBy: 'title', limit: 2, offset: p1.data.nextOffset, fields: 'brief' }, ctx('in-app'));
		const titles = p1.data.items.concat(p2.data.items).map((x)=>x.title);
		expect(titles.slice().sort((a, b)=>a.localeCompare(b, 'zh-Hans-CN'))).toEqual(titles);
		expect(titles.length).toBe(3);
	});
	test('只看已归档的', async ()=>{
		seed();
		const one = localcharts.listLocalCharts({}).find((r)=>r.name === '乙');
		localcharts.upsertLocalChart({ ...one, archived: true });
		const r = await runTool('list_records', { kind: 'chart', archivedOnly: true, fields: 'brief' }, ctx('in-app'));
		expect(r.data.items.map((x)=>x.title)).toEqual(['乙']);
		expect((await runTool('list_records', { kind: 'chart', fields: 'brief' }, ctx('in-app'))).data.total).toBe(2);
	});
});

describe('长内容分段读', ()=>{
	test('任务结果:resultOffset 接着上一段读到末尾', ()=>{
		const t = { id: 't1', kind: 'goal', status: 'done', title: 't', result: 'x'.repeat(250) + 'TAIL' };
		const a = detailOfTask(t, { resultChars: 200 });
		expect([a.resultTruncated, a.resultNextOffset, a.resultChars]).toEqual([true, 200, 254]);
		const b = detailOfTask(t, { resultChars: 200, resultOffset: a.resultNextOffset });
		expect([b.resultTruncated, b.resultNextOffset, b.result.endsWith('TAIL')]).toEqual([false, null, true]);
	});
	test('资源:地址末尾 ?offset=N;末尾写明接着读的地址', ()=>{
		expect(splitResourceOffset('horosa://help/bazi?offset=200000')).toEqual({ uri: 'horosa://help/bazi', offset: 200000 });
		expect(splitResourceOffset('horosa://help/bazi')).toEqual({ uri: 'horosa://help/bazi', offset: 0 });
		const text = 'a'.repeat(25);
		const first = sliceResourceText(text, 0, 10, 'horosa://x/y');
		expect([first.truncated, first.nextOffset, first.totalChars]).toEqual([true, 10, 25]);
		expect(first.text).toContain('horosa://x/y?offset=10');
		const last = sliceResourceText(text, 20, 10, 'horosa://x/y');
		expect([last.text, last.truncated, last.nextOffset]).toEqual(['aaaaa', false, null]);
		expect(sliceResourceText(text, 999, 10, 'u').text).toBe('');
	});
	test('对话:offset 往更早翻;回这段对话原来的挂载', async ()=>{
		setPrivateReadEnabled(true);
		const conv = await putStoreRecord(AI_ANALYSIS_STORES.conversations, { title: '长对话', sourceRef: { id: 'local-abc', sourceType: 'chart', title: '张三' }, techniqueKeys: ['bazi'] }, 'conv');
		for(let i = 0; i < 5; i++){ await putStoreRecord(AI_ANALYSIS_STORES.messages, { conversationId: conv.id, role: i % 2 ? 'assistant' : 'user', content: `m${i}`, streamStatus: 'done', createdAt: `2026-01-01T00:00:0${i}.000Z` }, 'msg'); }   // eslint-disable-line no-await-in-loop
		const a = await runTool('get_conversation', { conversationId: conv.id, limit: 2 }, ctx());
		expect([a.data.messages.map((m)=>m.content), a.data.nextOffset]).toEqual([['m3', 'm4'], 2]);
		const b = await runTool('get_conversation', { conversationId: conv.id, limit: 2, offset: a.data.nextOffset }, ctx());
		expect([b.data.messages.map((m)=>m.content), b.data.nextOffset]).toEqual([['m1', 'm2'], 4]);
		const c = await runTool('get_conversation', { conversationId: conv.id, limit: 2, offset: b.data.nextOffset }, ctx());
		expect([c.data.messages.map((m)=>m.content), c.data.nextOffset]).toEqual([['m0'], null]);
		expect([a.data.source.recordId, a.data.techniques]).toEqual(['local-abc', ['bazi']]);
		const byRec = await runTool('list_conversations', { recordId: 'local-abc' }, ctx());
		expect(byRec.data.items.length).toBe(1);
		expect((await runTool('list_conversations', { recordId: 'local-zzz' }, ctx())).data.items.length).toBe(0);
	});
});

describe('续问带上原对话的挂载', ()=>{
	test('档案还在:带本人与技法;mount:none 不挂;档案不在如实说明', async ()=>{
		setPrivateReadEnabled(true); setHeadlessEnabled(true);
		await putStoreRecord(AI_ANALYSIS_STORES.providerProfiles, { id: 'p1', name: '主力', providerType: 'openai', apiKey: 'k', chatModelIds: ['gpt-a'], enabled: true }, 'provider');
		const rec = localcharts.upsertLocalChart({ name: '张三', birth: '1990-05-01 08:00:00', zone: '+08:00' });
		const conv = await putStoreRecord(AI_ANALYSIS_STORES.conversations, { title: '问事业', sourceRef: { id: rec.cid, sourceType: 'chart', title: '张三' }, techniqueKeys: ['bazi', 'ziwei'] }, 'conv');
		const r = await runTool('chat_in_conversation', { conversationId: conv.id, question: '下半年呢' }, ctx());
		expect(r.ok).toBe(true);
		const call = goalRunner.runHeadlessTurn.mock.calls.pop()[0];
		expect([call.source && call.source.id, call.techniqueKeys]).toEqual([rec.cid, ['bazi', 'ziwei']]);
		expect(r.data.mounted).toEqual({ recordId: rec.cid, partnerRecordId: null, techniques: ['bazi', 'ziwei'] });
		await runTool('chat_in_conversation', { conversationId: conv.id, question: '再问', mount: 'none' }, ctx());
		const call2 = goalRunner.runHeadlessTurn.mock.calls.pop()[0];
		expect([call2.source, call2.techniqueKeys]).toEqual([null, []]);
		const gone = await putStoreRecord(AI_ANALYSIS_STORES.conversations, { title: '旧', sourceRef: { id: 'local-gone', sourceType: 'chart', title: '已删' }, techniqueKeys: ['bazi'] }, 'conv');
		const r3 = await runTool('chat_in_conversation', { conversationId: gone.id, question: '还在吗' }, ctx());
		expect(r3.ok).toBe(true);
		expect(JSON.stringify(r3.assumptions || [])).toContain('已不在');
		expect(r3.data.mounted.recordId).toBe(null);
	});
});

describe('指名查恒星', ()=>{
	const catalog = [{ id: 'bsc5-7001', name: 'HR 7001', mag: 0.03, azimuth: 0, altitudeAppa: 20, ra: 279.23, decl: 38.78 }, { id: 'bsc5-2491', name: 'HR 2491', mag: -1.46, azimuth: 10, altitudeAppa: -5, ra: 101.29, decl: -16.72 }];
	test('中文名 / 英文专名 / HR 编号都认;找不到的如实列出', ()=>{
		const got = resolveNamedStars(catalog, ['织女一', 'Sirius', 'HR 7001', '不存在的星', '  ']);
		expect(got.map((x)=>(x.star ? x.star.id : null))).toEqual(['bsc5-7001', 'bsc5-2491', 'bsc5-7001', null]);
		const text = skyStateText({ observer: {}, sky: {}, bodies: [], stars: { catalog } }, { namedStars: got });
		expect(text).toContain('■ 指名恒星');
		expect(text).toContain('星表里没找到:不存在的星');
		expect(text).toMatch(/天狼[^\n]*地平下/);
	});
});

describe('无头模式下的下一步', ()=>{
	test('有专门说法的码在无头里不指向界面;桌面里照表', ()=>{
		Object.keys(HEADLESS_ACT).forEach((code)=>{ expect(TOOL_ERROR_CODES[code]).toBeTruthy(); });
		expect(nextStepHint('E_PROPOSAL_LIMIT')).toBe(TOOL_ERROR_CODES.E_PROPOSAL_LIMIT.act);
		globalThis.__HOROSA_HEADLESS_STORE__ = {};
		Object.keys(HEADLESS_ACT).forEach((code)=>{
			expect(nextStepHint(code)).toBe(HEADLESS_ACT[code]);
			expect(nextStepHint(code)).not.toMatch(/任务中心|进阶 →|对应页面|设置里/);
		});
		expect(nextStepHint('E_ARGS_INVALID')).toBe(TOOL_ERROR_CODES.E_ARGS_INVALID.act);
		expect(nextStepHint('E_NOPE')).toBe('');
	});
});

describe('提议技能包带参数表', ()=>{
	test('声明了的参数进提案;模板里没声明的参数当场报', async ()=>{
		const ok = await runTool('propose_skill_pack', { name: '流月', triggers: ['流月'], promptTemplate: '看{{source}}在 {{year}} 年 {{month}} 月', argsSpec: [{ name: 'year', default: '今年', type: 'year' }, { name: 'month', label: '月份' }], outputFormat: '要点式' }, ctx());
		expect(ok.ok).toBe(true);
		const bad = await runTool('propose_skill_pack', { name: '坏', triggers: ['坏的'], promptTemplate: '看 {{nope}}' }, ctx());
		expect([bad.ok, bad.code]).toEqual([false, 'E_ARGS_INVALID']);
		expect(bad.message).toContain('nope');
	});
});
