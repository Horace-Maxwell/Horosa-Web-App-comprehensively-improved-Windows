// AI 助手·农历月历:与农历页同一请求(/calendar/month)与同一正文构建(NongLiMain.buildNongliSnapshotText),
// 一次回一个公历月的逐日农历 / 日干支 / 节气朔望(此前只能逐日问老黄历)。只读。
import { GUIDE } from './_shared';

export default {
	name: 'get_lunar_month',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	cacheable: true,
	timeoutMs: 30000,
	description: `查一个公历月的农历月历:逐日公历 / 星期 / 农历 / 日干支 / 节气与朔望(与农历页同一份)。month 写 YYYY-MM(公元前加负号,如 -0044-03);历算经度缺省 120°E(页面缺省),时区缺省 +08:00。${GUIDE}:用户问「这个月农历 / 哪天初一十五 / 哪天交节」时调用;某一天的宜忌用 cast_technique technique=huangli。`,
	inputSchema: { type: 'object', additionalProperties: false, required: ['month'], properties: {
		month: { type: 'string', pattern: '^-?\\d{1,4}-(0[1-9]|1[0-2])$', description: '公历年月 YYYY-MM(月份 01–12);公元 1–999 年可不补零(如 618-06),公元前在年份前加负号(如 -0044-03,与档案出生时间同一记法)' },
		zone: { type: 'string', pattern: '^[+-]\\d{2}:\\d{2}$', default: '+08:00' },
		lon: { type: 'string', maxLength: 12, default: '120e00', description: '历算经度(如 120e00 / 116e23)' },
		maxChars: { type: 'integer', minimum: 500, maximum: 60000, default: 12000 },
	} },
	outputSchema: { type: 'object', required: ['month', 'content'], properties: { month: { type: 'string' }, content: { type: 'string' }, days: { type: 'integer' }, truncated: { type: 'boolean' } } },
	async run(args){
		const [{ default: request }, Constants, nl] = await Promise.all([import('../../request'), import('../../constants'), import('../../../components/calendar/NongLiMain')]);
		// 年份规整成四位(公元前保留负号):与后端回的逐日日期串同一写法,下面按前缀数本月天数
		const mm = /^(-?)(\d{1,4})-(\d{2})$/.exec(`${args.month}`);
		if(!mm || Number(mm[2]) === 0){ return { ok: false, code: 'E_ARGS_INVALID', message: 'month 写 YYYY-MM(没有公元 0 年;公元前在年份前加负号)' }; }
		const bc = mm[1] === '-';
		const month = `${bc ? '-' : ''}${mm[2].padStart(4, '0')}-${mm[3]}`;
		const zone = args.zone || '+08:00';
		const lon = args.lon || '120e00';
		let data;
		try{
			data = await request(`${Constants.ServerRoot}/calendar/month`, { body: JSON.stringify({ date: `${month}-01`, ad: bc ? -1 : 1, zone, lon }) });
		}catch(e){ data = null; }
		const result = data && data[Constants.ResultKey];
		if(!result || !Array.isArray(result.days)){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', retryable: true, message: '农历月历没取到(需本机计算服务在线)' }; }
		const text = `${nl.buildNongliSnapshotText({ days: result.days, prevDays: result.prevDays, date: { format: ()=>month, zone }, lon }) || ''}`.trim();
		if(!text){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', retryable: true, message: '这个月的月历是空的' }; }
		const max = args.maxChars || 12000;
		// 后端回的逐日日期串年份不补零(-44-03-01 / 618-06-01):按数值比年月,不按前缀
		const wantY = (bc ? -1 : 1) * Number(mm[2]); const wantM = Number(mm[3]);
		const days = result.days.filter((d)=>{ const x = /^(-?\d+)[-/](\d{1,2})[-/]/.exec(`${(d && d.birth) || ''}`); return !!x && Number(x[1]) === wantY && Number(x[2]) === wantM; }).length;
		return { ok: true, data: { month, content: text.length > max ? text.slice(0, max) : text, days, ...(text.length > max ? { truncated: true } : {}) }, summary: `${month} 农历月历 ${days} 天` };
	},
};
