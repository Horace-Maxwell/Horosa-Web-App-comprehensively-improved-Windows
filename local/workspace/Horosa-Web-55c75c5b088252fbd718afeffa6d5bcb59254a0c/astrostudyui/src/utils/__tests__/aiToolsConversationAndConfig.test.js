// 新开一段会保存的对话;读已有的模版 / 技能包 / 组合 / 个人口径 / 模型分工;套用组合;提议修改已有模版(采纳留新版本、撤销回原样)。
jest.mock('../aiAgent/goalRunner', ()=>({
	resolveHeadlessProfile: jest.fn(async (spec)=>({ profile: { id: 'p1', name: '主力', providerType: 'openai' }, model: spec && spec.modelSelection ? spec.modelSelection.split('::')[1] : 'gpt-a' })),
	runHeadlessTurn: jest.fn(async ({ conversationId, userText, deps })=>{
		await deps.saveConversationMessage({ conversationId, role: 'user', content: userText, streamStatus: 'done' });
		await deps.saveConversationMessage({ conversationId, role: 'assistant', content: '答复', streamStatus: 'done' });
		return { content: '答复', usage: { total: 3 } };
	}),
}));
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests, getTool } from '../aiTools/registry';
import { registerWorkspaceBridge, __resetWorkspaceBridgeForTests } from '../aiTools/workspaceBridge';
import { __resetLedgerForTests } from '../aiTools/ledger';
import { setAgentEnabled, setPrivateReadEnabled, setHeadlessEnabled } from '../aiAgent/prefs';
import { AI_ANALYSIS_STORES, putStoreRecord, getStoreRecord, listStoreRecords, listConversationMessages, ensureTemplateVersion } from '../aiAnalysisStore';
import { acceptProposal, revertProposal, getProposal } from '../aiAgent/proposals';
import { writePersona } from '../aiChat/persona';
import { writeModelRoutes } from '../aiModelRouting';
import * as goalRunner from '../aiAgent/goalRunner';
import * as localcharts from '../localcharts';

const ctx = ()=>({ origin: 'mcp', requestId: 'r8', clientName: 'codex' });
beforeEach(async ()=>{
	window.localStorage.clear(); __resetToolsForTests(); __resetLedgerForTests(); __resetWorkspaceBridgeForTests();
	registerWorkspaceBridge({ dispatch: jest.fn(), changeCond: jest.fn() });
	setAgentEnabled(true); setPrivateReadEnabled(true); setHeadlessEnabled(true);
	registerBuiltinTools();
	goalRunner.runHeadlessTurn.mockClear();
	await putStoreRecord(AI_ANALYSIS_STORES.providerProfiles, { id: 'p1', name: '主力', providerType: 'openai', apiKey: 'sk-secret-should-not-leak', chatModelIds: ['gpt-a', 'gpt-b'], enabled: true }, 'provider');
});

describe('新开一段会保存的对话', ()=>{
	test('对话记录带挂载与来源标记;一问一答落库;之后能续问', async ()=>{
		const rec = localcharts.upsertLocalChart({ name: '张三', birth: '1990-05-01 08:00:00', zone: '+08:00' });
		const r = await runTool('start_conversation', { question: '今年事业如何', recordId: rec.cid, techniques: ['bazi'], model: 'p1::gpt-b' }, ctx());
		expect(r.ok).toBe(true);
		expect([r.data.title, r.data.model, r.data.mounted.recordId, r.data.mounted.techniques]).toEqual(['张三 · 今年事业如何', 'gpt-b', rec.cid, ['bazi']]);
		const conv = await getStoreRecord(AI_ANALYSIS_STORES.conversations, r.data.conversationId);
		expect([conv.sourceRef.id, conv.techniqueKeys, conv.model, conv.origin, conv.client, conv.createdBy, conv.archived]).toEqual([rec.cid, ['bazi'], 'gpt-b', 'mcp', 'codex', 'ai-assistant', false]);
		const msgs = await listConversationMessages(conv.id);
		expect(msgs.map((m)=>m.role).sort()).toEqual(['assistant', 'user']);
		msgs.forEach((m)=>expect([m.origin, m.createdBy]).toEqual(['mcp', 'ai-assistant']));
		const more = await runTool('chat_in_conversation', { conversationId: conv.id, question: '下半年呢' }, ctx());
		expect(more.ok).toBe(true);
		expect(more.data.mounted).toEqual({ recordId: rec.cid, partnerRecordId: null, techniques: ['bazi'] });
		expect(JSON.stringify(r.data)).not.toMatch(/sk-secret/);
	});
	test('门控与参数:两个开关都开才可用;档案不存在 / 合盘对方不是命盘当场报;没挂档案时不挂技法', async ()=>{
		const def = getTool('start_conversation');
		const before = (await listStoreRecords(AI_ANALYSIS_STORES.conversations)).length;
		setPrivateReadEnabled(false); expect(def.enabled()).toBe(false); setPrivateReadEnabled(true);
		setHeadlessEnabled(false); expect(def.enabled()).toBe(false); setHeadlessEnabled(true);
		expect((await runTool('start_conversation', { question: 'x', recordId: 'local-nope' }, ctx())).code).toBe('E_RECORD_NOT_FOUND');
		const rec = localcharts.upsertLocalChart({ name: '张三', birth: '1990-05-01 08:00:00', zone: '+08:00' });
		expect((await runTool('start_conversation', { question: 'x', recordId: rec.cid, partnerRecordId: rec.cid }, ctx())).code).toBe('E_TECHNIQUE_NOT_ALLOWED');
		const bare = await runTool('start_conversation', { question: '随便聊聊', techniques: ['bazi'], title: '闲谈' }, ctx());
		expect([bare.ok, bare.data.title, bare.data.mounted.techniques]).toEqual([true, '闲谈', []]);
		expect(JSON.stringify(bare.assumptions)).toContain('没挂档案');
		expect((await listStoreRecords(AI_ANALYSIS_STORES.conversations)).length).toBe(before + 1);   // 报错的两次没建对话
	});
	test('套用组合:默认资料 / 系统提示 / 技法带上;没另给模型时用组合的', async ()=>{
		const mat = await putStoreRecord(AI_ANALYSIS_STORES.materials, { name: '讲义', kind: 'note', extractedText: '紫微斗数十四主星' }, 'material');
		const combo = await putStoreRecord(AI_ANALYSIS_STORES.bundles, { name: '紫微套装', defaultMaterialIds: [mat.id, 'material-gone'], defaultModel: 'p1::gpt-b', defaultSystemPrompt: '按三合派', defaultTechniqueKeys: ['ziwei'] }, 'bundle');
		const rec = localcharts.upsertLocalChart({ name: '李四', birth: '1988-03-03 10:00:00', zone: '+08:00' });
		const r = await runTool('start_conversation', { question: '看格局', recordId: rec.cid, comboId: combo.id }, ctx());
		expect(r.ok).toBe(true);
		const call = goalRunner.runHeadlessTurn.mock.calls.pop()[0];
		expect([call.model, call.systemPrompt, call.techniqueKeys, call.materials.map((m)=>m.id)]).toEqual(['gpt-b', '按三合派', ['ziwei'], [mat.id]]);
		expect(JSON.stringify(r.assumptions)).toContain('已不在资料库');
		expect((await runTool('start_conversation', { question: 'x', comboId: 'bundle-nope' }, ctx())).code).toBe('E_ARGS_INVALID');
	});
});

describe('读已有的模版 / 技能包 / 组合 / 口径 / 模型分工', ()=>{
	test('模版:列表只回摘要,给 id 回全文与版本;技能包含内置;组合回默认项', async ()=>{
		const t = await putStoreRecord(AI_ANALYSIS_STORES.templates, { name: '断事格式', format: 'text', instructionText: '先结论后依据', content: '先结论后依据' }, 'template');
		await ensureTemplateVersion(t);
		const list = await runTool('list_assistant_config', { kind: 'templates' }, ctx());
		expect(list.data.items).toEqual([expect.objectContaining({ id: t.id, name: '断事格式', format: 'text', chars: 6 })]);
		expect(list.data.items[0].text).toBeUndefined();
		const one = await runTool('list_assistant_config', { kind: 'templates', id: t.id }, ctx());
		expect([one.data.item.text, one.data.item.versions.length]).toEqual(['先结论后依据', 1]);
		const skills = await runTool('list_assistant_config', { kind: 'skills' }, ctx());
		expect(skills.data.items.some((s)=>s.builtin && s.id === 'builtin:liunian')).toBe(true);
		const b = await putStoreRecord(AI_ANALYSIS_STORES.bundles, { name: '套装', defaultMaterialIds: ['m1'], defaultModel: 'p1::gpt-a', defaultSystemPrompt: '系统提示全文' }, 'bundle');
		const combos = await runTool('list_assistant_config', { kind: 'combos' }, ctx());
		expect(combos.data.items[0]).toEqual(expect.objectContaining({ id: b.id, materialIds: ['m1'], model: 'p1::gpt-a', systemPromptChars: 6 }));
		expect((await runTool('list_assistant_config', { kind: 'combos', id: b.id }, ctx())).data.item.systemPrompt).toBe('系统提示全文');
		expect((await runTool('list_assistant_config', { kind: 'templates', id: 'nope' }, ctx())).code).toBe('E_ARGS_INVALID');
	});
	test('口径回全文与开关;模型分工只回选择串、不含密钥;没开「私人内容可读」时不可用', async ()=>{
		writePersona({ text: '八字用子平法', enabled: true });
		const p = await runTool('list_assistant_config', { kind: 'persona' }, ctx());
		expect([p.data.item.text, p.data.item.enabled, p.data.item.memoryInject]).toEqual(['八字用子平法', true, false]);
		writeModelRoutes({ final: 'p1::gpt-b' });
		const m = await runTool('list_assistant_config', { kind: 'modelRoutes' }, ctx());
		expect(m.data.items.find((s)=>s.slot === 'final')).toEqual(expect.objectContaining({ selection: 'p1::gpt-b', label: '终稿' }));
		expect(JSON.stringify(m.data)).not.toMatch(/sk-secret/);
		const rules = await runTool('list_assistant_config', { kind: 'automationRules' }, ctx());
		expect([rules.ok, rules.data.items]).toEqual([true, []]);
		setPrivateReadEnabled(false);
		expect(getTool('list_assistant_config').enabled()).toBe(false);
	});
});

describe('提议修改已有模版', ()=>{
	const flush = async (r)=>(r && typeof r.then === 'function' ? r : r);
	test('采纳:内容换成提议的并留一个新版本;撤销采纳:回到原样、新版本撤掉', async ()=>{
		const t0 = await putStoreRecord(AI_ANALYSIS_STORES.templates, { name: '断事格式', format: 'text', instructionText: '旧正文', content: '旧正文' }, 'template');
		const { template } = await ensureTemplateVersion(t0);
		const same = await runTool('propose_template', { name: '断事格式', instructionText: '旧正文', templateId: template.id }, ctx());
		expect(same.data.status).toBe('unchanged');
		const r = await runTool('propose_template', { name: '断事格式', instructionText: '新正文更严谨', templateId: template.id, reason: '补依据' }, ctx());
		expect(r.data.status).toBe('pending');
		expect(getProposal(r.data.proposalId).kind).toBe('template-edit');
		const acc = await flush(acceptProposal(r.data.proposalId));
		expect(acc.ok).toBe(true);
		const cur = await getStoreRecord(AI_ANALYSIS_STORES.templates, template.id);
		expect([cur.instructionText, cur.content]).toEqual(['新正文更严谨', '新正文更严谨']);
		const vers = (await listStoreRecords(AI_ANALYSIS_STORES.templateVersions)).filter((v)=>v.templateId === template.id);
		expect(vers.length).toBe(2);
		const rev = await flush(revertProposal(r.data.proposalId));
		expect(rev.ok).toBe(true);
		const back = await getStoreRecord(AI_ANALYSIS_STORES.templates, template.id);
		expect([back.instructionText, back.activeVersionId]).toEqual(['旧正文', template.activeVersionId]);
		expect((await listStoreRecords(AI_ANALYSIS_STORES.templateVersions)).filter((v)=>v.templateId === template.id).length).toBe(1);
	});
	test('提议后模版被改过 → 冲突、不采纳;JSON 型要给合法的输出结构', async ()=>{
		const t0 = await putStoreRecord(AI_ANALYSIS_STORES.templates, { name: 'A', format: 'text', instructionText: '旧', content: '旧' }, 'template');
		const { template } = await ensureTemplateVersion(t0);
		const r = await runTool('propose_template', { name: 'A', instructionText: '新', templateId: template.id }, ctx());
		await putStoreRecord(AI_ANALYSIS_STORES.templates, { ...(await getStoreRecord(AI_ANALYSIS_STORES.templates, template.id)), instructionText: '用户自己改了', updatedAt: new Date(Date.now() + 5000).toISOString() }, 'template');
		const acc = await flush(acceptProposal(r.data.proposalId));
		expect([acc.ok, acc.code]).toEqual([false, 'E_PROPOSAL_CONFLICT']);
		expect((await getStoreRecord(AI_ANALYSIS_STORES.templates, template.id)).instructionText).toBe('用户自己改了');
		expect((await runTool('propose_template', { name: 'J', instructionText: '出 JSON', format: 'json', jsonSchema: '不是 JSON' }, ctx())).code).toBe('E_ARGS_INVALID');
		const j = await runTool('propose_template', { name: 'J', instructionText: '出 JSON', format: 'json', jsonSchema: '{"type":"object"}' }, ctx());
		const accJ = await flush(acceptProposal(j.data.proposalId));
		expect(accJ.ok).toBe(true);
		const made = await getStoreRecord(AI_ANALYSIS_STORES.templates, accJ.proposal.createdId);
		expect([made.format, made.jsonSchema, made.content]).toEqual(['json', '{"type":"object"}', '{"type":"object"}']);
		expect((await runTool('propose_template', { name: 'X', instructionText: 'y', templateId: 'template-nope' }, ctx())).code).toBe('E_RECORD_NOT_FOUND');
	});
});
