// 命题文件收不收:命令行(verify.js loadClaim)与软件「验证」页(导入命题文件 / 整条断语、以命题文件编辑、每次运行前)同一份检查,
// 两边对同一份文件说同一句话 —— 软件里收下、导出给命令行却被拒,或者反过来,都不该发生。
// 不依赖 Node 模块:桌面页面里同样能用。只做检查,不改写命题(规范化在命令行 loadClaim 里做)。
const K = require('./verifyKernel');
const W = require('./wallClock');

const TOP_KEYS = ['title', 'description', 'cases', 'clock', 'techniques', 'options', 'sections', 'define', 'statements', 'correction'];
const CASE_KEYS = ['file', 'celebrities', 'offset', 'limit', 'format', 'map', 'kind'];

class ClaimFileError extends Error{}
const no = (msg)=>{ throw new ClaimFileError(msg); };

// 检查一份命题文件;不对就抛 ClaimFileError(或内核的 VerifyError),对就回 { compiled, techniques }。
// opts.app = 软件里:样本还可以是「我的命盘」(cases.mine;导出给命令行时换成命例文件,命令行不认这个键)
function checkClaimFile(raw, opts){
	const app = !!(opts && opts.app);
	if(!raw || typeof raw !== 'object' || Array.isArray(raw)){ no('命题文件要是一个 JSON 对象'); }
	Object.keys(raw).forEach((k)=>{ if(TOP_KEYS.indexOf(k) < 0){ no(`命题文件里不认识的键「${k}」(只认 ${TOP_KEYS.join(' / ')})`); } });
	// 命例来源
	const c = raw.cases;
	if(!c || typeof c !== 'object' || Array.isArray(c)){ no('cases 要写成 { "file": 路径 } 或 { "celebrities": {…} }'); }
	const caseKeys = app ? CASE_KEYS.concat(['mine']) : CASE_KEYS;
	Object.keys(c).forEach((k)=>{ if(caseKeys.indexOf(k) < 0){ no(`cases 里不认识的键「${k}」`); } });
	const sources = ['file', 'celebrities'].concat(app ? ['mine'] : []).filter((k)=>c[k] !== undefined);
	if(sources.length !== 1){ no(app && (c.mine !== undefined || !sources.length) ? 'cases 要 file / celebrities / mine 三选一' : 'cases 要 file 与 celebrities 二选一'); }
	if(c.file !== undefined){
		if(typeof c.file !== 'string' || !c.file){ no('cases.file 要文件路径'); }
		if(c.format !== undefined && ['csv', 'tsv', 'jsonl', 'json'].indexOf(c.format) < 0){ no('cases.format 只认 csv / tsv / jsonl / json'); }
		if(c.map !== undefined && (!c.map || typeof c.map !== 'object' || Array.isArray(c.map))){ no('cases.map 要写成 { 字段: 列名 }'); }
	}else if(c.celebrities !== undefined){
		const cel = c.celebrities === true ? {} : c.celebrities;
		if(!cel || typeof cel !== 'object' || Array.isArray(cel)){ no('cases.celebrities 要写成 true 或 { "rodden": […], "withTime": true }'); }
		Object.keys(cel).forEach((k)=>{ if(['rodden', 'withTime'].indexOf(k) < 0){ no(`cases.celebrities 里不认识的键「${k}」`); } });
		if(cel.rodden !== undefined && (!Array.isArray(cel.rodden) || !cel.rodden.length || cel.rodden.some((x)=>typeof x !== 'string'))){ no('cases.celebrities.rodden 要评级数组(如 ["AA","A"])'); }
		if(cel.withTime !== undefined && typeof cel.withTime !== 'boolean'){ no('cases.celebrities.withTime 要 true / false'); }
	}else{
		const m = c.mine;
		if(!m || typeof m !== 'object' || Array.isArray(m) || (m.tags !== undefined && (!Array.isArray(m.tags) || m.tags.some((x)=>typeof x !== 'string')))){ no('cases.mine 要写成 { "tags": [标签…] }'); }
	}
	// 每一行是什么:natal(缺省)= 出生资料;timepoint = 起课时间
	if(c.kind !== undefined && c.kind !== 'natal'){
		if(c.kind !== 'timepoint'){ no('cases.kind 只认 natal / timepoint'); }
		if(c.celebrities !== undefined || c.mine !== undefined){ no('cases.kind = timepoint 不能配内置名人库(那是出生资料)'); }
	}
	['offset', 'limit'].forEach((k)=>{ if(c[k] !== undefined && (!Number.isInteger(c[k]) || c[k] < (k === 'limit' ? 1 : 0))){ no(`cases.${k} 要${k === 'limit' ? '正' : '非负'}整数`); } });
	// 钉住的时刻:必填(不钉,结果随跑的那一刻变,凭据就没法复核)
	const ck = raw.clock;
	if(!ck || typeof ck !== 'object' || typeof ck.now !== 'string' || !ck.now.trim()){ no('clock.now 必填(如 { "now": "2030-06-01 12:00", "tz": "Asia/Shanghai" }):不钉住「此刻」,结果随跑的那一刻变,没法复核'); }
	Object.keys(ck).forEach((k)=>{ if(['now', 'tz'].indexOf(k) < 0){ no(`clock 里不认识的键「${k}」`); } });
	const zone = (ck.tz === undefined ? '' : `${ck.tz}`.trim()) || 'Asia/Shanghai';
	if(!W.validTimeZone(zone)){ no(`clock:${zone} 不是认得的时区名(写 IANA 名,如 Asia/Shanghai、America/New_York、UTC)`); }
	const pw = W.parseWallClock(ck.now.trim());
	if(pw.error === 'format'){ no(`clock:${ck.now.trim()} 看不懂(写 2030-06-01 12:00 或 2030-06-01T12:00:00+08:00)`); }
	if(pw.error){ no(`clock:${ck.now.trim()} 不是一个存在的时刻`); }
	// 设置覆盖
	const options = raw.options === undefined ? {} : raw.options;
	if(!options || typeof options !== 'object' || Array.isArray(options) || Object.values(options).some((x)=>!x || typeof x !== 'object' || Array.isArray(x))){ no('options 要写成 {"技法": {键: 值}}'); }
	// 判定部分交给内核校验
	const compiled = K.compileClaim({ define: raw.define, statements: raw.statements, correction: raw.correction });
	const extra = raw.techniques === undefined ? [] : raw.techniques;
	if(!Array.isArray(extra) || extra.some((x)=>typeof x !== 'string' || !x)){ no('techniques 要技法键数组'); }
	const techniques = Array.from(new Set([...compiled.techniques, ...extra])).sort();
	const unknownOpt = Object.keys(options).filter((t)=>techniques.indexOf(t) < 0);
	if(unknownOpt.length){ no(`options 里的技法没有被任何判据用到:${unknownOpt.join(', ')}`); }
	// 各技法只取哪几段(形状同批量的 --sections)
	const sections = raw.sections;
	if(sections !== undefined){
		const okShape = sections && typeof sections === 'object' && !Array.isArray(sections) && Object.keys(sections).length > 0
			&& Object.values(sections).every((x)=>Array.isArray(x) && x.length >= 1 && x.length <= 12 && x.every((s)=>typeof s === 'string' && s.trim()));
		if(!okShape){ no('sections 要写成 {"技法": ["段名", …]}(每技法 1–12 个段名)'); }
		const unknownSec = Object.keys(sections).filter((t)=>techniques.indexOf(t) < 0);
		if(unknownSec.length){ no(`sections 里的技法没有被任何判据用到:${unknownSec.join(', ')}`); }
	}
	return { compiled, techniques, options, sections };
}

// 同上,回一句话:'' = 收;否则是哪里不对
function claimFileError(raw, opts){
	try{ checkClaimFile(raw, opts); return ''; }
	catch(e){ if(e instanceof ClaimFileError || e instanceof K.VerifyError){ return e.message; } return e && e.message ? e.message : `${e}`; }
}

module.exports = { TOP_KEYS, ClaimFileError, checkClaimFile, claimFileError };
