// 各流派择日搜索(黄历 / 八字 / 紫微 / 六壬 / 太乙 / 奇门 / 七政 / 印度):列条件类 / 在时间段里搜满足条件树的区间 / 判读单一时刻。
// 与各择日页同一注册表、同一编译、同一扫描引擎;口径与各择日页同一构参(工作台出厂参数;紫微 / 八字另读技法页设置,回包 calibre 写明);本命可选(命盘档案或出生时间)。只读、不写任何记录。
// 天星择日仍用 search_election(条件与口径不同)。条件树写法与 search_election 相同。
import { GUIDE, RECORD_ID_PATTERN } from './_shared';
import { splitDateTime, geoOf, compileAgentTreeWith, listConditionSpecsOf, TREE_SCHEMA, catalogView, CATALOG_FIELDS_SCHEMA, CATALOG_BRIEF_HINT, pagingHints } from './searchElection';
import { resolveZone } from '../normalize/zone';
import { geoPairToRecordFields } from '../normalize/geoCompass';
import { buildZeriRowExplainLines } from '../../../divination/zeri/zeriExplainText';
import { runSegmentedRemoteScan } from '../../../divination/zeri/scanOrchestrator';
import { wallTextToMs, nonexistentWallDateMessage } from '../../../divination/zeri/hourlyScanEngine';
import { getLocalChart } from '../../localcharts';
import { ZERI_SCHOOLS, ZERI_UNSUPPORTED, ZERI_AI_MAX_SPAN_DAYS, zeriSchoolMeta, loadZeriSchool, natalArgsOfRecord, natalFromBirth, remotePayloadOf, normalizeRemoteRows, ZERI_PARAM_SCHOOLS, loadZeriParamFields, zeriParamCatalog, applyZeriOptions, zeriOptionsCalibre } from '../zeriSchools';

export const ZERI_RESULT_MAX = 200;
const SCHOOL_ENUM = ZERI_SCHOOLS.concat(Object.keys(ZERI_UNSUPPORTED));
const SCHOOL_SCHEMA = { type: 'string', enum: SCHOOL_ENUM, description: `流派:${ZERI_SCHOOLS.map((k)=>`${k}=${zeriSchoolMeta(k).label}`).join(' / ')}` };
const WHERE = {
	place: { type: 'string', maxLength: 80, description: '地名(离线解析);与 gpsLat/gpsLon 二选一;黄历择日不需要' },
	gpsLat: { type: 'number', minimum: -90, maximum: 90 },
	gpsLon: { type: 'number', minimum: -180, maximum: 180 },
	zone: { type: 'string', pattern: '^[+-]\\d{2}:\\d{2}$', description: '缺省按地点与日期推算' },
};
const NATAL = {
	natalRecordId: { type: 'string', pattern: RECORD_ID_PATTERN, maxLength: 80, description: '用事人命盘档案 id(八字 / 紫微 / 六壬 / 三式择日可选;解锁本命类条件)' },
	natalBirth: { type: 'string', maxLength: 30, description: '或直接给用事人出生时间 YYYY-MM-DD HH:mm(与 natalRecordId 二选一)' },
	natalGender: { type: 'string', enum: ['male', 'female'] },
	indiaNatal: { type: 'object', additionalProperties: false, properties: { moonNak: { type: 'integer', minimum: 1, maximum: 27 }, moonSign: { type: 'integer', minimum: 1, maximum: 12 } }, description: '印度择日的本命月宿(1-27)/ 月座(1-12),塔拉力 / 月力条件要用' },
};
const OPTIONS = {
	options: { type: 'object', additionalProperties: true, maxProperties: 24, description: `只对这一次的工作台扫描参数(与择日页工作台同一份字段与可选值;${ZERI_PARAM_SCHOOLS.join(' / ')} 有,list_zeri_conditions 回的 params 列出键、出厂值与可选值;list_zeri_schemes 回的方案 options 可原样复用)。不改页面保存的值;认不出的键、不在可选值里的值逐项写进 ignoredOptions` },
};
// 回包里如实写出本次用上的 / 没用上的工作台参数(没给就不写)
const optionEcho = (p)=>({ ...(p.appliedOptions && Object.keys(p.appliedOptions).length ? { appliedOptions: p.appliedOptions } : {}), ...(p.ignoredOptions && p.ignoredOptions.length ? { ignoredOptions: p.ignoredOptions } : {}) });
const unsupported = (school)=>({ ok: false, code: 'E_ARGS_INVALID', message: ZERI_UNSUPPORTED[school] || `不支持的流派:${school}` });

export async function prepareZeriSearch(args, t0, t1){
	const sch = await loadZeriSchool(args.school);
	if(!sch){ return { error: unsupported(args.school) }; }
	let compiled;
	let ui;
	try{ ({ ui, compiled } = compileAgentTreeWith(sch.registry, sch.compile, args.conditions, 'list_zeri_conditions')); }
	catch(e){ return { error: { ok: false, code: 'E_ARGS_INVALID', message: `条件树无效:${e && e.message ? e.message : e}` } }; }
	const dateStr = t0.date.replace(/\//g, '-');
	let geo = { zone: '+08:00' };
	if(sch.needsPlace){
		const g = await geoOf(args, dateStr);
		if(g.error){ return { error: g.error }; }
		const rec = geoPairToRecordFields(g.gpsLat, g.gpsLon);
		const zone = args.zone || resolveZone({ gpsLat: g.gpsLat, gpsLon: g.gpsLon, dateStr }).zone || '+08:00';
		geo = { zone, lon: rec.lon, lat: rec.lat, gpsLon: g.gpsLon, gpsLat: g.gpsLat, ad: 1, pos: g.pos || '' };
	}
	let options = { ...(typeof sch.defaults === 'function' ? sch.defaults() : {}) };
	// 本次指定的工作台参数:按工作台同一份字段校验后叠在出厂口径上(紫微 / 奇门 / 黄历没有工作台参数,给了如实回报)
	let appliedOptions = {};
	let ignoredOptions = [];
	let optionsCalibre = '';
	if(args.options && typeof args.options === 'object' && Object.keys(args.options).length){
		const fields = await loadZeriParamFields(args.school);
		if(!fields){
			ignoredOptions = Object.keys(args.options).map((k)=>({ key: k, reason: args.school === 'qimen' ? '奇门择日的口径就是奇门页的排盘设置(用 set_settings facet=page page=dunjia 改),没有工作台参数' : `${sch.label}没有工作台参数` }));
		}else{
			const r = applyZeriOptions(fields, options, args.options);
			options = typeof sch.afterOptions === 'function' ? sch.afterOptions(r.options, r.applied) : r.options;
			appliedOptions = r.applied; ignoredOptions = r.ignored;
			optionsCalibre = zeriOptionsCalibre(fields, r.applied);
		}
	}
	// 本命:只对认本命的三家;解析不出就照无本命搜(本命类条件会不成立),并如实说明
	let natalLabel = '';
	if(sch.natal === true && typeof sch.resolveNatal === 'function' && (args.natalRecordId || args.natalBirth)){
		let nArgs = null;
		if(args.natalRecordId){
			const rec = getLocalChart(args.natalRecordId);
			if(!rec){ return { error: { ok: false, code: 'E_RECORD_NOT_FOUND', message: `没有这张命盘:${`${args.natalRecordId}`.slice(0, 80)}` } }; }
			nArgs = natalArgsOfRecord(rec);
		}else{
			nArgs = natalFromBirth(args.natalBirth, args.zone || geo.zone, args.natalGender === 'female' ? 0 : 1);
		}
		const natal = nArgs ? (sch.natalUsesOptions ? sch.resolveNatal(nArgs, options) : sch.resolveNatal(nArgs)) : null;
		if(!natal){ return { error: { ok: false, code: 'E_ARGS_INVALID', message: '用事人本命解析失败(出生时间需写成 YYYY-MM-DD HH:mm)' } }; }
		options._natal = natal;
		natalLabel = `${natal.label || ''}`;
	}
	const cfg = { startDate: dateStr, startTime: t0.time.slice(0, 5), endDate: t1.date.replace(/\//g, '-'), endTime: t1.time.slice(0, 5) };
	// 所用口径如实写进回包(与择日页同一构参;紫微 / 八字读你的技法页设置)
	let calibre = '';
	try{ calibre = typeof sch.calibreOf === 'function' ? `${sch.calibreOf(options) || ''}` : ''; }catch(e){ calibre = ''; }
	if(!calibre){ calibre = args.school === 'qimen' ? '奇门页的排盘设置' : '工作台出厂参数'; }
	if(optionsCalibre){ calibre = `${calibre};${optionsCalibre}`; }
	return { sch, compiled, ui, geo, options, cfg, natalLabel, calibre, appliedOptions, ignoredOptions };
}

export const listZeriConditionsTool = {
	name: 'list_zeri_conditions',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	outputSchema: { type: 'object', required: ['school', 'types'], properties: { school: { type: 'string' }, label: { type: 'string' }, granularity: { type: 'string' }, maxSpanDays: { type: 'integer' }, types: { type: 'array', items: { type: 'object', required: ['type', 'label'] } }, view: { type: 'string' } } },
	description: `某一流派择日(黄历 / 八字 / 紫微 / 六壬 / 太乙 / 奇门 / 七政 / 印度)可用的条件类:中文名、缺省参数、各参数取值。写 search_zeri 的条件树前先查这里;缺省回简表(类键 / 中文名 / 分类 / 参数名),各参数取值范围按 type 单查或 fields:'full'。只关心一类时给 type。天星择日用 list_election_conditions。${GUIDE}:用户要求按某流派择日时调用。`,
	inputSchema: { type: 'object', additionalProperties: false, required: ['school'], properties: { school: SCHOOL_SCHEMA, type: { type: 'string', maxLength: 40 }, fields: CATALOG_FIELDS_SCHEMA } },
	async run(args){
		const sch = await loadZeriSchool(args.school);
		if(!sch){ return unsupported(args.school); }
		const types = listConditionSpecsOf(sch.registry, args.type);
		if(args.type && !types.length){ return { ok: false, code: 'E_ARGS_INVALID', message: `${sch.label}没有这个条件类:${`${args.type}`.slice(0, 40)}` }; }
		const view = catalogView(types, args);
		const brief = view !== types;
		const fields = await loadZeriParamFields(args.school);
		const params = fields ? zeriParamCatalog(fields, typeof sch.defaults === 'function' ? sch.defaults() : {}) : undefined;
		return { ok: true, data: { school: args.school, label: sch.label, granularity: sch.granularity, maxSpanDays: sch.maxSpanDays, types: view, view: brief ? 'brief' : 'full', ...(params ? { params } : {}) }, summary: `${sch.label}条件 ${types.length} 类${brief ? `(${CATALOG_BRIEF_HINT})` : ''}` };
	},
};

// 时间段检查 + 构参 + 扫描(search_zeri 与 save_zeri_case 同一段):回 { p, rows, engineTruncated, t0, t1 } | { error }
export async function scanZeriRows(args, ctx){
	const report = ctx && typeof ctx.progress === 'function' ? ctx.progress : null;
	const t0 = splitDateTime(args.start, '00:00:00');
	const t1 = splitDateTime(args.end, '23:59:59');
	if(!t0 || !t1){ return { error: { ok: false, code: 'E_ARGS_INVALID', message: 'start / end 需写成 YYYY-MM-DD 或 YYYY-MM-DD HH:mm' } }; }
	const missing = nonexistentWallDateMessage(t0.date, t1.date);
	if(missing){ return { error: { ok: false, code: 'E_ARGS_INVALID', message: missing } }; }
	// 跨度在民用历墙钟轴上量(与扫描引擎同轴:1582 以前儒略历、跨改历不多算 10 天)
	const span = (wallTextToMs(t1.date.replace(/\//g, '-')) - wallTextToMs(t0.date.replace(/\//g, '-'))) / 86400e3;
	const cap = ZERI_AI_MAX_SPAN_DAYS[args.school];
	if(!Number.isFinite(span) || span < 0){ return { error: { ok: false, code: 'E_ARGS_INVALID', message: '时间范围无效:结束须晚于起始' } }; }
	if(cap && span > cap){ return { error: { ok: false, code: 'E_ARGS_INVALID', message: `跨度 ${Math.ceil(span)} 天超过这一流派一次搜索的上限 ${cap} 天,请缩小范围分段搜` } }; }
	const p = await prepareZeriSearch(args, t0, t1);
	if(p.error){ return { error: p.error }; }
	const { sch, compiled, geo, options, cfg } = p;
	const onProgress = report ? (x)=>{ try{ report(x.done, x.total, `已扫 ${x.done}/${x.total},命中 ${x.hits || 0} 个区间`); }catch(e){ /* 进度失败不影响搜索 */ } } : undefined;
	let rows = [];
	let engineTruncated = false;
	try{
		if(sch.granularity === 'remote'){
			const out = await runSegmentedRemoteScan({ payload: remotePayloadOf(args.school, cfg, geo, options, compiled, args.indiaNatal), fetchFn: sch.fetchScan, signal: ctx && ctx.signal, onProgress });
			rows = normalizeRemoteRows(out.intervals); engineTruncated = !!out.truncated;
		}else if(sch.granularity === 'day'){
			const out = await sch.scan({ cfg, tree: compiled, signal: ctx && ctx.signal, onProgress });
			rows = out.intervals || []; engineTruncated = !!out.truncated;
		}else{
			const out = await sch.scan({ cfg, geoParams: { zone: geo.zone, lon: geo.lon, lat: geo.lat, gpsLon: geo.gpsLon, gpsLat: geo.gpsLat, ad: 1, gender: 1 }, options, tree: compiled, signal: ctx && ctx.signal, onProgress });
			rows = out.intervals || []; engineTruncated = !!out.truncated;
		}
	}catch(e){
		if(e && e.name === 'AbortError'){ return { error: { ok: false, code: 'E_ABORTED', message: '本次择日搜索已被停止' } }; }
		const msg = e && e.message ? e.message : `${e}`;
		const backend = sch.granularity === 'remote' && /未运行|fetch|Failed|ECONN|network|超时/i.test(msg);
		return { error: backend ? { ok: false, code: 'E_CAST_BACKEND_FAILED', message: `择日搜索没算出来:${msg}`, retryable: true } : { ok: false, code: 'E_ARGS_INVALID', message: msg } };
	}
	return { p, rows, engineTruncated, t0, t1 };
}

// 某一刻的判读(explain_zeri 与 save_zeri_case 同一段):同步引擎直算;本机服务的两家(七政 / 印度)异步取
export async function explainZeriAt(args, p, t, ctx){
	const { sch, compiled, geo, options, cfg } = p;
	if(sch.granularity === 'remote'){ return sch.fetchExplain({ ...remotePayloadOf(args.school, cfg, geo, options, compiled, args.indiaNatal), t }, { signal: ctx && ctx.signal }); }
	if(sch.granularity === 'day'){ return sch.explain({ tree: compiled, t }); }
	return sch.explain({ geoParams: { zone: geo.zone, lon: geo.lon, lat: geo.lat, gpsLon: geo.gpsLon, gpsLat: geo.gpsLat, ad: 1, gender: 1 }, options, tree: compiled, t });
}

export const searchZeriTool = {
	name: 'search_zeri',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	timeoutMs: 180000,
	outputSchema: {
		type: 'object', required: ['school', 'intervals', 'total', 'truncated'],
		properties: { school: { type: 'string' }, intervals: { type: 'array', items: { type: 'object', required: ['start', 'end'] } }, total: { type: 'integer' }, truncated: { type: 'boolean' }, nextOffset: { type: 'integer' }, offset: { type: 'integer' }, engineTruncated: { type: 'boolean' }, place: { type: 'string' }, zone: { type: 'string' }, natal: { type: 'string' }, calibre: { type: 'string' } },
	},
	description: `按某一流派择日:在 [start, end] 内搜满足条件树的时间区间(黄历按日;八字 / 紫微 / 六壬 / 太乙 / 奇门按时,一次最长一年;三式(六壬 / 奇门 / 太乙条件混排)按时,最长半年;七政 / 印度经本机服务,最长约 5 年),不写入任何记录。口径与该流派择日页同一构参:工作台出厂参数,紫微再加你的紫微设置、八字再加八字页的南半球月令 / 命宫起法(奇门 = 你在奇门页设的排盘设置;三式 = 三式页出厂口径),回包 calibre 写明所用口径;八字 / 紫微 / 六壬 / 三式可带用事人本命。返回区间与安全取样时刻 pick;再用 explain_zeri 看某一刻每个条件为何成立。${GUIDE}:用户要求按八字 / 紫微 / 黄历等挑日子时调用;条件类先用 list_zeri_conditions 查。`,
	inputSchema: {
		type: 'object', additionalProperties: false, required: ['school', 'start', 'end', 'conditions'],
		properties: {
			school: SCHOOL_SCHEMA,
			start: { type: 'string', maxLength: 20, description: 'YYYY-MM-DD 或 YYYY-MM-DD HH:mm' },
			end: { type: 'string', maxLength: 20, description: 'YYYY-MM-DD 或 YYYY-MM-DD HH:mm' },
			conditions: TREE_SCHEMA,
			...WHERE,
			...NATAL,
			...OPTIONS,
			limit: { type: 'integer', minimum: 1, maximum: ZERI_RESULT_MAX, default: 50 },
			offset: { type: 'integer', minimum: 0, maximum: 100000, default: 0, description: '从第几个区间起回(翻页用;上一次回包的 nextOffset)' },
		},
	},
	async run(args, ctx){
		const sc = await scanZeriRows(args, ctx);
		if(sc.error){ return sc.error; }
		const { p, rows, engineTruncated } = sc;
		const { sch, geo } = p;
		const limit = args.limit || 50;
		const pickRow = (r)=>{
			const o = { start: r.start, end: r.end };
			['pick', 'pickEnd', 'badge', 'pillarText', 'mingText', 'juText', 'keTi', 'sanchuan', 'days'].forEach((k)=>{ if(r[k] !== undefined && r[k] !== null && r[k] !== ''){ o[k] = r[k]; } });
			if(Number.isFinite(r.durationMin)){ o.durationMin = r.durationMin; }
			return o;
		};
		const offset = args.offset || 0;
		const more = rows.length > offset + limit;
		return {
			ok: true,
			data: { school: args.school, intervals: rows.slice(offset, offset + limit).map(pickRow), total: rows.length, truncated: more, ...(more ? { nextOffset: offset + limit } : {}), ...(offset ? { offset } : {}), engineTruncated, place: geo.pos || '', zone: geo.zone, calibre: p.calibre, ...(p.natalLabel ? { natal: p.natalLabel } : {}), ...optionEcho(p) },
			summary: `${sch.label}命中 ${rows.length} 个区间${engineTruncated ? '(引擎已截断)' : ''}`,
			...pagingHints(more, offset + limit, !!engineTruncated),
		};
	},
};

export const explainZeriTool = {
	name: 'explain_zeri',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	timeoutMs: 60000,
	outputSchema: { type: 'object', required: ['pass', 'lines'], properties: { pass: { type: 'boolean' }, lines: { type: 'array', items: { type: 'string' } }, time: { type: 'string' }, calibre: { type: 'string' } } },
	description: `某一流派择日判读:给一个时刻与同一棵条件树,逐条说明每个条件在该刻是否成立(与择日页「详情」同一判读)。时刻通常取 search_zeri 返回区间的 pick。${GUIDE}:用户问某一刻为什么合 / 不合时调用。`,
	inputSchema: {
		type: 'object', additionalProperties: false, required: ['school', 'time', 'conditions'],
		properties: { school: SCHOOL_SCHEMA, time: { type: 'string', maxLength: 20, description: 'YYYY-MM-DD HH:mm(黄历只看日期)' }, conditions: TREE_SCHEMA, ...WHERE, ...NATAL, ...OPTIONS },
	},
	async run(args, ctx){
		const at = splitDateTime(args.time, '12:00:00');
		if(!at){ return { ok: false, code: 'E_ARGS_INVALID', message: 'time 需写成 YYYY-MM-DD HH:mm' }; }
		const missingAt = nonexistentWallDateMessage(at.date);
		if(missingAt){ return { ok: false, code: 'E_ARGS_INVALID', message: missingAt }; }
		const p = await prepareZeriSearch(args, at, at);
		if(p.error){ return p.error; }
		const { sch, ui, cfg } = p;   // p.calibre 随回包
		const t = `${cfg.startDate} ${at.time.slice(0, 5)}`;
		let res;
		try{
			res = await explainZeriAt(args, p, t, ctx);
		}catch(e){
			return { ok: false, code: sch.granularity === 'remote' ? 'E_CAST_BACKEND_FAILED' : 'E_ARGS_INVALID', message: `判读没算出来:${e && e.message ? e.message : e}`, ...(sch.granularity === 'remote' ? { retryable: true } : {}) };
		}
		if(!res || res.err || !res.tree){ return { ok: false, code: 'E_ARGS_INVALID', message: `这一刻判读不了(${(res && res.err) || '无结果'})` }; }
		const summary = (leaf)=>{ const spec = (sch.registry || {})[leaf.type] || {}; return `${spec.label || leaf.type} ${JSON.stringify(leaf.params || {})}`; };
		let lines = [];
		try{ lines = buildZeriRowExplainLines(res, ui, summary, ''); }catch(e){ lines = []; }
		return { ok: true, data: { pass: !!(res.tree && res.tree.pass === true), lines, time: res.t || t, calibre: p.calibre, ...optionEcho(p) }, summary: `${sch.label}判读 ${res.tree && res.tree.pass ? '成立' : '不成立'}` };
	},
};
