// 统一全量备份 · 列表并集合并:同一条怎么认(身份)、同一条怎么并(combine)、收不收(accept)、合并前先整理(normalize)、
// 有上限时本机先占容量(capLocalFirst)。纯函数,不读写存储。
// 从 unifiedBackup.js 按职责拆出(门面保留原导入路径与对外导出;读源码的检查读「子模块 + 门面」全集,见 scripts/source-sets.json)。
import { parseDateTimeMs } from '../dateTimeParse';
import { mergeClaimEntries, acceptRestoredDraft } from '../verify/claimMerge';

// 同一条(身份相同)时不止「保本机」:规格里写 combine 的,本机那条与备份那条按各自的合并函数并起来(审计记录不丢)
const RESTORE_COMBINERS = Object.freeze({ verifyClaim: mergeClaimEntries, verifyTrash: (l, x)=>(l && x && l.entry && x.entry ? { ...l, entry: mergeClaimEntries(l.entry, x.entry) } : l) });
export const RESTORE_COMBINER_NAMES = Object.freeze(Object.keys(RESTORE_COMBINERS));
// 备份里本机没有的条目收不收:规格里写 accept 的,按各自的判法过一遍(验证页的待定新版:断语已不锁定、或基于的不是本机现在那一版 = 过期,不收)
const RESTORE_ACCEPTS = Object.freeze({ verifyDraft: acceptRestoredDraft });
export const RESTORE_ACCEPT_NAMES = Object.freeze(Object.keys(RESTORE_ACCEPTS));
// 合并前先整理备份里的条目:规格里写 normalize 的,按各自的整法过一遍
// (择日方案:旧版导入曾照抄 id,备份里可能有两条同 id、不同名的方案 —— 身份「id 相同或名字相同」会把后一条当成前一条吞掉;
//  先给后出现、名字不同的那条换一个本包内不重复的 id,再按身份合并,本机与备份之间认改名的口径不变)
export function reidDuplicateIds(list){
	if(!Array.isArray(list)){ return list; }
	const nameOf = (x)=>`${x && x.name !== undefined && x.name !== null ? x.name : ''}`.trim();
	const taken = new Set(list.map((x)=>(x && typeof x === 'object' && x.id !== undefined && x.id !== null ? `${x.id}` : null)).filter(Boolean));
	const firstName = new Map();
	return list.map((x)=>{
		if(!x || typeof x !== 'object' || x.id === undefined || x.id === null || `${x.id}` === ''){ return x; }
		const id = `${x.id}`;
		if(!firstName.has(id)){ firstName.set(id, nameOf(x)); return x; }
		if(firstName.get(id) === nameOf(x)){ return x; }   // 同 id 同名:真的是同一条,交给身份合并
		let k = 2;
		while(taken.has(`${id}_d${k}`)){ k += 1; }
		const fresh = `${id}_d${k}`;
		taken.add(fresh);
		firstName.set(fresh, nameOf(x));
		return { ...x, id: fresh };
	});
}
const RESTORE_NORMALIZERS = Object.freeze({ reidDuplicateIds });
export const RESTORE_NORMALIZER_NAMES = Object.freeze(Object.keys(RESTORE_NORMALIZERS));

// 规格的身份:id 为字段名数组 = 一组身份字段;为数组的数组 = 几组身份任一组相同即「同一条」
// (择日方案:id 相同(改过名)或名字相同(同名再存换了新 id)都算同一条)。身份值去首尾空白再比(各 store 写入时同样 trim)
export function restoreMergeIdentities(spec){
	const id = spec && spec.id;
	if(!Array.isArray(id) || !id.length){ return []; }
	return Array.isArray(id[0]) ? id.filter((t)=>Array.isArray(t) && t.length) : [id];
}
export function mergeArrayLists(localList, incomingListRaw, spec){
	const normalize = spec && spec.normalize ? RESTORE_NORMALIZERS[spec.normalize] : null;
	let incomingList = incomingListRaw;
	if(normalize){ try{ incomingList = normalize(incomingListRaw) || incomingListRaw; }catch(e){ incomingList = incomingListRaw; } }
	const tuples = restoreMergeIdentities(spec);
	const idsOf = (x)=>{
		if(!x || typeof x !== 'object'){ return null; }
		if(!tuples.length){ return [JSON.stringify(x)]; }
		const out = [];
		tuples.forEach((fields, ti)=>{
			const parts = fields.map((f)=>(x[f] === undefined || x[f] === null ? '' : `${x[f]}`.trim()));
			if(!parts.every((v)=>v === '')){ out.push(`${ti}\u0002${parts.join('\u0001')}`); }
		});
		return out.length ? out : [JSON.stringify(x)];
	};
	const local = localList.filter((x)=>x !== undefined && x !== null);
	const seen = new Set();
	const owner = new Map();   // 身份 → 本机那一条的下标(combine 时就地并)
	local.forEach((x, i)=>{ (idsOf(x) || []).forEach((v)=>{ seen.add(v); if(!owner.has(v)){ owner.set(v, i); } }); });
	const combine = spec && spec.combine ? RESTORE_COMBINERS[spec.combine] : null;
	const accept = spec && spec.accept ? RESTORE_ACCEPTS[spec.accept] : null;
	const added = [];
	incomingList.forEach((x)=>{
		const ids = idsOf(x);
		if(ids === null){ return; }
		const hit = ids.find((v)=>seen.has(v));
		if(hit !== undefined){
			if(combine && owner.has(hit)){ const i = owner.get(hit); try{ local[i] = combine(local[i], x) || local[i]; }catch(e){ /* 并不了就保本机 */ } }
			return;
		}
		if(accept){ let ok = false; try{ ok = !!accept(x); }catch(e){ ok = false; } if(!ok){ return; } }
		ids.forEach((v)=>seen.add(v));
		added.push(x);
	});
	const timeOf = (x)=>{
		const v = spec && spec.time && x && typeof x === 'object' ? x[spec.time] : undefined;
		if(typeof v === 'number'){ return v; }
		const t = parseDateTimeMs(`${v || ''}`);
		return Number.isFinite(t) ? t : `${v || ''}`;
	};
	const cmpDesc = (a, b)=>{ const ta = timeOf(a); const tb = timeOf(b); return ta === tb ? 0 : (ta < tb ? 1 : -1); };
	const all = [...local, ...added];
	let dropped = 0;
	let kept = all;
	const cap = Number(spec && spec.cap) > 0 ? Number(spec.cap) : 0;
	if(cap){
		const byTime = spec && spec.time ? all.map((x, i)=>({ x, i })).sort((a, b)=>cmpDesc(a.x, b.x) || a.i - b.i).map((o)=>o.x) : all;
		const capped = capLocalFirst(byTime, local, cap);
		const keepSet = new Set(capped.list);
		kept = all.filter((x)=>keepSet.has(x));
		dropped = capped.dropped;
	}
	if(spec && spec.time && spec.order === 'newest-first'){
		kept = kept.map((x, i)=>({ x, i })).sort((a, b)=>cmpDesc(a.x, b.x) || a.i - b.i).map((o)=>o.x);
	}else if(spec && spec.time && spec.order === 'oldest-first'){
		kept = kept.map((x, i)=>({ x, i })).sort((a, b)=>cmpDesc(b.x, a.x) || a.i - b.i).map((o)=>o.x);
	}
	return { list: kept, added: added.length - dropped, dropped };
}

// 有容量上限的并集:本机条目全留(本来就不超上限),剩余容量按时间倒序放包里的条目,最后按时间倒序排(时间相同保原序)。
// 此前整体按时间截断:包里较新的条目多时,本机较早的条目被挤掉,与「本机条目保留」不符
export function capLocalFirst(sortedAll, localList, cap){
	const localSet = new Set(localList);
	const keepLocal = new Set(sortedAll.filter((x)=>localSet.has(x)).slice(0, cap));
	const room = Math.max(0, cap - keepLocal.size);
	const incoming = sortedAll.filter((x)=>!localSet.has(x));
	const keepIn = new Set(incoming.slice(0, room));
	return { list: sortedAll.filter((x)=>(localSet.has(x) ? keepLocal.has(x) : keepIn.has(x))), dropped: Math.max(0, incoming.length - keepIn.size) };
}
