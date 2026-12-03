// AI 助手·占星地图(ACG)取数:命盘的行星线 / 交叉点 / 本地空间 / 地理等价…,可加某地落点分析。只读。
// 请求体、界面层状态与正文都与占星地图页同一份(acgRequestParams / acgSnapshotUiState / buildAcgTextFor);
// 地图设置(线集 / 口径 / 图层)取占星地图页保存的设置,可用 options 只对这一次覆盖(不保存)。
// 另可取页面上的四种衍生地图:某一天的时间地图、世运事件时刻的地图、关系盘地图、自定义阿拉伯点线。地图类只给数据,不给图。
import request from '../../request';
import * as Constants from '../../constants';
import { buildFieldObject } from '../../aiAnalysisContext/recordFields';
import { resolvePlaceOffline } from '../normalize/place';
import { validateSettingValue } from '../../pageSettingsStore';
import { parseDateParts } from '../../dateStrSafe';
import { buildSourceFromArgs } from './castTechnique';
import { GUIDE, SOURCE_SCHEMA } from './_shared';

export const ACG_TIME_MAP_MODES = ['mixed', 'transit', 'progressed'];
export const ACG_MUNDANE_EVENTS = ['solar_eclipse', 'lunar_eclipse', 'newmoon', 'fullmoon', 'aries_ingress', 'cancer_ingress', 'libra_ingress', 'capricorn_ingress'];
export const ACG_PARTNER_MODES = ['davison', 'composite', 'synastry'];
// 只影响地图画面、正文里没有对应内容的设置:给了不报错,但如实说没用上
const DISPLAY_ONLY = ['projection', 'mapStyle', 'showLabels', 'showGeo', 'showAspects', 'showPoints', 'showMidpoints', 'showCrossings', 'showZones', 'zoneWidth'];
const LOT_BODIES = ['asc', 'mc', 'sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto', 'node'];
const pad = (n, w)=>`${n}`.padStart(w, '0');

async function post(path, body){
	const data = await request(`${Constants.ServerRoot}${path}`, { body: JSON.stringify(body), silent: true });
	return data ? data[Constants.ResultKey] : undefined;
}

// 单次覆盖:只收占星地图页设置里有的键,取值按页面同一份校验。认不出的键 / 不合法的值 / 只管画面的键不悄悄吞掉,逐条列出来
export function applyAcgOptions(st, given, settings){
	const applied = {};
	const ignored = [];
	Object.keys(given || {}).forEach((k)=>{
		if(!settings.has(k)){ ignored.push({ key: k, reason: 'unknown', message: `占星地图没有「${k}」这个设置(可用:${settings.fields.join('、')})` }); return; }
		const spec = settings.schema[k];
		const r = validateSettingValue(spec, given[k]);
		if(!r.ok){ ignored.push({ key: k, reason: 'invalid', message: `「${k}」取值不合法${Array.isArray(spec.oneOf) ? `(可取:${spec.oneOf.map((x)=>`${x}`).join(' / ')})` : (spec.type === 'number' ? `(${spec.min}–${spec.max} 的数)` : '')}` }); return; }
		applied[k] = r.value;
		if(DISPLAY_ONLY.indexOf(k) >= 0){ ignored.push({ key: k, reason: 'display-only', message: `「${k}」只影响地图画面,正文里没有这一层` }); }
	});
	const next = { ...st, ...applied };
	if(applied.lines){ next.linesSet = new Set(applied.lines); }
	return { st: next, applied, ignored };
}

// 'YYYY-MM-DD'(可带公元前负号)→ 后端要的 'YYYY/MM/DD';认不出回 null
function slashDate(text){
	const p = parseDateParts(text);
	if(!p || !(p.month >= 1 && p.month <= 12) || !(p.day >= 1 && p.day <= 31)){ return null; }
	return `${p.year < 0 ? '-' : ''}${pad(Math.abs(p.year), 4)}/${pad(p.month, 2)}/${pad(p.day, 2)}`;
}
function clockTime(text){
	const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(`${text || ''}`.trim());
	if(!m || Number(m[1]) > 23 || Number(m[2]) > 59 || Number(m[3] || 0) > 59){ return null; }
	return `${pad(m[1], 2)}:${m[2]}:${m[3] || '00'}`;
}

export const castAcgTool = {
	name: 'cast_acg',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	timeoutMs: 60000,
	description: `占星地图(ACG):一张命盘在世界各地的行星线(上升 / 下降 / 中天 / 天底)、本地空间线等,可加某地的落点分析(哪些线经过、离多远)。线集与口径取占星地图页保存的设置,options 只对这一次覆盖(键与取值同占星地图页的设置;如 { showLS: true, paranMode: "all", coord: "topo" })。还可取四种衍生地图:timeMap 某一天的时间地图(行运 / 二次推运的角化线)· mundaneEvent 世运事件时刻的地图(下次日月食 / 新月满月 / 四季入境)· partner 关系盘地图(戴维森 / 中点合盘 / 双人叠加)· customLot 自定义阿拉伯点线(A+B−C)。与占星地图页同一份计算与正文。${GUIDE}:用户问「搬到哪里 / 去哪里旅行合适 / 某地对我意味着什么 / 今年在某地如何 / 两个人去哪里合适」时调用。`,
	inputSchema: {
		type: 'object', additionalProperties: false, required: ['source'],
		properties: {
			source: SOURCE_SCHEMA,
			point: { type: 'object', additionalProperties: false, description: '可选:落点分析的地点(place 或经纬度)', properties: {
				place: { type: 'string', maxLength: 80 },
				lat: { type: 'number', minimum: -90, maximum: 90 },
				lon: { type: 'number', minimum: -180, maximum: 180 },
			} },
			orb: { type: 'number', minimum: 0.5, maximum: 10, description: '落点分析容许度(度,缺省取占星地图页设置)' },
			options: { type: 'object', description: '只对这一次覆盖占星地图页的设置(不保存);键与取值同该页设置。开 showTreasure 并给 point 时,正文另出该点的寻宝图评分;开 showLots 出阿拉伯点线' },
			timeMap: { type: 'object', additionalProperties: false, required: ['date'], description: '时间地图:某一天行运 / 推运行星的角化线', properties: {
				date: { type: 'string', maxLength: 12, description: 'YYYY-MM-DD' },
				time: { type: 'string', maxLength: 8, description: 'HH:MM[:SS],缺省 12:00(按命盘时区的钟面)' },
				mode: { type: 'string', enum: ACG_TIME_MAP_MODES, default: 'mixed', description: 'mixed 内行星用二次推运、外行星用行运(通行做法)/ transit 全行运 / progressed 全二次推运' },
			} },
			mundaneEvent: { type: 'object', additionalProperties: false, required: ['kind'], description: '世运事件地图:先查事件的精确时刻,再出那一刻的全行运角化线(与 timeMap 二选一)', properties: {
				kind: { type: 'string', enum: ACG_MUNDANE_EVENTS },
				from: { type: 'string', maxLength: 12, description: '从哪一天起找(YYYY-MM-DD);缺省 = 命盘的日期(与页面同)' },
				direction: { type: 'string', enum: ['next', 'prev'], default: 'next' },
			} },
			partner: { type: 'object', additionalProperties: false, required: ['source'], description: '关系盘地图:另一个人的命盘', properties: {
				source: SOURCE_SCHEMA,
				mode: { type: 'string', enum: ACG_PARTNER_MODES, default: 'synastry', description: 'synastry 双人叠加(两张盘的线画在一起)/ composite 中点合盘 / davison 时空中点盘' },
			} },
			customLot: { type: 'object', additionalProperties: false, required: ['a', 'b', 'c'], description: '自定义阿拉伯点 A + B − C(黄经);自动打开阿拉伯点线', properties: {
				a: { type: 'string', enum: LOT_BODIES }, b: { type: 'string', enum: LOT_BODIES }, c: { type: 'string', enum: LOT_BODIES },
				reverseAtNight: { type: 'boolean', default: false, description: '夜生盘时把 B 与 C 对调(福点一类按昼夜反转的点)' },
			} },
			maxChars: { type: 'integer', minimum: 500, maximum: 60000, default: 12000 },
		},
	},
	outputSchema: { type: 'object', required: ['content'], properties: { content: { type: 'string' }, point: { type: 'object' }, timeMap: { type: 'object' }, partner: { type: 'object' },
		appliedOptions: { type: 'object' }, ignoredOptions: { type: 'array', items: { type: 'object', required: ['key', 'reason'] } } } },
	async run(args){
		const built = await buildSourceFromArgs(args.source);
		if(built.error){ return built.error; }
		const record = built.source && built.source.record;
		if(!record || built.source.sourceType === 'case'){ return { ok: false, code: 'E_ARGS_INVALID', message: '占星地图要一张命盘(record 命盘 cid 或 natal 出生资料),事盘 / 起课时间不适用' }; }
		if(args.timeMap && args.mundaneEvent){ return { ok: false, code: 'E_ARGS_INVALID', message: 'timeMap 与 mundaneEvent 只能给一个(两者都是「某一刻的角化线」)' }; }
		const acg = await import('../../../components/acg/AstroAcg');
		let st = acg.acgInitialState(acg.ACG_PAGE_SETTINGS.load());
		const opt = applyAcgOptions(st, args.options, acg.ACG_PAGE_SETTINGS);
		st = opt.st;
		if(args.customLot){
			st = { ...st, showLots: true, lotsCustom: [args.customLot.a, args.customLot.b, args.customLot.c].concat(args.customLot.reverseAtNight ? ['sect'] : []).join(',') };
		}
		const fields = buildFieldObject(record);
		const params = acg.acgRequestParams(st, fields);

		// 时间地图 / 世运事件:都落到同一组请求参数(页面上是「时间」那一栏)
		let timeMap = null;
		if(args.timeMap){
			const date = slashDate(args.timeMap.date);
			const time = args.timeMap.time === undefined ? '12:00:00' : clockTime(args.timeMap.time);
			if(!date || !time){ return { ok: false, code: 'E_ARGS_INVALID', message: 'timeMap.date 写成 YYYY-MM-DD,time 写成 HH:MM 或 HH:MM:SS' }; }
			if(date.charAt(0) === '-'){ return { ok: false, code: 'E_ARGS_INVALID', message: '时间地图的日期只收公元后(与页面的日期控件同)' }; }
			timeMap = { date, time, mode: args.timeMap.mode || 'mixed' };
		}else if(args.mundaneEvent){
			const from = args.mundaneEvent.from === undefined ? params.date : slashDate(args.mundaneEvent.from);
			if(!from){ return { ok: false, code: 'E_ARGS_INVALID', message: 'mundaneEvent.from 写成 YYYY-MM-DD' }; }
			let ev;
			try{ ev = await post('/location/acgevent', { kind: args.mundaneEvent.kind, direction: args.mundaneEvent.direction || 'next', fromDate: from, ...(args.mundaneEvent.from === undefined ? { ad: params.ad } : {}), zone: params.zone }); }catch(e){ ev = undefined; }
			if(!ev || !ev.date){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '事件时刻没查到(需本机计算服务在线;或这个方向上星历范围内没有这类事件)', retryable: true }; }
			timeMap = { date: `${ev.date}`, time: ev.time || '12:00:00', mode: 'transit', event: args.mundaneEvent.kind };
		}
		if(timeMap){ params.ccgDate = timeMap.date; params.ccgTime = timeMap.time; params.ccgMix = timeMap.mode; }

		// 关系盘:对方的出生资料按同一份字段转换下发
		let partner = null;
		if(args.partner){
			const pb = await buildSourceFromArgs(args.partner.source);
			if(pb.error){ return pb.error; }
			const prec = pb.source && pb.source.record;
			if(!prec || pb.source.sourceType === 'case'){ return { ok: false, code: 'E_ARGS_INVALID', message: 'partner 要一张命盘(record 命盘 cid 或 natal 出生资料),事盘不适用' }; }
			const pp = acg.fieldsToParams(buildFieldObject(prec));
			const pname = `${args.partner.source.name || (args.partner.source.kind === 'record' ? pp.name : '') || ''}`.trim();
			partner = { mode: args.partner.mode || 'synastry', ...(pname ? { name: pname } : {}) };
			params.relMode = partner.mode; params.relDate = pp.date; params.relTime = pp.time; params.relZone = pp.zone;
			if(pp.lat && pp.lon){ params.relLat = pp.lat; params.relLon = pp.lon; }
		}

		let data;
		try{ data = await post('/location/acg', params); }catch(e){ data = undefined; }
		if(!data || !data.planets){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '占星地图没算出来(需本机计算服务在线)', retryable: true }; }
		let pointReport = null;
		let point = null;
		if(args.point){
			let lat = args.point.lat; let lon = args.point.lon; let name = '';
			if(args.point.place){
				const r = await resolvePlaceOffline(args.point.place, {});
				if(!r.resolved){ return { ok: false, code: 'E_PLACE_NOT_FOUND', message: `地名「${args.point.place}」没找到或有歧义` }; }
				lat = Number(r.place.gpsLat); lon = Number(r.place.gpsLon); name = r.place.name;
			}
			if(!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))){ return { ok: false, code: 'E_ARGS_INVALID', message: 'point 要给 place 或 lat + lon' }; }
			try{ pointReport = await post('/location/acgpoint', { ...params, clickLat: Number(lat), clickLon: Number(lon), orb: args.orb || st.orb, hsys: st.hsys }); }catch(e){ pointReport = null; }
			if(!pointReport){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '落点分析没算出来(需本机计算服务在线)', retryable: true }; }
			point = { lat: Number(lat), lon: Number(lon), ...(name ? { name } : {}) };
		}
		const { buildAcgTextFor } = await import('../../acgSnapshot');
		let content = `${buildAcgTextFor({ data, uiState: acg.acgSnapshotUiState(st, pointReport) }) || ''}`.trim();
		const max = args.maxChars || 12000;
		if(content.length > max){ content = `${content.slice(0, max)}\n…(已截断,调大 maxChars 看全文)`; }
		const tags = [timeMap ? (timeMap.event ? `事件地图 ${timeMap.date}` : `时间地图 ${timeMap.date}`) : '', partner ? '关系盘' : '', point ? `落点 ${point.name || `${point.lat},${point.lon}`}` : ''].filter(Boolean);
		return { ok: true, summary: `占星地图${tags.length ? ` · ${tags.join(' · ')}` : ''}`, data: {
			content, ...(point ? { point } : {}), ...(timeMap ? { timeMap } : {}), ...(partner ? { partner } : {}),
			...(Object.keys(opt.applied).length ? { appliedOptions: opt.applied } : {}), ...(opt.ignored.length ? { ignoredOptions: opt.ignored } : {}),
		} };
	},
};

export default castAcgTool;
