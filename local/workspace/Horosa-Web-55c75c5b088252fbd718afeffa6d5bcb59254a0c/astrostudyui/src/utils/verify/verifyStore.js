// 「验证」页的断语库:每条 = 一份命题(与 ./horosa verify 吃的命题文件同一格式)+ 出处 + 锁定记录 + 最近一次结果。
// 存本机一把键 horosa.verify.claims.v1(user-data,登记在 storageKeyRegistry:随备份;全量恢复按 id 并集,同一条以本机为底、
// 旧版留档与运行记录两边并起来 —— utils/verify/claimMerge.js)。
// 另三把:horosa.verify.drafts.v1 = 已锁定断语没存的改动(写盘的「待定新版」,重开软件还在);horosa.verify.trash.v1 = 回收站;
// horosa.verify.settings.v1 = 运行时的排盘设置(按指纹只存一份,断语里只记指纹;不含地点与经纬度)。
//
// 锁定(运行留档):第一次运行前把命题「锁」住 —— 记下它的指纹与时刻(指纹 = 内核的规范 JSON + SHA-256,与命令行凭据同一算法)。
// 锁定之后再改命题,不覆盖旧的:旧版连同它的结果收进 versions(只增不删),新版另起指纹、重新锁定。
// 这样「看了结果再改断语」在记录里看得出来。
// 只增不删:撤销「新建 / 复制」只把那条放进回收站;撤销「保存新版」把新版连同结果收进留档(标「已撤回」),上一版回到当前。
//
// 逐例明细(人名表、各判据的例子、分组效应表)住 IndexedDB(./runDetails):写库时两段式瘦身(明细确认落盘后才从 localStorage 拿掉),
// 读库时并回;IndexedDB 不可用就照旧整份内联。断语本身与裁决、计数、起盘计数都留在这把键里。
import { readUserDataJson, safeJsonStringifyToStorage, safeLocalStorageGet, safeLocalStorageSet } from '../safeStorage';
import { fingerprint } from '../../../headless/verifyKernel';
import { castBlocked, runIsPartial, runConclusive, anonymizeText, entryNameIndex, anonymizedClaim } from './claimDraft';
import { mergeClaimEntries } from './claimMerge';
import * as RD from './runDetails';
import { resolveAnchor } from '../dianjiNotes';

export const VERIFY_CLAIMS_KEY = 'horosa.verify.claims.v1';
export const VERIFY_CLAIMS_MAX = 500;
export const VERIFY_EVENT = 'horosa:verify-claims-changed';
export const VERIFY_TRASH_KEY = 'horosa.verify.trash.v1';
// 彻底删除时明细库那一下没删成(打开在退避期 / 连接失效)的断语 id:下次清孤儿时补删,删成即去掉(本机、不备份)
export const VERIFY_DETAIL_DROPS_KEY = 'horosa.verify.rundetails.drops.v1';
export const VERIFY_DRAFTS_KEY = 'horosa.verify.drafts.v1';
export const VERIFY_SETTINGS_KEY = 'horosa.verify.settings.v1';

const str = (v, max)=>`${v === undefined || v === null ? '' : v}`.slice(0, max);
const isObj = (v)=>!!v && typeof v === 'object' && !Array.isArray(v);
const nat = (v)=>Number.isInteger(v) && v >= 0;
const num = (v)=>typeof v === 'number' && Number.isFinite(v);
const prim = (v)=>v === null || typeof v === 'string' || typeof v === 'boolean' || num(v);

// ── 收进来的每一项按类型收(导入的文件、恢复的备份、别处改过的存储都可能带坏值:收不下的丢掉,不让坏值进界面)──
const VERDICTS = ['holds', 'refuted', 'not_supported', 'insufficient'];
const KINDS = ['implication', 'association', 'rate'];
const ST_INTS = ['population', 'whereUnknown', 'unknown', 'support', 'counterexamples', 'n', 'hits'];
const ST_STRS = ['rateWithFeature', 'rateWithoutFeature', 'baseRate', 'lift', 'oddsRatio', 'p', 'threshold', 'rate', 'p0'];
function primMap(o, maxKeys, maxLen){
	const out = {};
	if(!isObj(o)){ return out; }
	Object.keys(o).slice(0, maxKeys).forEach((k)=>{ const v = o[k]; if(prim(v)){ out[k.slice(0, 80)] = typeof v === 'string' ? v.slice(0, maxLen) : v; } });
	return out;
}
function normStatement(s){
	if(!isObj(s) || KINDS.indexOf(s.kind) < 0 || VERDICTS.indexOf(s.verdict) < 0){ return null; }
	const out = { id: str(s.id, 60) || 's1', kind: s.kind, title: typeof s.title === 'string' ? s.title.slice(0, 200) : '', params: primMap(s.params, 20, 80) };
	ST_INTS.forEach((k)=>{ if(nat(s[k])){ out[k] = s[k]; } });
	if(isObj(s.table)){ out.table = {}; ['featureAndLabel', 'featureOnly', 'labelOnly', 'neither'].forEach((k)=>{ out.table[k] = nat(s.table[k]) ? s.table[k] : 0; }); }
	ST_STRS.forEach((k)=>{ if(typeof s[k] === 'string'){ out[k] = s[k].slice(0, 120); } });
	['significant', 'liftOk'].forEach((k)=>{ if(typeof s[k] === 'boolean'){ out[k] = s[k]; } });
	if(Array.isArray(s.counterexampleKeys)){ out.counterexampleKeys = s.counterexampleKeys.filter((k)=>typeof k === 'string').slice(0, 50).map((k)=>k.slice(0, 64)); }
	out.verdict = s.verdict;
	return out;
}
const counts3 = (x)=>({ yes: nat(x && x.yes) ? x.yes : 0, no: nat(x && x.no) ? x.no : 0, unknown: nat(x && x.unknown) ? x.unknown : 0 });
// 按码位截(不劈增补区字的代理对),截了加「…」
const cpClip = (v, max)=>{ const a = Array.from(`${v}`); return a.length <= max ? `${v}` : `${a.slice(0, max).join('')}…`; };
const people = (list)=>(Array.isArray(list) ? list : []).filter(isObj).slice(0, 5).map((p)=>({ key: str(p.key, 64), name: str(p.name, 120), ...(typeof p.hit === 'string' && p.hit ? { hit: cpClip(p.hit, 200) } : {}), ...(p.hitPlace === true ? { hitPlace: true } : {}) }));   // hit = 正文里命中的那一句
function normCellStats(o){
	const out = {};
	if(!isObj(o)){ return out; }
	Object.keys(o).slice(0, 40).forEach((t)=>{
		const x = o[t];
		if(!isObj(x)){ return; }
		const codes = {}; if(isObj(x.codes)){ Object.keys(x.codes).slice(0, 20).forEach((c)=>{ if(nat(x.codes[c])){ codes[c.slice(0, 40)] = x.codes[c]; } }); }
		out[t.slice(0, 40)] = { ok: nat(x.ok) ? x.ok : 0, failed: nat(x.failed) ? x.failed : 0, truncated: nat(x.truncated) ? x.truncated : 0, codes };
	});
	return out;
}
function normForest(o){
	const out = {};
	if(!isObj(o)){ return out; }
	Object.keys(o).slice(0, 40).forEach((id)=>{
		if(!Array.isArray(o[id])){ return; }
		out[id.slice(0, 60)] = o[id].filter(isObj).slice(0, 40).map((r)=>({ key: str(r.key, 40), family: str(r.family, 40), label: str(r.label, 60), estimable: r.estimable === true,
			rr: num(r.rr) ? r.rr : null, lo: num(r.lo) ? r.lo : null, hi: num(r.hi) ? r.hi : null, corrected: r.corrected === true, n: nat(r.n) ? r.n : 0, ...(r.gap === true ? { gap: true } : {}) }));
	});
	return out;
}
function normSample(o){
	if(!isObj(o)){ return {}; }
	const out = {};
	if(isObj(o.mine)){ out.mine = { tags: Array.isArray(o.mine.tags) ? o.mine.tags.filter((t)=>typeof t === 'string').slice(0, 40).map((t)=>t.slice(0, 60)) : [] }; }
	if(Array.isArray(o.rodden)){ out.rodden = o.rodden.filter((t)=>typeof t === 'string').slice(0, 10).map((t)=>t.slice(0, 8)); }
	if(typeof o.withTime === 'boolean'){ out.withTime = o.withTime; }
	return out;
}
function normCertificate(c){
	if(!isObj(c)){ return null; }
	const fps = {};
	if(isObj(c.fingerprints)){ Object.keys(c.fingerprints).slice(0, 20).forEach((k)=>{ const v = c.fingerprints[k]; if(typeof v === 'string'){ fps[k] = v.slice(0, 80); }else if(isObj(v)){ fps[k] = primMap(v, 40, 80); } }); }
	const ck = isObj(c.clock) ? { now: str(c.clock.now, 40), tz: str(c.clock.tz, 60) } : null;
	return { fingerprints: fps, engine: isObj(c.engine) ? primMap(c.engine, 10, 40) : null, clock: ck };
}
function normHints(o){
	const out = {};
	if(!isObj(o)){ return null; }
	Object.keys(o).slice(0, 40).forEach((id)=>{ const h = o[id]; if(isObj(h)){ out[id.slice(0, 60)] = { ...(h.sequentialStop === true ? { sequentialStop: true } : {}), ...(typeof h.pMore === 'string' ? { pMore: h.pMore.slice(0, 80) } : {}), ...(typeof h.thresholdMore === 'string' ? { thresholdMore: h.thresholdMore.slice(0, 80) } : {}) }; } });
	return Object.keys(out).length ? out : null;
}

// 一次运行只存摘要(每条命题的裁决与计数、反例编号与名字前 50 个、判据计数、跑的方式),不存每例的正文
export function normRun(r){
	if(!isObj(r)){ return null; }
	const names = {};
	if(isObj(r.names)){ Object.keys(r.names).slice(0, 60).forEach((k)=>{ const x = r.names[k]; if(isObj(x)){ names[k.slice(0, 64)] = { name: str(x.name, 120), ...(x.birth ? { birth: str(x.birth, 40) } : {}), ...(x.rodden ? { rodden: str(x.rodden, 8) } : {}) }; } }); }
	const capped = isObj(r.capped) && nat(r.capped.ran) && (r.capped.want === 'all' || nat(r.capped.want)) ? { want: r.capped.want, ran: r.capped.ran } : null;
	return {
		at: num(r.at) ? r.at : 0, mode: r.mode === 'certificate' ? 'certificate' : 'app', claimFp: str(r.claimFp, 80),
		sample: normSample(r.sample), cases: nat(r.cases) ? r.cases : 0,
		statements: (Array.isArray(r.statements) ? r.statements : []).slice(0, 40).map(normStatement).filter(Boolean),
		definitions: (Array.isArray(r.definitions) ? r.definitions : []).filter(isObj).slice(0, 80).map((d)=>({ name: str(d.name, 60), ...counts3(d) })),
		names, cellStats: normCellStats(r.cellStats),
		defExamples: (Array.isArray(r.defExamples) ? r.defExamples : []).filter(isObj).slice(0, 40).map((d)=>({ name: str(d.name, 60), yes: people(d.yes), no: people(d.no), unknown: people(d.unknown) })),
		extras: { forest: normForest(isObj(r.extras) ? r.extras.forest : null) }, certificate: normCertificate(r.certificate),
		note: str(r.note, 400),
		settingsFp: str(r.settingsFp, 80),
		aborted: r.aborted === true,   // 中途停下(只判了已算的例)
		trial: r.trial === true,       // 「先试 60 人」:只跑了命题样本的前一部分人
		...(capped ? { capped } : {}),  // 命题要的人数超过软件里一次能跑的(只判了前一部分):不作结论
		hints: normHints(r.hints),
		correction: ['none', 'bonferroni', 'holm'].indexOf(r.correction) >= 0 ? r.correction : '',
		...(r.detailsExternal === true ? { detailsExternal: true } : {}),   // 逐例明细在 IndexedDB(./runDetails),读库时并回
		...(r.imported === true ? { imported: true } : {}),   // 随整条断语从文件导入的那一次(不是在这台电脑上跑的;本机跑的不标)
	};
}

// 这一版跑过的每一次(只记摘要:时刻、方式、人数、各条裁决、是否只跑了一部分)。同一版命题换了排盘设置或资料再跑,
// 结论可能变 —— 上一次的结论不悄悄消失,在这里留得下(新的在前,最多 30 次)
export const RUN_LOG_MAX = 30;
function normRunLog(list){
	if(!Array.isArray(list)){ return []; }
	return list.filter((x)=>isObj(x) && num(x.at)).slice(0, RUN_LOG_MAX).map((x)=>({
		at: x.at, mode: x.mode === 'certificate' ? 'certificate' : 'app', cases: nat(x.cases) ? x.cases : 0, partial: x.partial === true,
		verdicts: Array.isArray(x.verdicts) ? x.verdicts.slice(0, 40).map((v)=>(VERDICTS.indexOf(v) >= 0 ? v : '')) : [],
		settingsFp: str(x.settingsFp, 80),
		...(x.certKey ? { certKey: str(x.certKey, 170) } : {}),
	}));
}
// 凭据的身份(判定层 + 命例指纹):同一份凭据导入两次不记两次
const certKeyOf = (run)=>{ const f = run && run.certificate && run.certificate.fingerprints; return f && typeof f.statements === 'string' ? `${f.statements}:${typeof f.cases === 'string' ? f.cases : ''}` : ''; };
export function runLogItem(run){
	const ck = run.mode === 'certificate' ? certKeyOf(run) : '';
	return { at: num(run.at) ? run.at : Date.now(), mode: run.mode === 'certificate' ? 'certificate' : 'app', cases: nat(run.cases) ? run.cases : 0, partial: runIsPartial(run),
		verdicts: (Array.isArray(run.statements) ? run.statements : []).map((s)=>str(s && s.verdict, 20)), settingsFp: str(run.settingsFp, 80), ...(ck ? { certKey: ck } : {}) };
}

// 旧版留档的一份
function normVersion(v){
	if(!isObj(v) || typeof v.fp !== 'string' || !v.fp || !isObj(v.claim)){ return null; }
	return {
		fp: v.fp.slice(0, 80), lockedAt: num(v.lockedAt) ? v.lockedAt : 0, claim: v.claim, lastRun: normRun(v.lastRun), runLog: normRunLog(v.runLog),
		retiredAt: num(v.retiredAt) ? v.retiredAt : 0, sawResult: v.sawResult === true, reason: str(v.reason, 300),
		...(v.tampered === true ? { tampered: true, claimFpActual: str(v.claimFpActual, 80) } : {}),
		...(v.withdrawn === true ? { withdrawn: true } : {}),                  // 撤销了「保存新版」:这一版连同结果收回留档
		...(v.priorReason ? { priorReason: str(v.priorReason, 300) } : {}),   // 当初改出这一版时写的理由(撤回后留着)
		...(v.fromRestore === true ? { fromRestore: true } : {}),             // 恢复备份时带回来的、本机没有的一版
		...(v.anonymized === true ? { anonymized: true } : {}),               // 导出时去掉了人名:这一版的指纹按去名后的命题算(文件里不留去名前的)
		...(v.anonymizedClaimOnly === true ? { anonymizedClaimOnly: true } : {}),   // 导出时命题去了名,但指纹记的是锁定时那份命题的(那份不在手边,换不了)
	};
}
export const versionKey = (v)=>`${(v && v.fp) || ''}@${(v && v.lockedAt) || 0}`;

// 早先每条断语里记的排盘设置(settingsSeen):现在按指纹统一存在 horosa.verify.settings.v1,这里只为迁移与恢复旧备份收着
const PLACE_KEY_RE = /(^|\.)(place|gpsLat|gpsLon)$/;
export function stripPlace(values){ const out = {}; Object.keys(values || {}).forEach((k)=>{ if(!PLACE_KEY_RE.test(k) && prim(values[k])){ out[k] = values[k]; } }); return out; }
function normSettingsSeen(o){
	if(!isObj(o)){ return null; }
	const out = {};
	Object.keys(o).slice(0, 5).forEach((k)=>{ if(isObj(o[k])){ out[k.slice(0, 80)] = stripPlace(o[k]); } });
	return Object.keys(out).length ? out : null;
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const validClaimId = (id)=>typeof id === 'string' && ID_RE.test(id);
export function normalizeClaimEntry(x){
	if(!isObj(x) || !validClaimId(x.id) || !isObj(x.claim)){ return null; }
	const now = Date.now();
	const legacy = normSettingsSeen(x.settingsSeen);
	return {
		id: x.id, title: str(x.title || x.claim.title, 120) || '未命名断语', claim: x.claim, source: normSource(x.source), quote: str(x.quote, 600),
		locked: isObj(x.locked) && typeof x.locked.fp === 'string' && x.locked.fp ? { fp: x.locked.fp.slice(0, 80), at: num(x.locked.at) ? x.locked.at : now, ...(x.locked.viaCertificate === true ? { viaCertificate: true } : {}),
			...(x.locked.anonymized === true ? { anonymized: true } : {}) } : null,   // anonymized = 导出时去掉了人名,锁定指纹按去名后的命题算(锁定时刻不变);早先文件里的去名前指纹不收
		versions: (Array.isArray(x.versions) ? x.versions : []).map(normVersion).filter(Boolean),   // 只增不删:不截断(写不进就整条保存失败、界面报错)
		lastRun: normRun(x.lastRun),
		runLog: normRunLog(x.runLog),
		...(legacy ? { settingsSeen: legacy } : {}),
		...(num(x.importedAt) && x.importedAt > 0 ? { importedAt: x.importedAt } : {}),   // 这条(或并进来的记录)是从导出的整条断语文件导入的
		createdAt: num(x.createdAt) ? x.createdAt : now, updatedAt: num(x.updatedAt) ? x.updatedAt : now,
	};
}
function normSource(s){
	if(!isObj(s) || typeof s.book !== 'string' || !s.book){ return null; }
	const a = isObj(s.anchor) ? { para: nat(s.anchor.para) ? s.anchor.para : 0, start: nat(s.anchor.start) ? s.anchor.start : 0, end: nat(s.anchor.end) ? s.anchor.end : 0, exact: str(s.anchor.exact, 400), prefix: str(s.anchor.prefix, 32), suffix: str(s.anchor.suffix, 32) } : null;
	return { book: s.book.slice(0, 120), mine: s.mine === true, chapter: nat(s.chapter) ? s.chapter : 0, title: str(s.title, 120), chapterTitle: str(s.chapterTitle, 80), page: str(s.page, 24), anchor: a };
}

export function newClaimId(){ return `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`; }

// 读库:按存的原串缓存解析结果(每改一个字都要读一遍整库;原串没变就不再解析、规整 500 条)。条目冻结:读到的是共享的那一份,改要另造
const sortList = (list)=>list.slice().sort((a, b)=>b.updatedAt - a.updatedAt).slice(0, VERIFY_CLAIMS_MAX);
const freeze = (e)=>{ if(e){ Object.freeze(e.versions); Object.freeze(e.runLog); Object.freeze(e); } return e; };
let libCache = { raw: undefined, gen: -1, list: [] };

// ── 逐例明细:读出时并回、写入时两段式瘦身(./runDetails)──
// 并回:运行身上标着 detailsExternal、自己没带明细的,去镜像里取;取到就放回(并去掉标记,看起来与内联的一样),
// 取不到:镜像已预载完 = detailsMissing(这台电脑上没有 —— 在别处恢复的备份,或当时没能存下),
// 明细库读不出来 = detailsUnreadable(界面给「重试」),还在预载 / 正去库里补读 = detailsLoading;
// 本机存储满、明细库也没写进去 —— 明细只在本次打开期间有 = detailsVolatile。这几个标记只在读出时加,写回前一律去掉
const TRANSIENT_RUN_FLAGS = ['detailsMissing', 'detailsLoading', 'detailsUnreadable', 'detailsVolatile'];
function stripTransient(run){
	if(!isObj(run) || !TRANSIENT_RUN_FLAGS.some((k)=>k in run)){ return run; }
	const out = { ...run }; TRANSIENT_RUN_FLAGS.forEach((k)=>{ delete out[k]; });
	return out;
}
function hydrateRun(claimId, run){
	const clean = stripTransient(run);
	if(!clean){ return clean; }
	const id = RD.runDetailId(claimId, clean);
	if(clean.detailsExternal !== true || RD.hasInlineDetails(clean)){ return id && detailsVolatile.has(id) ? { ...clean, detailsVolatile: true } : clean; }
	const d = RD.get(id);
	if(d){ const out = RD.mergeRunDetails(clean, d); delete out.detailsExternal; if(detailsVolatile.has(id)){ out.detailsVolatile = true; } return out; }
	const st = RD.getLoadState();
	if(st === 'failed' || (st === 'ok' && RD.isLookupFailed(id))){ return { ...clean, detailsUnreadable: true }; }
	if(!RD.isLoaded()){ return { ...clean, detailsLoading: true }; }
	// 预载完了镜像里却没有:多半是另一个窗口刚写进来的 —— 先去库里补读一次(读到了界面自动重读),补读过确实没有才说「不在本机」
	if(st === 'ok' && !RD.isAbsent(id)){ RD.lookup(id); return { ...clean, detailsLoading: true }; }
	return { ...clean, detailsMissing: true };
}
function hydrateEntry(e){
	if(!e){ return e; }
	const hasExt = (r)=>!!(r && r.detailsExternal === true);
	if(!hasExt(e.lastRun) && !(e.versions || []).some((v)=>hasExt(v.lastRun))){ return e; }
	return { ...e, lastRun: hydrateRun(e.id, e.lastRun), versions: (e.versions || []).map((v)=>(hasExt(v.lastRun) ? { ...v, lastRun: hydrateRun(e.id, v.lastRun) } : v)) };
}
// 瘦身一次运行:只拿掉「已确认落盘、内容相同」的明细(此刻库开不开得了都一样 —— 那份已在库里);还没落盘的照旧内联,
// 同时送去落盘,落盘后再瘦一次。force = localStorage 写不进时连「正在落盘」的也先拿掉(镜像里有、落盘就在这几毫秒;比整条存不进强)——
//   这一份若最终没落成(连重连再试都失败),把明细放回内联(reslim 重写一遍);放回也写不进(存储一直满)→ 记 detailsVolatile,
//   结果页照实说「明细只在本次打开期间有」并给出路。落盘失败的 id 冷却 60 秒后再试,不整个会话拉黑
const putting = new Set();
const forcedSlim = new Set();
const reinlinePending = new Set();   // 强制瘦身后没落成、等着放回内联的
const detailsVolatile = new Set();   // 放回内联也没写进去:明细只在本次打开期间有
const detailsFailed = new Map();     // 落盘失败的 id → 冷却到的时刻
const FAILED_COOLDOWN_MS = 60 * 1000;
const coolingDown = (id)=>detailsFailed.has(id) && Date.now() < detailsFailed.get(id);
function slimRun(claimId, run, force){
	const clean = stripTransient(run);
	if(!RD.hasInlineDetails(clean)){ return clean; }
	const id = RD.runDetailId(claimId, clean);
	if(!id){ return clean; }
	const { slim, details } = RD.splitRunDetails(clean);
	if(RD.isPersisted(id, details)){ return slim; }
	if(!RD.durable() || coolingDown(id)){ return clean; }
	if(!putting.has(id)){
		putting.add(id);
		RD.put(id, details).then((ok)=>{
			putting.delete(id);
			if(ok){
				detailsFailed.delete(id); reinlinePending.delete(id);
				// 曾标「只在本次打开期间有」的这一份现在落成了:标记撤掉,缓存作废(界面在 bump 时已按旧标记读过一遍)
				if(detailsVolatile.delete(id)){ libCache = { raw: undefined, gen: -1, list: [] }; emit(); }
			}
			else{ detailsFailed.set(id, Date.now() + FAILED_COOLDOWN_MS); if(forcedSlim.has(id)){ reinlinePending.add(id); } }
			if(ok || forcedSlim.has(id)){ forcedSlim.delete(id); scheduleReslim(); }
		});
	}
	if(force && RD.get(id)){ forcedSlim.add(id); return slim; }
	return clean;
}
function slimEntry(e, force){
	if(!e){ return e; }
	return { ...e, lastRun: slimRun(e.id, e.lastRun, force), versions: (e.versions || []).map((v)=>(v.lastRun ? { ...v, lastRun: slimRun(e.id, v.lastRun, force) } : v)) };
}
// 仍被引用着的运行 id(库里、回收站里、旧版留档里)与还在的断语 id(库里、回收站里);
// 哪把键读不出来(坏了)时回 null —— 不清孤儿(宁可多留)
function referencedRunIds(){
	const ids = new Set(); const claims = new Set();
	const add = (e)=>{ if(!isObj(e)){ return; } if(e.id){ claims.add(`${e.id}`); } [e.lastRun].concat((Array.isArray(e.versions) ? e.versions : []).map((v)=>v && v.lastRun)).forEach((r)=>{ const id = RD.runDetailId(e.id, r); if(id){ ids.add(id); } }); };
	for(const [key, pick] of [[VERIFY_CLAIMS_KEY, (x)=>x], [VERIFY_TRASH_KEY, (x)=>x && x.entry]]){
		const raw = safeLocalStorageGet(key);
		if(raw === null){ continue; }
		let list;
		try{ list = JSON.parse(raw); }catch(e){ return null; }
		if(!Array.isArray(list)){ return null; }
		list.forEach((x)=>add(pick(x)));
	}
	return { ids, claims };
}
// 只清「断语还在、这次运行已不被引用」的(重跑盖掉的旧运行);断语本身不在的一条不动 —— 断语库那把键坏了被自愈清掉、
// 或「从空库开始」时,按引用去清会把整库明细删光(彻底删除各自经 dropClaim 带着清)
let lastPruneAt = 0;
function pruneOrphans(){
	if(!RD.durable() || Date.now() - lastPruneAt < 5000){ return; }
	const ref = referencedRunIds();
	if(!ref){ return; }
	lastPruneAt = Date.now();
	// 墓碑:彻底删除时库里那一份没删成的,补删;断语又回来了(从备份恢复)的不删、墓碑撤掉
	const tombs = readDetailDrops();
	if(tombs.length){
		const back = tombs.filter((id)=>ref.claims.has(id));
		if(back.length){ writeDetailDrops(readDetailDrops().filter((x)=>back.indexOf(x) < 0)); }
		tombs.filter((id)=>!ref.claims.has(id)).forEach((id)=>RD.dropClaim(id).then((ok)=>{ if(ok){ writeDetailDrops(readDetailDrops().filter((x)=>x !== id)); } }));
	}
	if(!ref.claims.size){ return; }
	RD.prune(ref.ids, ref.claims);
}
function readDetailDrops(){ const v = readUserDataJson(VERIFY_DETAIL_DROPS_KEY, []); return Array.isArray(v) ? v.filter((x)=>typeof x === 'string' && x).slice(0, 500) : []; }
function writeDetailDrops(list){ if(list.length){ safeJsonStringifyToStorage(VERIFY_DETAIL_DROPS_KEY, list.slice(0, 500)); }else if(safeLocalStorageGet(VERIFY_DETAIL_DROPS_KEY) !== null){ safeLocalStorageSet(VERIFY_DETAIL_DROPS_KEY, '[]'); } }
// 落盘确认后把库与回收站重写成瘦身后的样子(内容不变,只是明细换了住处);没落成的放回内联;没有可改的就不写
let reslimTimer = null;
function scheduleReslim(){
	if(reslimTimer || typeof setTimeout !== 'function'){ return; }
	reslimTimer = setTimeout(()=>{ reslimTimer = null; reslimNow(); }, 0);
}
function reslimNow(){
	if(!RD.durable() && !reinlinePending.size){ return; }
	const raw = safeLocalStorageGet(VERIFY_CLAIMS_KEY);
	if(raw !== null){
		const list = listClaims();
		let text = null;
		try{ text = JSON.stringify(list.map((e)=>slimEntry(e))); }catch(e){ text = null; }
		let wrote = text === raw;
		if(text && text !== raw && safeLocalStorageSet(VERIFY_CLAIMS_KEY, text) !== false){ libCache = { raw: text, gen: RD.generation(), list: sortList(list.map(freeze)) }; wrote = true; }
		// 等着放回内联的:写成了 = 已放回;写不进(存储一直满)= 明细只在本次打开期间有,结果页照实说
		if(reinlinePending.size){
			const pend = [...reinlinePending]; reinlinePending.clear();
			pend.forEach((id)=>{ if(wrote){ detailsVolatile.delete(id); }else{ detailsVolatile.add(id); } });
			if(!wrote){ libCache = { raw: undefined, gen: -1, list: [] }; emit(); }
		}
	}
	const traw = safeLocalStorageGet(VERIFY_TRASH_KEY);
	if(traw !== null){
		const t = listTrash();
		let text = null;
		try{ text = JSON.stringify(t.map((x)=>({ ...x, entry: slimEntry(x.entry) }))); }catch(e){ text = null; }
		if(text && text !== traw){ safeLocalStorageSet(VERIFY_TRASH_KEY, text); }
	}
	pruneOrphans();
}
// 第一次读库时:预载明细镜像;镜像变了(预载完 / 新的落盘了)→ 通知界面重读,并把能瘦的瘦掉(旧数据的迁移也走这里)
let detailsInited = false;
function initDetails(){
	if(detailsInited || typeof window === 'undefined'){ return; }
	detailsInited = true;
	RD.onChange(()=>{ emit(); if(RD.durable() || detailsFailed.size){ scheduleReslim(); } });
	// 另一个窗口改了断语库 / 回收站:它写进明细库的那几份本窗口镜像里没有 —— 之前「库里没有」的结论作废,读出时再补读
	// 另一个窗口彻底删掉的断语(库里、回收站里都没了):它在明细库里那几份多半已被那边删掉,本窗口「已落盘」的记号也作废 ——
	//   否则这条断语之后再回来(导入整条 / 撤销)时,本窗口会按过期的记号把内联明细瘦掉,明细库里却已没有那一份(哪把键读不出来就不动)
	try{ window.addEventListener('storage', (e)=>{ if(!e || e.key === null || e.key === VERIFY_CLAIMS_KEY || e.key === VERIFY_TRASH_KEY){ RD.forgetLookups(); libCache = { raw: undefined, gen: -1, list: [] }; const ref = referencedRunIds(); if(ref){ RD.forgetPersistedExcept(ref.claims); } } }); }catch(e){ /* 无窗口 */ }
	RD.ensureLoaded();
}
// 明细库读不出来时(界面「重试」):再预载一次;读到了界面自动重读
export function retryRunDetails(){ initDetails(); RD.forgetLookups(); libCache = { raw: undefined, gen: -1, list: [] }; const p = RD.retryLoad(); emit(); return p; }
// 导出 / 交给别处之前:等明细预载完(没预载完时读到的是瘦身后的空壳)
export function whenRunDetailsReady(){ initDetails(); return RD.ensureLoaded().then(()=>{ listClaims(); listTrash(); return RD.lookupsSettled(); }); }
// 彻底删掉一条断语(库里、回收站里都没有了)时连同它的明细一起删
function dropDetailsIfGone(id){
	if(!id || listClaims().some((x)=>x.id === id) || listTrash().some((x)=>x.id === id)){ return; }
	// 库里那一份没删成(打开在退避期 / 连接失效):记墓碑,下次清孤儿时补删
	RD.dropClaim(id).then((ok)=>{ if(!ok){ const t = readDetailDrops(); if(t.indexOf(id) < 0){ writeDetailDrops(t.concat([id])); } } });
}
export function __resetVerifyStoreCachesForTests(){ libCache = { raw: undefined, gen: -1, list: [] }; detailsInited = false; putting.clear(); forcedSlim.clear(); detailsFailed.clear(); reinlinePending.clear(); detailsVolatile.clear(); lastPruneAt = 0; if(reslimTimer){ clearTimeout(reslimTimer); reslimTimer = null; } }

export function listClaims(){
	initDetails();
	const raw = safeLocalStorageGet(VERIFY_CLAIMS_KEY);
	const g = RD.generation();
	if(raw !== null && raw === libCache.raw && g === libCache.gen){ return libCache.list.slice(); }
	const parsed = readUserDataJson(VERIFY_CLAIMS_KEY, []);
	const list = sortList((Array.isArray(parsed) ? parsed : []).map(normalizeClaimEntry).filter(Boolean).map(hydrateEntry).map(freeze));
	libCache = { raw, gen: g, list };
	return list.slice();
}

function emit(){ try{ window.dispatchEvent(new CustomEvent(VERIFY_EVENT)); }catch(e){ /* 无窗口 */ } }
// 断语库、待定新版、回收站、排盘设置任一把在别的窗口被改(storage 事件)或本页改了(VERIFY_EVENT),都通知
const WATCHED = [VERIFY_CLAIMS_KEY, VERIFY_DRAFTS_KEY, VERIFY_TRASH_KEY, VERIFY_SETTINGS_KEY];
export function subscribeClaims(fn){
	if(typeof window === 'undefined'){ return ()=>{}; }
	const onStorage = (e)=>{ if(!e || e.key === null || WATCHED.indexOf(e.key) >= 0){ fn(); } };
	window.addEventListener(VERIFY_EVENT, fn);
	window.addEventListener('storage', onStorage);
	return ()=>{ window.removeEventListener(VERIFY_EVENT, fn); window.removeEventListener('storage', onStorage); };
}
function write(list){
	let text;
	try{ text = JSON.stringify(list.map((e)=>slimEntry(e))); }catch(e){ return false; }
	let ok = safeLocalStorageSet(VERIFY_CLAIMS_KEY, text) !== false;
	// 写不进(多半是本机存储满了):正在落盘的明细也先从这份里拿掉再试一次(镜像里有,落盘就在这几毫秒;比整条存不进强)
	if(!ok && RD.durable()){
		let forced = null;
		try{ forced = JSON.stringify(list.map((e)=>slimEntry(e, true))); }catch(e){ forced = null; }
		if(forced && forced !== text){ text = forced; ok = safeLocalStorageSet(VERIFY_CLAIMS_KEY, text) !== false; }
	}
	if(ok){ libCache = { raw: text, gen: RD.generation(), list: sortList(list.map(hydrateEntry).map(freeze)) }; emit(); }
	return ok;
}

// 命题的指纹(与命令行凭据里的命题指纹同一算法)
export function claimFingerprint(claim){ return fingerprint(claim); }
const currentFp = (e)=>(e.locked ? e.locked.fp : claimFingerprint(e.claim));

// 存一条(新建或改);改的是已锁定的命题且内容变了 → 旧版连同它的结果收进 versions,新版解锁、清掉旧结果。
// opts.reason = 为什么改(看过完整结论之后再改已锁定的命题,界面要求写一句;记在留档的那一版上,复核的人看得到)。
// 回 { ok, entry, list };写不进 / 满了 / 形状不对分别带 full / invalid
export function saveClaim(entry, opts){
	const list = listClaims();
	const prev = entry && entry.id ? list.find((x)=>x.id === entry.id) : null;
	let next = { ...(prev || {}), ...(entry || {}), id: (entry && entry.id) || newClaimId(), createdAt: prev ? prev.createdAt : Date.now(), updatedAt: Date.now() };
	if(next.__keepVersions){ delete next.__keepVersions; }
	else if(prev && prev.locked && entry && entry.claim && claimFingerprint(entry.claim) !== prev.locked.fp){
		// sawResult = 留档的这一版跑出过完整结论(看过结论再改的,结论行与库级统计都要算上)
		next = { ...next, versions: [{ fp: prev.locked.fp, lockedAt: prev.locked.at, claim: prev.claim, lastRun: prev.lastRun, runLog: prev.runLog || [], retiredAt: Date.now(), sawResult: runConclusive(prev.lastRun), reason: str(opts && opts.reason, 300), ...(prev.locked.anonymized === true ? { anonymized: true } : {}) }].concat(prev.versions || []), locked: null, lastRun: null, runLog: [] };
	}
	const n = normalizeClaimEntry(next);
	if(!n){ return { ok: false, entry: null, list, invalid: true }; }
	if(!prev && list.length >= VERIFY_CLAIMS_MAX){ return { ok: false, entry: null, list, full: true }; }
	const out = [n].concat(list.filter((x)=>x.id !== n.id));
	const ok = write(out);
	return { ok, entry: ok ? n : null, list: ok ? out : list };
}

// 锁定(运行前):记下指纹与时刻;已锁且指纹相同 = 原样。opts.viaCertificate = 导入凭据时才锁(凭据是之前在命令行跑的:界面照实写)
export function lockClaim(id, opts){
	const list = listClaims();
	const c = list.find((x)=>x.id === id);
	if(!c){ return { ok: false }; }
	const fp = claimFingerprint(c.claim);
	if(c.locked && c.locked.fp === fp){ return { ok: true, entry: c }; }
	// 锁着但内容与锁时不同(别处直接改了存储):先按「改了已锁命题」把旧版留档(连同它的结果与运行记录),再锁新版
	if(c.locked){
		// 留档里的命题是被改过的内容,与锁定时的指纹对不上:如实标出,不冒充锁定时那一版;这一版的结果与运行记录跟着留档,新版从零记
		const v = { fp: c.locked.fp, lockedAt: c.locked.at, claim: c.claim, claimFpActual: fp, tampered: true, lastRun: c.lastRun, runLog: c.runLog, sawResult: runConclusive(c.lastRun), retiredAt: Date.now() };
		return saveClaim({ ...c, versions: [v].concat(c.versions || []), locked: { fp, at: Date.now() }, lastRun: null, runLog: [], __keepVersions: true });
	}
	return saveClaim({ ...c, locked: { fp, at: Date.now(), ...(opts && opts.viaCertificate ? { viaCertificate: true } : {}) } });
}

// 存一次运行结果。五条规矩:
//   · 有技法一例都没起出盘的不存(回 castFailed):那时判据全是「不知道」,存下来会把「盘没起出来」记成断语「还判不了」,还会盖掉之前的好结果;
//   · 结果只挂在跑的那一版命题上(按指纹):跑的时候命题改过、旧版已留档,结果就挂到留档里那一版,不冒充新版的结果;
//     哪一版都对不上(例如导入了别的命题的凭据)= 不存,回 mismatch;断语已经删了 = 回 missing;
//   · 不完整的这次(中途停下 / 试跑 / 没跑全)不盖掉同一版已有的完整结果(回 kept,界面照实提示);
//   · 每一次(含没盖掉的)都记进这一版的运行记录(runLog):同一版换了设置再跑、结论变了,看得出来;
//   · 同一份凭据导入两次只记一次(回 duplicate)。排盘设置按指纹另存一份(写不进不拦结果)。
export function saveClaimRun(id, run){
	const c = listClaims().find((x)=>x.id === id);
	if(!run){ return { ok: false }; }
	if(!c){ return { ok: false, missing: true }; }
	if(castBlocked(run)){ return { ok: false, castFailed: true }; }
	const fp = run.claimFp || '';
	const ck = run.mode === 'certificate' ? certKeyOf(run) : '';
	const seenCert = (log, last)=>!!ck && ((log || []).some((x)=>x.certKey === ck) || certKeyOf(last) === ck);
	const keepComplete = (prevRun)=>runIsPartial(run) && prevRun && !runIsPartial(prevRun) && prevRun.claimFp === fp;
	const logged = (log)=>[runLogItem(run)].concat(log || []).slice(0, RUN_LOG_MAX);
	let r;
	if(!fp || fp === claimFingerprint(c.claim)){
		if(seenCert(c.runLog, c.lastRun)){ return { ok: true, duplicate: true, entry: c }; }
		if(keepComplete(c.lastRun)){ r = saveClaim({ ...c, runLog: logged(c.runLog), __keepVersions: true }); r = { ...r, kept: true, entry: r.entry || c }; }
		else{ r = saveClaim({ ...c, lastRun: run, runLog: logged(c.runLog), __keepVersions: true }); }
	}else{
		const vi = (c.versions || []).findIndex((v)=>v.fp === fp || v.claimFpActual === fp);
		if(vi < 0){ return { ok: false, mismatch: true }; }
		const versions = c.versions.slice();
		const v0 = versions[vi];
		if(seenCert(v0.runLog, v0.lastRun)){ return { ok: true, duplicate: true, entry: c, toVersion: true }; }
		versions[vi] = keepComplete(v0.lastRun) ? { ...v0, runLog: logged(v0.runLog) } : { ...v0, lastRun: run, runLog: logged(v0.runLog) };
		r = saveClaim({ ...c, versions, __keepVersions: true });
		r = { ...r, toVersion: true, ...(keepComplete(v0.lastRun) ? { kept: true, entry: r.entry || c } : {}) };
	}
	if(r.ok && run.settingsFp && isObj(run.settings)){ recordSettingsSnapshot(run.settingsFp, run.settings); }
	return r;
}

// ── 运行时的排盘设置:按指纹存一份(断语里只记指纹;同一套设置跑一百次也只存一份)。不含地点与经纬度:
//    那是「当前盘」的地点,与断语无关,记下来既泄露住址、又让「设置变了」的提示误报 ──
export const SETTINGS_SNAPSHOT_MAX = 200;
function listSnapshots(){ const m = readUserDataJson(VERIFY_SETTINGS_KEY, {}); return isObj(m) ? m : {}; }
export function getSettingsSnapshot(fp){ const s = fp ? listSnapshots()[fp] : null; return isObj(s) && isObj(s.values) ? stripPlace(s.values) : null; }
export function recordSettingsSnapshot(fp, values){
	const all = listSnapshots();
	if(all[fp]){ return true; }
	const keys = Object.keys(all).sort((a, b)=>(Number(all[b] && all[b].at) || 0) - (Number(all[a] && all[a].at) || 0)).slice(0, SETTINGS_SNAPSHOT_MAX - 1);
	const next = { [fp.slice(0, 80)]: { at: Date.now(), values: stripPlace(values) } };
	keys.forEach((k)=>{ next[k] = all[k]; });
	const ok = safeJsonStringifyToStorage(VERIFY_SETTINGS_KEY, next) !== false;
	if(ok){ emit(); }
	return ok;
}
// 早先存在每条断语里的设置(settingsSeen)搬到统一的那一把(去掉地点),断语里删掉。打开「验证」页时做一次;搬不进就不删
export function migrateSettingsSeen(){
	const raw = readUserDataJson(VERIFY_CLAIMS_KEY, []);
	if(!Array.isArray(raw) || !raw.some((x)=>isObj(x) && isObj(x.settingsSeen))){ return { ok: true, moved: 0 }; }
	const all = listSnapshots();
	let moved = 0;
	raw.forEach((x)=>{ if(isObj(x) && isObj(x.settingsSeen)){ Object.keys(x.settingsSeen).forEach((fp)=>{ const v = x.settingsSeen[fp]; if(isObj(v) && !all[fp]){ all[fp.slice(0, 80)] = { at: Number(x.updatedAt) || 0, values: stripPlace(v) }; moved += 1; } }); } });
	if(moved && safeJsonStringifyToStorage(VERIFY_SETTINGS_KEY, all) === false){ return { ok: false, moved: 0 }; }
	const ok = write(listClaims().map((e)=>{ if(!e.settingsSeen){ return e; } const o = { ...e }; delete o.settingsSeen; return o; }));
	return { ok, moved };
}

// 两次运行的排盘设置差在哪几项(按记下的设置;没记下的 = 说不清,回 null)
export function settingsDiff(entry, fpA, fpB){
	if(!fpA || !fpB || fpA === fpB){ return null; }
	const legacy = (entry && entry.settingsSeen) || {};
	const a = getSettingsSnapshot(fpA) || (legacy[fpA] ? stripPlace(legacy[fpA]) : null);
	const b = getSettingsSnapshot(fpB) || (legacy[fpB] ? stripPlace(legacy[fpB]) : null);
	if(!a || !b){ return null; }
	const keys = Array.from(new Set(Object.keys(a).concat(Object.keys(b))));
	return keys.filter((k)=>JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k)=>({ key: k, before: b[k], after: a[k] }));
}

// 这一版之前跑出过不同的结论吗(只比完整的运行):回最近一次与这次不同的那条记录,没有回 null
export function earlierDifferentVerdict(entry){
	const log = (entry && entry.runLog) || [];
	const full = log.filter((x)=>!x.partial);
	if(full.length < 2){ return null; }
	const cur = full[0].verdicts.join(',');
	return full.slice(1).find((x)=>x.verdicts.join(',') !== cur) || null;
}

// 原样放回一条(只用于整条导入与恢复类的写入):不走「改了已锁命题就留档」那套,直接把那一份写回
export function replaceClaim(entry){
	const n = normalizeClaimEntry(entry);
	if(!n){ return { ok: false, invalid: true }; }
	const list = listClaims();
	const out = [n].concat(list.filter((x)=>x.id !== n.id));
	const ok = write(out);
	return { ok, entry: ok ? n : null };
}

// 撤销「新建 / 复制 / 导入」:只在建好之后没动过时(锁定、结果、运行记录、留档、命题、名字都还是建时那样,也没有待定新版)把它放进回收站;
// 动过的不自动撤(撤了会把之后的记录一起拿走),回 touched,界面说清楚、要删请从「⋯」删除
const madeSig = (x)=>JSON.stringify([x.title, claimFingerprint(x.claim), x.locked ? `${x.locked.fp}@${x.locked.at}` : '', x.lastRun ? x.lastRun.at : 0, x.runLog.length, x.versions.length]);
// 建好之后还没动过吗(撤销前先问「回收站满了」要用:动过的不会进回收站,不必问)
export function madeIsUntouched(made){
	const e = made ? listClaims().find((x)=>x.id === made.id) : null;
	return !!e && madeSig(e) === madeSig(made) && !getDraft(e.id);
}
export function trashIfUntouched(made){
	const e = made ? listClaims().find((x)=>x.id === made.id) : null;
	if(!e){ return { ok: false, missing: true }; }
	if(madeSig(e) !== madeSig(made) || getDraft(e.id)){ return { ok: false, touched: true }; }
	return removeClaim(e.id);
}

// 当前这一版与留档里的某一版对调:当前那一版连同锁定、结果、运行记录收进留档(只增不删),指定的那一版回到当前。
//   撤销「保存新版」:opts = { withdrawn: true, reason, priorReason } —— 新版收回留档标「已撤回」,上一版回到当前;
//     跑到一半的那次,结果照样挂得上这份留档(按指纹);新版没锁、没跑过时 opts.archiveCurrent = false(没有可留的,改动回到待定新版);
//   重做:把撤回的那一版对调回来(上一版重新留档,理由照当初写的)。
export function swapCurrentWithVersion(id, key, opts){
	const o = opts || {};
	const c = listClaims().find((x)=>x.id === id);
	if(!c){ return { ok: false, missing: true }; }
	const vi = c.versions.findIndex((v)=>versionKey(v) === key);
	if(vi < 0){ return { ok: false, missing: true }; }
	const v = c.versions[vi];
	const rest = c.versions.filter((_, i)=>i !== vi);
	const archived = o.archiveCurrent === false ? null : { fp: currentFp(c), lockedAt: c.locked ? c.locked.at : 0, claim: c.claim, lastRun: c.lastRun, runLog: c.runLog, retiredAt: Date.now(), sawResult: runConclusive(c.lastRun),
		reason: str(o.reason, 300), ...(o.withdrawn ? { withdrawn: true } : {}), ...(o.priorReason ? { priorReason: str(o.priorReason, 300) } : {}), ...(c.locked && c.locked.anonymized === true ? { anonymized: true } : {}) };
	const next = { ...c, claim: v.claim, locked: v.lockedAt ? { fp: v.fp, at: v.lockedAt, ...(v.anonymized === true ? { anonymized: true } : {}) } : null, lastRun: v.lastRun || null, runLog: v.runLog || [], versions: (archived ? [archived] : []).concat(rest), __keepVersions: true };
	const r = saveClaim(next);
	return { ...r, reinstated: v, archivedKey: archived ? versionKey(archived) : '' };
}

// ── 回收站:删掉的断语整条留着(连同旧版留档与结果、没存的改动),最多 TRASH_MAX 条;满了再删会挤掉最早删的那条(界面先说)──
export const TRASH_MAX = 50;
export function listTrash(){
	initDetails();
	const raw = readUserDataJson(VERIFY_TRASH_KEY, []);
	return (Array.isArray(raw) ? raw : []).map((x)=>{
		const e = isObj(x) && hydrateEntry(normalizeClaimEntry(x.entry));
		return e ? { id: e.id, deletedAt: num(x.deletedAt) ? x.deletedAt : 0, entry: e } : null;
	}).filter(Boolean).sort((a, b)=>b.deletedAt - a.deletedAt).filter((x, i, all)=>all.findIndex((y)=>y.id === x.id) === i).slice(0, TRASH_MAX);   // 同一条断语只留最近删的那一份
}
function writeTrash(list){ const ok = safeJsonStringifyToStorage(VERIFY_TRASH_KEY, list.map((x)=>(x && x.entry ? { ...x, entry: slimEntry(x.entry) } : x))); if(ok !== false){ emit(); } return ok !== false; }
// 删这一条会把回收站里最早删的那条挤掉吗(回被挤掉的那条,不会挤就 null)
export function trashEvictionFor(id){
	const t = listTrash();
	if(t.length < TRASH_MAX || t.some((x)=>x.id === id)){ return null; }
	return t[t.length - 1];
}
// 回收站里已有同一条(恢复备份时带回来、又删了一次等):两份并起来(旧版留档与运行记录取并集,claimMerge),不整份顶掉早先那份。
// 被挤掉的那条(永久删除)的待定新版与明细,等调用方把这次删除整个做成了再清(settleEviction)—— 中途写不进要回滚时它还得在
function pushTrash(entry){
	const evicted = trashEvictionFor(entry.id);
	const t = listTrash();
	const prev = t.find((x)=>x.id === entry.id);
	const kept = prev ? (normalizeClaimEntry(mergeClaimEntries(entry, prev.entry)) || entry) : entry;
	const ok = writeTrash([{ id: entry.id, deletedAt: Date.now(), entry: kept }].concat(t.filter((x)=>x.id !== entry.id)).slice(0, TRASH_MAX));
	return ok ? { ok: true, evicted, prev: prev || null } : { ok: false };
}
function settleEviction(evicted){ if(evicted && !listClaims().some((x)=>x.id === evicted.id)){ dropDraft(evicted.id); dropDetailsIfGone(evicted.id); } }
function dropTrash(id){ return writeTrash(listTrash().filter((x)=>x.id !== id)); }
// 删一条:先放进回收站(可放回,没存的改动留着、放回后接着改),再从库里拿掉;回收站写不进 = 不删,回 trash: false
//   (界面再问要不要直接永久删除:opts.permanent = 不进回收站,连没存的改动一起清掉)
//   库里那一下写不进 = 回收站按删之前的原串写回(早先已在回收站里的同一条那份、被挤掉的那条都原样回来;不是只把这一条拿出来)。
//   原串也写不回(存储一直满):退一步写「删之前的回收站,只少了被挤掉的那条」—— 同一条早先那份放回原样,只拿掉这次放进去的;
//   被挤掉的那条(删除前确认过会永久清掉它)照永久删除收尾。这一步也写不进就保持现状:回收站里这条那份是两份并起来的,
//   早先那份的留档与运行记录都在里面,放回时与库里这条再并 —— 哪一种都不丢早先那份(回 trashRestored / evictedLost,界面照实说)
export function removeClaim(id, opts){
	const list = listClaims();
	const hit = list.find((x)=>x.id === id);
	if(!hit){ return { ok: true, list }; }
	const out = list.filter((x)=>x.id !== id);
	if(opts && opts.permanent){ const ok = write(out); if(ok){ dropDraft(id); dropDetailsIfGone(id); } return { ok, list: ok ? out : list, permanent: true }; }
	const trashBefore = safeLocalStorageGet(VERIFY_TRASH_KEY);
	const pushed = pushTrash(hit);
	if(!pushed.ok){ return { ok: false, list, trash: false }; }
	const ok = write(out);
	if(!ok){
		const back = trashBefore === null ? writeTrash([]) : safeLocalStorageSet(VERIFY_TRASH_KEY, trashBefore) !== false;
		if(back){ if(trashBefore !== null){ emit(); } return { ok, list, evicted: null, trashRestored: true }; }
		const fell = writeTrash((pushed.prev ? [pushed.prev] : []).concat(listTrash().filter((x)=>x.id !== id)));
		if(pushed.evicted){ settleEviction(pushed.evicted); }
		return { ok, list, evicted: null, trashRestored: false, trashFallback: fell, evictedLost: pushed.evicted || null };
	}
	settleEviction(pushed.evicted);
	return { ok, list: out, evicted: pushed.evicted };
}
// 放回:库里已有同 id 的(恢复备份时回来过)→ 两份并起来(旧版留档与运行记录取并集,claimMerge),不丢回收站这份
export function restoreFromTrash(id){
	const hit = listTrash().find((x)=>x.id === id);
	if(!hit){ return { ok: false, missing: true }; }
	const list = listClaims();
	const have = list.find((x)=>x.id === id);
	let entry = hit.entry;
	if(have){
		entry = normalizeClaimEntry(mergeClaimEntries(have, hit.entry)) || have;
		if(!write([entry].concat(list.filter((x)=>x.id !== id)))){ return { ok: false }; }
	}else{
		if(list.length >= VERIFY_CLAIMS_MAX){ return { ok: false, full: true }; }
		if(!write([hit.entry].concat(list))){ return { ok: false }; }
	}
	dropTrash(id);
	return { ok: true, entry, merged: !!have };
}
// 永久删掉回收站里的一条 / 清空(界面先确认);那条没存的改动(待定新版)一起清掉 —— 断语都没了,留着只占地方
export function purgeTrash(id){ const ok = dropTrash(id); if(ok && !listClaims().some((x)=>x.id === id)){ dropDraft(id); dropDetailsIfGone(id); } return { ok }; }
export function emptyTrash(){
	const ids = listTrash().map((x)=>x.id);
	const ok = writeTrash([]);
	if(ok){ const live = new Set(listClaims().map((x)=>x.id)); const all = listDrafts(); const keep = all.filter((d)=>!ids.includes(d.id) || live.has(d.id)); if(keep.length !== all.length){ writeDrafts(keep); } ids.forEach((x)=>{ if(!live.has(x)){ dropDetailsIfGone(x); } }); }
	return { ok };
}

// 复制一份:命题、出处、原句照抄,没有锁定 / 旧版 / 结果(做变体不必从头写;改已锁定的命题会多一份留档,复制不会)
export function duplicateClaim(id){
	const c = listClaims().find((x)=>x.id === id);
	if(!c){ return { ok: false, missing: true }; }
	return saveClaim({ title: `${c.title}(副本)`.slice(0, 120), claim: JSON.parse(JSON.stringify(c.claim)), source: c.source, quote: c.quote });
}

// 同一处原文(典籍里同一段同几个字)已有断语:回最近的那条(「验证这句」先打开已有的,不重复建)。
// 在给定的断语清单里找(阅读器订阅着断语库,手里已经有清单,不必每张笔记卡都重读一遍存储)。
// 两边都带锚点的按「同一处」认:字相同、且落在同一段同一字位(同一卷里两处划了同样的字是两条);
// texts(可选)= 这一卷各段原文:给了就先把两边的锚点按原文找回再比(书库更新后段号变了照样认得出是同一处);
// 没给原文(别的卷的笔记)而坐标对不上时,再比一次前后文(两边都记着、且都一样才算同一处 —— 与按原文找回锚点认同一处的依据一致),
// 且两边记下的段号至多差 CLAIM_ANCHOR_DRIFT_MAX 段(书库更新时前面增删几段的那种挪动;同一卷里隔得远的两处一字不差的重出段不混成一条)。
// 只有一边没有锚点(早先只记了原句的)才退回按原句比。
export const CLAIM_ANCHOR_DRIFT_MAX = 3;
export function matchClaimFromSource(list, source, quote, texts){
	if(!source || !source.book || !Array.isArray(list)){ return null; }
	const a = source.anchor || {};
	const q = `${quote || ''}`.trim();
	const chapter = Number.isInteger(source.chapter) ? source.chapter : 0;
	const found = (anc)=>{
		if(!Array.isArray(texts) || !anc || !anc.exact){ return null; }
		const r = resolveAnchor(anc, texts);
		return r && r.status !== 'lost' ? r : null;
	};
	let ra;   // 这一处找回后的位置:要比的时候才算一次
	return list.find((c)=>{
		const s = c && c.source;
		if(!s || s.book !== source.book || s.mine !== !!source.mine || s.chapter !== chapter){ return false; }
		const b = s.anchor || {};
		if(a.exact && b.exact){
			if(b.exact !== a.exact){ return false; }
			if(ra === undefined){ ra = found(a); }
			const rb = ra ? found(b) : null;
			if(ra && rb){ return ra.para === rb.para && ra.start === rb.start; }
			if(b.para === a.para && (!Number.isInteger(a.start) || !Number.isInteger(b.start) || a.start === b.start)){ return true; }
			const near = Number.isInteger(a.para) && Number.isInteger(b.para) && Math.abs(a.para - b.para) <= CLAIM_ANCHOR_DRIFT_MAX;
			return !ra && near && !!a.prefix && !!a.suffix && a.prefix === b.prefix && a.suffix === b.suffix;
		}
		return !!q && `${c.quote || ''}`.trim() === q;
	}) || null;
}

// ── 已锁定断语没存的改动(写盘的「待定新版」):[{ id, claim, baseFp, at }];baseFp = 基于哪一版(之后那一版又变了 = 冲突)──
//    只对已锁定的断语有意义(没锁定的改一步存一步):没锁定的那条带着的草稿不认、清掉(pruneDrafts)
export const VERIFY_DRAFTS_MAX = 100;
export function listDrafts(){
	const raw = readUserDataJson(VERIFY_DRAFTS_KEY, []);
	return (Array.isArray(raw) ? raw : []).filter((x)=>isObj(x) && validClaimId(x.id) && isObj(x.claim))
		.map((x)=>({ id: x.id, claim: x.claim, baseFp: str(x.baseFp, 80), at: num(x.at) ? x.at : 0 }))
		.sort((a, b)=>b.at - a.at).slice(0, VERIFY_DRAFTS_MAX);
}
function writeDrafts(list){ const ok = safeJsonStringifyToStorage(VERIFY_DRAFTS_KEY, list) !== false; if(ok){ emit(); } return ok; }
export function getDraft(id){ return (id && listDrafts().find((x)=>x.id === id)) || null; }
// claim = null 即去掉这一条的草稿
export function putDraft(id, claim, baseFp){
	if(!id){ return { ok: false }; }
	const all = listDrafts();
	const rest = all.filter((x)=>x.id !== id);
	if(!claim && rest.length === all.length){ return { ok: true }; }
	const next = claim ? [{ id, claim, baseFp: str(baseFp, 80), at: Date.now() }].concat(rest).slice(0, VERIFY_DRAFTS_MAX) : rest;
	return { ok: writeDrafts(next) };
}
export function dropDraft(id){ return putDraft(id, null); }
// 库里那条已不锁定(没锁定的改一步存一步,用不着待定新版)的草稿清掉;库里与回收站里都没有的也清掉
// 断语库那把键读不出来 / 不在(坏了被自愈清掉、存储被清过)或回收站那把读不出来时不清 —— 此刻看到的「库里没有」不是真的,
// 照引用去清会把全部已锁定断语的待定新版清光(与清孤儿 referencedRunIds 同一条防护;库是空的也写成 [],不会是缺键)
const listReadable = (raw)=>{ try{ return Array.isArray(JSON.parse(raw)); }catch(e){ return false; } };
function libraryReadable(){
	const lib = safeLocalStorageGet(VERIFY_CLAIMS_KEY);
	const bin = safeLocalStorageGet(VERIFY_TRASH_KEY);
	return lib !== null && listReadable(lib) && (bin === null || listReadable(bin));
}
export function pruneDrafts(){
	const all = listDrafts();
	if(!all.length){ return { ok: true, dropped: 0 }; }
	if(!libraryReadable()){ return { ok: true, dropped: 0, skipped: true }; }
	const lib = new Map(listClaims().map((e)=>[e.id, e]));
	const binned = new Set(listTrash().map((t)=>t.id));
	const keep = all.filter((d)=>{ const e = lib.get(d.id); return e ? !!e.locked : binned.has(d.id); });
	if(keep.length === all.length){ return { ok: true, dropped: 0 }; }
	return { ok: writeDrafts(keep), dropped: all.length - keep.length };
}

// 断语库占了多少本机存储(库 + 待定新版 + 回收站 + 排盘设置;按字符数估,一个字符约 2 字节);快满时界面提醒、给去「存储健康」的入口
export const VERIFY_STORE_WARN_BYTES = 3 * 1024 * 1024;
export function verifyStorageBytes(){
	let n = 0;
	WATCHED.forEach((k)=>{ const v = safeLocalStorageGet(k); n += v ? v.length * 2 : 0; });
	return n;
}

// 「看几例」的命中句是正文里的一行;正文里出生地点 / 经纬度那几行若恰被判据命中,导出时不带(导出说明写着「不含地点与经纬度」)。
// 起盘时已按这一例自己的地点 / 经纬度判过(hitPlace,appRunner);这条正则是兜底(别处来的、旧版本存的)。
// 只认明确的地理写法:地点类字样、带半球字母的度分(拉丁字母后面不再跟字母 —— 「15°23′ Sco」是星座不是南纬)、
// 「北纬 / 东经」、紧凑写法 39N54、三位以上小数的经纬度对、两位整数起头的十进制经纬度对(39.90,116.40);
// 「北交点」「黄道坐标」「0.85,1.20」这类不算
const PLACE_TEXT_RE = /经纬|纬度|经度|出生地|出生于|籍贯|所在地|地点|地理坐标|城市|\b\d{2}\.\d{2,}\s*[,，\s]\s*\d{2,3}\.\d{2,}|\d{1,3}\s*[°度]\s*\d{1,2}\s*['′分]?\s*(?:\d{1,2}\s*["″秒]?\s*)?[NSEWnsew](?![A-Za-z])|(?:^|[^A-Za-z])[NSEWnsew]\s*\d{1,3}\s*°|[东西南北]经\s*\d|[南北]纬\s*\d|\b\d{1,3}[NSEWnsew]\d{1,2}\b|-?\d{1,3}\.\d{3,}\s*[,，\s]\s*-?\d{1,3}\.\d{3,}/;
export const hitMentionsPlace = (hit)=>PLACE_TEXT_RE.test(`${hit || ''}`);
// 一次运行导出前:去掉只在读出时加的标记,命中句里提到地点 / 经纬度的不带
export function exportableRun(r){
	const x = stripTransient(r);
	if(!isObj(x) || !Array.isArray(x.defExamples)){ return x; }
	const ppl = (list)=>(Array.isArray(list) ? list : []).map((p)=>(isObj(p) && p.hit && (p.hitPlace === true || hitMentionsPlace(p.hit)) ? (({ hit, hitPlace, ...rest })=>rest)(p) : p));
	return { ...x, defExamples: x.defExamples.map((d)=>(isObj(d) ? { ...d, yes: ppl(d.yes), no: ppl(d.no), unknown: ppl(d.unknown) } : d)) };
}
// 整条导出:每次运行过 exportableRun;strip = 另去掉人名与出生资料
export function exportableEntry(entry, strip){
	const base = { ...entry, lastRun: exportableRun(entry.lastRun), versions: (entry.versions || []).map((v)=>({ ...v, lastRun: exportableRun(v.lastRun) })) };
	return strip ? stripPersonal(base) : base;
}
// 这条断语里有几次运行没带上逐例明细(不在本机 / 读不出来 / 还在读):导出时照实告诉用户
export function runsWithoutDetails(entry){
	return runsWithoutDetailsByReason(entry).total;
}
// 分开数:不在这台电脑上 / 暂时读不出来 / 还在读(按每次运行读出时身上的标记;导出提示据此分别写)
export function runsWithoutDetailsByReason(entry){
	const runs = [entry && entry.lastRun].concat(((entry && entry.versions) || []).map((v)=>v && v.lastRun)).filter(isObj);
	const bare = runs.filter((r)=>r.detailsExternal === true && !RD.hasInlineDetails(r));
	const unreadable = bare.filter((r)=>r.detailsUnreadable === true).length;
	const loading = bare.filter((r)=>r.detailsUnreadable !== true && r.detailsLoading === true).length;
	return { total: bare.length, unreadable, loading, missing: bare.length - unreadable - loading };
}
// 断语出处挂着的「我的藏书」(资料 id;库里与回收站里的断语都算):资料库去重时不删这几本
export function claimSourceMineBooks(){
	const out = new Set();
	const add = (e)=>{ const s = isObj(e) ? e.source : null; if(isObj(s) && s.mine === true && typeof s.book === 'string' && s.book){ out.add(s.book); } };
	const lib = readUserDataJson(VERIFY_CLAIMS_KEY, []);
	(Array.isArray(lib) ? lib : []).forEach(add);
	const bin = readUserDataJson(VERIFY_TRASH_KEY, []);
	(Array.isArray(bin) ? bin : []).forEach((x)=>add(isObj(x) ? x.entry : null));
	return out;
}
export function runDetailsLoadState(){ return RD.getLoadState(); }

// 整条导出前去掉人名与出生资料(样本是「我的命盘」时,那是你存的那些人;名人库的人是公开资料,也可以去掉):
// 反例的名字、「看几例」的名字;编号留着(复核时按编号对得上)。不含地点(排盘设置里本来就不记)。
// 排除资料有误的例时写进命题说明与留档理由的「编号(名字)」同样只留编号(当前命题、各旧版留档的说明、理由、早先理由;
// 早先只写了名字的按这条断语各次运行里记下的人名换回编号,认不出的写「某例」)
// 去名改动了某一版命题(早先把名字写进了说明):这一版的指纹从此按去名后的命题算 —— 锁定(或留档)记的指纹、跑这一版的各次运行
// 记的命题指纹、凭据摘要里的命题指纹,凡是去名前那个的一律换成去名后的(锁定时刻不变),这一版标 anonymized(详情写「导出时去掉了人名」);
// 锁定指纹不是这份命题的(锁定后被改过的留档:手里没有锁定时那份命题)换不了,标 anonymizedClaimOnly、详情照实写指纹没换。
// 文件里不留去名前的指纹:那是带名字命题的 SHA-256,名字就那么几个字,拿候选名字逐个试就能试出来。
// 不换的话对方导入后结果灰显、提示命题改过了,「不完整的不盖完整的」对不上,带回本机并入时也认不出是同一版(claimMerge 按同一办法去名再比)
export function stripPersonal(entry){
	const index = entryNameIndex(entry);
	const scrub = (t)=>anonymizeText(t, index);   // 留档理由:与命题说明同一办法、同一份人名表(「排除 …:」逐项去名,其余文字里的人名换成编号)
	const run = (r)=>(r ? { ...r, names: {}, defExamples: (r.defExamples || []).map((d)=>({ name: d.name, yes: d.yes.map((p)=>({ key: p.key, name: '' })), no: d.no.map((p)=>({ key: p.key, name: '' })), unknown: d.unknown.map((p)=>({ key: p.key, name: '' })) })) } : r);
	const refp = (r, from, to)=>{
		if(!isObj(r)){ return r; }
		const out = { ...r };
		if(r.claimFp === from){ out.claimFp = to; }
		const f = isObj(r.certificate) && isObj(r.certificate.fingerprints) ? r.certificate.fingerprints : null;
		if(f && f.claim === from){ const nf = { ...f }; delete nf.claim; out.certificate = { ...r.certificate, fingerprints: nf }; }
		return out;
	};
	// 一版命题去名:回 { claim, lastRun, from, to };from / to = 去名前后的指纹(命题没变时都是空串)
	const anon = (claim, lastRun)=>{
		const after = anonymizedClaim(claim, index);
		if(after === claim){ return { claim, lastRun: run(lastRun), from: '', to: '' }; }
		const from = claimFingerprint(claim); const to = claimFingerprint(after);
		return { claim: after, lastRun: run(refp(lastRun, from, to)), from, to };
	};
	const cur = anon(entry.claim, entry.lastRun);
	const locked = isObj(entry.locked) && cur.from && entry.locked.fp === cur.from ? { ...entry.locked, fp: cur.to, anonymized: true } : entry.locked;
	const out = { ...entry, claim: cur.claim, lastRun: cur.lastRun, locked,
		versions: (entry.versions || []).map((v)=>{
			const x = anon(v.claim, v.lastRun);
			const o = { ...v, claim: x.claim, lastRun: x.lastRun };
			if(x.from){
				if(v.claimFpActual === x.from){ o.claimFpActual = x.to; }
				// 只有锁定(留档)指纹真换成了去名后的,才标 anonymized;锁定后被改过的那种,留档的命题是改过的内容、
				// 锁定指纹是锁定时那份命题的(那份不在手边,算不出它去名后的指纹)—— 指纹照留,照实标 anonymizedClaimOnly
				if(v.fp === x.from){ o.fp = x.to; o.anonymized = true; delete o.anonymizedClaimOnly; }
				else{ o.anonymizedClaimOnly = true; delete o.anonymized; }
			}
			if(typeof v.reason === 'string'){ o.reason = scrub(v.reason); }
			if(typeof v.priorReason === 'string'){ o.priorReason = scrub(v.priorReason); }
			return o;
		}) };
	if(typeof entry.title === 'string'){ out.title = scrub(entry.title); }   // 断语名:用户自己写的,名字写进去同样会随文件带走
	delete out.settingsSeen;
	return out;
}
