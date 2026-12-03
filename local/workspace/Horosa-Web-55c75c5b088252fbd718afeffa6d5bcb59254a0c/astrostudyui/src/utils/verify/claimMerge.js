// 断语库的恢复合并(全量备份恢复时,本机与备份里同一条断语 —— 同一个 id —— 怎么并)。备份模块与回收站「放回」都用它。
// 本机那一条为底(名字、出处、当前命题、锁定照本机),审计记录取两边的并集、一条都不丢:
//   · 旧版留档:按(指纹 + 锁定时刻)认同一份,两边各有的都留(备份里多出来的旧版不再被丢掉);
//   · 备份里那一条的「当前版」:本机当前就是这一版 → 运行记录并起来、结果取更好的;本机留档里有这一版 → 结果与运行记录归到那份留档上;
//     本机哪儿都没有(两台机器各自改过、各自锁定)→ 整版(命题、锁定、结果、运行记录)收进本机留档,标「恢复时带回」;
//   · 运行记录:按时刻认同一次,两边并起来按时刻新的在前,最多 RUN_LOG_MAX 次;
//   · 最近一次结果:能下结论的(跑全了、盘都起出来了)优先于没跑完的,同一档才比谁新 —— 与「不完整的不盖完整的」同一条规矩;
//     同一次运行(同一时刻)两边各有一份时以本机那份为准(逐例明细按运行编号存,带来的那份可能去掉了人名,见 better);
//   · 早先存在断语里的排盘设置(settingsSeen):两边并起来(之后搬到统一的那一把)。
//   · 带回来的是「去掉人名」导出的那份(早先把名字写进了说明的那几版,指纹按去名后的命题算):本机按同一办法去一遍名再比,
//     对上了就认同一版(不当成另一版收进留档),带回来的运行记的命题指纹换回本机这一版的。
// 恢复两次与恢复一次结果逐字相同(并集、排序都只看内容,不看时钟)。
// 不记删除墓碑:恢复备份正是找回误删的路(删掉的断语另有回收站可找回)。
import { fingerprint } from '../../../headless/verifyKernel';
import { runConclusive, entryNameIndex, anonymizedClaim } from './claimDraft';
import { readUserDataJson } from '../safeStorage';
import { hasInlineDetails } from './runDetails';

export const RUN_LOG_MAX = 30;
const isObj = (v)=>!!v && typeof v === 'object' && !Array.isArray(v);
const versionKey = (v)=>`${(v && v.fp) || ''}@${(v && v.lockedAt) || 0}`;
const atOf = (r)=>(isObj(r) && Number.isFinite(r.at) ? r.at : 0);
const goodVersion = (v)=>isObj(v) && typeof v.fp === 'string' && !!v.fp && isObj(v.claim);
const fpOf = (e)=>{ if(isObj(e.locked) && typeof e.locked.fp === 'string' && e.locked.fp){ return e.locked.fp; } try{ return fingerprint(e.claim); }catch(err){ return ''; } };

function unionRunLog(a, b){
	const seen = new Set();
	return (Array.isArray(a) ? a : []).concat(Array.isArray(b) ? b : []).filter((x)=>{
		if(!isObj(x) || !Number.isFinite(x.at)){ return false; }
		const k = `${x.at}:${x.mode || ''}`;
		if(seen.has(k)){ return false; }
		seen.add(k);
		return true;
	}).sort((x, y)=>(y.at - x.at) || (`${x.mode || ''}` < `${y.mode || ''}` ? -1 : 1)).slice(0, RUN_LOG_MAX);
}
// 两次结果取哪一次(a = 本机那份,b = 带来的那份):同一时刻 = 同一次运行的两份(逐例明细按「断语 · 命题指纹 · 时刻」存,
// 两份落到同一个明细编号上)→ 本机那份为准;不同的两次:能下结论的 > 没跑完的 > 没有,同一档取新的。
// fill = 本机那份只剩瘦身后的壳、带来的那份内联着明细时取带来的(全量恢复早先的备份 —— 明细在本机已没了 —— 时不让壳盖掉明细);
// 只在全量恢复 / 回收站放回时开,且带来的那份不是经去名换回指纹的、不是从别处导入的(那份的人名可能已去掉,
// 写进本机这次运行的明细编号会盖掉本机的人名表)。从文件并入(整条导入)一律不开:本机有的这一次永远以本机为准
const rankOf = (r)=>(!isObj(r) ? 0 : (runConclusive(r) ? 2 : 1));
const better = (a, b, fill)=>{
	if(!isObj(b)){ return isObj(a) ? a : null; }
	if(!isObj(a)){ return b; }
	if(atOf(b) === atOf(a)){ return fill && b.imported !== true && hasInlineDetails(b) && !hasInlineDetails(a) ? b : a; }
	const ra = rankOf(a); const rb = rankOf(b);
	if(ra !== rb){ return rb > ra ? b : a; }
	return atOf(b) > atOf(a) ? b : a;
};
const mergeVersion = (have, v, fill)=>({ ...have, lastRun: better(have.lastRun, v.lastRun, fill) || null, runLog: unionRunLog(have.runLog, v.runLog), reason: have.reason || v.reason || '' });
const fpSafe = (c)=>{ try{ return fingerprint(c); }catch(err){ return ''; } };
// 去名只动命题的标题与说明(claimDraft.anonymizedClaim):本机人名表一时不全时,比的是这两项之外的命题
const withoutAnonymizable = (c)=>{ const o = { ...c }; delete o.description; delete o.title; return o; };
// 运行记的命题指纹:from 换成 to(跑的是同一版,只是那边按去名后的命题记的)
const runFpTo = (r, from, to)=>(isObj(r) && from && to && from !== to && r.claimFp === from ? { ...r, claimFp: to } : r);
// 一版带回来的运行并到本机这一版上:锁定指纹与(锁定后被改过的那种)实际命题指纹各自换成本机这一版的
const intoVersion = (r, from, to)=>runFpTo(runFpTo(r, from.claimFpActual, to.claimFpActual), from.fp, to.fp);
// 带回来的这一版(去名导出的)与本机这一版是不是同一版:本机这一版按同一份人名表去名后的指纹对得上;
// 或者带回来的标着 anonymized、锁定时刻相同、除标题与说明外命题逐字相同(去名只改这两项 —— 本机人名表不全、逐例明细还没读出来时也认得出)
function anonMatcher(local){
	let index = null;
	const aliasOf = new Map();
	const alias = (claim)=>{
		if(!isObj(claim)){ return ''; }
		if(aliasOf.has(claim)){ return aliasOf.get(claim); }
		if(!index){ index = entryNameIndex(local); }
		const a = anonymizedClaim(claim, index);
		const fp = a === claim ? '' : fpSafe(a);
		aliasOf.set(claim, fp);
		return fp;
	};
	return (localClaim, localAt, inFp, inClaim, inAt, inAnon)=>{
		if(!inFp || !isObj(localClaim)){ return false; }
		if(alias(localClaim) === inFp){ return true; }
		return !!inAnon && !!localAt && localAt === inAt && isObj(inClaim) && fpSafe(withoutAnonymizable(localClaim)) === fpSafe(withoutAnonymizable(inClaim));
	};
}

// opts.localRunsWin = 从文件并入(整条导入选「并入现有这一条」):同一次运行永远取本机那份,带来的只收本机没有的那几次(见 better)
export function mergeClaimEntries(local, incoming, opts){
	if(!isObj(local)){ return incoming; }
	if(!isObj(incoming) || incoming.id !== local.id || !isObj(incoming.claim)){ return local; }
	const fill = !(opts && opts.localRunsWin);
	const out = { ...local };
	const curFp = fpOf(local);
	const sameAfterAnon = anonMatcher(local);
	// 旧版:本机的为底,备份里有、本机没有的补进来;两边都有的,运行记录并起来、结果取更好的
	const byKey = new Map();
	(Array.isArray(local.versions) ? local.versions : []).forEach((v)=>{ if(goodVersion(v)){ byKey.set(versionKey(v), { ...v }); } });
	const localKeys = Array.from(byKey.keys());
	(Array.isArray(incoming.versions) ? incoming.versions : []).forEach((v)=>{
		if(!goodVersion(v)){ return; }
		let k = versionKey(v);
		let have = byKey.get(k);
		let viaAnon = false;
		// 去名导出的那一版:指纹换过了,按去名后再比认回本机那一版(锁定时刻不变)
		if(!have){
			const hit = localKeys.find((lk)=>{ const lv = byKey.get(lk); return (Number(lv.lockedAt) || 0) === (Number(v.lockedAt) || 0) && sameAfterAnon(lv.claim, lv.lockedAt, v.fp, v.claim, v.lockedAt, v.anonymized === true); });
			if(hit){ k = hit; have = byKey.get(hit); viaAnon = true; }
		}
		if(!have){ byKey.set(k, { ...v }); return; }
		// 运行记的指纹换过(去名导出的那一版)的,同一次运行不拿带来的那份补明细(见 better)
		const into = intoVersion(v.lastRun, v, have);
		byKey.set(k, mergeVersion(have, { ...v, lastRun: into }, fill && !viaAnon && into === v.lastRun));
	});
	// 备份里那一条的当前版
	const inFp = fpOf(incoming);
	const inLocked = isObj(incoming.locked) && typeof incoming.locked.fp === 'string' && !!incoming.locked.fp;
	const inAt = inLocked ? Number(incoming.locked.at) || 0 : 0;
	const inAnon = inLocked && incoming.locked.anonymized === true;
	const inAudit = { lastRun: isObj(incoming.lastRun) ? incoming.lastRun : null, runLog: Array.isArray(incoming.runLog) ? incoming.runLog : [] };
	const inHasAudit = inLocked || !!inAudit.lastRun || inAudit.runLog.length > 0;
	const localAt = isObj(local.locked) ? Number(local.locked.at) || 0 : 0;
	const curViaAnon = !!inFp && inFp !== curFp && sameAfterAnon(local.claim, localAt, inFp, incoming.claim, inAt, inAnon);
	if(inFp && (inFp === curFp || curViaAnon)){
		// 两边当前是同一版:并运行记录、结果取更好的(只取跑的正是这一版的);本机还没锁、备份锁过这一版 → 锁定记录也带上
		// (去名导出带回来的:运行与锁定记的指纹换回本机这一版的,锁定上的「去掉了人名」不带 —— 本机这份命题带着名字)
		out.runLog = unionRunLog(local.runLog, inAudit.runLog);
		const inRun = runFpTo(inAudit.lastRun, inFp, curFp);
		if(inRun && (!inRun.claimFp || inRun.claimFp === curFp)){ out.lastRun = better(isObj(local.lastRun) ? local.lastRun : null, inRun, fill && !curViaAnon) || null; }
		if(!isObj(local.locked) && inLocked){
			out.locked = { ...incoming.locked, fp: curFp };
			if(curViaAnon){ delete out.locked.anonymized; }
		}
	}else if(inFp && inHasAudit){
		const key = versionKey({ fp: inFp, lockedAt: inAt });
		const direct = byKey.has(key) ? key : Array.from(byKey.keys()).find((k)=>byKey.get(k).fp === inFp);
		const hitKey = direct || localKeys.find((lk)=>{ const lv = byKey.get(lk); return (Number(lv.lockedAt) || 0) === inAt && sameAfterAnon(lv.claim, lv.lockedAt, inFp, incoming.claim, inAt, inAnon); });
		if(hitKey){
			const hv = byKey.get(hitKey);
			const into = intoVersion(inAudit.lastRun, { fp: inFp, claimFpActual: '' }, { fp: hv.claimFpActual || hv.fp, claimFpActual: '' });
			byKey.set(hitKey, mergeVersion(hv, { ...inAudit, lastRun: into }, fill && !!direct && into === inAudit.lastRun));
		}
		else{
			// 本机哪儿都没有这一版:整版收进留档(两台机器各自锁定、各自跑出的结论都留得下)
			byKey.set(key, { fp: inFp, lockedAt: inLocked ? Number(incoming.locked.at) || 0 : 0, claim: incoming.claim, lastRun: inAudit.lastRun, runLog: unionRunLog([], inAudit.runLog),
				retiredAt: Number(incoming.updatedAt) || (inLocked ? Number(incoming.locked.at) || 0 : 0), sawResult: runConclusive(inAudit.lastRun), reason: '', fromRestore: true });
		}
	}
	out.versions = Array.from(byKey.entries()).sort((a, b)=>((b[1].retiredAt || b[1].lockedAt || 0) - (a[1].retiredAt || a[1].lockedAt || 0)) || (a[0] < b[0] ? -1 : (a[0] > b[0] ? 1 : 0))).map((x)=>x[1]);
	// 早先存在断语里的排盘设置:两边并起来(本机的为准)
	if(isObj(incoming.settingsSeen) || isObj(local.settingsSeen)){ out.settingsSeen = { ...(isObj(incoming.settingsSeen) ? incoming.settingsSeen : {}), ...(isObj(local.settingsSeen) ? local.settingsSeen : {}) }; }
	out.updatedAt = Math.max(Number(local.updatedAt) || 0, Number(incoming.updatedAt) || 0) || local.updatedAt;
	return out;
}

// 文件里那一条的当前命题有没有被并入落下:与本机当前这一版不同(去名后再比也不同)、本机留档里也没有这一版,
// 而它在那边没锁定、没跑过(没有可收的结果与运行记录)—— 并入只收运行与留档,这一版命题就没收进来
function currentLeftOut(local, incoming){
	if(!isObj(local) || !isObj(incoming) || !isObj(incoming.claim)){ return false; }
	const inFp = fpOf(incoming);
	const inLocked = isObj(incoming.locked) && typeof incoming.locked.fp === 'string' && !!incoming.locked.fp;
	const inHasAudit = inLocked || isObj(incoming.lastRun) || (Array.isArray(incoming.runLog) && incoming.runLog.length > 0);
	if(!inFp || inHasAudit || inFp === fpOf(local)){ return false; }
	const same = anonMatcher(local);
	const localAt = isObj(local.locked) ? Number(local.locked.at) || 0 : 0;
	if(same(local.claim, localAt, inFp, incoming.claim, 0, false)){ return false; }
	return !(Array.isArray(local.versions) ? local.versions : []).some((v)=>isObj(v) && (v.fp === inFp || v.claimFpActual === inFp || same(v.claim, v.lockedAt, inFp, incoming.claim, 0, false)));
}

// 并入带来了什么(before = 并入前本机那一条,after = 并完的,incoming = 文件里那一条):多出的旧版留档、多出的运行
// (按时刻认,当前版与各旧版的结果与运行记录;runsWithDetails = 其中带着逐例明细回来的)、本机原来没有逐例明细而这回有了的运行
// (details;只在全量恢复的合并里会有 —— 从文件并入时本机有的那一次永远以本机为准)、本机原来没锁这回带来了锁定记录;
// skippedCurrent = 文件里的当前命题与本机不同、但没锁没跑过,没有收(见 currentLeftOut)。整条导入选「并入」时据此决定标不标「导入」、提示写什么
export function mergeGain(before, after, incoming){
	const b = isObj(before) ? before : {};
	const a = isObj(after) ? after : {};
	const parts = (e)=>[e].concat(Array.isArray(e.versions) ? e.versions : []).filter(isObj);
	const atsOf = (e)=>{
		const set = new Set();
		parts(e).forEach((x)=>{ if(isObj(x.lastRun) && Number.isFinite(x.lastRun.at)){ set.add(x.lastRun.at); } (Array.isArray(x.runLog) ? x.runLog : []).forEach((l)=>{ if(isObj(l) && Number.isFinite(l.at)){ set.add(l.at); } }); });
		return set;
	};
	const had = atsOf(b);
	let runs = 0;
	atsOf(a).forEach((t)=>{ if(!had.has(t)){ runs += 1; } });
	const beforeRuns = new Map();
	parts(b).forEach((x)=>{ if(isObj(x.lastRun) && Number.isFinite(x.lastRun.at)){ beforeRuns.set(x.lastRun.at, x.lastRun); } });
	let details = 0;
	let runsWithDetails = 0;
	parts(a).forEach((x)=>{
		const r = x.lastRun;
		if(!isObj(r) || !hasInlineDetails(r)){ return; }
		if(!had.has(r.at)){ runsWithDetails += 1; }
		else if(beforeRuns.has(r.at) && !hasInlineDetails(beforeRuns.get(r.at))){ details += 1; }
	});
	const versions = Math.max(0, (Array.isArray(a.versions) ? a.versions.length : 0) - (Array.isArray(b.versions) ? b.versions.length : 0));
	const locked = !isObj(b.locked) && isObj(a.locked);
	return { versions, runs, runsWithDetails, details, locked, skippedCurrent: currentLeftOut(b, incoming), any: !!(versions || runs || details || locked) };
}

// 恢复时备份里的「待定新版」收不收:本机那条已不锁定(没锁定的用不着待定新版)、或它基于的那一版不是本机现在锁定的那一版
// (过期的改动:恢复后看着像「有没存的改动」,其实是另一台机器 / 早先的)→ 不收。本机没有这条断语的照收(断语会随同一个备份回来)
export function acceptRestoredDraft(draft){
	if(!isObj(draft) || typeof draft.id !== 'string' || !isObj(draft.claim)){ return false; }
	const lib = readUserDataJson('horosa.verify.claims.v1', []);
	const e = Array.isArray(lib) ? lib.find((x)=>isObj(x) && x.id === draft.id) : null;
	if(!e){ return true; }
	return isObj(e.locked) && typeof e.locked.fp === 'string' && e.locked.fp === draft.baseFp;
}
