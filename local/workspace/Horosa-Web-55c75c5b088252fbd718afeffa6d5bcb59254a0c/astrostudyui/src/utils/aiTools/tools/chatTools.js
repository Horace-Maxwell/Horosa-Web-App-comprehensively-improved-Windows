// AI 助手·模型清单与续聊
// · list_models:用户已配置的接口档案 × 模型(不含密钥),selection 可传给 run_analysis / chat_in_conversation 的 model。
// · chat_in_conversation:往用户的一段已有对话里续问一句,星阙内置 AI 作答,一问一答落进这段对话(消息带外部来源标记;
//   只新增,绝不改已有消息)。能写就等于能读回 → 受「私人内容可读」门控;与 run_analysis 同受「无头分析」开关、同一只读工具视图。
import { AI_ANALYSIS_STORES, AI_ANALYSIS_SCHEMA_VERSION, listStoreRecords, getStoreRecord, putStoreRecord, saveConversationMessage, listConversationMessages } from '../../aiAnalysisStore';
import { isHeadlessEnabled, isPrivateReadEnabled } from '../../aiAgent/prefs';
import { readOnlyRegistryView } from './runAnalysis';
import { CHAT_MOUNT_TECHNIQUES_MAX } from './setChatMount';
import { GUIDE, RECORD_ID_PATTERN } from './_shared';
import { switchHintText } from '../switchHints';

const CHAT_QUESTION_MAX = 2000;

// 已配置的档案 × 模型(启用的档案;对话模型 + 手填模型),当前选择打标
export async function configuredModels(){
	const profiles = ((await listStoreRecords(AI_ANALYSIS_STORES.providerProfiles)) || []).filter((p)=>p && p.enabled !== false);
	const { loadUiPrefs } = await import('../../aiAnalysisStore');
	const cur = `${((loadUiPrefs && loadUiPrefs()) || {}).modelSelection || ''}`;
	const out = [];
	profiles.forEach((p)=>{
		const models = Array.from(new Set([...(p.chatModelIds || []), ...(p.manualModels || [])].filter(Boolean)));
		models.forEach((m)=>{ const selection = `${p.id}::${m}`; out.push({ selection, profileName: p.name || p.id, providerType: p.providerType || '', model: m, current: selection === cur }); });
	});
	return out;
}
// 校验调用方给的 model(只能在已配置清单里选);回 { ok, selection? }
export async function checkModelSelection(model){
	if(!model){ return { ok: true }; }
	const list = await configuredModels();
	const hit = list.find((x)=>x.selection === `${model}` || x.model === `${model}`);
	return hit ? { ok: true, selection: hit.selection } : { ok: false, code: 'E_ARGS_INVALID', message: `没有这个模型(只能在已配置的里选,用 list_models 查):${`${model}`.slice(0, 80)}` };
}

export const listModelsTool = {
	name: 'list_models',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	outputSchema: { type: 'object', required: ['items'], properties: { items: { type: 'array', items: { type: 'object' } } } },
	description: `列出用户已配置的 AI 接口档案与模型(不含密钥),selection 可传给 run_analysis / chat_in_conversation 的 model;current 标出界面当前选的那个。${GUIDE}:要指定用哪个模型作答前调用。`,
	inputSchema: { type: 'object', additionalProperties: false, properties: {} },
	async run(){
		const items = await configuredModels();
		return { ok: true, data: { items }, summary: `模型 ${items.length} 个` };
	},
};

export const chatInConversationTool = {
	name: 'chat_in_conversation',
	level: 'additive',
	category: 'records',
	undoKind: 'none',
	origins: ['mcp'],
	enabled: ()=>isHeadlessEnabled() && isPrivateReadEnabled(),
	disabledHint: ()=>switchHintText(['headless', 'privateRead']),
	timeoutMs: 180000,
	outputSchema: { type: 'object', required: ['content', 'conversationId'], properties: { content: { type: 'string' }, conversationId: { type: 'string' }, model: { type: 'string' }, usage: { type: ['object', 'null'] } } },
	description: `在用户的一段已有对话里续问一句(conversationId 用 list_conversations 查),由星阙内置 AI 接着这段对话作答;这一问一答会落进该对话,标明来自外部 AI,不改已有消息。可用 model 指定模型(list_models 查)。缺省带上这段对话原来挂的档案与技法(mount:'none' 则不挂)。只能用只读工具。${GUIDE}:用户说「在那段对话里接着问」时调用。`,
	inputSchema: { type: 'object', additionalProperties: false, required: ['conversationId', 'question'], properties: {
		conversationId: { type: 'string', minLength: 1, maxLength: 80 },
		question: { type: 'string', minLength: 1, maxLength: CHAT_QUESTION_MAX },
		model: { type: 'string', maxLength: 160, description: 'list_models 的 selection(缺省 = 界面当前选的)' },
		mount: { type: 'string', enum: ['conversation', 'none'], default: 'conversation', description: 'conversation = 带上这段对话原来挂的档案、合盘对方与技法(与在页面里接着聊一样);none = 不挂盘,只凭已有消息续问' },
	} },
	preview(args){ return { title: '在对话里续问', before: '', after: `${`${args.question || ''}`.slice(0, 200)}\n(一问一答会落进这段对话,标明来自外部 AI)` }; },
	async run(args, ctx){
		const conv = await getStoreRecord(AI_ANALYSIS_STORES.conversations, args.conversationId);
		if(!conv){ return { ok: false, code: 'E_RECORD_NOT_FOUND', message: `没有这段对话:${`${args.conversationId}`.slice(0, 80)}` }; }
		const m = await checkModelSelection(args.model);
		if(!m.ok){ return m; }
		const [gr, reg] = await Promise.all([import('../../aiAgent/goalRunner'), import('../registry')]);
		const resolved = await gr.resolveHeadlessProfile(m.selection ? { modelSelection: m.selection } : {});
		if(!resolved){ return { ok: false, code: 'E_HEADLESS_UNAVAILABLE', message: '没有可用的接口配置 / 模型' }; }
		// 只新增:本轮建的消息才放行写入(已有消息 id 一律拒),新消息带来源标记
		const before = new Set(((await listConversationMessages(conv.id)) || []).map((x)=>x && x.id).filter(Boolean));
		const mine = new Set();
		const client = `${(ctx && ctx.clientName) || 'external'}`.slice(0, 60);
		const saveMsg = async (rec)=>{
			if(rec && rec.id && before.has(rec.id) && !mine.has(rec.id)){ throw new Error('chat_in_conversation 不改已有消息'); }
			const saved = await saveConversationMessage({ ...rec, conversationId: conv.id, origin: 'mcp', client, createdBy: 'ai-assistant' });
			if(saved && saved.id){ mine.add(saved.id); }
			return saved;
		};
		// 带上这段对话原来的挂载(此前一律不挂:续问时模型看不到盘,只能凭旧消息里的文字答)。档案已不在的如实说明、照样续问。
		let source = null; let partnerSource = null; let techniqueKeys = []; const assumptions = [];
		if(args.mount !== 'none'){
			const { findAnalysisSourceById } = await import('../../aiAnalysisSources');
			if(conv.sourceRef && conv.sourceRef.id){
				source = findAnalysisSourceById(`${conv.sourceRef.id}`) || null;
				if(!source){ assumptions.push(`这段对话原来挂的档案「${conv.sourceRef.title || conv.sourceRef.id}」已不在,本次没挂盘`); }
			}
			if(source && conv.partnerRef && conv.partnerRef.id){
				partnerSource = findAnalysisSourceById(`${conv.partnerRef.id}`) || null;
				if(!partnerSource){ assumptions.push(`合盘对方「${conv.partnerRef.title || conv.partnerRef.id}」已不在,本次按单盘`); }
			}
			if(source){ techniqueKeys = (Array.isArray(conv.techniqueKeys) ? conv.techniqueKeys : []).filter((k)=>typeof k === 'string' && k).slice(0, CHAT_MOUNT_TECHNIQUES_MAX); }
		}
		// 外部客户端要了进度才有 ctx.progress:每轮(与每次工具调用)报一次
		const report = ctx && typeof ctx.progress === 'function' ? ctx.progress : null;
		if(report){ report(0, undefined, '准备上下文'); }
		const onTrace = report ? (t)=>{
			try{
				const rs = (t && Array.isArray(t.rounds)) ? t.rounds : [];
				const calls = rs.reduce((n, rd)=>n + ((rd.toolCalls || []).length), 0);
				const last = rs.length ? rs[rs.length - 1] : null;
				const lastTool = last && Array.isArray(last.toolCalls) && last.toolCalls.length ? last.toolCalls[last.toolCalls.length - 1].name : '';
				report(rs.length * 100 + calls, undefined, `第 ${Math.max(1, rs.length)} 轮${lastTool ? `:调用 ${lastTool}` : ''}`);
			}catch(e){ /* 进度回报失败不影响续问本身 */ }
		} : undefined;
		const r = await gr.runHeadlessTurn({
			profile: resolved.profile, model: resolved.model, conversationId: conv.id, userText: `${args.question}`.trim(), source, techniqueKeys,
			systemPrompt: '', origin: 'mcp', signal: ctx && ctx.signal, registry: readOnlyRegistryView(reg), ...(onTrace ? { onTrace } : {}), ...(partnerSource ? { partnerSource } : {}),
			deps: { saveConversationMessage: saveMsg, listConversationMessages },
		});
		if(r.error){ return { ok: false, code: 'E_STREAM_ERROR', message: `${r.error}`.slice(0, 200) }; }
		if(r.aborted){ return { ok: false, code: 'E_ABORTED', message: '本次续问已被停止' }; }
		return { ok: true, data: { content: `${r.content || ''}`, conversationId: conv.id, model: resolved.model, providerType: resolved.profile.providerType, usage: r.usage || null, messageIds: Array.from(mine),
			mounted: { recordId: source ? source.id : null, partnerRecordId: partnerSource ? partnerSource.id : null, techniques: techniqueKeys } }, ...(assumptions.length ? { assumptions } : {}),
			summary: `续问「${conv.title || conv.id}」`, message: `已在对话「${conv.title || conv.id}」里续问,一问一答已落库(标明来自外部 AI)` };
	},
};

// 新开一段会保存的对话(此前外部客户端只能「问一次、不落库」或「在已有对话里续问」,没法自己起一段留得下来的对话)。
// 只新增:建一条对话记录 + 本轮的一问一答,都带来源标记(origin:'mcp' / 客户端名);挂载写进对话记录,之后在页面里打开接着聊、
// 或用 chat_in_conversation 续问,带的是同一份挂载。
export const startConversationTool = {
	name: 'start_conversation',
	level: 'additive',
	category: 'records',
	undoKind: 'none',
	origins: ['mcp'],
	enabled: ()=>isHeadlessEnabled() && isPrivateReadEnabled(),
	disabledHint: ()=>switchHintText(['headless', 'privateRead']),
	timeoutMs: 180000,
	outputSchema: { type: 'object', required: ['content', 'conversationId'], properties: { content: { type: 'string' }, conversationId: { type: 'string' }, title: { type: 'string' }, model: { type: 'string' }, usage: { type: ['object', 'null'] } } },
	description: `新开一段会保存的对话并问第一句:由星阙内置 AI 作答,对话(标题、挂的档案 / 合盘对方 / 技法、这一问一答)落进对话记录,标明来自外部 AI;之后可用 chat_in_conversation 接着问,用户也能在 AI 分析页打开。可挂档案(recordId)、合盘对方、技法、组合(comboId)与输出模版(templateId)。只问一次、不想留记录用 run_analysis。只能用只读工具。${GUIDE}:用户说「帮我开一段新对话问…,留着以后接着聊」时调用。`,
	inputSchema: { type: 'object', additionalProperties: false, required: ['question'], properties: {
		question: { type: 'string', minLength: 1, maxLength: CHAT_QUESTION_MAX },
		title: { type: 'string', maxLength: 60, description: '对话标题(缺省 = 档案名 · 问题前 24 字)' },
		recordId: { type: 'string', pattern: RECORD_ID_PATTERN, maxLength: 80, description: '要挂的命盘 / 事盘(list_records 查;缺省 = 不挂盘)' },
		partnerRecordId: { type: 'string', pattern: RECORD_ID_PATTERN, maxLength: 80, description: '合盘对方(本人与对方都须是命盘)' },
		techniques: { type: 'array', maxItems: CHAT_MOUNT_TECHNIQUES_MAX, items: { type: 'string', minLength: 1, maxLength: 32 }, description: '挂载技法键(list_techniques 查)' },
		model: { type: 'string', maxLength: 160, description: 'list_models 的 selection(缺省 = 界面当前选的;给了组合且这里留空 = 组合的默认模型)' },
		comboId: { type: 'string', maxLength: 80, description: '套用一个组合(list_assistant_config kind=combos 查):默认资料 / 系统提示 / 没另给时的模型与技法' },
		templateId: { type: 'string', maxLength: 80, description: '套用一个输出模版(list_assistant_config kind=templates 查)' },
	} },
	preview(args){ return { title: `新开对话:${`${args.title || args.question || ''}`.slice(0, 40)}`, before: '', after: `${`${args.question || ''}`.slice(0, 200)}\n(对话与这一问一答会落库,标明来自外部 AI)` }; },
	async run(args, ctx){
		const question = `${args.question || ''}`.trim();
		if(!question){ return { ok: false, code: 'E_ARGS_INVALID', message: 'question 不能为空' }; }
		const [gr, reg, sources, presets] = await Promise.all([import('../../aiAgent/goalRunner'), import('../registry'), import('../../aiAnalysisSources'), import('./listAssistantConfig')]);
		let combo = null;
		if(args.comboId){
			combo = await presets.readCombo(args.comboId);
			if(!combo){ return { ok: false, code: 'E_ARGS_INVALID', message: `没有这个组合:${`${args.comboId}`.slice(0, 80)}(list_assistant_config kind=combos 查)` }; }
		}
		const assumptions = [];
		let selection = '';
		if(args.model){ const m = await checkModelSelection(args.model); if(!m.ok){ return m; } selection = m.selection; }
		else if(combo && combo.model){ const m = await checkModelSelection(combo.model); if(m.ok){ selection = m.selection; }else{ assumptions.push(`组合「${combo.name}」的默认模型已不在配置清单里,改用界面当前选的`); } }
		const resolved = await gr.resolveHeadlessProfile(selection ? { modelSelection: selection } : {});
		if(!resolved){ return { ok: false, code: 'E_HEADLESS_UNAVAILABLE', message: '没有可用的接口配置 / 模型' }; }
		let source = null; let partnerSource = null;
		if(args.recordId){
			source = sources.findAnalysisSourceById(`${args.recordId}`) || null;
			if(!source){ return { ok: false, code: 'E_RECORD_NOT_FOUND', message: `找不到记录 ${args.recordId} 对应的命盘 / 事盘` }; }
		}
		if(args.partnerRecordId){
			partnerSource = sources.findAnalysisSourceById(`${args.partnerRecordId}`) || null;
			if(!partnerSource){ return { ok: false, code: 'E_RECORD_NOT_FOUND', message: `找不到合盘对方 ${args.partnerRecordId}` }; }
			if(!source || source.sourceType !== 'chart' || partnerSource.sourceType !== 'chart' || partnerSource.id === source.id){
				return { ok: false, code: 'E_TECHNIQUE_NOT_ALLOWED', message: '合盘需要本人与对方都是命盘,且不是同一张' };
			}
		}
		let techniqueKeys = (Array.isArray(args.techniques) ? args.techniques : []).filter((k)=>typeof k === 'string' && k).slice(0, CHAT_MOUNT_TECHNIQUES_MAX);
		if(!techniqueKeys.length && combo){ techniqueKeys = combo.techniques.slice(0, CHAT_MOUNT_TECHNIQUES_MAX); }
		if(!source && techniqueKeys.length){ assumptions.push('没挂档案,技法没有可算的盘:本次不挂技法'); techniqueKeys = []; }
		const systemPrompt = combo ? combo.systemPrompt : '';
		// 资料(组合的默认资料)与模版
		let materials = [];
		if(combo && combo.materialIds.length){
			const all = (await listStoreRecords(AI_ANALYSIS_STORES.materials)) || [];
			materials = combo.materialIds.map((id)=>all.find((m)=>m && m.id === id)).filter(Boolean);
			if(materials.length < combo.materialIds.length){ assumptions.push(`组合「${combo.name}」里有 ${combo.materialIds.length - materials.length} 份资料已不在资料库,没挂上`); }
		}
		let templates = [];
		if(args.templateId){
			const t = await getStoreRecord(AI_ANALYSIS_STORES.templates, `${args.templateId}`);
			if(!t){ return { ok: false, code: 'E_ARGS_INVALID', message: `没有这个模版:${`${args.templateId}`.slice(0, 80)}(list_assistant_config kind=templates 查)` }; }
			const { renderTemplatesForSend } = await import('../../aiChat/sendHelpers');
			templates = renderTemplatesForSend([t], { user_prompt: question, system_prompt: systemPrompt, source_context: '', retrieved_context: '', conversation_history: '' });
		}
		const client = `${(ctx && ctx.clientName) || 'external'}`.slice(0, 60);
		const now = new Date().toISOString();
		const title = `${args.title || ''}`.trim().slice(0, 60) || (source && source.title ? `${source.title} · ${question.slice(0, 24)}` : question.slice(0, 24));
		const refOf = (x)=>(x ? { id: x.id, sourceType: x.sourceType, title: x.title, module: x.module } : null);
		// 与页面建对话同一形状(conversationFlow):之后在页面里打开,挂载 / 模型 / 系统提示照这条还原
		let conv;
		try{
			conv = await putStoreRecord(AI_ANALYSIS_STORES.conversations, {
				title, sourceRef: refOf(source), partnerRef: refOf(partnerSource),
				providerProfileId: resolved.profile.id || '', providerName: resolved.profile.name || '', providerType: resolved.profile.providerType || '', model: resolved.model,
				referenceIds: materials.map((m)=>m.id), techniqueKeys, systemPrompt,
				lastMessageAt: now, updatedAt: now, createdAt: now, archived: false, favorite: false, branchRootId: null, parentConversationId: null,
				schemaVersion: AI_ANALYSIS_SCHEMA_VERSION, origin: 'mcp', client, createdBy: 'ai-assistant',
			}, 'conv');
		}catch(e){ return { ok: false, code: 'E_STORE_QUOTA', message: '本地存储写不进,对话没建成' }; }
		const mine = new Set();
		const saveMsg = async (rec)=>{
			const saved = await saveConversationMessage({ ...rec, conversationId: conv.id, origin: 'mcp', client, createdBy: 'ai-assistant' });
			if(saved && saved.id){ mine.add(saved.id); }
			return saved;
		};
		const report = ctx && typeof ctx.progress === 'function' ? ctx.progress : null;
		if(report){ report(0, undefined, '准备上下文'); }
		const onTrace = report ? (t)=>{
			try{ const rs = (t && Array.isArray(t.rounds)) ? t.rounds : []; report(rs.length * 100, undefined, `第 ${Math.max(1, rs.length)} 轮`); }catch(e){ /* 进度回报失败不影响对话本身 */ }
		} : undefined;
		const r = await gr.runHeadlessTurn({
			profile: resolved.profile, model: resolved.model, conversationId: conv.id, userText: question, source, techniqueKeys,
			systemPrompt, origin: 'mcp', signal: ctx && ctx.signal, registry: readOnlyRegistryView(reg), ...(onTrace ? { onTrace } : {}), ...(partnerSource ? { partnerSource } : {}),
			...(materials.length ? { materials } : {}), ...(templates.length ? { templates } : {}),
			deps: { saveConversationMessage: saveMsg, listConversationMessages },
		});
		// 作答失败 / 被停:对话记录已经建了(只增不删),把 id 一并回给调用方 —— 可以用 chat_in_conversation 在同一段里重问
		const left = { conversationId: conv.id, title };
		if(r.error){ return { ok: false, code: 'E_STREAM_ERROR', message: `${r.error}`.slice(0, 200), hint: `对话已建好(${conv.id}),可用 chat_in_conversation 在这段对话里重问`, data: left }; }
		if(r.aborted){ return { ok: false, code: 'E_ABORTED', message: '本次已被停止', hint: `对话已建好(${conv.id}),可用 chat_in_conversation 接着问`, data: left }; }
		return { ok: true, data: { content: `${r.content || ''}`, conversationId: conv.id, title, model: resolved.model, providerType: resolved.profile.providerType, usage: r.usage || null, messageIds: Array.from(mine),
			mounted: { recordId: source ? source.id : null, partnerRecordId: partnerSource ? partnerSource.id : null, techniques: techniqueKeys, materialIds: materials.map((m)=>m.id) } }, ...(assumptions.length ? { assumptions } : {}),
			summary: `新对话「${title}」`, message: `已新开对话「${title}」,一问一答已落库(标明来自外部 AI;对话 ${conv.id})` };
	},
};
