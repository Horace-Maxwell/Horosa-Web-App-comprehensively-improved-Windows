// AI 助手·内容类提案模版 / 技能包 / 个人口径是星阙 AI 系统指令的一部分,AI 只能提议,
// 挂到任务中心等用户采纳(采纳才写入,可撤销采纳);与档案提案同一套 proposals.js。工具只新建提案,不 import 采纳 / 拒绝 / 撤销。
import { addProposal } from '../../aiAgent/proposals';
import { AI_ANALYSIS_STORES, listStoreRecords, getStoreRecord } from '../../aiAnalysisStore';
import { normalizeSkillPack, SKILL_REQUIRES, ARG_TYPES as SKILL_ARG_TYPES } from '../../aiChat/skills';
import { SKILL_MAX_TEMPLATE, SKILL_MAX_TRIGGERS } from '../../aiChat/skillLimits';
import { triggerConflicts } from '../../aiChat/commands';
import { readPersona, PERSONA_TEXT_MAX } from '../../aiChat/persona';
import { GUIDE } from './_shared';

const OUT = { type: 'object', required: ['proposalId', 'status'], properties: { proposalId: { type: ['string', 'null'] }, status: { type: 'string' } } };
const pending = (r, what)=>({ ok: true, data: { proposalId: r.proposal.id, status: 'pending' }, summary: `提案 · ${what}`, message: `已提交提案(${what}),等待用户在星阙任务中心采纳(提案 ${r.proposal.id})`, undo: { kind: 'none' } });
const meta = (ctx)=>({ origin: (ctx && ctx.origin) || 'in-app', client: ctx && ctx.clientName });

// 提议修改模版时「给的内容与现有的一样」的判据与回包(无变化预检与执行体共用一份)
function templateSame(cur, args){
	const format = args.format === 'json' ? 'json' : 'text';
	return `${cur.name || ''}` === `${args.name}`.trim() && `${cur.instructionText || ''}` === `${args.instructionText}`.trim()
		&& (cur.format || 'text') === (args.format ? format : (cur.format || 'text')) && (format !== 'json' || `${cur.jsonSchema || ''}` === `${args.jsonSchema}`);
}
function templateUnchanged(){ return { ok: true, data: { proposalId: null, status: 'unchanged', changed: false }, summary: '模版无变化', message: '给的内容与这个模版现在的一致,没有产生提案' }; }

export const proposeTemplateTool = {
	name: 'propose_template',
	level: 'additive',
	category: 'records',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	outputSchema: OUT,
	description: `提议新建一个 AI 分析模版,或给 templateId 提议修改一个已有的模版(现有内容用 list_assistant_config kind=templates 读):文字型 = 名称 + 指令正文;format:'json' 另带输出结构(JSON Schema)与示例。挂到任务中心等用户采纳,采纳后可撤销(修改的会留一个新版本,撤销即回到原样)。${GUIDE}:用户说「把这套写法存成模版」「把那个模版改一下」时调用。`,
	inputSchema: { type: 'object', additionalProperties: false, required: ['name', 'instructionText'], properties: {
		name: { type: 'string', minLength: 1, maxLength: 60 },
		instructionText: { type: 'string', minLength: 1, maxLength: 8000 },
		format: { type: 'string', enum: ['text', 'json'], description: 'text 文字型(缺省)/ json 结构化输出(要给 jsonSchema)' },
		jsonSchema: { type: 'string', maxLength: 20000, description: 'format=json 必给:输出结构的 JSON Schema(字符串)' },
		exampleInput: { type: 'string', maxLength: 4000 },
		exampleOutput: { type: 'string', maxLength: 8000 },
		templateId: { type: 'string', maxLength: 80, description: '给了 = 提议修改这个已有模版(整段替换它的内容);不给 = 新建' },
		reason: { type: 'string', maxLength: 500 },
	} },
	// 无变化预检(审批之前就能判):提议修改一个已有模版、给的内容与它现在的一样 → 不挂提案、不打扰用户
	async noChange(args){
		if(!args.templateId){ return null; }
		const cur = await getStoreRecord(AI_ANALYSIS_STORES.templates, `${args.templateId}`);
		return cur && templateSame(cur, args) ? templateUnchanged() : null;
	},
	preview(args){ return { title: `${args.templateId ? '提议修改模版' : '提议新建模版'}:${args.name}`, before: '', after: `${`${args.instructionText || ''}`.slice(0, 300)}\n(只挂提案,采纳前不写入)` }; },
	async run(args, ctx){
		const name = `${args.name}`.trim();
		const format = args.format === 'json' ? 'json' : 'text';
		if(format === 'json'){
			let okSchema = false;
			try{ const v = JSON.parse(`${args.jsonSchema || ''}`); okSchema = !!v && typeof v === 'object' && !Array.isArray(v); }catch(e){ okSchema = false; }
			if(!okSchema){ return { ok: false, code: 'E_ARGS_INVALID', message: 'format=json 要给 jsonSchema,且须是一个合法的 JSON 对象' }; }
		}
		const changes = { name, instructionText: `${args.instructionText}`.trim(), ...(args.format ? { format } : {}),
			...(format === 'json' ? { jsonSchema: `${args.jsonSchema}`, exampleInput: `${args.exampleInput || ''}`, exampleOutput: `${args.exampleOutput || ''}` } : {}) };
		if(args.templateId){
			const cur = await getStoreRecord(AI_ANALYSIS_STORES.templates, `${args.templateId}`);
			if(!cur){ return { ok: false, code: 'E_RECORD_NOT_FOUND', message: `没有这个模版:${`${args.templateId}`.slice(0, 80)}(list_assistant_config kind=templates 查)` }; }
			if(templateSame(cur, args)){ return templateUnchanged(); }
			const r = addProposal({ kind: 'template-edit', recordId: cur.id, title: name, changes, before: { name: cur.name || '', format: cur.format || 'text', instructionText: `${cur.instructionText || ''}`, updatedAt: cur.updatedAt || '' }, reason: args.reason || '', ...meta(ctx) });
			return r.ok ? pending(r, `修改模版「${cur.name || name}」`) : { ok: false, code: r.code, message: r.message };
		}
		const r = addProposal({ kind: 'template-new', title: name, changes, reason: args.reason || '', ...meta(ctx) });
		return r.ok ? pending(r, `新建模版「${args.name}」`) : { ok: false, code: r.code, message: r.message };
	},
};

export const proposeSkillPackTool = {
	name: 'propose_skill_pack',
	level: 'additive',
	category: 'records',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	outputSchema: OUT,
	description: `提议新建一个技能包(斜杠触发词 + 提示词模板;模板可用 {{source}} / {{other}} 与 argsSpec 里声明的 {{参数名}};可带输出格式与流派备注):挂到任务中心等用户采纳,采纳后可撤销;触发词不能与内置命令或已有技能撞。${GUIDE}:用户说「做个 /xx 命令」时调用。`,
	inputSchema: { type: 'object', additionalProperties: false, required: ['name', 'triggers', 'promptTemplate'], properties: {
		name: { type: 'string', minLength: 1, maxLength: 60 },
		triggers: { type: 'array', minItems: 1, maxItems: SKILL_MAX_TRIGGERS, items: { type: 'string', minLength: 1, maxLength: 20 } },
		promptTemplate: { type: 'string', minLength: 1, maxLength: SKILL_MAX_TEMPLATE },
		requires: { type: 'string', enum: SKILL_REQUIRES, default: 'any', description: 'chart 命盘 / timepoint 起课时间 / two-charts 两张命盘 / any 任意' },
		techniqueKeys: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 40 } },
		argsSpec: { type: 'array', maxItems: 6, description: '参数表(模板里用 {{参数名}} 引用;用户输入 /触发词 后按顺序填,最后一个参数吃掉剩余全文)', items: { type: 'object', additionalProperties: false, required: ['name'], properties: {
			name: { type: 'string', minLength: 1, maxLength: 30, description: '参数名(字母 / 数字 / 下划线 / 汉字)' },
			label: { type: 'string', maxLength: 40, description: '显示名' },
			default: { type: 'string', maxLength: 200, description: '缺省值(「今年」等会按当时算)' },
			type: { type: 'string', enum: SKILL_ARG_TYPES, description: 'year = 年份(自动规整)' },
		} } },
		outputFormat: { type: 'string', maxLength: 1000, description: '输出格式要求(进系统指令,如「分节小标题 + 要点式,不超过 600 字」)' },
		schoolNote: { type: 'string', maxLength: 1000, description: '流派 / 口径备注(进系统指令)' },
		description: { type: 'string', maxLength: 200 },
		reason: { type: 'string', maxLength: 500 },
	} },
	preview(args){ return { title: `提议新建技能包:${args.name}`, before: '', after: `触发词:${(args.triggers || []).map((t)=>`/${`${t}`.replace(/^\//, '')}`).join(' ')}\n${`${args.promptTemplate || ''}`.slice(0, 300)}\n(只挂提案,采纳前不写入)` }; },
	async run(args, ctx){
		const skill = normalizeSkillPack({ skill: { version: 1, triggers: args.triggers, requires: args.requires || 'any', techniqueKeys: args.techniqueKeys || [], promptTemplate: args.promptTemplate, argsSpec: Array.isArray(args.argsSpec) ? args.argsSpec : [], outputFormat: args.outputFormat || '', schoolNote: args.schoolNote || '', description: args.description || '' } });
		// 模板里用到、参数表里却没有的名字(source / other 是内置变量):如实告诉调用方,不悄悄建一个渲染出来是空的技能
		const declared = new Set((skill ? skill.argsSpec : []).map((a)=>a.name).concat(['source', 'other', 'args']));
		const used = Array.from(new Set((`${args.promptTemplate || ''}`.match(/\{\{\s*([A-Za-z0-9_\u4e00-\u9fa5]+)\s*\}\}/g) || []).map((x)=>x.replace(/[{}\s]/g, ''))));
		const undeclared = used.filter((k)=>!declared.has(k));
		if(undeclared.length){ return { ok: false, code: 'E_ARGS_INVALID', message: `模板里用了没在 argsSpec 里声明的参数:${undeclared.join('、')}(内置可直接用的只有 {{source}} / {{other}})` }; }
		if(!skill || !skill.triggers.length){ return { ok: false, code: 'E_ARGS_INVALID', message: '至少一个触发词' }; }
		const conflicts = triggerConflicts(skill.triggers);
		if(conflicts.length){ return { ok: false, code: 'E_ARGS_INVALID', message: `触发词与内置命令冲突:${conflicts.join('、')}` }; }
		let bundles = [];
		try{ bundles = await listStoreRecords(AI_ANALYSIS_STORES.bundles); }catch(e){ bundles = []; }
		const dup = (bundles || []).find((b)=>b && b.skill && (b.skill.triggers || []).some((t)=>skill.triggers.indexOf(`${t}`.replace(/^\//, '')) >= 0));
		if(dup){ return { ok: false, code: 'E_ARGS_INVALID', message: `触发词已被技能「${dup.name}」使用` }; }
		const r = addProposal({ kind: 'skill-new', title: `${args.name}`.trim(), changes: { name: `${args.name}`.trim(), skill }, reason: args.reason || '', ...meta(ctx) });
		return r.ok ? pending(r, `新建技能包「${args.name}」`) : { ok: false, code: r.code, message: r.message };
	},
};

function personaUnchanged(){ return { ok: true, data: { proposalId: null, status: 'unchanged', changed: false }, summary: '个人口径无变化', message: '给的口径与现在的一致,没有产生提案' }; }
export const proposePersonaTextTool = {
	name: 'propose_persona_text',
	level: 'additive',
	category: 'records',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	outputSchema: OUT,
	description: `提议改写「个人口径」整段文字(流派偏好、术语习惯等;会进入之后每一轮对话):挂到任务中心等用户采纳,采纳后可撤销。只改文字,不动启用开关。${GUIDE}:用户说「把我的口径改成…」时调用。`,
	inputSchema: { type: 'object', additionalProperties: false, required: ['text'], properties: {
		text: { type: 'string', maxLength: PERSONA_TEXT_MAX, description: '新的口径全文(整段替换)' },
		reason: { type: 'string', maxLength: 500 },
	} },
	noChange(args){ return `${readPersona().text || ''}` === `${args.text || ''}` ? personaUnchanged() : null; },
	preview(args){ return { title: '提议改写个人口径', before: `${readPersona().text || ''}`.slice(0, 300), after: `${`${args.text || ''}`.slice(0, 300)}\n(只挂提案,采纳前不写入)` }; },
	async run(args, ctx){
		const cur = `${readPersona().text || ''}`;
		if(cur === `${args.text || ''}`){ return personaUnchanged(); }
		const r = addProposal({ kind: 'persona-text', title: '个人口径', changes: { text: `${args.text || ''}` }, before: { text: cur }, reason: args.reason || '', ...meta(ctx) });
		return r.ok ? pending(r, '改写个人口径') : { ok: false, code: r.code, message: r.message };
	},
};
