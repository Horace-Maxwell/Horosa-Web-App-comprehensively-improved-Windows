// AI 助手·辅助页参考表与小换算(八卦类象 / 十二串宫 / 八字规则 / 纳音五行 / 八字反查 / 黄赤换算):与辅助页各页签同一组后端接口,只读。
// 八卦类象按一卦查(本卦与互、错、综等十六卦的类象,与页面同一组卦名);十二串宫给总表,另给干或支时加查该字;八字规则出全部口诀。
import request from '../../request';
import * as Constants from '../../constants';
import { GUIDE } from './_shared';
import { parseDateParts } from '../../dateStrSafe';

export const REFERENCE_TABLES = ['guasym', 'cuangong12', 'pithy', 'naying', 'inversebazi', 'cotrans', 'tarot_birth_cards', 'ziwei'];
export const ZIWEI_SIHUA_SCHOOLS = ['beipai', 'zhongzhou', 'quanshu', 'beixiang'];
let EXTRA_TABLE_DESC = '';
const GANZHI_RE = '^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$';
export const GONG12_CHARS = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥', '甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];

async function post(path, body){
	const data = await request(`${Constants.ServerRoot}${path}`, { body: JSON.stringify(body || {}), silent: true });
	return data ? data[Constants.ResultKey] : undefined;
}

// 与 DoubleMeiyiGuaSym 同一组派生卦(yao:初爻 → 上爻,1 阳 0 阴)
export function derivedGuaNames(yao){
	const d = yao.slice(0, 3); const u = yao.slice(3, 6);
	const join = (a)=>a.join('');
	return {
		本卦: join(yao),
		互卦: join([d[1], d[2], u[0], d[2], u[0], u[1]]),
		上一爻互: join([d[2], u[0], u[1], u[0], u[1], u[2]]),
		上二爻互: join([d[1], d[2], u[0], u[0], u[1], u[2]]),
		下一爻互: join([d[0], d[1], d[2], d[2], u[0], u[1]]),
		下二爻互: join([d[0], d[1], d[2], d[1], d[2], u[0]]),
		错卦: join(yao.map((x)=>(x === 1 ? 0 : 1))),
		综卦: join([u[2], u[1], u[0], d[2], d[1], d[0]]),
	};
}

const pretty = (v)=>JSON.stringify(v);   // 紧凑:参考表体量大,缩进只占字数

export const getReferenceTool = {
	name: 'get_reference',
	level: 'read',
	category: 'query',
	undoKind: 'none',
	origins: ['in-app', 'mcp'],
	timeoutMs: 30000,
	description: `辅助页参考表:guasym 八卦类象(按一卦查本卦与互卦、错卦、综卦等的类象;yao 六位 0/1,初爻在前,1 为阳)/ cuangong12 十二串宫(十二宫神总表;给 char 干或支时加查该字)/ pithy 八字规则(全部口诀)/ naying 纳音五行表(六十甲子各配什么纳音)/ inversebazi 八字反查(给四柱干支,回符合的公历时刻候选)/ cotrans 黄道坐标与赤道坐标互换 / tarot_birth_cards 塔罗生命牌(人格牌、灵魂牌,给 year 加流年牌)/ ziwei 紫微资料参考(十干四化表各流派并列,主星 / 辅星 / 四化 / 十二宫的含义;name 只查一项)${EXTRA_TABLE_DESC}。与辅助页各页签同一组接口。${GUIDE}:用户问卦象类象、串宫、八字口诀等参考资料时调用。`,
	inputSchema: {
		type: 'object', additionalProperties: false, required: ['table'],
		properties: {
			table: { type: 'string', enum: REFERENCE_TABLES },
			yao: { type: 'string', pattern: '^[01]{6}$', description: 'table=guasym 必填:六位 0/1,初爻 → 上爻,1 阳 0 阴(如乾 111111、泰 111000)' },
			char: { type: 'string', enum: GONG12_CHARS, description: 'table=cuangong12 可选:加查这一个干或支' },
			pillars: { type: 'object', additionalProperties: false, required: ['year', 'month', 'day', 'time'], description: 'table=inversebazi 必填:四柱干支(如 { year: 庚午, month: 丁亥, day: 甲子, time: 戊辰 })',
				properties: { year: { type: 'string', pattern: GANZHI_RE }, month: { type: 'string', pattern: GANZHI_RE }, day: { type: 'string', pattern: GANZHI_RE }, time: { type: 'string', pattern: GANZHI_RE } } },
			fromYear: { type: 'integer', minimum: -3000, maximum: 3000, description: 'table=inversebazi:从哪一年起找(缺省今年)' },
			direction: { type: 'string', enum: ['past', 'future'], default: 'past', description: 'table=inversebazi:往以前找 / 往以后找' },
			count: { type: 'integer', minimum: 1, maximum: 10, default: 3, description: 'table=inversebazi:要几个候选时刻' },
			name: { type: 'string', maxLength: 20, description: 'table=ziwei 可选:只查这一颗星 / 这一化 / 这一宫的含义(如 紫微、左辅、禄、命宫);不给 = 全表' },
			school: { type: 'string', enum: ZIWEI_SIHUA_SCHOOLS, description: 'table=ziwei 可选:十干四化表只要这一派(不给 = 四派并列)' },
			birthDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'table=tarot_birth_cards 必填:公历生日 YYYY-MM-DD' },
			year: { type: 'integer', minimum: 1, maximum: 9999, description: 'table=tarot_birth_cards 可选:加算这一年的流年牌' },
			from: { type: 'string', enum: ['ecliptic', 'equatorial'], description: 'table=cotrans 必填:给的是黄道坐标(黄经 / 黄纬)还是赤道坐标(赤经 / 赤纬)' },
			lon: { type: 'number', minimum: 0, maximum: 360, description: 'table=cotrans:经度(黄经或赤经,度)' },
			lat: { type: 'number', minimum: -90, maximum: 90, description: 'table=cotrans:纬度(黄纬或赤纬,度)' },
			maxChars: { type: 'integer', minimum: 500, maximum: 60000, default: 12000 },
		},
	},
	outputSchema: { type: 'object', required: ['table', 'content'], properties: { table: { type: 'string' }, content: { type: 'string' } } },
	async run(args){
		const t = args.table;
		let data;
		try{
			if(t === 'guasym'){
				if(!args.yao){ return { ok: false, code: 'E_ARGS_INVALID', message: 'table=guasym 要给 yao(六位 0/1,初爻在前)' }; }
				const names = derivedGuaNames(args.yao.split('').map(Number));
				const res = await post('/gua/desc', { name: Object.values(names) });
				if(!res){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '八卦类象没取到(需本机计算服务在线)', retryable: true }; }
				data = {};
				Object.keys(names).forEach((k)=>{ data[k] = res[names[k]] === undefined ? null : res[names[k]]; });
			}else if(t === 'cuangong12'){
				const gods = await post('/common/gong12gods', {});
				if(!gods){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '十二串宫没取到(需本机计算服务在线)', retryable: true }; }
				data = { 宫神: gods.stars, 宫神释义: gods.starSu, 宫类释义: gods.starTypeSu };
				if(args.char){
					const one = await post('/common/gong12', { '干支': args.char });
					data[`查「${args.char}」`] = one && one.gong12 ? one.gong12 : null;
				}
			}else if(t === 'naying'){
				const res = await post('/common/naying', {});
				if(!res){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '纳音表没取到(需本机计算服务在线)', retryable: true }; }
				data = { 六十甲子: res.sixty, 纳音: res.naying };
			}else if(t === 'inversebazi'){
				// 八字反查:四柱 → 公历时刻候选(与辅助页「八字反查」同一接口)。后端按固定口径出候选(23 点换日、夜子时按次日干起时柱);
				// 用户若用别的日界 / 晚子时口径,拿候选时刻用 cast_technique technique=bazi 起一次盘核对四柱
				const p = args.pillars;
				if(!p){ return { ok: false, code: 'E_ARGS_INVALID', message: 'table=inversebazi 要给 pillars(年 / 月 / 日 / 时四柱干支)' }; }
				const res = await post('/common/inversebazi', { Year: p.year, Month: p.month, Date: p.day, Time: p.time, Count: args.count || 3, Desc: args.direction === 'future' ? 0 : 1, FromYear: Number.isFinite(args.fromYear) ? args.fromYear : new Date().getFullYear() });
				if(!res){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '八字反查没取到(需本机计算服务在线)', retryable: true }; }
				const dates = Array.isArray(res.Dates) ? res.Dates.filter(Boolean) : [];
				data = { 四柱: `${p.year} ${p.month} ${p.day} ${p.time}`, 方向: args.direction === 'future' ? '往以后找' : '往以前找', 候选时刻: dates,
					说明: dates.length ? '候选按 23 点换日、夜子时次日干起时柱 的口径给出;别的口径请用候选时刻起八字盘核对' : '没找到符合这四柱的时刻(换起始年份或方向再试;四柱本身也可能不成立,如月柱与年干对不上)' };
			}else if(t === 'tarot_birth_cards'){
				// 塔罗生命牌(与塔罗页「生命牌」页签同一组函数):生日各位数相加归约 → 人格牌(≤22)、灵魂牌(≤9);给了年份另出流年牌。纯本地计算
				if(!args.birthDate){ return { ok: false, code: 'E_ARGS_INVALID', message: 'table=tarot_birth_cards 要给 birthDate(YYYY-MM-DD)' }; }
				const bp = parseDateParts(args.birthDate);
				if(!bp){ return { ok: false, code: 'E_ARGS_INVALID', message: 'birthDate 认不出:写成 YYYY-MM-DD' }; }
				const [by, bm, bd] = [bp.year, bp.month, bp.day];
				const [{ birthCards, yearCard, majorByNumber }, { getDeckCards, DEFAULT_DECK }] = await Promise.all([import('../../../components/tarot/engine/verdict'), import('../../../components/tarot/engine/deckRegistry')]);
				const cards = getDeckCards(DEFAULT_DECK);
				const nameOf = (n)=>{ const c = majorByNumber(cards, n <= 21 ? n : 0); return c ? `${c.name_cn || c.name || ''}`.trim() : ''; };   // 22 归愚者(0)
				const bc = birthCards(by, bm, bd);
				data = { 生日: args.birthDate, 人格牌: { 编号: bc.personality, 牌名: nameOf(bc.personality) }, 灵魂牌: { 编号: bc.soul, 牌名: nameOf(bc.soul) } };
				if(Number.isFinite(args.year)){ const yn = yearCard(bm, bd, args.year); data[`${args.year} 年流年牌`] = { 编号: yn, 牌名: nameOf(yn) }; }
				data.算法 = '年 + 月 + 日 的数相加,大于 22 就把各位数字再相加;人格牌再归约到 9 以内即灵魂牌;流年牌用 月 + 日 + 当年';
			}else if(t === 'ziwei'){
				// 紫微资料参考(与紫微页「资料参考」页签同一份数据):十干四化表(各流派并列)、十四主星 / 辅星 / 四化 / 十二宫的含义。纯本地
				const [ZW, meaning] = await Promise.all([import('../../../constants/ZWConst'), import('../../../components/ziwei/data/tables/ziweiStarMeaning.json')]);
				const M = meaning.default || meaning;
				const school = ZIWEI_SIHUA_SCHOOLS.indexOf(args.school) >= 0 ? args.school : '';
				const sihua = {};
				(school ? [school] : ZIWEI_SIHUA_SCHOOLS).forEach((k)=>{ sihua[k] = ZW.SiHuaTables[k]; });
				const want = `${args.name || ''}`.trim();
				if(want){
					const hit = (M.mainStars && M.mainStars[want]) || (M.assistStars && M.assistStars[want]) || (M.sihua && M.sihua[want]) || (M.houses && M.houses[want]);
					if(!hit){ return { ok: false, code: 'E_ARGS_INVALID', message: `资料参考里没有「${want.slice(0, 20)}」(可查:主星如 紫微、辅星如 左辅、四化 禄 / 权 / 科 / 忌、宫名如 命宫)` }; }
					data = { 名称: want, 含义: hit, 说明: M.note || '' };
				}else{
					data = { 十干四化: sihua, 四化次序: '每干四颗依次为 化禄 / 化权 / 化科 / 化忌', 四化流派: { beipai: '通行 / 飞星', zhongzhou: '中州', quanshu: '全书', beixiang: '北派(天同科 · 天相忌)' }, 主星: M.mainStars, 辅星: M.assistStars, 四化: M.sihua, 十二宫: M.houses, 说明: M.note || '' };
				}
			}else if(t === 'cotrans'){
				if(!args.from || !Number.isFinite(args.lon) || !Number.isFinite(args.lat)){ return { ok: false, code: 'E_ARGS_INVALID', message: 'table=cotrans 要给 from(ecliptic / equatorial)、lon、lat(度)' }; }
				const res = await post('/calc/cotrans', { lon: args.lon, lat: args.lat, type: args.from === 'equatorial' ? 1 : -1 });
				if(!res || !Number.isFinite(Number(res.lon))){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '黄赤换算没取到(需本机计算服务在线)', retryable: true }; }
				const r3 = (x)=>Math.round(Number(x) * 1000) / 1000;
				data = args.from === 'equatorial' ? { 输入: { 赤经: args.lon, 赤纬: args.lat }, 黄道坐标: { 黄经: r3(res.lon), 黄纬: r3(res.lat) } } : { 输入: { 黄经: args.lon, 黄纬: args.lat }, 赤道坐标: { 赤经: r3(res.lon), 赤纬: r3(res.lat) } };
			}else{
				const res = await post('/common/pithy', {});
				if(!res){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '八字规则没取到(需本机计算服务在线)', retryable: true }; }
				data = { 口诀: res.pithy };
			}
		}catch(e){
			return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '参考表没取到(需本机计算服务在线)', retryable: true };
		}
		const max = args.maxChars || 12000;
		let content = pretty(data);
		if(content.length > max){ content = `${content.slice(0, max)}\n…(已截断,调大 maxChars 看全文)`; }
		return { ok: true, data: { table: t, content }, summary: `参考表 ${t}` };
	},
};

export default getReferenceTool;
