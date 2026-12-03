import { Component } from 'react';
import { markInteractionStart } from '../../utils/perfMark';
import { parseYearFromDateStr, addDisplayYears, displayYearDiff, parseDateParts } from '../../utils/dateStrSafe';
import { civilLocalDate, civilYmdOfLocalDate } from '../../utils/civilCalendar';
import { julianDayIndex } from '../../utils/julianDayIndex';
import { XQSpin, XQState } from '../xq-ui';
import DateTime from '../comp/DateTime';
import { Solar } from 'lunar-javascript';
import { BaziMonthTime, NaYin, SixtyJiaZi } from '../../constants/ZWConst';
import { fetchPreciseJieqiYear } from '../../utils/preciseCalcBridge';
import { buildFlowMonthsByYear, baziFlowYearOfDate } from '../../utils/baziLunarLocal';
import { isLunarJsYearReliable } from '../../utils/lunarDomainGuard';
import { baziAgeValue } from './baziAgeText';

const GANS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const ZHIS = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const YANG_GANS = new Set(['甲', '丙', '戊', '庚', '壬']);
const GAN_ELEMENT = {
	甲: 'wood', 乙: 'wood',
	丙: 'fire', 丁: 'fire',
	戊: 'earth', 己: 'earth',
	庚: 'metal', 辛: 'metal',
	壬: 'water', 癸: 'water',
};
const ELEMENT_COLOR = {
	wood: 'var(--horosa-bazi-wood)',
	fire: 'var(--horosa-bazi-fire)',
	earth: 'var(--horosa-bazi-earth)',
	metal: 'var(--horosa-bazi-metal)',
	water: 'var(--horosa-bazi-water)',
};
const ELEMENT_GENERATES = {
	wood: 'fire',
	fire: 'earth',
	earth: 'metal',
	metal: 'water',
	water: 'wood',
};
const ELEMENT_CONTROLS = {
	wood: 'earth',
	fire: 'metal',
	earth: 'water',
	metal: 'wood',
	water: 'fire',
};
const BRANCH_MAIN_STEM = {
	子: '癸', 丑: '己', 寅: '甲', 卯: '乙',
	辰: '戊', 巳: '丙', 午: '丁', 未: '己',
	申: '庚', 酉: '辛', 戌: '戊', 亥: '壬',
};
const SOLAR_MONTHS = [
	{ name: '立春', month: 2, day: 4 },
	{ name: '惊蛰', month: 3, day: 5 },
	{ name: '清明', month: 4, day: 5 },   // 实算常年 4/4-4/6,取众数 4/5(曾写 4/4 与实算差一天)
	{ name: '立夏', month: 5, day: 5 },
	{ name: '芒种', month: 6, day: 5 },
	{ name: '小暑', month: 7, day: 7 },
	{ name: '立秋', month: 8, day: 7 },
	{ name: '白露', month: 9, day: 7 },
	{ name: '寒露', month: 10, day: 8 },
	{ name: '立冬', month: 11, day: 7 },
	{ name: '大雪', month: 12, day: 7 },
	{ name: '小寒', month: 1, day: 5, nextYear: true },
];
const FLOW_JIEQI_TERMS = ['立春', '惊蛰', '清明', '立夏', '芒种', '小暑', '立秋', '白露', '寒露', '立冬', '大雪', '小寒'];

function mod(num, base){
	return ((num % base) + base) % base;
}

function num(val, fallback){
	const n = Number(val);
	return Number.isFinite(n) ? n : fallback;
}

function getGanzi(value){
	if(!value){
		return '';
	}
	if(typeof value === 'string'){
		return value;
	}
	return value.ganzhi || value.ganzi || value.ganZhi || value.value || '';
}

function splitGanzi(ganzi){
	const str = `${ganzi || ''}`;
	return {
		stem: str.charAt(0),
		branch: str.charAt(1),
	};
}

function elementColorByStem(stem){
	const element = GAN_ELEMENT[stem];
	return element ? ELEMENT_COLOR[element] : undefined;
}

function elementColorByBranch(branch){
	return elementColorByStem(BRANCH_MAIN_STEM[branch]);
}

function relation(dayStem, targetStem){
	if(!dayStem || !targetStem){
		return '';
	}
	const me = GAN_ELEMENT[dayStem];
	const other = GAN_ELEMENT[targetStem];
	if(!me || !other){
		return '';
	}
	const samePolarity = YANG_GANS.has(dayStem) === YANG_GANS.has(targetStem);
	if(me === other){
		return samePolarity ? '比' : '劫';
	}
	if(ELEMENT_GENERATES[me] === other){
		return samePolarity ? '食' : '伤';
	}
	if(ELEMENT_GENERATES[other] === me){
		return samePolarity ? '枭' : '印';
	}
	if(ELEMENT_CONTROLS[me] === other){
		return samePolarity ? '才' : '财';
	}
	if(ELEMENT_CONTROLS[other] === me){
		return samePolarity ? '杀' : '官';
	}
	return '';
}

function normalizePillar(pillar, dayStem){
	const ganzi = getGanzi(pillar);
	const pair = splitGanzi(ganzi);
	const stemRel = pillar && pillar.stem && pillar.stem.relative ? pillar.stem.relative : relation(dayStem, pair.stem);
	const branchRel = pillar && pillar.branch && pillar.branch.relative ? pillar.branch.relative : relation(dayStem, BRANCH_MAIN_STEM[pair.branch]);
	return {
		ganzi,
		stem: pair.stem,
		branch: pair.branch,
		stemColor: elementColorByStem(pair.stem),
		branchColor: elementColorByBranch(pair.branch),
		stemRel,
		branchRel,
		naYin: NaYin[ganzi] || '',
	};
}

const DAY_REF_INDEX = SixtyJiaZi.indexOf('壬辰');
const DAY_OFFSET = mod(DAY_REF_INDEX - julianDayIndex(2026, 5, 18), 60);

function dayGanzi(date){
	const p = civilPartsOfDate(date);
	const days = julianDayIndex(p.year, p.month, p.day);
	return SixtyJiaZi[mod(days + DAY_OFFSET, 60)];
}

// 年份是「显示年」(公元前 1 年 = -1,无 0 年)→ 按天文年差取干支,公元前不错一位。
function yearGanzi(year){
	return SixtyJiaZi[mod(displayYearDiff(1984, year), 60)];
}

// 面板里的 Date 一律表示「真实那一天」(本地 0 点;JS Date 外推格里历):民用日期(1582 以前儒略历、历史纪年)
// 经 civilCalendar 换到同一天再建,读回标签也经它换回。逐日推进用 setDate(真实日轴),不会跳过儒略闰日或走进改历缺口;
// 公元 1–99 年不被 new Date(年, …) 当成 19xx。1582-10-15 以后与 new Date(年, 月 − 1, 日) 逐值相同。
function civilDateObj(year, month, day){
	return civilLocalDate(year, month, day);
}

function civilPartsOfDate(date){
	return civilYmdOfLocalDate(date);
}

function dateLabel(date){
	const p = civilPartsOfDate(date);
	return `${p.month}/${p.day}`;
}

function solarDateLabel(solar){
	return `${solar.getMonth()}/${solar.getDay()}`;
}

function dateFromSolar(solar){
	return civilDateObj(solar.getYear(), solar.getMonth(), solar.getDay());
}

function parseJieqiDate(time){
	const text = `${time || ''}`.trim();
	const p = parseDateParts(text);   // 日期串单源拆(年带符号、1–5 位)
	if(!p || p.year === 0){
		return null;
	}
	return civilDateObj(p.year, p.month, p.day);
}

function extractJieqiMap(result){
	const map = {};
	const list = result && Array.isArray(result.jieqi24) ? result.jieqi24 : [];
	list.forEach((item)=>{
		const term = item && item.jieqi ? `${item.jieqi}` : '';
		if(FLOW_JIEQI_TERMS.indexOf(term) < 0){
			return;
		}
		const date = parseJieqiDate(item.time);
		if(date){
			map[term] = date;
		}
	});
	return map;
}

function addDays(date, count){
	const next = new Date(date.getTime());
	next.setHours(0, 0, 0, 0);
	next.setDate(next.getDate() + count);
	return next;
}

function birthYearFrom(value){
	const small = Array.isArray(value.smallDirection) ? value.smallDirection : [];
	if(small.length && small[0] && small[0].year !== undefined){
		return num(small[0].year, new Date().getFullYear());
	}
	const birth = value.nongli && value.nongli.birth ? `${value.nongli.birth}` : '';
	// BC 安全:^\d{4} 对带前导负号的 BC 生年恒失配 → 曾回落当前年,小运表整体错位
	const parsed = parseYearFromDateStr(birth);
	return Number.isFinite(parsed) ? parsed : new Date().getFullYear();
}

// 虚岁(默认,与原星阙梯位一致,出生=1岁) / 周岁(real=虚岁-1,出生=0岁)。仅展示层换算(单源见 baziAgeText)。
function ageNum(age, ageStyle){
	return baziAgeValue(age, ageStyle);
}

function buildLuckItems(value, dayStem, showXiaoyun, ageStyle){
	const dirs = Array.isArray(value.direction) ? value.direction : [];
	const birthYear = birthYearFrom(value);
	const items = [];
	if(dirs.length && showXiaoyun !== false){
		const firstStart = num(dirs[0].startYear, birthYear);
		const firstAge = Math.max(1, num(dirs[0].age, displayYearDiff(birthYear, firstStart) + 1) - 1);
		items.push({
			id: 'small',
			type: 'small',
			top: `${birthYear}`,
			sub: `${ageNum(1, ageStyle)}-${ageNum(firstAge, ageStyle)}岁`,
			labelOnly: ['小', '运'],
			startYear: birthYear,
			age: 1,
			years: buildSmallYears(value, birthYear, firstStart, dayStem, ageStyle),
		});
	}
	dirs.forEach((dir, idx)=>{
		const pillar = normalizePillar(dir.mainDirect, dayStem);
		const startYear = num(dir.startYear, addDisplayYears(birthYear, idx * 10));
		const age = num(dir.age, displayYearDiff(birthYear, startYear) + 1);
		items.push({
			id: `direct-${idx}`,
			type: 'direct',
			top: `${startYear}`,
			sub: `${ageNum(age, ageStyle)}岁`,
			startYear,
			age,
			pillar,
			raw: dir,
		});
	});
	return items;
}

export function buildSmallYears(value, birthYear, firstStartYear, dayStem, ageStyle){
	const small = Array.isArray(value.smallDirection) ? value.smallDirection : [];
	// 年份跨公元纪元不出 0 年(addDisplayYears / displayYearDiff;公元年份逐字不变)。
	const total = Math.max(1, displayYearDiff(birthYear, firstStartYear));
	return Array.from({ length: total }).map((_, idx)=>{
		const year = addDisplayYears(birthYear, idx);
		const src = small[idx] || small.find((item)=>num(item.year, -1) === year);
		// 🔴 小运干支源统一:Java /bazi/direct 的 smallDirection 元素小运柱在 src.direct(顶层无 ganzi),
		// 前端 buildLocalBaziResult 的 src.direct 亦为小运柱(且顶层另有 ganzi)。旧码 normalizePillar(src)
		// 对 Java 结构取不到 ganzi → 小运期「大运」列空(真机症:BC/极端年八字大运列没内容)。
		// 优先取 src.direct(两结构其 .ganzi 均为小运干支)→ 零回归修复。
		const smallSrc = (src && src.direct) ? src.direct : src;
		const pillar = normalizePillar(smallSrc || yearGanzi(year), dayStem);
		// 该年真正的流年（小运期：小运干支入「大运」列、流年入「流年」列）。
		const liunianPillar = normalizePillar((src && src.yearGanzi) ? src.yearGanzi : yearGanzi(year), dayStem);
		return {
			id: `small-year-${year}`,
			top: `${year}`,
			sub: `${ageNum(idx + 1, ageStyle)}岁`,
			year,
			age: idx + 1,
			pillar,
			liunianPillar,
			foot: pillar.naYin,
		};
	});
}

export function buildYearItems(luck, dayStem, ageStyle){
	if(!luck){
		return [];
	}
	if(luck.type === 'small'){
		// 「流年」轴上显示当年的流年干支(纳音随之);小运干支另放 xiaoyunPillar(进细盘的大运列)。
		// 此前轴上直接显示 pillar(= 小运):2026 年生的人流年行写成戊寅、己卯,与细盘流年列(丙午、丁未)对不上;
		// 流月的兜底起法也按小运的天干起五虎遁,月份干支跟着错
		return (luck.years || []).map((y)=>{
			const ln = y.liunianPillar || y.pillar;
			return { ...y, pillar: ln, xiaoyunPillar: y.pillar, foot: ln ? ln.naYin : y.foot };
		});
	}
	const sub = Array.isArray(luck.raw && luck.raw.subDirect) ? luck.raw.subDirect : [];
	return Array.from({ length: 10 }).map((_, idx)=>{
		const year = addDisplayYears(luck.startYear, idx);
		const raw = sub[idx];
		const pillar = normalizePillar(raw || yearGanzi(year), dayStem);
		return {
			id: `year-${year}`,
			top: `${year}`,
			sub: `${ageNum(luck.age + idx, ageStyle)}岁`,
			year,
			age: luck.age + idx,
			pillar,
			raw,
			flowMonths: raw && Array.isArray(raw.flowMonths) ? raw.flowMonths : null,
			foot: pillar.naYin,
		};
	});
}

function exactTermDate(jieqiYears, year, term){
	const map = jieqiYears && jieqiYears[year] ? jieqiYears[year] : null;
	return map && map[term] ? map[term] : null;
}

function buildMonthItems(yearItem, dayStem, jieqiYears){
	if(!yearItem){
		return [];
	}
	// perf 惰性化：本地引擎只对「当前公历年所在大运」eager 算 flowMonths，其余流年 flowMonths=null。
	// 读到 null 时按公历年 on-demand 补算（buildFlowMonthsByYear，与 eager 逐字等价），令展示口径与
	// 当前大运一致；补算不到（后端盘无 year / 异常）才退回下方 BaziMonthTime 静态表 fallback。
	let flowMonths = Array.isArray(yearItem.flowMonths) ? yearItem.flowMonths : null;
	if(flowMonths === null && Number.isFinite(Number(yearItem.year)) && dayStem){
		try{
			const recomputed = buildFlowMonthsByYear(Number(yearItem.year), null, dayStem);
			if(Array.isArray(recomputed) && recomputed.length){
				flowMonths = recomputed;
			}
		}catch(e){ /* 落回 BaziMonthTime fallback */ }
	}
	if(Array.isArray(flowMonths) && flowMonths.length){
		// 末一个节气月(丑月)止于次年立春(此前按起始日 +30 天,与 AI 指定流日的窗口差一天)
		let nextLichun = null;
		try{
			const nextYearMonths = buildFlowMonthsByYear(Number(yearItem.year) + 1, null, dayStem);
			nextLichun = nextYearMonths && nextYearMonths.length ? nextYearMonths[0] : null;
		}catch(e){ nextLichun = null; }
		return flowMonths.map((item, idx, arr)=>{
			const startSolar = Solar.fromYmd(item.year, item.month, item.day || 1);
			const next = arr[idx + 1] || nextLichun;
			const endSolar = next ? Solar.fromYmd(next.year, next.month, next.day || 1) : startSolar.next(30);
			const pillar = normalizePillar(item, dayStem);
			return {
				id: `month-${yearItem.year}-${idx}`,
				top: item.term || '',
				sub: solarDateLabel(startSolar),
				year: item.year,
				month: item.month,
				startDate: dateFromSolar(startSolar),
				endDate: dateFromSolar(endSolar),
				pillar,
				foot: pillar.naYin,
			};
		});
	}
	const year = yearItem.year;
	const yearStem = yearItem.pillar ? yearItem.pillar.stem : splitGanzi(yearGanzi(year)).stem;
	const months = BaziMonthTime.month[yearStem] || [];
	return SOLAR_MONTHS.map((cfg, idx)=>{
		const startYear = cfg.nextYear ? addDisplayYears(year, 1) : year;
		const startDate = exactTermDate(jieqiYears, startYear, cfg.name) || civilDateObj(startYear, cfg.month, cfg.day);
		const nextCfg = SOLAR_MONTHS[(idx + 1) % SOLAR_MONTHS.length];
		const nextYear = nextCfg.nextYear || idx === SOLAR_MONTHS.length - 1 ? addDisplayYears(year, 1) : year;
		const endDate = exactTermDate(jieqiYears, nextYear, nextCfg.name) || civilDateObj(nextYear, nextCfg.month, nextCfg.day);
		const pillar = normalizePillar(months[idx] || '', dayStem);
		return {
			id: `month-${year}-${idx}`,
			top: cfg.name,
			sub: dateLabel(startDate),
			year,
			startDate,
			endDate,
			pillar,
			foot: pillar.naYin,
		};
	});
}

function buildDayItems(monthItem, dayStem){
	if(!monthItem){
		return [];
	}
	if(monthItem.year && monthItem.month && monthItem.startDate && monthItem.endDate){
		// 🔴 流日窗口直接用 buildMonthItems 已算好的真实节气起讫(startDate/endDate)。
		// 曾用 getPrevJie/getNextJie 的**日号**当本月起讫:节属上/次月时跨月串号 ——
		// 惊蛰月自 3/4 起(3/4 仍属寅月却打卯月月柱)、小寒月丢 1/5-1/6 两天并多吞 2/4。
		const out = [];
		const cur = new Date(monthItem.startDate.getTime());
		let guard = 0;
		while(cur.getTime() < monthItem.endDate.getTime() && guard < 40){
			const cp = civilPartsOfDate(cur);
			const solar = Solar.fromYmd(cp.year, cp.month, cp.day);
			const ganzi = solar.getLunar().getDayInGanZhi();
			const pillar = normalizePillar(ganzi, dayStem);
			out.push({
				id: `day-${solar.getYear()}-${solar.getMonth()}-${solar.getDay()}`,
				top: solarDateLabel(solar),
				sub: '',
				date: new Date(cur.getTime()),
				pillar,
				foot: pillar.naYin,
			});
			cur.setDate(cur.getDate() + 1);
			guard += 1;
		}
		return out;
	}
	const start = monthItem.startDate;
	const end = monthItem.endDate || addDays(start, 30);
	const count = Math.max(1, Math.min(32, Math.round((end.getTime() - start.getTime()) / 86400000)));
	return Array.from({ length: count }).map((_, idx)=>{
		const date = addDays(start, idx);
		const pillar = normalizePillar(dayGanzi(date), dayStem);
		return {
			id: (()=>{ const q = civilPartsOfDate(date); return `day-${q.year}-${q.month - 1}-${q.day}`; })(),   // 民用历标签做键(现代与原写法逐字相同)
			top: dateLabel(date),
			sub: '',
			date,
			pillar,
			foot: pillar.naYin,
		};
	});
}

// horosa_bazi_flow_derive_memo_v1（PERF-R9 Ship 6·八字族）
// 病灶：render / emitSelection / currentSelectedYear / 四个点击回调都各自把
// buildLuckItems → buildYearItems → buildMonthItems → buildDayItems 这条链**从头重算一遍**。
// 一次点击(流日格)= setState → 本组件 render + emitSelection ⇒ 链算两遍；其中 buildDayItems 要
// 走 lunar-javascript 的 SolarMonth/getLunar 取整月每日干支（最贵的一段），buildMonthItems 还可能
// 落到 buildFlowMonthsByYear。
// 修法：纯函数结果按【全部输入】做小容量记忆（引用/标量逐项比）。四个构建器都是纯函数：
//   buildLuckItems(value, dayStem, showXiaoyun, ageStyle)
//   buildYearItems(luck, dayStem, ageStyle)
//   buildMonthItems(yearItem, dayStem, jieqiYears)
//   buildDayItems(monthItem, dayStem)
// 键覆盖了每个构建器的全部形参，故「命中 ⇒ 输出逐字段相同」，不可能返回陈旧内容。
// 另一重收益：命中时返回的是**同一个数组/同一批 item 对象**，于是下游一环的键（luck / year / month）
// 也随之引用稳定，整条链一路命中。
// 容量 4：render 与 emitSelection 同用 this.state.jieqiYears 口径,节气年到位前后两代可同时驻留
// 两套调用，且不改任何调用点的实参（保持既有行为逐字不变）。
const DERIVE_CACHE_MAX = 4;
function memoDerive(store, keys, compute){
	for(let i = 0; i < store.length; i++){
		const entry = store[i];
		if(entry.keys.length !== keys.length){
			continue;
		}
		let same = true;
		for(let k = 0; k < keys.length; k++){
			if(entry.keys[k] !== keys[k]){
				same = false;
				break;
			}
		}
		if(same){
			return entry.out;
		}
	}
	const out = compute();
	store.unshift({ keys, out });
	if(store.length > DERIVE_CACHE_MAX){
		store.length = DERIVE_CACHE_MAX;
	}
	return out;
}

class BaZiLuckFlowPanel extends Component{
	constructor(props){
		super(props);
		this._luckStore = [];
		this._yearStore = [];
		this._monthStore = [];
		this._dayStore = [];
		this.state = {
			luckId: '',
			yearId: '',
			monthId: '',
			dayId: '',
			jieqiYears: {},
			jieqiLoading: {},
		};
		this.ensureJieqiYear = this.ensureJieqiYear.bind(this);
		this.emitSelection = this.emitSelection.bind(this);
	}

	// horosa_bazi_flow_derive_memo_v1：四个纯构建器的记忆化入口（形参与被包裹函数一一对应）。
	luckItemsOf(value, dayStem, showXiaoyun, ageStyle){
		return memoDerive(this._luckStore, [value, dayStem, showXiaoyun, ageStyle],
			()=>buildLuckItems(value, dayStem, showXiaoyun, ageStyle));
	}

	yearItemsOf(luck, dayStem, ageStyle){
		return memoDerive(this._yearStore, [luck, dayStem, ageStyle],
			()=>buildYearItems(luck, dayStem, ageStyle));
	}

	monthItemsOf(yearItem, dayStem, jieqiYears){
		return memoDerive(this._monthStore, [yearItem, dayStem, jieqiYears],
			()=>buildMonthItems(yearItem, dayStem, jieqiYears));
	}

	dayItemsOf(monthItem, dayStem){
		return memoDerive(this._dayStore, [monthItem, dayStem],
			()=>buildDayItems(monthItem, dayStem));
	}

	componentDidMount(){
		if(!this.props.fullValue && this.props.onLoad){
			this.props.onLoad();
			return;
		}
		// 重挂载时 fullValue 已在手(界面样式切旧再切回、keep-alive 复活等):
		// componentDidUpdate 的「fullValue 变了」分支不会触发 → 本组件 state 是空的,轴回落首项,
		// 而宿主还攥着切走之前的 flowSelection,细盘大运/流年列仍高亮旧选中 —— 两边对不上。
		// 挂载即按当前日期重新定位一次并回传宿主,两边恒同源。
		if(this.props.fullValue){
			this.resetSelection(this.props.fullValue);
		}
	}

	componentDidUpdate(prevProps, prevState){
		if(this.props.fullValue !== prevProps.fullValue && this.props.fullValue){
			this.resetSelection(this.props.fullValue);
		}
		if(!this.props.fullValue
			&& !this.props.loading
			&& !this.props.error
			&& this.props.onLoad
			&& (prevProps.loading !== this.props.loading
				|| prevProps.coreValue !== this.props.coreValue
				|| prevProps.fullValue !== this.props.fullValue)){
			this.props.onLoad();
		}
		if(this.props.fullValue && this.state.yearId && this.state.yearId !== prevState.yearId){
			const year = this.currentSelectedYear();
			if(year){
				this.ensureJieqiYear(year);
			}
		}
	}

	resetSelection(value){
		const dayStem = this.getDayStem(value);
		const luckItems = this.luckItemsOf(value, dayStem, this.props.showXiaoyun !== false, this.props.ageStyle);
		// 「今天」按本盘时区的钟面(不在本盘时区的电脑上,本机日期可能已差一天)
		const zone = this.props.jieqiParams && this.props.jieqiParams.zone;
		const now = DateTime.wallClockForChart(zone);
		// 今天属于哪个流年:与年柱同口径以立春换年(1 月 1 日到立春前仍是上一年),不按公历年号
		const flowYear = baziFlowYearOfDate(now, zone);
		let luck = luckItems.find((item)=>{
			if(item.type === 'small'){
				const years = item.years || [];
				return years.some((year)=>year.year === flowYear);
			}
			return flowYear >= item.startYear && flowYear < addDisplayYears(item.startYear, 10);
		}) || luckItems[0];
		const years = this.yearItemsOf(luck, dayStem, this.props.ageStyle);
		const year = years.find((item)=>item.year === flowYear) || years[0];
		const months = this.monthItemsOf(year, dayStem, this.state.jieqiYears);
		const month = months.find((item)=>now >= item.startDate && now < item.endDate) || months[0];
		const days = this.dayItemsOf(month, dayStem);
		const day = days.find((item)=>item.date && item.date.getFullYear() === now.getFullYear() && item.date.getMonth() === now.getMonth() && item.date.getDate() === now.getDate()) || days[0];
		this.setState({
			luckId: luck ? luck.id : '',
			yearId: year ? year.id : '',
			monthId: month ? month.id : '',
			dayId: day ? day.id : '',
		}, ()=>{
			this.emitSelection();
			if(year && year.year){
				this.ensureJieqiYear(year.year);
			}
		});
	}

	emitSelection(){
		// 本次 emit 是否由用户点格发起（见 renderAxis 的 horosa_panel_ready_v1 注释）；
		// 【读后即清且置于早退之前】—— 否则一次「点了但 emit 早退」的调用会把标记留到下一次
		// resetSelection 自发 emit 上，误标成用户交互。
		const userInitiated = !!this._userFlowClick;
		this._userFlowClick = false;
		if(!this.props.onSelectionChange || !this.props.fullValue){
			return;
		}
		const value = this.props.fullValue || {};
		const dayStem = this.getDayStem(value);
		const luckItems = this.luckItemsOf(value, dayStem, this.props.showXiaoyun !== false, this.props.ageStyle);
		const luck = luckItems.find((item)=>item.id === this.state.luckId) || luckItems[0];
		const yearItems = this.yearItemsOf(luck, dayStem, this.props.ageStyle);
		const year = yearItems.find((item)=>item.id === this.state.yearId) || yearItems[0];
		const monthItems = this.monthItemsOf(year, dayStem, this.state.jieqiYears);
		const month = monthItems.find((item)=>item.id === this.state.monthId) || monthItems[0];
		const dayItems = this.dayItemsOf(month, dayStem);
		const day = dayItems.find((item)=>item.id === this.state.dayId) || dayItems[0];
		const isSmall = luck && luck.type === 'small';
		this.props.onSelectionChange({
			luckId: luck ? luck.id : '',
			yearId: year ? year.id : '',
			monthId: month ? month.id : '',
			dayId: day ? day.id : '',
			luckType: luck ? luck.type : '',
			luckStartYear: luck ? luck.startYear : null,
			year: year ? year.year : null,
			luckRaw: luck && luck.raw ? luck.raw : null,
			yearRaw: (isSmall || !(year && year.raw)) ? null : year.raw,
			// 小运期：小运干支(year.pillar)入大运列、当年流年(year.liunianPillar)入流年列。
			luckPillar: (luck && luck.pillar) ? luck.pillar : (isSmall && year ? (year.xiaoyunPillar || year.pillar) : null),
			yearPillar: year ? ((isSmall && year.liunianPillar) ? year.liunianPillar : year.pillar) : null,
			monthPillar: month && month.pillar ? month.pillar : null,
			dayPillar: day && day.pillar ? day.pillar : null,
		}, userInitiated);
	}

	currentSelectedYear(){
		const value = this.props.fullValue || {};
		const dayStem = this.getDayStem(value);
		const luckItems = this.luckItemsOf(value, dayStem, this.props.showXiaoyun !== false, this.props.ageStyle);
		const luck = luckItems.find((item)=>item.id === this.state.luckId) || luckItems[0];
		const yearItems = this.yearItemsOf(luck, dayStem, this.props.ageStyle);
		const year = yearItems.find((item)=>item.id === this.state.yearId) || yearItems[0];
		return year && year.year ? year.year : null;
	}

	async ensureJieqiYear(year){
		const params = this.props.jieqiParams || {};
		if(!year){
			return;
		}
		// 本地历法引擎可靠域内,流月起讫直接取本地精确节气(buildFlowMonthsByYear),不读这份后端节气 —— 不白发请求;
		// 域外(公元前 / 万年后)才要后端节气定流月起讫。次年按历史纪年加(没有公元 0 年)
		if(isLunarJsYearReliable(year) && isLunarJsYearReliable(year + 1)){
			return;
		}
		const years = [year, addDisplayYears(year, 1)].filter((item, idx, arr)=>arr.indexOf(item) === idx);
		if(years.every((item)=>this.state.jieqiYears[item] || this.state.jieqiLoading[item])){
			return;
		}
		this.setState((prev)=>({
			jieqiLoading: {
				...prev.jieqiLoading,
				...years.reduce((acc, item)=>{
					if(!prev.jieqiYears[item]){
						acc[item] = true;
					}
					return acc;
				}, {}),
			},
		}));
		const results = await Promise.all(years.map(async(item)=>{
			if(this.state.jieqiYears[item]){
				return [item, this.state.jieqiYears[item]];
			}
			const result = await fetchPreciseJieqiYear({
				...params,
				year: item,
				ad: 1,
				needBazi: false,
				needCharts: false,
			});
			return [item, extractJieqiMap(result)];
		}));
		if(!this.props.fullValue){
			return;
		}
		this.setState((prev)=>{
			const nextYears = {
				...prev.jieqiYears,
			};
			const nextLoading = {
				...prev.jieqiLoading,
			};
			results.forEach(([item, map])=>{
				if(map && Object.keys(map).length){
					nextYears[item] = map;
				}
				delete nextLoading[item];
			});
			return {
				jieqiYears: nextYears,
				jieqiLoading: nextLoading,
			};
		});
	}

	getDayStem(value){
		const four = value && value.fourColumns ? value.fourColumns : {};
		return four.day && four.day.stem && four.day.stem.cell ? four.day.stem.cell : '';
	}

	// 每一行是一组单选:整行只占一个 Tab 停顿(选中那格可聚焦),左右键 / Home / End 在行内换选并把焦点带过去;
	// 读屏读「流年 单选组 · 2026 丙午 已选」。此前每格一个 Tab 停顿(四行约六十个)、选中态只在样式上
	onAxisKeyDown(e, items, selectedId, onClick){
		const keys = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
		if(!items.length || !(e.key in keys || e.key === 'Home' || e.key === 'End')){ return; }
		e.preventDefault();
		const cur = Math.max(0, items.findIndex((it)=>it.id === selectedId));
		const next = e.key === 'Home' ? 0 : (e.key === 'End' ? items.length - 1 : Math.min(items.length - 1, Math.max(0, cur + keys[e.key])));
		if(next === cur && items[cur].id === selectedId){ return; }
		const host = e.currentTarget;
		onClick(items[next]);
		setTimeout(()=>{
			const btn = host && host.querySelectorAll('[role="radio"]')[next];
			if(btn && btn.focus){ btn.focus(); }
		}, 0);
	}

	renderAxis(label, badge, items, selectedId, onClick, className){
		const hasSelected = items.some((it)=>it.id === selectedId);
		// horosa_panel_ready_v1(复核补接·四轴唯一咽喉):点一格(或在行内用方向键 / Home / End 换选)大运/流年/流月/流日
		// 会同时改写中栏细盘(BaZiFineChart 的 flowSelection 高亮/大运流年列)与右栏神煞(BaZiFlowGodsSection)
		// —— 正是 owner 验收口径里的「任意单次操作」。但顶层 markInteractionStart 只在
		// pages/index.js 的 fields 派发处打，这条路径此前【既无 start 也无 end】= 永远量不到。
		// 起点打在这里（用户点下 / 按键的同步时刻，早于 setState 与整条构建链）；终点在
		// BaZi.onFlowSelectionChange 的 setState 回调里，且只认 _userFlowClick 置起的这一次
		// —— 避免 resetSelection（数据到位后自发的一次 emit）抢走 requestBazi 那条样本。
		// 鼠标与键盘两条入口共用 pick,两边都打点。
		const pick = (item)=>{
			markInteractionStart('bazi');
			this._userFlowClick = true;
			onClick(item);
		};
		return (
			<div className={`horosa-bazi-flow-row ${className || ''}`}>
				<div className="horosa-bazi-flow-label">
					<strong data-vertical-label="">{label}</strong>   {/* 有意竖排的栏名(定宽 1.2em),版面巡检据此不判逐字竖排 */}
					{badge ? <span>{badge}</span> : null}
				</div>
				<div className="horosa-bazi-flow-axis" role="radiogroup" aria-label={label}
					onKeyDown={(e)=>this.onAxisKeyDown(e, items, selectedId, pick)}>
					{items.map((item, idx)=>this.renderItem(item, item.id === selectedId, ()=>pick(item), (hasSelected ? item.id === selectedId : idx === 0) ? 0 : -1))}
				</div>
			</div>
		);
	}

	renderItem(item, selected, onClick, tabIndex){
		const pillar = item.pillar || {};
		const labelOnly = item.labelOnly;
		const stemStyle = pillar.stemColor ? { color: pillar.stemColor } : undefined;
		const branchStyle = pillar.branchColor ? { color: pillar.branchColor } : undefined;
		return (
			<button
				type="button"
				key={item.id}
				role="radio"
				aria-checked={selected}
				tabIndex={tabIndex}
				className={`horosa-bazi-flow-item ${selected ? 'is-selected' : ''} ${labelOnly ? 'is-label-only' : ''}`}
				onClick={onClick}
			>
				<span className="horosa-bazi-flow-cap" />
				<span className="horosa-bazi-flow-top">{item.top}</span>
				{item.sub ? <span className="horosa-bazi-flow-sub">{item.sub}</span> : null}
				{labelOnly ? (
					<span className="horosa-bazi-flow-label-only">
						{labelOnly.map((line)=><b key={line}>{line}</b>)}
					</span>
				) : (
					<span className="horosa-bazi-flow-pillar">
						<span><b style={stemStyle}>{pillar.stem || ''}</b><em>{pillar.stemRel || ''}</em></span>
						<span><b style={branchStyle}>{pillar.branch || ''}</b><em>{pillar.branchRel || ''}</em></span>
					</span>
				)}
				{item.foot ? <span className="horosa-bazi-flow-foot">{item.foot}</span> : null}
			</button>
		);
	}

	render(){
		const value = this.props.fullValue || {};
		const height = this.props.height || '100%';
		if(this.props.loading && !this.props.fullValue){
			return (
				<div className="horosa-bazi-flow-loading" style={{ minHeight: typeof height === 'number' ? height - 80 : 320 }}>
					<XQSpin />
					<span>正在生成行运系统</span>
				</div>
			);
		}
		if(!this.props.fullValue){
			return (
				<div className="horosa-bazi-flow-loading" style={{ minHeight: typeof height === 'number' ? height - 80 : 320 }}>
					{this.props.error
						? <XQState status="error" title="行运没算出来" error={this.props.error} onRetry={this.props.onRetry} />
						: <span>暂无行运数据</span>}
				</div>
			);
		}
		const dayStem = this.getDayStem(value);
		const luckItems = this.luckItemsOf(value, dayStem, this.props.showXiaoyun !== false, this.props.ageStyle);
		const luck = luckItems.find((item)=>item.id === this.state.luckId) || luckItems[0];
		const yearItems = this.yearItemsOf(luck, dayStem, this.props.ageStyle);
		const year = yearItems.find((item)=>item.id === this.state.yearId) || yearItems[0];
		const monthItems = this.monthItemsOf(year, dayStem, this.state.jieqiYears);
		const month = monthItems.find((item)=>item.id === this.state.monthId) || monthItems[0];
		const dayItems = this.dayItemsOf(month, dayStem);
		const day = dayItems.find((item)=>item.id === this.state.dayId) || dayItems[0];
		return (
			<div
				className={`horosa-bazi-flow-panel ${this.props.compact ? 'horosa-bazi-flow-panel-compact' : ''} ${this.props.className || ''}`}
				style={{ maxHeight: typeof height === 'number' ? height - 22 : undefined }}
			>
				{this.renderAxis('大运', '起运', luckItems, luck ? luck.id : '', (item)=>{
					const years = this.yearItemsOf(item, dayStem, this.props.ageStyle);
					const months = this.monthItemsOf(years[0], dayStem, this.state.jieqiYears);
					const days = this.dayItemsOf(months[0], dayStem);
					this.setState({
						luckId: item.id,
						yearId: years[0] ? years[0].id : '',
						monthId: months[0] ? months[0].id : '',
						dayId: days[0] ? days[0].id : '',
					}, this.emitSelection);
				})}
				{this.renderAxis('流年', '', yearItems, year ? year.id : '', (item)=>{
					const months = this.monthItemsOf(item, dayStem, this.state.jieqiYears);
					const days = this.dayItemsOf(months[0], dayStem);
					this.setState({
						yearId: item.id,
						monthId: months[0] ? months[0].id : '',
						dayId: days[0] ? days[0].id : '',
					}, ()=>{
						this.emitSelection();
						this.ensureJieqiYear(item.year);
					});
				})}
				{this.renderAxis('流月', '', monthItems, month ? month.id : '', (item)=>{
					const days = this.dayItemsOf(item, dayStem);
					this.setState({
						monthId: item.id,
						dayId: days[0] ? days[0].id : '',
					}, this.emitSelection);
				})}
				{this.renderAxis('流日', '', dayItems, day ? day.id : '', (item)=>{
					this.setState({
						dayId: item.id,
					}, this.emitSelection);
				}, 'horosa-bazi-flow-day-row')}
			</div>
		);
	}
}

export default BaZiLuckFlowPanel;
