// AI 助手·预设读取:输出模版 / 技能包 / 组合 / 个人口径 / 模型分工 / 自动化规则 —— 都是用户在 AI 分析页与进阶页里配好的东西,
// 此前外部客户端只能「提议新建」,读不到现有的(不知道有哪些模版可套、口径现在写的什么、哪个任务用哪个模型)。
// 只读;属私人内容(口径与模版是用户自己写的指令),与对话 / 记忆同受「私人内容可读」门控、只对外部客户端。
// 不回密钥:模型分工只回「档案 id::模型名」这类选择串(与 list_models 的 selection 同形)。
import { AI_ANALYSIS_STORES, listStoreRecords, getStoreRecord } from '../../aiAnalysisStore';
import { isPrivateReadEnabled } from '../../aiAgent/prefs';
import { BUILTIN_SKILLS, normalizeSkillPack } from '../../aiChat/skills';
import { readPersona } from '../../aiChat/persona';
import { readModelRoutes, readRouteOptions, readRouteProfiles, ROUTE_SLOTS, ROUTE_SLOT_META } from '../../aiModelRouting';
import { GUIDE, pageOf, OFFSET_PROP } from './_shared';
import { switchHintText } from '../switchHints';
import { ensureNeutralMatcher, containsNeutral } from '../../scriptNeutralMatch';

export const ASSISTANT_CONFIG_KINDS = ['templates', 'skills', 'combos', 'persona', 'modelRoutes', 'automationRules'];
const clip = (s, n)=>{ const t = `${s === undefined || s === null ? '' : s}`; return t.length > n ? `${t.slice(0, n)}\n[truncated: 剩余 ${t.length - n} 字符]` : t; };
const byUpdated = (a, b)=>`${(b && b.updatedAt) || ''}`.localeCompare(`${(a && a.updatedAt) || ''}`);
// 检索词与被搜文字的比对走繁简都认的单源(不分大小写;与界面简繁档位无关)
const hit = (q, ...texts)=>!q || texts.some((t)=>containsNeutral(`${t || ''}`, q));

async function templates(args, max){
	const all = ((await listStoreRecords(AI_ANALYSIS_STORES.templates)) || []).filter((t)=>t && t.id).sort(byUpdated);
	if(args.id){
		const t = all.find((x)=>`${x.id}` === `${args.id}`) || await getStoreRecord(AI_ANALYSIS_STORES.templates, `${args.id}`);
		if(!t){ return { ok: false, code: 'E_ARGS_INVALID', message: `没有这个模版:${`${args.id}`.slice(0, 80)}` }; }
		let versions = [];
		try{ versions = ((await listStoreRecords(AI_ANALYSIS_STORES.templateVersions)) || []).filter((v)=>v && v.templateId === t.id).map((v)=>({ version: v.version, at: v.createdAt || v.updatedAt || '' })).sort((a, b)=>(Number(b.version) || 0) - (Number(a.version) || 0)).slice(0, 20); }catch(e){ versions = []; }
		return { ok: true, data: { kind: 'templates', item: { id: t.id, name: t.name || '', format: t.format || 'text', text: clip(t.instructionText || t.content, max), jsonSchema: clip(t.jsonSchema, max), exampleInput: clip(t.exampleInput, 4000), exampleOutput: clip(t.exampleOutput, 4000), updatedAt: t.updatedAt || '', versions } }, summary: `模版「${t.name || t.id}」` };
	}
	const pg = pageOf(all.filter((t)=>hit(args.q, t.name, t.instructionText, t.content)), args.limit, args.offset);
	return { ok: true, data: { kind: 'templates', items: pg.rows.map((t)=>({ id: t.id, name: t.name || '', format: t.format || 'text', chars: `${t.instructionText || t.content || ''}`.length, updatedAt: t.updatedAt || '' })), total: pg.total, offset: pg.offset, nextOffset: pg.nextOffset }, summary: `模版 ${pg.rows.length}/共 ${pg.total} 个` };
}

async function bundles(){
	try{ return ((await listStoreRecords(AI_ANALYSIS_STORES.bundles)) || []).filter((b)=>b && b.id).sort(byUpdated); }catch(e){ return []; }
}
const skillRow = (id, name, sk, builtin)=>({ id, name, builtin, triggers: sk.triggers, requires: sk.requires, techniqueKeys: sk.techniqueKeys || [], argsSpec: sk.argsSpec || [], description: sk.description || '' });
async function skills(args, max){
	const all = BUILTIN_SKILLS.map((b)=>({ id: b.id, name: b.name, sk: normalizeSkillPack(b), builtin: true }))
		.concat((await bundles()).map((b)=>({ id: b.id, name: b.name || '', sk: normalizeSkillPack(b), builtin: false }))).filter((x)=>x.sk);
	if(args.id){
		const s = all.find((x)=>`${x.id}` === `${args.id}`);
		if(!s){ return { ok: false, code: 'E_ARGS_INVALID', message: `没有这个技能包:${`${args.id}`.slice(0, 80)}` }; }
		return { ok: true, data: { kind: 'skills', item: { ...skillRow(s.id, s.name, s.sk, s.builtin), promptTemplate: clip(s.sk.promptTemplate, max), outputFormat: s.sk.outputFormat || '', schoolNote: s.sk.schoolNote || '' } }, summary: `技能包「${s.name}」` };
	}
	const pg = pageOf(all.filter((s)=>hit(args.q, s.name, s.sk.description, (s.sk.triggers || []).join(' '))), args.limit, args.offset);
	return { ok: true, data: { kind: 'skills', items: pg.rows.map((s)=>skillRow(s.id, s.name, s.sk, s.builtin)), total: pg.total, offset: pg.offset, nextOffset: pg.nextOffset }, summary: `技能包 ${pg.rows.length}/共 ${pg.total} 个` };
}

// 组合 = 一组默认资料 + 默认模型 + 默认系统提示(+ 默认技法);带 skill 字段的同时是技能包,两边都列
const comboRow = (b)=>({ id: b.id, name: b.name || '', materialIds: Array.isArray(b.defaultMaterialIds) ? b.defaultMaterialIds.slice(0, 50) : [], model: b.defaultModel || '', techniques: Array.isArray(b.defaultTechniqueKeys) ? b.defaultTechniqueKeys.slice(0, 12) : [], systemPromptChars: `${b.defaultSystemPrompt || ''}`.length, isSkill: !!b.skill, updatedAt: b.updatedAt || '' });
async function combos(args, max){
	const all = await bundles();
	if(args.id){
		const b = all.find((x)=>`${x.id}` === `${args.id}`);
		if(!b){ return { ok: false, code: 'E_ARGS_INVALID', message: `没有这个组合:${`${args.id}`.slice(0, 80)}` }; }
		return { ok: true, data: { kind: 'combos', item: { ...comboRow(b), systemPrompt: clip(b.defaultSystemPrompt, max) } }, summary: `组合「${b.name || b.id}」` };
	}
	const pg = pageOf(all.filter((b)=>hit(args.q, b.name, b.defaultSystemPrompt)), args.limit, args.offset);
	return { ok: true, data: { kind: 'combos', items: pg.rows.map(comboRow), total: pg.total, offset: pg.offset, nextOffset: pg.nextOffset }, summary: `组合 ${pg.rows.length}/共 ${pg.total} 个` };
}

function persona(args, max){
	const p = readPersona();
	return { ok: true, data: { kind: 'persona', item: { text: clip(p.text, max), chars: `${p.text || ''}`.length, enabled: p.enabled, memoryInject: p.memoryInject, memoryCapture: p.memoryCapture } },
		summary: `个人口径 ${`${p.text || ''}`.length} 字(${p.enabled ? '已启用' : '未启用'})` };
}

function modelRoutes(){
	const routes = readModelRoutes();
	const options = readRouteOptions();
	const profiles = readRouteProfiles();
	const slots = ROUTE_SLOTS.map((k)=>({ slot: k, label: (ROUTE_SLOT_META[k] && (ROUTE_SLOT_META[k].label || ROUTE_SLOT_META[k].title)) || k, selection: routes[k] || '', ...(options[k] ? { options: options[k] } : {}) }));
	return { ok: true, data: { kind: 'modelRoutes', items: slots, activeProfile: profiles.active || '', profiles: Object.keys(profiles.profiles || {}) },
		summary: `模型分工:${slots.filter((s)=>s.selection).length}/${slots.length} 项指定了模型` };
}

async function automationRules(args){
	const [{ listRules, ruleWontFire }, { isAutomationEnabled }] = await Promise.all([import('../../aiAgent/automation/ruleStore'), import('../../aiAgent/prefs')]);
	let rules = [];
	try{ rules = (await listRules()) || []; }catch(e){ rules = []; }
	const pg = pageOf(rules.filter((r)=>hit(args.q, r.name, r.event)), args.limit, args.offset);
	const rows = pg.rows.map((r)=>{ const dead = ruleWontFire(r); return { id: r.id, name: r.name, event: r.event, enabled: r.enabled === true, actions: (r.actions || []).map((a)=>`${a.type}`), cooldownMs: r.cooldownMs, lastFiredAt: r.lastFiredAt || '', ...(dead ? { wontFire: dead.reason } : {}) }; });
	return { ok: true, data: { kind: 'automationRules', enabled: typeof isAutomationEnabled === 'function' ? !!isAutomationEnabled() : false, items: rows, total: pg.total, offset: pg.offset, nextOffset: pg.nextOffset }, summary: `自动化规则 ${rows.length}/共 ${pg.total} 条` };
}

// 套用一个组合:回它的默认资料 / 默认模型 / 默认系统提示 / 默认技法(run_analysis 与 start_conversation 共用;找不到回 null)
export async function readCombo(id){
	const b = (await bundles()).find((x)=>`${x.id}` === `${id}`);
	if(!b){ return null; }
	return { id: b.id, name: b.name || '', materialIds: Array.isArray(b.defaultMaterialIds) ? b.defaultMaterialIds.filter((x)=>typeof x === 'string' && x).slice(0, 8) : [],
		model: `${b.defaultModel || ''}`, systemPrompt: `${b.defaultSystemPrompt || ''}`.slice(0, 8000), techniques: Array.isArray(b.defaultTechniqueKeys) ? b.defaultTechniqueKeys.filter((x)=>typeof x === 'string' && x).slice(0, 12) : [] };
}

const HANDLERS = { templates, skills, combos, persona, modelRoutes, automationRules };

export const listAssistantConfigTool = {
	name: 'list_assistant_config',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['mcp'],
	enabled: ()=>isPrivateReadEnabled(),
	disabledHint: ()=>switchHintText('privateRead'),
	outputSchema: { type: 'object', required: ['kind'], properties: { kind: { type: 'string' }, items: { type: 'array', items: { type: 'object' } }, item: { type: 'object' }, total: { type: 'integer' }, nextOffset: { type: ['integer', 'null'] } } },
	description: `读用户在星阙配好的 AI 预设(私人内容,需开「私人内容可读」):templates 输出模版(id 可传给 run_analysis / start_conversation 的 templateId)· skills 技能包(内置 + 自建;id 传 skill)· combos 组合(默认资料 + 默认模型 + 默认系统提示;id 传 comboId)· persona 个人口径现在的全文与开关 · modelRoutes 各类任务分别用哪个模型 · automationRules 自动化规则。给 id 读那一条的全文(模版 / 技能包 / 组合)。不含任何密钥。${GUIDE}:要套用户已有的模版 / 组合、或提议改口径前先看现状时调用。`,
	inputSchema: { type: 'object', additionalProperties: false, required: ['kind'], properties: {
		kind: { type: 'string', enum: ASSISTANT_CONFIG_KINDS },
		id: { type: 'string', maxLength: 80, description: '读这一条的全文(templates / skills / combos)' },
		query: { type: 'string', maxLength: 60, description: '按名称 / 正文关键词筛(列表时)' },
		limit: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
		offset: OFFSET_PROP,
		maxChars: { type: 'integer', minimum: 500, maximum: 60000, default: 12000, description: '全文类字段的长度上限' },
	} },
	async run(args){
		const fn = HANDLERS[args.kind];
		if(!fn){ return { ok: false, code: 'E_ARGS_INVALID', message: `kind 只能是 ${ASSISTANT_CONFIG_KINDS.join(' / ')}` }; }
		await ensureNeutralMatcher();
		return fn({ ...args, q: `${args.query || ''}`.trim(), limit: args.limit || 30 }, args.maxChars || 12000);
	},
};

export default listAssistantConfigTool;
