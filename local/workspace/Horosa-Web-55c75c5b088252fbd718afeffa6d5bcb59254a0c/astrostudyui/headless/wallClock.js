// 「此刻」怎么写:钟面时间(可带秒、毫秒与 UTC 偏移)+ IANA 时区名。命令行的 --now / --tz、命题文件的 clock、
// 软件里检查命题文件,三处同一份规则(这里),免得软件收下的命题命令行不收。不依赖 Node 模块:桌面页面里同样能用。

// 秒后可带毫秒(机器写出的 ISO 时刻),毫秒不计
const WALL_CLOCK_RE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i;

function validTimeZone(tz){
	try{ new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; }catch(e){ return false; }
}

// → { y, mo, d, h, mi, sec, zone }(zone = 'Z' / '+08:00' 这类偏移,没写为 null);写法不对 { error: 'format' };日期不存在 { error: 'nonexistent' }
function parseWallClock(now){
	const m = WALL_CLOCK_RE.exec(`${now}`);
	if(!m){ return { error: 'format' }; }
	const [y, mo, d, h, mi, sec] = [m[1], m[2], m[3], m[4], m[5], m[6] || '0'].map(Number);
	const back = new Date(Date.UTC(y, mo - 1, d, h, mi, sec));
	if(back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d || h > 23 || mi > 59 || sec > 59){ return { error: 'nonexistent' }; }
	return { y, mo, d, h, mi, sec, zone: m[7] ? m[7].toUpperCase() : null };
}

module.exports = { WALL_CLOCK_RE, validTimeZone, parseWallClock };
