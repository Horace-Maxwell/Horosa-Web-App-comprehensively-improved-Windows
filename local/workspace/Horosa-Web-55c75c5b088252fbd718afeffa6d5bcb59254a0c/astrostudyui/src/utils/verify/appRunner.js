// 在软件里跑一份命题(「本机运行」):命例取自内置名人库,逐例逐技法调同一件 cast_technique(与命令行批量同一个工具、同一套段落切分),
// 再交同一个验证内核(headless/verifyKernel.js,纯函数、精确分数)判定。
//
// 与命令行 ./horosa verify 的区别,界面上照实写出(不冒充凭据):
//   · 用本机当前的技法设置(命令行恒用出厂缺省、不读本机设置);
//   · 不钉住「此刻」(命令行按命题里的 clock 钉住);依赖「此刻」的段(当前大运、流年)会随运行时刻变。
// 所以这里的结果是「本机运行」;要可复核的凭据,导出命题文件到命令行跑(./horosa verify),再把凭据导回来看。
//
// 另算两样只供看的东西(不进裁决):
//   · 分组森林图:同一条相关性命题按资料等级 / 性别 / 出生年代分组各算一次风险比(两组比例之比,Katz 对数区间)。
//   · 年代分层合并:按出生年代每十年一层的 Mantel–Haenszel 风险比,与不分层的并列(看年代这个混杂)。
//   「偶然时的分布」(费希尔检验的零分布)由界面按四格表现算,不另存。
import * as K from '../../../headless/verifyKernel';
import { riskRatio, mantelHaenszelRR } from './verifyStats';
import { runTool } from '../aiTools/registry';
import { splitContentSections } from '../aiExport/sectionFilter';
import { getCelebrityDb, queryRows } from '../astrodata/celebrityDb';
import { casesFromMyCharts } from './myCharts';
import { claimShapeError } from './claimDraft';

// 命中句里有没有这一例自己的出生地(地名各段)或经纬度(两位 / 三位小数、度分写法)
export function hitMentionsCasePlace(hit, f){
	const h = `${hit || ''}`;
	if(!h || !f){ return false; }
	// 地名各段,另加去掉行政区划尾字的写法(「北京市」也认「生于北京」)
	const pos = [];
	`${f.pos || ''}`.split(/[,，、\s/|;；]+/).map((x)=>x.trim()).forEach((x)=>{ [x, x.replace(/[省市县区州]$/, '')].forEach((y)=>{ if(Array.from(y).length >= 2 && pos.indexOf(y) < 0){ pos.push(y); } }); });
	if(pos.some((x)=>h.indexOf(x) >= 0)){ return true; }
	const forms = (v)=>{
		const n = Number(v);
		if(v === '' || v === null || v === undefined || !Number.isFinite(n) || n === 0){ return []; }
		const a = Math.abs(n); const d = Math.floor(a); const m = Math.round((a - d) * 60);
		return [a.toFixed(2), a.toFixed(3), `${d}°${String(m).padStart(2, '0')}`, `${d}°${m}′`, `${d}度${m}分`];
	};
	return forms(f.gpsLat).concat(forms(f.gpsLon)).some((x)=>h.indexOf(x) >= 0);
}

export const APP_RUN_MAX_CASES = 2000;
export const APP_RUN_MAX_CHARS = 60000;

const str = (v)=>(v === null || v === undefined ? '' : `${v}`);

// 名人库 → 命例(与命令行 casesFromCelebrities 同一份列、同一套字段名、同一种取法:资料等级去空格转大写、按编号排、offset / limit 同义)。
//   命令行不写 limit = 符合条件的全部人;软件里一次最多跑 APP_RUN_MAX_CASES 人 —— 命题要的比这多时只取前这么多,
//   并回 capped = { want: 'all' | 人数, ran }(结果页据此注明「没跑全、不作结论」,不冒充全量)。
export async function celebrityCases(spec){
	const db = await getCelebrityDb();
	const cel = (spec && spec.celebrities) || {};
	const where = []; const params = [];
	const rodden = Array.isArray(cel.rodden) ? cel.rodden.map((x)=>`${x}`.trim().toUpperCase()).filter(Boolean) : [];
	if(rodden.length){ where.push(`rodden IN (${rodden.map(()=>'?').join(',')})`); params.push(...rodden); }
	if(cel.withTime){ where.push('has_time = 1'); }
	const offset = Number.isInteger(spec.offset) ? spec.offset : 0;
	const want = Number.isInteger(spec.limit) && spec.limit > 0 ? spec.limit : null;
	const limit = Math.min(APP_RUN_MAX_CASES, want === null ? APP_RUN_MAX_CASES : want);
	const probe = want === null || want > APP_RUN_MAX_CASES;   // 可能还有更多:多取一行看看
	const rows = queryRows(db, `SELECT title, cid, name, birth_chart, birth_year, has_time, zone, gpsLat, gpsLon, pos, gender, rodden, wiki_summary, evt_json FROM person${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY id LIMIT ? OFFSET ?`, params.concat([limit + (probe ? 1 : 0), offset]));
	const capped = probe && rows.length > limit ? { want: want === null ? 'all' : want, ran: limit } : null;
	if(capped){ rows.length = limit; }
	const byTitle = new Map();
	const list = rows.map((r, i)=>{
		let events = [];
		try{ const ev = JSON.parse(r.evt_json || '[]'); if(Array.isArray(ev)){ events = ev.map((x)=>({ type: str(x && x.type), date: str(x && x.date) })); } }catch(e){ events = []; }
		const fields = { id: str(r.cid), name: str(r.name), birth: str(r.birth_chart), zone: str(r.zone), gpsLat: r.gpsLat, gpsLon: r.gpsLon, pos: str(r.pos),
			gender: Number(r.gender) === 1 ? 'male' : Number(r.gender) === 0 ? 'female' : 'unknown',
			rodden: str(r.rodden), birthYear: r.birth_year, hasTime: Number(r.has_time) === 1 ? 'true' : 'false', summary: str(r.wiki_summary) };
		const item = { key: fields.id || `r${offset + i + 1}`, n: offset + i + 1, fields, categories: [], events };
		byTitle.set(str(r.title), item);
		return item;
	});
	// 分类只取这批人的(按标题分批查,不把整张分类表读进来)
	const titles = Array.from(byTitle.keys());
	for(let i = 0; i < titles.length; i += 400){
		const part = titles.slice(i, i + 400);
		queryRows(db, `SELECT person_title, category FROM category WHERE person_title IN (${part.map(()=>'?').join(',')})`, part).forEach((r)=>{ const it = byTitle.get(str(r.person_title)); if(it){ it.categories.push(str(r.category)); } });
	}
	list.forEach((it)=>it.categories.sort());
	return { list, capped };
}
export async function casesFromCelebrityDb(spec){ return (await celebrityCases(spec)).list; }

// 一例 → cast_technique 的出生源(与批量 rowToTask 同形)
export function caseSource(c){
	const f = c.fields || {};
	const src = { kind: 'natal', birth: f.birth };
	if(/^[+-]\d{2}:\d{2}(:\d{2})?$/.test(`${f.zone || ''}`.trim())){ src.zone = `${f.zone}`.trim(); }
	// 空串 / null 经 Number() 会变成 0(几内亚湾),先排掉;越界的也不要
	const num = (v)=>(v === null || v === undefined || `${v}`.trim() === '' ? NaN : Number(v));
	const lat = num(f.gpsLat); const lon = num(f.gpsLon);
	if(Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180){ src.gpsLat = lat; src.gpsLon = lon; if(f.pos){ src.pos = `${f.pos}`.slice(0, 80); } }
	src.gender = f.gender === 'male' || f.gender === 'female' ? f.gender : 'unknown';
	if(f.name){ src.name = `${f.name}`.slice(0, 60); }
	return src;
}

// 跑一遍;onProgress({ done, total, current });signal 可中止(中止时已算的例照样判,结果标「中止」)
export async function runClaimInApp(claim, { onProgress, signal, concurrency = 2 } = {}){
	// 起盘走 cast_technique:工具目录是按需注册的(桥 / AI 页用到才注册),验证页可能是这次开机后第一个用它的 ——
	// 不先注册,每一例都是「找不到工具」,整批起盘失败(新开软件直接进验证页运行时就是这样)
	try{ const tools = await import(/* webpackChunkName: "ai-tools" */ '../aiTools'); tools.registerBuiltinTools(); }catch(e){ /* 已注册的照用 */ }
	// 命题文件的形状与命令行同一套检查(软件里跑得了、导出到命令行却不收的,先拦下)
	const shapeErr = claimShapeError(claim);
	if(shapeErr){ throw new Error(shapeErr); }
	const compiled = K.compileClaim(claim);
	// 样本:内置名人库,或「我的命盘」(用户自己存的命盘;命主实况与人生事件当字段,见 myCharts.js)
	if(!claim.cases || (!claim.cases.celebrities && !claim.cases.mine)){ throw new Error('verify.app.cases_unsupported'); }
	let cases; let capped = null;
	if(claim.cases.mine){ cases = casesFromMyCharts(claim.cases); }
	else{ const got = await celebrityCases(claim.cases); cases = got.list; capped = got.capped; }
	const techniques = compiled.techniques;
	const settings = await settingsSnapshot(techniques);
	// 起盘统计:每个技法成功 / 失败 / 截断几例,失败按错误码分(结果页据此判断「是盘没起出来,不是判据写错」)
	const cellStats = {}; techniques.forEach((t)=>{ cellStats[t] = { ok: 0, failed: 0, truncated: 0, codes: {} }; });
	let done = 0; let aborted = false;
	const queue = cases.slice();
	const one = async (c)=>{
		c.results = {};
		for(const t of techniques){
			if(signal && signal.aborted){ aborted = true; return; }
			let r;
			try{
				r = await runTool('cast_technique', { technique: t, source: caseSource(c), maxChars: APP_RUN_MAX_CHARS, ...(claim.options && claim.options[t] ? { options: claim.options[t] } : {}), ...(claim.sections && claim.sections[t] ? { sections: claim.sections[t] } : {}) },
					{ origin: 'in-app', requestId: `verify-${c.key}-${t}` });
			}catch(e){ r = { ok: false, code: 'E_TOOL_THREW' }; }
			if(r && r.ok && r.data && typeof r.data.content === 'string'){
				c.results[t] = { ok: true, content: r.data.content, truncated: !!r.data.truncated, sections: splitContentSections(r.data.content).map((s)=>({ title: s.title || '', text: s.lines.join('\n') })) };
				cellStats[t].ok += 1; if(r.data.truncated){ cellStats[t].truncated += 1; }
			}else{
				const code = (r && r.code) || 'E_UNKNOWN';
				c.results[t] = { ok: false, code };
				cellStats[t].failed += 1;
				cellStats[t].codes[code] = (cellStats[t].codes[code] || 0) + 1;
			}
		}
		K.prepareCase(compiled, c);
		techniques.forEach((t)=>{ const x = c.results[t]; if(x && x.ok){ c.results[t] = { ok: true, truncated: x.truncated }; } });   // 判完丢正文,内存不随例数涨
		done += 1;
		if(onProgress){ onProgress({ done, total: cases.length, current: c.fields.name }); }
	};
	const workers = Array.from({ length: Math.max(1, Math.min(4, concurrency)) }, async ()=>{ while(queue.length && !(signal && signal.aborted)){ await one(queue.shift()); } });
	await Promise.all(workers);
	if(signal && signal.aborted){ aborted = true; }
	const judged = cases.filter((c)=>Array.isArray(c.leaf));
	const det = K.evaluateClaimDetailed(compiled, judged);
	// 每个判据判成「是 / 否 / 判不出」的各取前 5 人(结果页「看几例」;判成「是」的带正文里命中的那一句)
	const defExamples = K.definitionExamples(compiled, judged, 5);
	// 命中句提到这一例自己的出生地 / 经纬度的,标 hitPlace(导出时不带;本机结果页照常显示)
	const byKey = new Map(judged.map((c)=>[c.key, c]));
	defExamples.forEach((d)=>d.yes.forEach((p)=>{ const c = byKey.get(p.key); if(p.hit && c && hitMentionsCasePlace(p.hit, c.fields)){ p.hitPlace = true; } }));
	const names = {};
	det.statements.forEach((s)=>(s.counterexampleKeys || []).forEach((k)=>{ const c = judged.find((x)=>x.key === k); if(c){ names[k] = { name: c.fields.name, birth: c.fields.birth, rodden: c.fields.rodden }; } }));
	return {
		at: Date.now(), mode: 'app', claimFp: K.fingerprint(claim), cases: judged.length, aborted, capped, sample: claim.cases.mine ? { mine: claim.cases.mine } : claim.cases.celebrities,
		statements: det.statements, hints: det.hints, correction: compiled.correction, definitions: K.countDefinitions(compiled, judged), defExamples, names, cellStats,
		extras: { forest: forestFor(compiled, claim, judged) },
		note: '本机运行:用本机当前的技法设置、未钉住「此刻」;不是可复核的凭据',
		...(settings ? { settings: settings.values, settingsFp: settings.fp } : {}),
	};
}

// 这次运行用的排盘设置(星盘口径、古典参数、所用技法的起盘口径;不含当前盘的地点):记下来,同一版命题结论变了时能指出是哪几项不同。
// 读不到(设置表还没载入)就不记,不拦运行
export async function settingsSnapshot(techniques){
	try{
		const F = await import(/* webpackChunkName: "ai-tools" */ '../aiTools/settingsFacets');
		const values = {};
		// 当前盘的地点与经纬度不记:与断语无关(每例按自己的出生地起盘),记下来既带出住址、又让「设置变了」误报
		const skip = new Set(Array.isArray(F.CHART_FACET_PLACE_KEYS) ? F.CHART_FACET_PLACE_KEYS : ['place', 'gpsLat', 'gpsLon']);
		const take = (prefix, d)=>{ if(d && d.ok && Array.isArray(d.items)){ d.items.forEach((it)=>{ if(it && it.key && !(prefix === 'chart' && skip.has(it.key))){ values[`${prefix}.${it.key}`] = it.current === undefined ? null : it.current; } }); } };
		take('chart', F.describeFacet('chart'));
		take('classical', F.describeFacet('classical'));
		(techniques || []).forEach((tq)=>take(`mount.${tq}`, F.describeFacet('mount', tq)));
		if(!Object.keys(values).length){ return null; }
		return { values, fp: K.fingerprint(values) };
	}catch(e){ return null; }
}

// ── 分组森林图:相关性命题按资料等级 / 性别 / 出生年代分组各算一次风险比;再按出生年代(每十年一层)分层合并 ──
// 算法与依据见 verifyStats.js。分组只是「看一致不一致」:各组方向不同常常只是机会(亚组分析的通行告诫),
// 年代分层合并与不分层的并列,才看得出年代这个混杂有多大。
const GROUPS = [
	{ key: 'rodden-AA', family: 'rodden', label: '资料等级 AA', test: (c)=>c.fields.rodden === 'AA' },
	{ key: 'rodden-A', family: 'rodden', label: '资料等级 A', test: (c)=>c.fields.rodden === 'A' },
	{ key: 'male', family: 'gender', label: '男', test: (c)=>c.fields.gender === 'male' },
	{ key: 'female', family: 'gender', label: '女', test: (c)=>c.fields.gender === 'female' },
	{ key: 'pre1900', family: 'era', label: '1900 年前出生', test: (c)=>Number(c.fields.birthYear) < 1900 },
	{ key: 'post1900', family: 'era', label: '1900 年后出生', test: (c)=>Number(c.fields.birthYear) >= 1900 },
];
const tableOf = (t)=>[t.featureAndLabel, t.featureOnly, t.labelOnly, t.neither];
export function forestFor(compiled, claim, cases){
	const out = {};
	compiled.statements.forEach((s, i)=>{
		if(s.kind !== 'association'){ return; }
		const rows = [{ key: 'all', family: 'all', label: '全部', test: ()=>true }].concat(GROUPS).map((g)=>{
			const r = s.evaluate(cases.filter(g.test));
			const t = r.table;
			if(!t || !r.n){ return { key: g.key, family: g.family, label: g.label, n: 0, estimable: false, reason: 'empty' }; }
			return { key: g.key, family: g.family, label: g.label, ...riskRatio(...tableOf(t)) };
		}).filter((r)=>r.n > 0);
		// 按出生年代每十年一层合并(Mantel–Haenszel)
		const decades = new Map();
		cases.forEach((c)=>{ const y = Number(c.fields.birthYear); if(Number.isFinite(y)){ const k = Math.floor(y / 10); if(!decades.has(k)){ decades.set(k, []); } decades.get(k).push(c); } });
		const strata = Array.from(decades.values()).map((list)=>s.evaluate(list)).filter((r)=>r.table && r.n).map((r)=>tableOf(r.table));
		const mh = mantelHaenszelRR(strata);
		if(mh.estimable){ rows.splice(1, 0, { key: 'mh-decade', family: 'all', label: '按出生年代分层', ...mh, n: mh.n }); }
		out[s.id || `s${i + 1}`] = rows;
	});
	return out;
}
