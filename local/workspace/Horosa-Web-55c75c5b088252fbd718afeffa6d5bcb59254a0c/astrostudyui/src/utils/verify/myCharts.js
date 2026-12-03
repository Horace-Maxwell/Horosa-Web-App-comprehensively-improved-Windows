// 验证页「我的命盘」样本:用户自己存的命盘(可按标签选)→ 命例。
//   字段与名人库同一套写法(id / name / birth / zone / gpsLat / gpsLon / pos / gender / birthYear / hasTime),另加:
//   · 「实况·题目」= 命主实况问卷的答案(是非题 yes / no,数值题写数字;不详 = 空,判据带 unknown 时不进计数);
//   · 「事件·类型」= 给命盘记的人生事件里有没有这一类(yes / no;只看选了类型的事件 —— 这个人一条带类型的事件都没记 = 空,当不知道);
//   · 「事件记录」= 这个人全部人生事件的标题与说明(可按词找);「标签」「备注」照记录。
//   全都写成字段(列),所以导出成命例文件(JSONL)交命令行 ./horosa verify 跑,判出来与软件里一样。
import { listLocalCharts, listLocalChartTags } from '../localcharts';
import { FATE_EVENT_GROUPS, readAllFateAnswers } from '../localdeeplearn';
import '../subjectFacts';   // 命主实况模块载入时登记「事件·」字段的来源(有才登记)
import { sampleEventTypes, sampleEventIndex } from './sampleEvents';

export const FACT_PREFIX = '实况·';
export const EVENT_PREFIX = '事件·';
export const MY_CHARTS_MAX = 2000;

const str = (v)=>(v === null || v === undefined ? '' : `${v}`);
const tagsOf = (rec)=>{ try{ const g = JSON.parse(rec.group || '[]'); return Array.isArray(g) ? g.map((x)=>`${x}`) : []; }catch(e){ return []; } };

// 事件的类型表与「某人的事件」:取登记的来源(没登记就不出「事件·」字段)
const eventTypes = ()=>sampleEventTypes();
const eventsIndex = ()=>sampleEventIndex();

// 判据编辑框里可选的「资料」项(按样本是「我的命盘」时给)
export function myChartFieldCatalog(){
	const facts = FATE_EVENT_GROUPS.map((g)=>({ label: `命主实况 · ${g.title}`, options: Object.keys(g.events || {}).map((id)=>({ value: `${FACT_PREFIX}${g.events[id].label}`, label: g.events[id].label, numeric: g.events[id].type === 1 })) }));
	const ev = eventTypes();
	const groups = [];
	ev.forEach((e)=>{ let g = groups.find((x)=>x.label === e.group); if(!g){ g = { label: `人生事件 · ${e.group}`, raw: e.group, options: [] }; groups.push(g); } g.options.push({ value: `${EVENT_PREFIX}${e.label}`, label: e.label }); });
	return { facts, events: groups, tags: listLocalChartTags() };
}

// 字段名 → 显示名(句子里的词块用)
export function myFieldLabel(field){
	const f = `${field || ''}`;
	if(f.indexOf(FACT_PREFIX) === 0){ return `命主实况「${f.slice(FACT_PREFIX.length)}」`; }
	if(f.indexOf(EVENT_PREFIX) === 0){ return `人生事件「${f.slice(EVENT_PREFIX.length)}」`; }
	if(f === '事件记录'){ return '人生事件记录'; }
	if(f === '标签'){ return '标签'; }
	if(f === '备注'){ return '备注'; }
	return '';
}

// 一张命盘 → 一例(ctx = { types, answers, eventsOf };不给就现取)
export function chartToCase(rec, n, ctx){
	const c = ctx || {};
	const types = c.types || [];
	const birth = str(rec.birth);
	const y = /^(-?\d+)-/.exec(birth);
	const g = Number(rec.gender);
	const fields = {
		id: str(rec.cid), name: str(rec.name), birth, zone: str(rec.zone || '+08:00'), gpsLat: rec.gpsLat, gpsLon: rec.gpsLon, pos: str(rec.pos),
		gender: g === 1 ? 'male' : (g === 0 ? 'female' : 'unknown'), birthYear: y ? Number(y[1]) : '', hasTime: 'true',
		标签: tagsOf(rec).join('、'), 备注: str(rec.memo),
	};
	const ans = (c.answers || readAllFateAnswers())[rec.cid] || null;
	FATE_EVENT_GROUPS.forEach((grp)=>{
		const got = (ans && ans[grp.id]) || {};
		Object.keys(grp.events || {}).forEach((id)=>{
			const cfg = grp.events[id];
			const k = `${FACT_PREFIX}${cfg.label}`;
			if(!Object.prototype.hasOwnProperty.call(got, id)){ fields[k] = ''; return; }
			fields[k] = cfg.type === 0 ? (got[id] === 1 ? 'yes' : 'no') : `${got[id]}`;
		});
	});
	const evs = c.eventsOf ? c.eventsOf(rec) : [];
	// 没选类型的事件说不清是哪一类:不拿它判「有 / 没有」(只记进「事件记录」)
	const typed = evs.filter((e)=>e.typeKey);
	types.forEach((t)=>{ fields[`${EVENT_PREFIX}${t.label}`] = typed.length ? (typed.some((e)=>e.typeKey === t.key) ? 'yes' : 'no') : ''; });
	fields['事件记录'] = evs.map((e)=>`${e.date} ${e.title}${e.note ? `(${e.note})` : ''}`).join(';');
	return { key: fields.id || `m${n}`, n, fields, categories: tagsOf(rec), events: [] };
}

// 同一个人:生辰、时区、出生地坐标、性别都一样(副本 / 重复录入)—— 只算一例,免得同一人计两次;
// 人生事件本来就按生辰分桶,这些盘共用一份事件
const personKey = (r)=>[r.birth, r.zone || '+08:00', r.gpsLat, r.gpsLon, r.gender].map((x)=>`${x == null ? '' : x}`).join('|');

// 样本里有哪些命盘:{ picked: 去重后的记录, merged: 并掉的同人副本数 }。不含已归档的
export function pickMyCharts(spec){
	const want = spec && spec.mine && Array.isArray(spec.mine.tags) ? spec.mine.tags.filter(Boolean) : [];
	const all = (listLocalCharts({}) || []).filter((r)=>r && r.cid && r.birth);
	const tagged = want.length ? all.filter((r)=>tagsOf(r).some((t)=>want.indexOf(t) >= 0)) : all;
	const byKey = new Map(); const picked = [];
	tagged.forEach((r)=>{ const k = personKey(r); if(!byKey.has(k)){ byKey.set(k, [r]); picked.push(r); }else{ byKey.get(k).push(r); } });
	// members:每一例背后的同人各张盘(命主实况按盘存,并例时要合起来读)
	const members = new Map(picked.map((r)=>[r.cid, byKey.get(personKey(r))]));
	return { picked, merged: tagged.length - picked.length, members };
}

// 同一个人的几张盘的命主实况合成一份:哪张填了用哪张;几张填得不一样的那一项算「不详」(说不准以哪张为准)
function mergeFateAnswers(list){
	const out = {}; const clash = {};
	list.filter(Boolean).forEach((ans)=>{
		Object.keys(ans).forEach((gid)=>{
			const g = ans[gid];
			if(!g || typeof g !== 'object'){ return; }
			out[gid] = out[gid] || {}; clash[gid] = clash[gid] || {};
			Object.keys(g).forEach((id)=>{
				if(clash[gid][id]){ return; }
				if(Object.prototype.hasOwnProperty.call(out[gid], id) && `${out[gid][id]}` !== `${g[id]}`){ delete out[gid][id]; clash[gid][id] = true; return; }
				out[gid][id] = g[id];
			});
		});
	});
	return out;
}

// 样本 → 命例清单。spec = { mine: { tags?: [标签…] }, limit? }:有标签 = 只取带这些标签之一的命盘
export function casesFromMyCharts(spec){
	const { picked, members } = pickMyCharts(spec);
	const limit = Math.min(MY_CHARTS_MAX, Number.isInteger(spec && spec.limit) ? spec.limit : MY_CHARTS_MAX);
	// 问卷与人生事件整库各读一次(一次取上千张命盘时不逐张反复解析)
	const all = readAllFateAnswers();
	// 并成一例的同人副本:命主实况按盘存(副本不继承),合起来读,免得填在原盘上的答案因为留下的是副本而丢成「不详」
	const answers = { ...all };
	picked.forEach((r)=>{ const ms = members.get(r.cid) || [r]; if(ms.length > 1){ answers[r.cid] = mergeFateAnswers(ms.map((m)=>all[m.cid])); } });
	const ctx = { types: eventTypes(), answers, eventsOf: eventsIndex() };
	return picked.slice(0, limit).map((r, i)=>chartToCase(r, i + 1, ctx));
}

// 命例 → 命令行认的命例文件(一行一例的 JSON,列 = 字段)
export function casesToJsonl(cases){
	return (cases || []).map((c)=>JSON.stringify(c.fields)).join('\n') + '\n';
}
