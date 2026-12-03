// 命令行凭据 ↔ 软件里的断语:这份凭据判的是不是这一版命题。
//   命令行的指纹按「规范化后的命题」算(headless/verify.js loadClaim:去掉标题、此刻换成 ISO 时刻、技法合并排序、补 options / correction),
//   软件里存的是原样命题,两边的指纹直接比永远对不上。这里按 loadClaim 的口径逐项比与判定有关的部分:
//   判据、命题、校正方法、设置覆盖、只取的段、样本、此刻。样本是「我的命盘」时,比的是导出时换上的命例文件名。
//   凭据本身先自证(凭据里的命题与它记下的指纹一致),不一致 = 凭据被改过,不认。
import * as K from '../../../headless/verifyKernel';
import { parseDateTimeParts, parseDateTimeMs } from '../dateTimeParse';

const same = (a, b)=>K.fingerprint(a === undefined ? null : a) === K.fingerprint(b === undefined ? null : b);
const base = (p)=>`${p || ''}`.split(/[\\/]/).pop();

// 此刻:凭据里是命令行换算好的 ISO 时刻(UTC),命题里是钟面时间 + 时区。把凭据的时刻按命题的时区拆回钟面(Intl),
// 与命题的钟面逐段比(拆命题走全站的日期解析单源 parseDateTimeParts;命题写了 UTC 偏移的,把凭据时刻按那个偏移拆)
function wallPartsInZone(iso, tz, offsetMin){
	const ms = parseDateTimeMs(iso);   // 带 Z 的 ISO 时刻(命令行写出的),经日期解析单源
	if(!Number.isFinite(ms)){ return null; }
	const f = new Intl.DateTimeFormat('en-US', { timeZone: offsetMin === null ? tz : 'UTC', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
	const p = {}; f.formatToParts(new Date(offsetMin === null ? ms : ms + offsetMin * 60000)).forEach((x)=>{ p[x.type] = Number(x.value); });
	return { year: p.year, month: p.month, day: p.day, hour: p.hour % 24, minute: p.minute, second: p.second };
}
export function clockMatches(certClock, appClock){
	if(!certClock || !appClock || typeof appClock.now !== 'string'){ return false; }
	const tz = appClock.tz || 'Asia/Shanghai';
	if(certClock.tz !== tz){ return false; }
	const a = parseDateTimeParts(appClock.now);
	if(!a || !a.hasTime){ return false; }
	let w;
	try{ w = wallPartsInZone(certClock.now, tz, a.offsetMin); }catch(e){ return false; }
	return !!w && ['year', 'month', 'day', 'hour', 'minute', 'second'].every((k)=>w[k] === a[k]);
}

function casesMatch(cc, ac, mineFile){
	const c = cc || {}; const a = ac || {};
	if(a.mine){ return !!c.file && base(c.file) === mineFile && c.limit === undefined && c.offset === undefined; }
	const nums = ['limit', 'offset'].every((k)=>c[k] === a[k]);
	if(!nums || (c.kind || 'natal') !== (a.kind || 'natal')){ return false; }
	if(a.celebrities){
		const cel = a.celebrities === true ? {} : a.celebrities;
		const want = { ...(cel.rodden ? { rodden: cel.rodden.map((x)=>`${x}`.trim().toUpperCase()) } : {}), ...(cel.withTime !== undefined ? { withTime: cel.withTime } : {}) };
		return !!c.celebrities && same(c.celebrities, want);
	}
	if(a.file){ return !!c.file && base(c.file) === base(a.file) && same(c.format, a.format) && same(c.map, a.map); }
	return false;
}

// 凭据(命令行出的 certificate.json)是不是判的这份命题。mineFile = 「我的命盘」样本导出时的命例文件名
export function certificateMatchesClaim(cert, claim, mineFile){
	if(!cert || !cert.claim || !cert.fingerprints || !claim){ return false; }
	if(K.fingerprint(cert.claim) !== cert.fingerprints.claim){ return false; }   // 凭据被改过
	const cc = cert.claim;
	let compiled;
	try{ compiled = K.compileClaim({ define: claim.define, statements: claim.statements, correction: claim.correction }); }catch(e){ return false; }
	if(!same(cc.define || {}, claim.define || {}) || !same(cc.statements, claim.statements)){ return false; }
	if(cc.correction !== compiled.correction){ return false; }
	if(!same(cc.options || {}, claim.options || {}) || !same(cc.sections, claim.sections)){ return false; }
	const techs = Array.from(new Set([...compiled.techniques, ...(Array.isArray(claim.techniques) ? claim.techniques : [])])).sort();
	if(!same(cc.techniques, techs)){ return false; }
	if(!casesMatch(cc.cases, claim.cases, mineFile)){ return false; }
	return clockMatches(cc.clock, claim.clock);
}

// 凭据自证(导入前):
//   · 格式:命令行写的 format 是 horosa-verify-certificate/版本号;
//   · 各层指纹:凭据里的命题、判定(各条的计数 / 检验值 / 裁决)、判据计数与它记下的指纹一致(与命令行 --check 同一套核对);
//   · 复算:各层指纹只证明凭据「自己和自己一致」—— 改了裁决再重算指纹照样一致。这里按凭据里的计数,用内核同一段代码重算 p、门槛、裁决,
//     对不上就不认(计数本身对不对要重跑:./horosa verify --check)。
//   算不了指纹的值(超出范围的数、嵌套过深)= 不认,不让导入在半路抛错。回 '' = 认;否则回哪一层对不上
export function certificateIntegrity(cert){
	if(!cert || typeof cert !== 'object' || !cert.claim || !cert.fingerprints || !Array.isArray(cert.statements)){ return '这不是命令行 ./horosa verify 出的凭据(certificate.json)'; }
	if(typeof cert.format !== 'string' || cert.format.indexOf('horosa-verify-certificate/') !== 0){ return '这不是命令行 ./horosa verify 出的凭据(格式标记不对)'; }
	try{
		if(K.fingerprint(cert.claim) !== cert.fingerprints.claim){ return '凭据里的命题与它记下的指纹对不上(凭据被改过)'; }
		if(K.fingerprint(cert.statements) !== cert.fingerprints.statements){ return '凭据里的判定(计数 / 检验值 / 裁决)与它记下的指纹对不上(凭据被改过)'; }
		if(cert.fingerprints.definitions !== undefined && K.fingerprint(cert.definitions) !== cert.fingerprints.definitions){ return '凭据里的判据计数与它记下的指纹对不上(凭据被改过)'; }
	}catch(e){ return '凭据里有算不了指纹的值(超出范围的数,或嵌套太深)'; }
	const bad = K.recheckStatements(cert.statements, (cert.claim && cert.claim.correction) || 'bonferroni');
	if(bad.length){
		const b = bad[0];
		return `凭据里${b.id ? `命题 ${b.id} 的` : ''}${b.field === 'counts' || b.field === 'params' ? '计数或参数写法不对' : `「${b.field}」与它自己的计数对不上`}(按同一套检验重算不一致,凭据被改过)`;
	}
	return '';
}

// 凭据 → 断语库里的一次运行(结果页照常显示)。命令行写的键名与软件里的不同,在这里对上:
//   只供显示的说明在 display(按顺序已停 / 多写几位);校正方法在命题里(claim.correction);起盘统计在 run.cells
// at = 这份凭据跑出来的时刻(凭据为了逐字可复核不记时刻;界面传凭据文件的修改时刻,取不到才用现在)
export function runFromCertificate(cert, claimFp, at){
	const cells = (cert.run && cert.run.cells) || {};
	const cellStats = {};
	Object.keys(cells).forEach((t)=>{ const x = cells[t] || {}; cellStats[t] = { ok: Number(x.ok) || 0, failed: Number(x.failed) || 0, truncated: Number(x.truncated) || 0, codes: {} }; });
	return {
		at: Number.isFinite(at) && at > 0 && at <= Date.now() ? at : Date.now(), mode: 'certificate', claimFp, cases: Number(cert.cases && cert.cases.count) || 0,
		statements: cert.statements, definitions: Array.isArray(cert.definitions) ? cert.definitions : [], names: {}, cellStats, extras: {},
		hints: cert.display && typeof cert.display === 'object' ? cert.display : null,
		correction: (cert.claim && cert.claim.correction) || '',
		certificate: { fingerprints: cert.fingerprints, engine: cert.engine || null, clock: (cert.claim && cert.claim.clock) || null },
		note: '命令行跑出的凭据,各层指纹与命题一致。复核:./horosa verify --check certificate.json',
	};
}
