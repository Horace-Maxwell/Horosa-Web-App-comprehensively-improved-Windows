// AI 助手·天文馆取数(工具回包,不是技法快照:小标题用「■」,不用 [段头]):任一时刻、任一地点的日月行星(与可选恒星)地平坐标 / 赤经赤纬 / 升中落,外加天光与月相。
// 与天文馆同一个后端接口(/planetarium/state,纯天文口径:回归黄道、无岁差制),只读;不载 3D 运行时。
import { fetchPlanetariumState } from '../../../services/planetarium';
import { fetchChart3DState } from '../../../services/astro3d';
import { fetchQizhengAzimuthSearch, fetchQizhengEclipses } from '../../../services/qizheng';
import { detailPointName } from '../../chartDetails';
import { starDisplayLabel, buildStarIndex, findStarByName } from '../../../components/planetarium/planetariumStarSearch';
import { ensureNeutralMatcher, containsNeutral } from '../../scriptNeutralMatch';
import { resolveCaseTimePlace } from './createCaseRecord';
import { datePartOf, toSlashDate } from '../../dateStrSafe';
import { GUIDE } from './_shared';

// 行星中心视角(与 3D 星盘多中心同一个后端 /chart3d/state):日心 / 月心 / 各行星心;geo = 地心(走天文馆的地平口径)
export const SKY_CENTERS = ['geo', 'helio', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
const CENTER_CN = { geo: '地心', helio: '日心', moon: '月心', mercury: '水星心', venus: '金星心', mars: '火星心', jupiter: '木星心', saturn: '土星心', uranus: '天王星心', neptune: '海王星心', pluto: '冥王星心' };
const BODY_CN = { Sun: '太阳', Moon: '月亮', Earth: '地球', Mercury: '水星', Venus: '金星', Mars: '火星', Jupiter: '木星', Saturn: '土星', Uranus: '天王星', Neptune: '海王星', Pluto: '冥王星' };
const SIGN_CN = ['白羊', '金牛', '双子', '巨蟹', '狮子', '室女', '天秤', '天蝎', '人马', '摩羯', '宝瓶', '双鱼'];
const ASPECT_CN = { 0: '合', 30: '半六合', 45: '半刑', 60: '六合', 90: '刑', 120: '拱', 135: '倍半刑', 150: '梅花', 180: '冲' };
// 黄经 → 「双子 12°34′」
export function signDegText(lon){
	// 先按整分取整再分星座:29°59.99′ 进位成下一个星座的 0°00′,不写成「30°00′」
	const total = ((Math.round(Number(lon) * 60) % 21600) + 21600) % 21600;
	const sign = Math.floor(total / 1800);
	const inSign = total - sign * 1800;
	return `${SIGN_CN[sign]} ${Math.floor(inSign / 60)}°${String(inSign % 60).padStart(2, '0')}′`;
}
// 行星中心盘的文字:各星黄经(星座度数)/ 黄纬 / 距中心体距离 / 日速度,以及相位
export function centerStateText(state, center, divTime){
	const bodies = Array.isArray(state && state.bodies) ? state.bodies : [];
	const rows = bodies.map((b)=>`| ${BODY_CN[b.id] || b.id} | ${signDegText(b.lon)}(${num(b.lon)}°) | ${num(b.lat)}° | ${num(b.dist, 4)} AU | ${num(b.speed, 4)}°/日${Number(b.speed) < 0 ? '(逆)' : ''} |`);
	const asp = (Array.isArray(state && state.aspects) ? state.aspects : []).map((a)=>`- ${BODY_CN[a.a] || a.a} ${ASPECT_CN[Math.round(Number(a.aspect))] || `${a.aspect}°`} ${BODY_CN[a.b] || a.b}(差 ${num(a.orb)}°${a.applying ? ',入相' : ',离相'})`);
	return [`■ ${CENTER_CN[center] || center}视角 · ${divTime}(回归黄道;黄经黄纬、距离都以中心体为原点)`, '',
		'| 天体 | 黄经 | 黄纬 | 距中心 | 日速度 |', '| --- | --- | --- | --- | --- |', ...rows, '',
		`■ 相位(${asp.length} 组)`, ...(asp.length ? asp : ['(没有在容许度内的相位)'])].join('\n');
}

// 天象搜索(与七政「搜索」页签同一后端):某星何时到某方位 / 未来日食 / 未来月食
export const SKY_FIND_KINDS = ['azimuth', 'solarEclipse', 'lunarEclipse'];
const FIND_BODY = { Sun: '日', Moon: '月', Mercury: '水', Venus: '金', Mars: '火', Jupiter: '木', Saturn: '土' };
// Swiss Ephemeris 的食分类位:中心 1 / 非中心 2 / 全 4 / 环 8 / 偏 16 / 全环 32 / 半影 64
export function eclipseKindText(flag, lunar){
	const f = Number(flag) || 0;
	const kind = (f & 32) ? '全环食' : (f & 4) ? '全食' : (f & 8) ? '环食' : (f & 64) ? '半影食' : (f & 16) ? '偏食' : '食';
	const center = !lunar && (f & 1) ? '(中心食)' : (!lunar && (f & 2) ? '(非中心食)' : '');
	return `${lunar ? '月' : '日'}${kind}${center}`;
}
export function findResultText(kind, rows, opts){
	const list = Array.isArray(rows) ? rows : [];
	if(kind === 'azimuth'){
		const o = opts || {};
		const head = `■ ${o.bodyCn || ''}到达方位 ${Number(o.targetAz).toFixed(1)}°(或其对面 ${((Number(o.targetAz) + 180) % 360).toFixed(1)}°)· 自 ${o.from} 起 ${o.days} 天 · ${o.zone}`;
		return [head, '', ...(list.length ? list.map((r)=>`- ${r.date} ${r.time} · 方位 ${num(r.azimuth, 1)}°(自正北顺时针)`) : ['(这段时间里没有到达)'])].join('\n');
	}
	const lunar = kind === 'lunarEclipse';
	return [`■ 未来${lunar ? '月' : '日'}食(全球可见性不论,时刻为食甚、按 ${(opts || {}).zone})`, '', ...(list.length ? list.map((r)=>`- ${r.date} ${r.time} · ${eclipseKindText(r.kindFlag, lunar)}`) : ['(没查到)'])].join('\n');
}

export const SKY_BODIES = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'North Node', 'South Node'];
// 键与后端 / 天文馆同一套(civilTwilight 等);旧的短键也认
const SKY_MODE = { day: '白昼', civilTwilight: '民用晨昏', nauticalTwilight: '航海晨昏', astronomicalTwilight: '天文晨昏', night: '夜', civil: '民用晨昏', nautical: '航海晨昏', astronomical: '天文晨昏' };

const num = (v, d = 2)=>(v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v).toFixed(d) : '—');
// 后端(与天文馆同一口径)方位自正南起;对外一律换成自正北顺时针(与「细节」页行星细节表同)
const azN = (v)=>(v !== null && v !== undefined && Number.isFinite(Number(v)) ? num((Number(v) + 180) % 360) : '—');
const uniqById = (list)=>{ const seen = new Set(); return (list || []).filter((x)=>{ const k = x && (x.id || x.name); if(!k || seen.has(k)){ return false; } seen.add(k); return true; }); };
const rsText = (rs)=>{
	if(!rs){ return '—'; }
	const t = (x, none)=>(x && x.time ? x.time : none);
	return `升 ${t(rs.rise, '不升')} / 中天 ${t(rs.transit, '—')} / 落 ${t(rs.set, '不落')}`;
};

const starLabel = (s)=>starDisplayLabel(s) || [s.name, s.bayer, s.constellation].filter(Boolean).join(' ') || s.id;

// 按名字在星表里找星:中文星名 / 英文专名 / HR 编号(星表本身不带拜耳名);繁简都认(AI 不对着屏幕输入,不随界面档位变)
export function resolveNamedStars(catalog, queries){
	const index = buildStarIndex(catalog || []);
	return (queries || []).map((raw)=>{
		const query = `${raw || ''}`.trim();
		if(!query){ return null; }
		let star = findStarByName(index, query);
		if(!star){ const e = index.entries.find((x)=>x.label && containsNeutral(`${x.label}`, query)); star = e ? e.star : null; }
		return { query, star };
	}).filter(Boolean);
}

export function skyStateText(d, opts){
	const o = opts || {};
	const L = [];
	const ob = d.observer || {};
	L.push('■ 观测', `时间:${ob.date || ''} ${ob.time || ''}(${ob.zone || ''})· 地点:${ob.lat || ''} ${ob.lon || ''}${ob.locationName && ob.locationName !== '未命名地点' ? ` ${ob.locationName}` : ''}`);
	const sky = d.sky || {};
	const mp = sky.moonPhase || {};
	L.push(`天光:${SKY_MODE[sky.mode] || sky.mode || '—'}(太阳高度 ${num(sky.sunAltitude)}°)· 月相:${mp.phaseName || '—'},照亮 ${num((mp.illumination || 0) * 100, 1)}%,月龄 ${num(mp.ageDays, 1)} 日`, '');
	const want = Array.isArray(o.bodies) && o.bodies.length ? o.bodies : SKY_BODIES;
	const bodies = (d.bodies || []).filter((b)=>want.indexOf(b.id) >= 0).sort((a, b)=>want.indexOf(a.id) - want.indexOf(b.id));
	L.push('■ 日月行星', '| 天体 | 方位(北起) | 视高度 | 真高度 | 赤经 | 赤纬 | 黄经 | 星等 | 地平 | 升 / 中天 / 落 |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
	bodies.forEach((b)=>{
		L.push(`| ${detailPointName(b.id)} | ${azN(b.azimuth)}° | ${num(b.altitudeAppa)}° | ${num(b.altitudeTrue)}° | ${num(b.ra)}° | ${num(b.decl)}° | ${b.zodiacSign || ''} ${num(b.zodiacDegree)}° | ${num(b.mag)} | ${b.aboveHorizon ? '地平上' : '地平下'} | ${rsText(b.riseSet)} |`);
	});
	const stars = d.stars || {};
	if(o.fixedStars){
		const fixed = uniqById(stars.fixed).filter((s)=>!o.visibleOnly || Number(s.altitudeAppa) > 0);
		L.push('', '■ 恒星(星盘用的那组)', '| 星 | 方位(北起) | 视高度 | 赤经 | 赤纬 | 星等 |', '| --- | --- | --- | --- | --- | --- |');
		fixed.forEach((s)=>{ L.push(`| ${s.name || s.id}(${s.id}) | ${azN(s.azimuth)}° | ${num(s.altitudeAppa)}° | ${num(s.ra)}° | ${num(s.decl)}° | ${Array.isArray(s.mag) ? num(s.mag[0]) : num(s.mag)} |`); });
	}
	const n = Number(o.brightestStars) || 0;
	if(n > 0){
		const cat = uniqById(stars.catalog).filter((s)=>!o.visibleOnly || Number(s.altitudeAppa) > 0).slice().sort((a, b)=>Number(a.mag) - Number(b.mag)).slice(0, n);
		L.push('', `■ 亮星前 ${cat.length} 颗${o.visibleOnly ? '(地平上)' : ''}`, '| 星 | 方位(北起) | 视高度 | 赤经(J2000) | 赤纬(J2000) | 星等 | 光谱 |', '| --- | --- | --- | --- | --- | --- | --- |');
		cat.forEach((s)=>{ L.push(`| ${starLabel(s)} | ${azN(s.azimuth)}° | ${num(s.altitudeAppa)}° | ${num(s.ra)}° | ${num(s.decl)}° | ${num(s.mag)} | ${s.spectralClass || ''} |`); });
	}
	if(Array.isArray(o.namedStars) && o.namedStars.length){
		const found = o.namedStars.filter((x)=>x.star);
		const miss = o.namedStars.filter((x)=>!x.star).map((x)=>x.query);
		L.push('', '■ 指名恒星', '| 星 | 方位(北起) | 视高度 | 赤经(J2000) | 赤纬(J2000) | 星等 | 光谱 | 地平 |', '| --- | --- | --- | --- | --- | --- | --- | --- |');
		found.forEach(({ star: s })=>{ L.push(`| ${starLabel(s)} | ${azN(s.azimuth)}° | ${num(s.altitudeAppa)}° | ${num(s.ra)}° | ${num(s.decl)}° | ${num(s.mag)} | ${s.spectralClass || ''} | ${Number(s.altitudeAppa) > 0 ? '地平上' : '地平下'} |`); });
		if(miss.length){ L.push(`星表里没找到:${miss.join('、')}(可用中文星名、英文专名、HR 编号如 HR 2491;星表不含拜耳名)`); }
	}
	L.push('', '方位自正北顺时针;视高度含大气折射;升中落为当地当日。');
	return L.join('\n');
}

export const skyAtTool = {
	name: 'sky_at',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	timeoutMs: 30000,
	description: `天文馆取数(center 可换成日心 / 月心 / 各行星心,看以它为中心的黄经黄纬、距离、速度与相位;find 可搜某星何时到某方位、未来日食 / 月食):任一时刻、任一地点的日月行星方位 / 高度(视、真)/ 赤经赤纬 / 黄经 / 升中落,天光与月相;可加星盘用的恒星组、按星等的亮星,或用 stars 指名查某几颗恒星。与天文馆同一份后端计算(纯天文口径)。${GUIDE}:用户问「某时某地某星在天上哪儿、几点升落、能不能看到」时调用。`,
	inputSchema: {
		type: 'object', additionalProperties: false,
		properties: {
			divTime: { type: 'string', maxLength: 60, description: '时刻,缺省 = 现在(观测地时区)' },
			calendar: { type: 'string', enum: ['solar', 'lunar'] },
			place: { type: 'string', maxLength: 80 },
			gpsLat: { type: 'number', minimum: -90, maximum: 90 },
			gpsLon: { type: 'number', minimum: -180, maximum: 180 },
			zone: { type: 'string', pattern: '^[+-]\\d{2}:\\d{2}$' },
			bodies: { type: 'array', items: { type: 'string', enum: SKY_BODIES }, maxItems: 12, description: '只要这几颗(缺省全部)' },
			fixedStars: { type: 'boolean', default: false, description: '加星盘用的那组恒星' },
			brightestStars: { type: 'integer', minimum: 0, maximum: 60, default: 0, description: '加星表里最亮的 N 颗' },
			visibleOnly: { type: 'boolean', default: false, description: '恒星只列地平上的' },
			find: { type: 'object', additionalProperties: false, required: ['kind'], description: '天象搜索(与七政「搜索」页签同口径),给了就只回搜索结果:kind=azimuth 某星何时到某方位(body + targetAz + days,方位自正北顺时针,同时列出到对面方位的时刻);solarEclipse / lunarEclipse 从这一时刻起的未来日食 / 月食(count 条)',
				properties: {
					kind: { type: 'string', enum: SKY_FIND_KINDS },
					body: { type: 'string', enum: Object.keys(FIND_BODY), default: 'Sun' },
					targetAz: { type: 'number', minimum: 0, maximum: 359.9, default: 0 },
					days: { type: 'integer', minimum: 1, maximum: 30, default: 3 },
					count: { type: 'integer', minimum: 1, maximum: 12, default: 6 },
				} },
			center: { type: 'string', enum: SKY_CENTERS, default: 'geo', description: '从哪里看:geo 地心(缺省,给地平坐标 / 升中落)/ helio 日心 / moon 月心 / 各行星心(给以它为中心的黄经黄纬、距离、速度与相位;与 3D 星盘多中心同口径)' },
			stars: { type: 'array', maxItems: 12, items: { type: 'string', minLength: 1, maxLength: 30 }, description: '指名要查的恒星(中文星名如 织女一 / 英文专名如 Vega / HR 编号如 HR 7001;星表不含拜耳名),回各自的方位、高度、赤经赤纬' },
		},
	},
	outputSchema: { type: 'object', required: ['content'], properties: { content: { type: 'string' }, divTime: { type: 'string' }, zone: { type: 'string' }, center: { type: 'string' }, find: { type: 'string' }, count: { type: 'integer' } } },
	async run(args){
		const assumptions = [];
		const tp = await resolveCaseTimePlace(args || {}, assumptions);
		if(!tp.ok){ return tp.error; }
		const date = datePartOf(tp.divTime);
		const time = `${tp.divTime}`.slice(date.length).trim();
		if(args.find && SKY_FIND_KINDS.indexOf(args.find.kind) >= 0){
			const f = args.find;
			let res;
			try{
				res = f.kind === 'azimuth'
					? await fetchQizhengAzimuthSearch({ date, time: time || '00:00:00', zone: tp.z.zone, gpsLat: tp.geo.gpsLat, gpsLon: tp.geo.gpsLon, body: FIND_BODY[f.body || 'Sun'], targetAz: Number(f.targetAz) || 0, days: Number(f.days) || 3 })
					: await fetchQizhengEclipses({ date, zone: tp.z.zone, kind: f.kind === 'lunarEclipse' ? 'lunar' : 'solar', count: Number(f.count) || 6 });
			}catch(e){ res = null; }
			const rows = res && Array.isArray(res.Result) ? res.Result : (Array.isArray(res) ? res : null);
			if(!rows){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '天象搜索没取到(需本机计算服务在线)', retryable: true }; }
			const content = findResultText(f.kind, rows, { bodyCn: BODY_CN[f.body || 'Sun'], targetAz: Number(f.targetAz) || 0, days: Number(f.days) || 3, from: tp.divTime, zone: tp.z.zone });
			return { ok: true, data: { content, divTime: tp.divTime, zone: tp.z.zone, find: f.kind, count: rows.length }, summary: `天象搜索 ${f.kind}`, assumptions };
		}
		const center = SKY_CENTERS.indexOf(args.center) >= 0 ? args.center : 'geo';
		if(center !== 'geo'){
			let st;
			try{
				const rsp = await fetchChart3DState({ date: toSlashDate(date), time: time || '12:00:00', zone: tp.z.zone, lat: tp.geo.lat, lon: tp.geo.lon, center, orbitSamples: 8 });
				st = rsp && rsp.Result !== undefined && rsp.Result !== null ? rsp.Result : rsp;
			}catch(e){ st = null; }
			if(!st || st.err || !Array.isArray(st.bodies) || !st.bodies.length){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '行星中心盘数据没取到(需本机计算服务在线)', retryable: true }; }
			const content = centerStateText(st, center, tp.divTime);
			return { ok: true, data: { content, divTime: tp.divTime, zone: tp.z.zone, center }, summary: `${CENTER_CN[center]}天象 ${tp.divTime}`, assumptions };
		}
		const n = Number(args.brightestStars) || 0;
		const named = Array.isArray(args.stars) ? args.stars.filter((x)=>`${x || ''}`.trim()) : [];
		let data;
		try{
			const rsp = await fetchPlanetariumState({
				date: toSlashDate(date), time: time || '12:00:00', zone: tp.z.zone,
				lat: tp.geo.lat, lon: tp.geo.lon, gpsLat: tp.geo.gpsLat, gpsLon: tp.geo.gpsLon, pos: tp.pos || null,
				hsys: 1, zodiacal: 0, siderealAyanamsa: '', doubingSu28: 0, southchart: 0,
				starLimit: n > 0 || named.length ? 9000 : 0, includeRiseSet: true,
			});
			data = rsp && rsp.Result ? rsp.Result : rsp;
		}catch(e){ data = null; }
		if(!data || !Array.isArray(data.bodies)){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '天文馆数据没取到(需本机计算服务在线)', retryable: true }; }
		let namedStars;
		if(named.length){ await ensureNeutralMatcher(); namedStars = resolveNamedStars((data.stars && data.stars.catalog) || [], named); }
		const content = skyStateText(data, namedStars ? { ...args, namedStars } : args);
		return { ok: true, data: { content, divTime: tp.divTime, zone: tp.z.zone }, summary: `天象 ${tp.divTime}`, assumptions };
	},
};

export default skyAtTool;
