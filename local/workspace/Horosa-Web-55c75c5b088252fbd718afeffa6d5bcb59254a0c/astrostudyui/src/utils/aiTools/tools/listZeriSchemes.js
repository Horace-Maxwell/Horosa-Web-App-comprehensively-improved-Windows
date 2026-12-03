// AI 助手·择日方案与最近择时:读各择日页「保存方案 / 载入方案▾ / 最近择时」同一份存储(schemeStore 各流派实例),只读。
// 方案里的条件树可直接作 search_election(天星)/ search_zeri(各流派)的 conditions 复用;保存 / 改名 / 删除留在页面里由用户做。
import { GUIDE, pageOf, OFFSET_PROP } from './_shared';
import { SCHEME_MAX, sameSchemeIdentity, schemeIdentityName } from '../../../divination/zeri/schemeIdentity';
import { QIZHENG_ZERI_LEGACY_SAVED } from '../../../divination/zeri/zeriPageCalibre';

export const ZERI_SCHEME_SCHOOLS = ['tianxing', 'huangli', 'bazi', 'ziwei', 'liureng', 'taiyi', 'qimen', 'qizheng', 'india', 'sanshi'];
async function storeOf(school){
	const m = await import('../../../divination/zeri/schemeStore');
	if(school === 'tianxing'){ return { listSchemes: m.listSchemes, listHistory: m.listHistory, saveScheme: m.saveScheme }; }
	return m[`${school}ZeriSchemeStore`] || null;
}
// 缺省口径改过向的键:改向之前存的方案里没有这一项,页面载入时按当时实际用的那一档补(zeriOptionDefaults.withFullDefaults 的 legacySaved);
// 交回 search_zeri 重扫也要补同一档,否则会按新出厂值扫,与页面载入同一份方案时口径相反(如七政择日的罗计南北)
const LEGACY_SAVED_BY_SCHOOL = { qizheng: QIZHENG_ZERI_LEGACY_SAVED };
// 方案 / 最近择时存下的工作台参数(下划线开头的是内部态,如解析好的本命)与本命摘要:原样回给 search_zeri 的 options / natal* 复用
const optionsOf = (config, school)=>{
	const o = config && typeof config === 'object' && config.options && typeof config.options === 'object' ? config.options : null;
	if(!o){ return undefined; }
	const out = {};
	Object.keys(o).forEach((k)=>{ const v = o[k]; if(k[0] !== '_' && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')){ out[k] = v; } });
	const legacy = LEGACY_SAVED_BY_SCHOOL[school];
	if(legacy){ Object.keys(legacy).forEach((k)=>{ if(!Object.prototype.hasOwnProperty.call(o, k)){ out[k] = legacy[k]; } }); }
	return Object.keys(out).length ? out : undefined;
};
// 方案里存着、却交不回 search_zeri 的页面口径(如太乙的流派六轴是一整个对象):如实列出名字,
// 不再一声不响地丢掉 —— 用方案的条件交回时,这几项按出厂口径扫,结果可能与当时在页面上不同
const notReplayableOf = (config)=>{
	const o = config && typeof config === 'object' && config.options && typeof config.options === 'object' ? config.options : null;
	if(!o){ return undefined; }
	const keys = Object.keys(o).filter((k)=>k[0] !== '_' && o[k] !== null && typeof o[k] === 'object');
	return keys.length ? keys : undefined;
};
const rowOptions = (config, school)=>{
	const op = optionsOf(config, school);
	const nr = notReplayableOf(config);
	return { ...(op ? { options: op } : {}), ...(nr ? { optionsNotReplayable: nr, optionsNote: `页面口径 ${nr.join('、')} 交不回 search_zeri,用这套条件重扫时按出厂口径` } : {}) };
};
const natalOf = (config)=>{
	const c = config && typeof config === 'object' ? config : {};
	const n = c.natalInput && typeof c.natalInput === 'object' && c.natalInput.date ? c.natalInput : null;   // 没填出生日期的是空表单
	const label = c.natal && typeof c.natal === 'object' && c.natal.label ? `${c.natal.label}`.slice(0, 80) : '';
	if(!n && !label){ return undefined; }
	const out = {};
	if(n){ ['date', 'time', 'zone', 'gender', 'cid', 'name'].forEach((k)=>{ if(n[k] !== undefined && n[k] !== null && n[k] !== ''){ out[k] = typeof n[k] === 'string' ? n[k].slice(0, 60) : n[k]; } }); }
	if(label){ out.label = label; }
	return Object.keys(out).length ? out : undefined;
};
const brief = (cfg)=>{
	const c = cfg && typeof cfg === 'object' ? cfg : {};
	const inner = c.cfg && typeof c.cfg === 'object' ? c.cfg : c;
	const out = {};
	['start', 'end', 'startDate', 'endDate', 'place', 'pos', 'zone', 'gpsLat', 'gpsLon', 'hsys', 'zodiacal', 'siderealAyanamsa'].forEach((k)=>{ if(inner[k] !== undefined && inner[k] !== null && inner[k] !== ''){ out[k] = inner[k]; } });
	return out;
};

export default {
	name: 'list_zeri_schemes',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	description: `列某个择日页用户保存的方案与最近择时(与择日页「载入方案▾ / 最近择时」同一份):方案名、保存时间、条件树、起止与地点等口径摘要。条件树可直接作 search_election(school=tianxing)/ search_zeri 的 conditions 复用;保存 / 改名 / 删除方案请用户在择日页里做。${GUIDE}:用户说「按我上次那个方案再搜一遍」时调用。`,
	inputSchema: { type: 'object', additionalProperties: false, required: ['school'], properties: {
		school: { type: 'string', enum: ZERI_SCHEME_SCHOOLS, description: 'tianxing = 天星择日;其余 = 各流派择日页' },
		history: { type: 'boolean', default: true, description: '同时列最近择时(搜索历史)' },
		limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
		offset: OFFSET_PROP,
	} },
	outputSchema: { type: 'object', required: ['schemes'], properties: { schemes: { type: 'array', items: { type: 'object', required: ['id', 'name'] } }, history: { type: 'array' }, school: { type: 'string' },
		total: { type: 'integer' }, nextOffset: { type: ['integer', 'null'] }, historyTotal: { type: 'integer' }, historyNextOffset: { type: ['integer', 'null'] } } },
	async run(args){
		const st = await storeOf(args.school);
		if(!st){ return { ok: false, code: 'E_ARGS_INVALID', message: `没有这个择日页的方案存储:${args.school}` }; }
		const limit = args.limit || 20;
		// 方案与最近择时用同一个 offset 各翻各的(两张表各回各的总数与下一页)
		const sp = pageOf(st.listSchemes() || [], limit, args.offset);
		const schemes = sp.rows.map((s)=>({ id: s.id, name: s.name, savedAt: s.savedAt, conditions: s.tree || null, calibre: brief(s.config), ...rowOptions(s.config, args.school), ...(natalOf(s.config) ? { natal: natalOf(s.config) } : {}) }));
		const hp = args.history === false ? null : pageOf(st.listHistory() || [], limit, args.offset);
		const history = hp ? hp.rows.map((h)=>({ at: h.at, conditions: h.tree || null, calibre: brief(h.config), ...rowOptions(h.config, args.school), ...(natalOf(h.config) ? { natal: natalOf(h.config) } : {}) })) : undefined;
		return { ok: true, data: { school: args.school, schemes, total: sp.total, offset: sp.offset, nextOffset: sp.nextOffset, ...(history ? { history, historyTotal: hp.total, historyNextOffset: hp.nextOffset } : {}) },
			summary: `方案 ${schemes.length}/共 ${sp.total} 个${history ? ` · 最近择时 ${history.length}/共 ${hp.total} 次` : ''}` };
	},
};

// 把一套择日条件存成方案(与择日页「保存方案」同一份存储):只新增 —— 页面上同名再存是覆盖,这里同名即拒;方案已满也拒(页面满了会挤掉最旧的)。
// 存下的方案用户在择日页「载入方案▾」里能直接用;改名 / 删除留给用户在页面里做。
export const SAVE_SCHEME_MAX_CHARS = 30000;
export const saveZeriSchemeTool = {
	name: 'save_zeri_scheme',
	level: 'additive',
	category: 'records',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	outputSchema: { type: 'object', required: ['id', 'name', 'school'], properties: { id: { type: 'string' }, name: { type: 'string' }, school: { type: 'string' }, total: { type: 'integer' } } },
	description: `把一套择日条件存成某个择日页的方案(与择日页「保存方案」同一份,用户之后在「载入方案▾」里可直接用):给方案名与条件树(与 search_election / search_zeri 的 conditions 同一结构),可带起止、地点等口径。只新增:已有同名方案时不覆盖(换个名字),方案已满时不挤掉旧的。${GUIDE}:用户说「把这套条件存成方案」时调用。`,
	inputSchema: { type: 'object', additionalProperties: false, required: ['school', 'name', 'conditions'], properties: {
		school: { type: 'string', enum: ZERI_SCHEME_SCHOOLS, description: 'tianxing = 天星择日;其余 = 各流派择日页' },
		name: { type: 'string', minLength: 1, maxLength: 40 },
		conditions: { type: 'object', additionalProperties: true, description: '条件树(与 search_election / search_zeri 的 conditions 同;list_election_conditions / list_zeri_conditions 查可用的条件类)' },
		calibre: { type: 'object', additionalProperties: true, description: '口径(可选):start / end 起止、place / pos 地点、zone、gpsLat / gpsLon、hsys、zodiacal、siderealAyanamsa —— 与 list_zeri_schemes 回的 calibre 同名' },
	} },
	preview(args){ return { title: `存成择日方案:${args.name}`, before: '', after: `${args.school} · 条件树 ${JSON.stringify(args.conditions || {}).length} 字符` }; },
	async run(args){
		const st = await storeOf(args.school);
		if(!st || typeof st.saveScheme !== 'function'){ return { ok: false, code: 'E_ARGS_INVALID', message: `没有这个择日页的方案存储:${args.school}` }; }
		const name = schemeIdentityName(args.name);
		if(!name){ return { ok: false, code: 'E_ARGS_INVALID', message: '方案名不能为空' }; }
		const tree = args.conditions;
		if(!tree || typeof tree !== 'object' || Array.isArray(tree)){ return { ok: false, code: 'E_ARGS_INVALID', message: 'conditions 要是一棵条件树(对象)' }; }
		let size = 0;
		try{ size = JSON.stringify(tree).length + JSON.stringify(args.calibre || {}).length; }catch(e){ size = SAVE_SCHEME_MAX_CHARS + 1; }
		if(size > SAVE_SCHEME_MAX_CHARS){ return { ok: false, code: 'E_ARGS_INVALID', message: `方案太大(${size} 字符,上限 ${SAVE_SCHEME_MAX_CHARS})` }; }
		const cur = st.listSchemes() || [];
		if(cur.some((x)=>sameSchemeIdentity(x, { name }))){ return { ok: false, code: 'E_ARGS_INVALID', message: `已有同名方案「${name}」:换个名字(这里只新增,不覆盖已有的)` }; }
		if(cur.length >= SCHEME_MAX){ return { ok: false, code: 'E_LIMIT', message: `这个择日页的方案已满(${SCHEME_MAX} 个):请用户先在择日页删掉不用的` }; }
		// 口径只收认识的那几项,写进方案的 cfg(载入时页面把它叠在当前设置上;没写的项不动)
		const c = args.calibre && typeof args.calibre === 'object' ? args.calibre : {};
		const cfg = {};
		['start', 'end', 'startDate', 'endDate', 'place', 'pos', 'zone', 'gpsLat', 'gpsLon', 'hsys', 'zodiacal', 'siderealAyanamsa'].forEach((k)=>{ if(c[k] !== undefined && c[k] !== null && c[k] !== ''){ cfg[k] = c[k]; } });
		const r = st.saveScheme(name, Object.keys(cfg).length ? { cfg } : {}, tree);
		if(!r || !r.ok){ return { ok: false, code: 'E_STORE_QUOTA', message: `方案没存上:${(r && r.msg) || ''}` }; }
		const after = st.listSchemes() || [];
		if(!after.some((x)=>x && x.id === r.id)){ return { ok: false, code: 'E_STORE_QUOTA', message: '本地存储写不进,方案没存上' }; }
		return { ok: true, data: { id: r.id, name, school: args.school, total: after.length }, summary: `择日方案「${name}」`, message: `已存成择日方案「${name}」(在择日页「载入方案▾」里可用;不要的在择日页删)`, undo: { kind: 'none' } };
	},
};
