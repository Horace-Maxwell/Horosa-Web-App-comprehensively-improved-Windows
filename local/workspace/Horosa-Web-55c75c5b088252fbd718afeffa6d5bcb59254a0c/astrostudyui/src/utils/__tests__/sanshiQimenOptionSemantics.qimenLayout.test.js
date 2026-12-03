// 奇门齿轮 · 三式合一奇门子组:盘面布局类档位的语义证据(空亡 / 驿马 / 移星 / 八神 / 盘式 / 飞布方向 / 中门 / 混合四层 /
// 寄宫 / 寄干 / 天禽 / 暗干 / 暗支 / 值使取法 / 移星值符 / 推演 / 十二建星)。
// 每一档都走 AI 挂载重算的同一条链:齿轮覆盖 → mergeOptionsIntoPayload(真合并、真剪枝)→ computeQimenPanForCase → calcDunJia,
// 两个技法(奇门 / 三式合一)各跑一遍;期望值一律按古法定义在本文件另算(儒略日求日柱、五鼠遁求时柱、旬空、驿马三合、
// 后天八卦顺行环、洛书九宫飞泊、八神顺逆、四维 / 八节寄宫、建除十二神),不拿被测引擎的输出当期望。
// 存档里先放另一档、齿轮拨到被测档,保证这一档没被剪掉、确实下发;合并后的值逐一核对。
jest.mock('../request', () => ({ __esModule: true, default: jest.fn(async () => ({ Result: null })) }));   // 后端离线 → 本地农历

const TMS = require('../techniqueMountSettings');
const { computeQimenPanForCase } = require('../aiAnalysisContext/regenDivination');
const QC = require('../../components/dunjia/DunJiaCalc');

const TECHS = ['qimen', 'sanshiunited'];
const GAN = '甲乙丙丁戊己庚辛壬癸'.split('');
const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
const gzOf = (i)=>`${GAN[((i % 10) + 10) % 10]}${ZHI[((i % 12) + 12) % 12]}`;
const gzIndex = (gz)=>{ for(let i = 0; i < 60; i += 1){ if(gzOf(i) === gz){ return i; } } return -1; };
// 儒略日数(公历):日柱序 = (JDN + 49) mod 60(1949-10-01 甲子日为锚)
const jdn = (y, m, d)=>{ const a = Math.floor((14 - m) / 12); const yy = y + 4800 - a; const mm = m + 12 * a - 3; return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045; };
const dayGZ = (y, m, d)=>gzOf(((jdn(y, m, d) + 49) % 60 + 60) % 60);
// 五鼠遁:甲己还加甲、乙庚丙作初、丙辛从戊起、丁壬庚子居、戊癸壬子头
const hourGZ = (dayGz, hour)=>{ const b = Math.floor((hour + 1) / 2) % 12; return `${GAN[((GAN.indexOf(dayGz[0]) % 5) * 2 + b) % 10]}${ZHI[b]}`; };
const xunHead = (gz)=>{ const i = gzIndex(gz); return gzOf(i - (i % 10)); };
const xunKong = (gz)=>{ const s = gzIndex(gz) - (gzIndex(gz) % 10); return `${ZHI[(s + 10) % 12]}${ZHI[(s + 11) % 12]}`; };
const DUNYI = { 甲子: '戊', 甲戌: '己', 甲申: '庚', 甲午: '辛', 甲辰: '壬', 甲寅: '癸' };   // 六甲遁于六仪
const LUOSHU = { 坎: 1, 坤: 2, 震: 3, 巽: 4, 中: 5, 乾: 6, 兑: 7, 艮: 8, 离: 9 };
const LUOSHU_SEQ = ['坎', '坤', '震', '巽', '中', '乾', '兑', '艮', '离'];
const RING = ['坎', '艮', '震', '巽', '离', '坤', '兑', '乾'];   // 后天八卦顺行(顺时针)
const OPPOSITE = { 坎: '离', 离: '坎', 艮: '坤', 坤: '艮', 震: '兑', 兑: '震', 巽: '乾', 乾: '巽' };
const HOME_STAR = { 坎: '蓬', 坤: '芮', 震: '冲', 巽: '辅', 中: '禽', 乾: '心', 兑: '柱', 艮: '任', 离: '英' };
const HOME_DOOR = { 坎: '休', 艮: '生', 震: '伤', 巽: '杜', 离: '景', 坤: '死', 兑: '惊', 乾: '开' };
const DOOR_HOME_GUA = Object.keys(HOME_DOOR).reduce((a, g)=>{ a[HOME_DOOR[g]] = g; return a; }, {});
const BRANCH_GUA = { 子: '坎', 丑: '艮', 寅: '艮', 卯: '震', 辰: '巽', 巳: '巽', 午: '离', 未: '坤', 申: '坤', 酉: '兑', 戌: '乾', 亥: '乾' };
const YIMA = (z)=>('申子辰'.includes(z) ? '寅' : ('寅午戌'.includes(z) ? '申' : ('巳酉丑'.includes(z) ? '亥' : '巳')));   // 驿马:三合局冲首
const STAR_RING = RING.map((g)=>HOME_STAR[g]);   // 转盘八星环(芮在坤)
const DOOR_RING = RING.map((g)=>HOME_DOOR[g]);
const starKey = (s)=>(`${s || ''}`.replace(/[内禽]/g, '芮'));   // 转盘天禽随芮显「内」
const STAR_NUM = (s)=>({ 蓬: 1, 芮: 2, 内: 2, 冲: 3, 辅: 4, 禽: 5, 心: 6, 柱: 7, 任: 8, 英: 9 })[`${s || ''}`.charAt(0)] || 0;
const DOOR_NUM = (d)=>({ 休: 1, 死: 2, 伤: 3, 杜: 4, 中: 5, 开: 6, 惊: 7, 生: 8, 景: 9 })[`${d || ''}`.charAt(0)] || 0;

const PLACE = { zone: '+08:00', lat: '39n54', lon: '120e00', gpsLat: 39.9, gpsLon: 120, gender: 1 };
const rec = (divTime)=>({ cid: 'g11-qimen', name: 'QA', ...PLACE, divTime });
// 本组五张盘(直接时间起盘,免真太阳时漂移):节气按天文历表,日柱 / 时柱由上面的公式另算
const YANG = { at: '2026-02-17 19:30:00', jieqi: '立春', yang: true };    // 阳遁 · 时干在外八宫
const YIN = { at: '2026-06-25 10:30:00', jieqi: '夏至', yang: false };     // 阴遁 · 时干在外八宫
const QINGMING = { at: '2026-04-10 10:30:00', jieqi: '清明', yang: true };
const DONGZHI = { at: '2026-12-25 10:30:00', jieqi: '冬至', yang: true };
const LIXIA = { at: '2026-05-25 10:30:00', jieqi: '小满', yang: true };
const BASE = { timeAlg: 1, paiPanType: 3, school: '转盘', qijuMethod: 'chaibu' };

const fieldOf = (tech, name)=>(TMS.getTechniqueSettingsSchema(tech).fields || []).find((f)=>f.name === name);
const norm = (tech, name, v)=>{ const f = fieldOf(tech, name); return f && typeof f.normalize === 'function' ? f.normalize(v) : v; };
// 齿轮档 v:存档先放 other(另一档),齿轮拨 v —— 合并后 v 必须原样(经字段归一)落进 payload.options,再交给引擎
async function gearPan(tech, chart, stored, gear){
	const merged = TMS.mergeOptionsIntoPayload({ options: { ...BASE, ...stored } }, tech, gear);
	Object.keys(gear).forEach((k)=>{ expect(`${tech}.${k}=${JSON.stringify(merged.options[k])}`).toBe(`${tech}.${k}=${JSON.stringify(norm(tech, k, gear[k]))}`); });
	return computeQimenPanForCase(rec(chart.at), merged);
}
const values = (tech, name)=>fieldOf(tech, name).options.map((o)=>o.value);
const other = (tech, name, v)=>values(tech, name).find((x)=>`${x}` !== `${v}`);
const labelOf = (tech, name, v)=>(fieldOf(tech, name).options.find((o)=>`${o.value}` === `${v}`) || {}).label;
const byGua = (pan, key)=>pan.cells.reduce((acc, c)=>{ acc[c.palaceName] = c[key]; return acc; }, {});
const numOfGua = (pan, gua)=>(pan.cells.find((c)=>c.palaceName === gua) || {}).palaceNum;
const guaOfNum = (pan, n)=>(pan.cells.find((c)=>c.palaceNum === n) || {}).palaceName;
const pillars = (chart)=>{
	const [d, t] = chart.at.split(' ');
	const [y, m, dd] = d.split('-').map(Number);
	const day = dayGZ(y, m, dd);
	return { day, time: hourGZ(day, Number(t.split(':')[0])) };
};
// 八宫环转:map 沿顺行环是 canon 的一个循环平移(方向 +1 顺 / -1 逆),返回偏移;不是返回 null
function ringShift(map, canon, dir = 1, key = (x)=>x){
	const seq = (dir === 1 ? RING : [...RING].reverse()).map((g)=>key(map[g]));
	for(let k = 0; k < 8; k += 1){ if(seq.every((v, i)=>v === key(canon[(i + k) % 8]))){ return k; } }
	return null;
}
// 洛书九宫飞泊:每宫物件的洛书序号 n(g) 与宫数 L(g) 满足 L−n ≡ 常数(顺飞)或 L+n ≡ 常数(逆飞)
function flyDir(map, numOf){
	const shun = new Set(); const ni = new Set();
	LUOSHU_SEQ.forEach((g)=>{ const n = numOf(map[g]); if(!n){ shun.add(`x${g}`); ni.add(`x${g}`); return; } shun.add(((LUOSHU[g] - n) % 9 + 9) % 9); ni.add((LUOSHU[g] + n) % 9); });
	if(shun.size === 1){ return 'shun'; }
	if(ni.size === 1){ return 'ni'; }
	return null;
}

beforeEach(()=>{ window.localStorage.clear(); });

describe('三式合一奇门子组与奇门齿轮:同一张档位表、同一个引擎参数', ()=>{
	test('奇门档位表复用:三式合一的奇门子组逐字段与奇门齿轮值 + 标签逐一相等,且与引擎自家选项表相等', ()=>{
		const ENGINE = { paiPanType: QC.PAIPAN_OPTIONS, school: QC.SCHOOL_OPTIONS, zhirunLeapDays: QC.ZHIRUN_LEAP_OPTIONS, zhiShiType: QC.ZHISHI_OPTIONS,
			yueJiaQiJuType: QC.YUEJIA_QIJU_OPTIONS, kongMode: QC.KONG_MODE_OPTIONS, yimaMode: QC.MA_MODE_OPTIONS, shiftPalace: QC.YIXING_OPTIONS,
			godsPreset: QC.GODS_PRESET_OPTIONS, anGanMode: QC.ANGAN_MODE_OPTIONS, jiGongMode: QC.JIGONG_MODE_OPTIONS, shiftZhiFuMode: QC.SHIFT_ZHIFU_OPTIONS,
			yearJiaJu: QC.YEARJIA_JU_OPTIONS, dayJiaJu: QC.DAYJIA_JU_OPTIONS, keJiaFenDun: QC.KEJIA_FENDUN_OPTIONS, jinhanMenPai: QC.JINHAN_MENPAI_OPTIONS,
			tuiYanView: QC.TUIYAN_VIEW_OPTIONS, tuiYanGong: QC.TUIYAN_GONG_OPTIONS };
		const strip = (opts)=>opts.map((o)=>({ value: o.value, label: o.label }));
		const qimenNames = TMS.getTechniqueSettingsSchema('qimen').fields.map((f)=>f.name).filter((n)=>!['timeAlg', 'after23NewDay', 'lateZiHourUseNextDay'].includes(n));
		qimenNames.forEach((n)=>{
			const a = fieldOf('qimen', n); const b = fieldOf('sanshiunited', n);
			expect(`${n}:${!!b}`).toBe(`${n}:true`);
			expect(strip(b.options || [])).toEqual(strip(a.options || []));
			expect(b.default).toEqual(a.default);
			if(ENGINE[n]){ expect(strip(a.options)).toEqual(strip(ENGINE[n])); }
		});
		// 两个技法的齿轮都落 payload.options,同一个无头重算入口读它
		TECHS.forEach((t)=>expect(TMS.getTechniqueSettingsSchema(t).optionsPath).toBe('options'));
	});
});

describe('奇门齿轮语义 · 起局 阴盘·时间起局', ()=>{
	// 阴盘奇门时间起局:局 =(年支序 + 农历月 + 农历日 + 时支序)除九取余(余 0 作 9),阴阳遁只按冬至 / 夏至。
	// 两盘取金标准实例:2006-05-23 19:45 丙戌年四月廿六戌时 = 11+4+26+11 = 52 → 阳七局;2005-11-18 10:56 乙酉年十月十七巳时 = 10+10+17+6 = 43 → 阴七局
	const CASES = [
		{ at: '2006-05-23 19:45:00', parts: [11, 4, 26, 11], yy: '阳遁', ju: '七' },
		{ at: '2005-11-18 10:56:00', parts: [10, 10, 17, 6], yy: '阴遁', ju: '七' },
	];
	test('奇门齿轮语义·起局 阴盘·时间起局:局数 = 年支序 + 农历月 + 农历日 + 时支序 除九取余;阴阳遁按至;定局法写出算式', async ()=>{
		for(const tech of TECHS){
			expect(values(tech, 'qijuMethod')).toContain('yinpan_time');
			for(const c of CASES){
				const pan = await gearPan(tech, c, { qijuMethod: 'chaibu' }, { qijuMethod: 'yinpan_time' });
				const sum = c.parts.reduce((x, y)=>x + y, 0);
				expect(`${tech}@${c.at}:${pan.juText.slice(0, 4)}`).toBe(`${tech}@${c.at}:${c.yy}${c.ju}局`);
				expect(pan.options.dingFaLabel).toBe(`阴盘·时间起局(年支 ${c.parts[0]} + 农历月 ${c.parts[1]} + 农历日 ${c.parts[2]} + 时支 ${c.parts[3]} = ${sum},除九余 ${sum % 9})`);
			}
		}
	});
});

describe('奇门齿轮语义 · 空亡 / 驿马', ()=>{
	test('奇门齿轮语义·空亡 日空 / 时空:空亡二支 = 日柱 / 时柱所在旬的旬空,宫位 = 二支所居之卦', async ()=>{
		const { day, time } = pillars(YANG);
		expect(xunKong(day)).not.toBe(xunKong(time));   // 这张盘日旬与时旬不同,两档分得开
		for(const tech of TECHS){
			for(const v of values(tech, 'kongMode')){
				const pan = await gearPan(tech, YANG, { kongMode: other(tech, 'kongMode', v) }, { kongMode: v });
				const want = v === 'time' ? xunKong(time) : xunKong(day);
				expect(pan.kongWang).toBe(want);
				expect(pan.kongWangPalaces.map((n)=>guaOfNum(pan, n)).sort()).toEqual([...new Set(want.split('').map((z)=>BRANCH_GUA[z]))].sort());
				expect(pan.options.kongModeLabel).toBe(labelOf(tech, 'kongMode', v));
			}
		}
	});
	test('奇门齿轮语义·空亡标注 单一 / 并标:并标 = 日空与时空四支全标;单一 = 只标所选一种', async ()=>{
		const { day, time } = pillars(YANG);
		for(const tech of TECHS){
			for(const v of [0, 1]){
				const pan = await gearPan(tech, YANG, { kongMode: 'day', kongMarkBoth: 1 - v }, { kongMarkBoth: v });
				const want = v ? `${xunKong(day)}${xunKong(time)}` : xunKong(day);
				expect(pan.kongWang).toBe(want);
				expect(pan.kongWangPalaces.map((n)=>guaOfNum(pan, n)).sort()).toEqual([...new Set(want.split('').map((z)=>BRANCH_GUA[z]))].sort());
			}
		}
	});
	test('奇门齿轮语义·四柱空亡 显示:年 / 月 / 日 / 时四柱各自旬空;不显示 = 不出这一项', async ()=>{
		const { day, time } = pillars(YANG);
		for(const tech of TECHS){
			const off = await gearPan(tech, YANG, { showAllKong: 1 }, { showAllKong: 0 });
			expect(off.allKong).toBeNull();
			const on = await gearPan(tech, YANG, { showAllKong: 0 }, { showAllKong: 1 });
			// 年柱丙午、月柱庚寅(立春后寅月,年上起月:丙辛之岁寻庚上)
			expect(on.allKong).toEqual({ 年空: xunKong('丙午'), 月空: xunKong('庚寅'), 日空: xunKong(day), 时空: xunKong(time) });
		}
	});
	test('奇门齿轮语义·驿马 日马 / 时马:申子辰马在寅、寅午戌马在申、巳酉丑马在亥、亥卯未马在巳(取日支 / 时支)', async ()=>{
		const { day, time } = pillars(YIN);
		expect(YIMA(day[1])).not.toBe(YIMA(time[1]));   // 这张盘日马与时马不同,两档分得开
		for(const tech of TECHS){
			for(const v of values(tech, 'yimaMode')){
				const pan = await gearPan(tech, YIN, { yimaMode: other(tech, 'yimaMode', v) }, { yimaMode: v });
				const z = YIMA((v === 'time' ? time : day)[1]);
				expect(pan.yiMa.yimaZhi).toBe(z);
				expect(guaOfNum(pan, pan.yiMa.palace)).toBe(BRANCH_GUA[z]);
				expect(pan.options.yimaModeLabel).toBe(labelOf(tech, 'yimaMode', v));
			}
		}
	});
});

describe('奇门齿轮语义 · 移星', ()=>{
	test('奇门齿轮语义·移星 原宫 / 顺转一至七宫:外八宫每层整体沿后天八卦顺行 N 宫,中宫不动', async ()=>{
		for(const tech of TECHS){
			const base = await gearPan(tech, YANG, { shiftPalace: 3 }, { shiftPalace: 0 });
			for(const n of values(tech, 'shiftPalace')){
				const pan = await gearPan(tech, YANG, { shiftPalace: n === 0 ? 1 : 0 }, { shiftPalace: n });
				['diGan', 'tianGan', 'door', 'god', 'tianXing'].forEach((key)=>{
					const a = byGua(base, key); const b = byGua(pan, key);
					RING.forEach((g, i)=>expect(`${key}@${RING[(i + n) % 8]}=${b[RING[(i + n) % 8]]}`).toBe(`${key}@${RING[(i + n) % 8]}=${a[g]}`));
					expect(b['中']).toBe(a['中']);
				});
				// 值符 / 值使标记随盘平移同样的 N 宫(随盘平移档)
				const zf = guaOfNum(base, base.zhiFuPalace);
				if(zf !== '中'){ expect(guaOfNum(pan, pan.zhiFuPalace)).toBe(RING[(RING.indexOf(zf) + n) % 8]); }
				expect(pan.options.shiftLabel).toBe(labelOf(tech, 'shiftPalace', n));
			}
		}
	});
	test('奇门齿轮语义·移星值符 随盘平移 / 移后重定:重定 = 移后地盘旬首遁仪所在宫的本位星 / 本位门,标在它们移后的落宫', async ()=>{
		const { time } = pillars(YANG);
		const dun = DUNYI[xunHead(time)];
		for(const tech of TECHS){
			const base = await gearPan(tech, YANG, { shiftPalace: 3, shiftZhiFuMode: 'recalc' }, { shiftPalace: 0 });
			const follow = await gearPan(tech, YANG, { shiftPalace: 3, shiftZhiFuMode: 'recalc' }, { shiftZhiFuMode: 'follow' });
			expect(follow.zhiFu).toBe(base.zhiFu);
			expect(follow.zhiShi).toBe(base.zhiShi);
			expect(guaOfNum(follow, follow.zhiFuPalace)).toBe(RING[(RING.indexOf(guaOfNum(base, base.zhiFuPalace)) + 3) % 8]);
			const recalc = await gearPan(tech, YANG, { shiftPalace: 3, shiftZhiFuMode: 'follow' }, { shiftZhiFuMode: 'recalc' });
			const di = byGua(recalc, 'diGan');
			const dunGua = Object.keys(di).find((g)=>`${di[g]}`.charAt(0) === dun);
			expect(dunGua).not.toBe('中');
			const star = HOME_STAR[dunGua]; const door = HOME_DOOR[dunGua];
			expect(starKey(recalc.zhiFu.replace(/^天/, ''))).toBe(starKey(star));
			expect(recalc.zhiShi).toBe(`${door}门`);
			const stars = byGua(recalc, 'tianXing'); const doors = byGua(recalc, 'door');
			expect(starKey(stars[guaOfNum(recalc, recalc.zhiFuPalace)])).toBe(starKey(star));
			expect(`${doors[guaOfNum(recalc, recalc.zhiShiPalace)]}`.charAt(0)).toBe(door);
		}
	});
});

describe('奇门齿轮语义 · 八神 / 盘式', ()=>{
	const godSeq = (yang, preset)=>{
		const xs = preset === 'gouchen_zhuque' || (preset === 'system' && yang) ? ['勾', '雀'] : ['虎', '玄'];
		return ['符', '蛇', '阴', '合', xs[0], xs[1], '地', '天'];
	};
	test('奇门齿轮语义·八神取神 三档:值符起,阳遁顺布 / 阴遁逆布;第五六位按档取白虎玄武或勾陈朱雀', async ()=>{
		for(const tech of TECHS){
			for(const v of values(tech, 'godsPreset')){
				for(const chart of [YANG, YIN]){
					const pan = await gearPan(tech, chart, { godsPreset: other(tech, 'godsPreset', v) }, { godsPreset: v });
					const gods = byGua(pan, 'god');
					expect(gods['中']).toBe('');
					// 值符神与值符星同宫
					const zfStar = starKey(pan.zhiFu.replace(/^天/, ''));
					const stars = byGua(pan, 'tianXing');
					const zfGua = RING.find((g)=>starKey(stars[g]) === zfStar);
					expect(gods[zfGua]).toBe('符');
					const seq = godSeq(chart.yang, v);
					const dirRing = chart.yang ? RING : [...RING].reverse();
					const i0 = dirRing.indexOf(zfGua);
					dirRing.forEach((g, i)=>expect(`${g}:${gods[dirRing[(i0 + i) % 8]]}`).toBe(`${g}:${seq[i]}`));
					expect(pan.options.godsPresetLabel).toBe(labelOf(tech, 'godsPreset', v));
				}
			}
		}
	});
	test('奇门齿轮语义·八神取神 只管转盘八神:混合盘九神层取「转」照预设布;飞盘 / 神层取飞的九神不受它管,快照不写、齿轮不出', async ()=>{
		const { buildDunJiaSnapshotText } = require('../../components/dunjia/calc/snapshot');
		const shown = (tech, d)=>TMS.isMountFieldVisible(fieldOf(tech, 'godsPreset'), d, TMS.getTechniqueSettingsSchema(tech));
		for(const tech of TECHS){
			for(const chart of [YANG, YIN]){
				// 混合盘 · 九神层取「转」= 转盘八神:三档逐宫照预设(所以这一档齿轮要出、页面不禁用)
				for(const v of ['baihu_xuanwu', 'gouchen_zhuque', 'system']){
					const pan = await gearPan(tech, chart, { school: '混合', mixShen: 'zhuan', godsPreset: v }, {});
					expectGodLayer(pan, chart, 'zhuan', v);
				}
				// 飞盘 / 混合盘神层取飞:九神按飞布本身取神,勾陈朱雀档与缺省档盘面逐字相同,快照不写「八神取神」
				for(const stored of [{ school: '飞盘' }, { school: '混合', mixShen: 'fei' }, { school: '混合' }]){
					const a = await gearPan(tech, chart, { ...stored, godsPreset: 'gouchen_zhuque' }, {});
					const b = await gearPan(tech, chart, { ...stored, godsPreset: 'baihu_xuanwu' }, {});
					expect(byGua(a, 'god')).toEqual(byGua(b, 'god'));
					expectGodLayer(a, chart, 'fei');
					expect(buildDunJiaSnapshotText(a)).not.toMatch(/八神取神/);
				}
				const zp = await gearPan(tech, chart, { godsPreset: 'gouchen_zhuque' }, {});
				expect(buildDunJiaSnapshotText(zp)).toMatch(/八神取神：两遁恒勾陈朱雀/);
			}
			expect([shown(tech, { school: '转盘' }), shown(tech, { school: '混合', mixShen: 'zhuan' }), shown(tech, { school: '飞盘' }), shown(tech, { school: '混合', mixShen: 'fei' }), shown(tech, { school: '混合', mixShen: '' })])
				.toEqual([true, true, false, false, false]);
		}
	});
	test('奇门齿轮语义·盘式 转盘 / 飞盘 / 飞转:转 = 八宫环转(中宫无星门神),飞 = 洛书九宫飞泊(含中宫),飞转 = 天盘星转、门神飞', async ()=>{
		for(const tech of TECHS){
			for(const v of values(tech, 'school')){
				for(const chart of [YANG, YIN]){
					const pan = await gearPan(tech, chart, { school: other(tech, 'school', v) }, { school: v });
					const stars = byGua(pan, 'tianXing'); const doors = byGua(pan, 'door'); const gods = byGua(pan, 'god');
					const sky = byGua(pan, 'tianGan'); const earth = byGua(pan, 'diGan');
					const want = { 转盘: { star: 'zhuan', door: 'zhuan', god: 'zhuan', sky: 'zhuan' }, 飞盘: { star: 'fei', door: 'fei', god: 'fei', sky: 'fei' }, 混合: { star: 'zhuan', door: 'fei', god: 'fei', sky: 'zhuan' } }[v];
					const dir = chart.yang ? 'shun' : 'ni';
					if(want.star === 'zhuan'){ expect(stars['中']).toBe(''); expect(ringShift(stars, STAR_RING, 1, starKey)).not.toBeNull(); }
					else{ expect(flyDir(stars, STAR_NUM)).toBe(dir); }
					if(want.door === 'zhuan'){ expect(doors['中']).toBe(''); expect(ringShift(doors, DOOR_RING, 1, (x)=>`${x || ''}`.charAt(0))).not.toBeNull(); }
					else{ expect(flyDir(doors, DOOR_NUM)).toBe(dir); }
					// 神层逐宫:转 = 八神沿环自值符宫起;飞 = 九神按洛书序自值符宫起(取神档用缺省「两遁恒白虎玄武」)
					expect(Object.keys(gods).length).toBe(9);
					expectGodLayer(pan, chart, want.god, fieldOf(tech, 'godsPreset').default);
					expectSky(sky, earth, want.sky);
					expect(pan.options.schoolLabel).toBe(labelOf(tech, 'school', v));
				}
			}
		}
	});
});

// 天盘:转 = 外八宫天盘干是地盘干沿八宫环的平移(干随星转);飞 = 九宫天盘干是地盘干按洛书序整体平移(含中宫)
function expectSky(sky, earth, mode){
	if(mode === 'zhuan'){
		const canon = RING.map((g)=>earth[g]);
		expect(ringShift(sky, canon)).not.toBeNull();
		return;
	}
	const shifts = new Set();
	LUOSHU_SEQ.forEach((g)=>{
		const src = LUOSHU_SEQ.find((h)=>earth[h] === sky[g]);
		shifts.add(((LUOSHU[g] - LUOSHU[src]) % 9 + 9) % 9);
	});
	expect(shifts.size).toBe(1);
}

// 值符所在宫:时干(时干为甲则取旬首所遁之仪)在地盘所居之宫 —— 值符星加时干,值符神随值符星(本组盘时干都在外八宫)
function zhiFuGuaOf(pan, chart){
	const { time } = pillars(chart);
	const gan = time[0] === '甲' ? DUNYI[xunHead(time)] : time[0];
	const di = byGua(pan, 'diGan');
	const hits = LUOSHU_SEQ.filter((g)=>`${di[g] || ''}`.charAt(0) === gan);
	expect(`${chart.jieqi}:${hits.join('')}`).toMatch(new RegExp(`^${chart.jieqi}:[^中]$`));
	return hits[0];
}
// 神层逐宫按定义另算:转 = 八神沿后天八卦环、自值符宫起、阳遁顺布阴遁逆布(第五六位按取神档);
// 飞 = 九神(符 蛇 阴 合 勾/虎 常 雀/玄 地 天)自值符宫起按洛书数序飞泊九宫(含中宫),阳遁顺飞、阴遁逆飞
function expectGodLayer(pan, chart, mode, preset){
	const gods = byGua(pan, 'god');
	const zf = zhiFuGuaOf(pan, chart);
	const tag = `${chart.jieqi}/${mode}`;
	if(mode === 'zhuan'){
		expect(`${tag}:中=${gods['中']}`).toBe(`${tag}:中=`);
		const xs = preset === 'gouchen_zhuque' || (preset === 'system' && chart.yang) ? ['勾', '雀'] : ['虎', '玄'];
		const seq = ['符', '蛇', '阴', '合', xs[0], xs[1], '地', '天'];
		const ring = chart.yang ? RING : [...RING].reverse();
		const i0 = ring.indexOf(zf);
		seq.forEach((name, i)=>{ const g = ring[(i0 + i) % 8]; expect(`${tag}:${g}=${`${gods[g] || ''}`.charAt(0)}`).toBe(`${tag}:${g}=${name}`); });
		return;
	}
	const seq9 = ['符', '蛇', '阴', '合', chart.yang ? '勾' : '虎', '常', chart.yang ? '雀' : '玄', '地', '天'];
	const n0 = LUOSHU[zf];
	seq9.forEach((name, i)=>{
		const n = ((n0 - 1 + (chart.yang ? i : -i)) % 9 + 9) % 9 + 1;
		const g = LUOSHU_SEQ[n - 1];
		expect(`${tag}:${g}=${`${gods[g] || ''}`.charAt(0)}`).toBe(`${tag}:${g}=${name}`);
	});
}

describe('奇门齿轮语义 · 飞盘细项', ()=>{
	const stub = { school: '飞盘', feiXingShun: 0, feiMenShun: 0, feiShenShun: 0 };
	test('奇门齿轮语义·九星 / 九门 / 九神飞法 阳顺阴逆 / 两遁皆顺:阴遁盘上默认逆飞、拨「两遁皆顺」后顺飞;阳遁两档皆顺', async ()=>{
		const LAYER = { feiXingShun: ['tianXing', STAR_NUM], feiMenShun: ['door', DOOR_NUM], feiShenShun: ['god', null] };
		for(const tech of TECHS){
			for(const name of Object.keys(LAYER)){
				for(const v of [0, 1]){
					for(const chart of [YANG, YIN]){
						const pan = await gearPan(tech, chart, { ...stub, [name]: 1 - v }, { [name]: v });
						const [key, numOf] = LAYER[name];
						const map = byGua(pan, key);
						// 九神序:值符起 符蛇阴合 虎/勾 常 玄/雀 地天
						const godNum = (x)=>(['符', '蛇', '阴', '合', chart.yang ? '勾' : '虎', '常', chart.yang ? '雀' : '玄', '地', '天'].indexOf(`${x || ''}`.charAt(0)) + 1);
						const want = chart.yang || v === 1 ? 'shun' : 'ni';
						expect(`${tech}.${name}=${v}@${chart.jieqi}:${flyDir(map, numOf || godNum)}`).toBe(`${tech}.${name}=${v}@${chart.jieqi}:${want}`);
					}
				}
			}
		}
	});
	test('奇门齿轮语义·中门飞宫 参与 / 不参与 与 中宫门位显示:参与 = 九门含中门飞九宫;不参与 = 八门跳中,中宫留空或标「中」', async ()=>{
		for(const tech of TECHS){
			for(const chart of [YANG, YIN]){
				const on = await gearPan(tech, chart, { ...stub, feiMenZhongCan: 0 }, { feiMenZhongCan: 1 });
				const dOn = byGua(on, 'door');
				expect(LUOSHU_SEQ.map((g)=>dOn[g]).filter((x)=>x === '中').length).toBe(1);
				expect(flyDir(dOn, DOOR_NUM)).toBe(chart.yang ? 'shun' : 'ni');
				for(const show of [0, 1]){
					// 不参与:八门按本宫洛书数(休1 死2 伤3 杜4 开6 惊7 生8 景9)沿洛书序跳中飞布 —— 整体是一个循环平移,
					// 方向随飞门档:阳顺阴逆(阴遁逆飞);拨「两遁皆顺」后阴遁也顺飞。逐位「顺或逆任一」的写法放过 48 个非循环排列,这里整体判
					for(const shun of [0, 1]){
						const off = await gearPan(tech, chart, { ...stub, feiMenShun: shun, feiMenZhongCan: 1, feiMenZhongShow: 1 - show }, { feiMenZhongCan: 0, feiMenZhongShow: show });
						const dOff = byGua(off, 'door');
						expect(dOff['中']).toBe(show ? '中' : '');
						const ring8 = LUOSHU_SEQ.filter((g)=>g !== '中');
						expect(ring8.map((g)=>`${dOff[g]}`.charAt(0)).sort()).toEqual('休生伤杜景死惊开'.split('').sort());
						const canon8 = ['休', '死', '伤', '杜', '开', '惊', '生', '景'];
						const seq = ring8.map((g)=>`${dOff[g]}`.charAt(0));
						const fwd = chart.yang || shun === 1;
						const at = (i, k)=>canon8[fwd ? ((i - k) % 8 + 8) % 8 : ((k - i) % 8 + 8) % 8];
						const fits = [0, 1, 2, 3, 4, 5, 6, 7].filter((k)=>seq.every((d, i)=>d === at(i, k)));
						expect(`${tech}@${chart.jieqi}·${fwd ? '顺' : '逆'}:${seq.join('')}:${fits.length}`).toBe(`${tech}@${chart.jieqi}·${fwd ? '顺' : '逆'}:${seq.join('')}:1`);
					}
				}
			}
		}
	});
	test('奇门齿轮语义·飞转四层 天盘 / 九星 / 八门 / 九神 各取转宫或飞宫,空档 = 标签所写的默认', async ()=>{
		const LAYER = {
			mixTian: (pan, mode)=>expectSky(byGua(pan, 'tianGan'), byGua(pan, 'diGan'), mode),
			mixXing: (pan, mode, yang)=>{ const m = byGua(pan, 'tianXing'); if(mode === 'zhuan'){ expect(m['中']).toBe(''); expect(ringShift(m, STAR_RING, 1, starKey)).not.toBeNull(); }else{ expect(flyDir(m, STAR_NUM)).toBe(yang ? 'shun' : 'ni'); } },
			mixMen: (pan, mode, yang)=>{ const m = byGua(pan, 'door'); if(mode === 'zhuan'){ expect(m['中']).toBe(''); expect(ringShift(m, DOOR_RING, 1, (x)=>`${x || ''}`.charAt(0))).not.toBeNull(); }else{ expect(flyDir(m, DOOR_NUM)).toBe(yang ? 'shun' : 'ni'); } },
			// 九神层:不只看中宫空不空 —— 逐宫按定义另算神名(转 = 八神沿环、飞 = 九神按洛书序,都自值符宫起、方向随遁)
			mixShen: (pan, mode, yang, chart, tech)=>expectGodLayer(pan, chart, mode, fieldOf(tech, 'godsPreset').default),
		};
		for(const tech of TECHS){
			for(const name of Object.keys(LAYER)){
				for(const v of values(tech, name)){
					const label = labelOf(tech, name, v);
					const mode = v ? v : (/飞宫/.test(label) ? 'fei' : 'zhuan');   // 空档按标签「默认（转宫 / 飞宫）」
					for(const chart of [YANG, YIN]){
						const pan = await gearPan(tech, chart, { school: '混合', [name]: v === '' ? 'fei' : (v === 'fei' ? 'zhuan' : '') }, { [name]: v });
						LAYER[name](pan, mode, chart.yang, chart, tech);
					}
				}
			}
		}
	});
});

describe('奇门齿轮语义 · 寄宫 / 寄干 / 天禽', ()=>{
	// 标签规则:恒坤 / 恒艮 / 随遁(阳艮阴坤、阳坤阴艮)/ 按季四维(四立分界)/ 按八节(一节三气)
	const SEASON = { 立春: '艮', 雨水: '艮', 惊蛰: '艮', 春分: '艮', 清明: '艮', 谷雨: '艮', 立夏: '巽', 小满: '巽', 芒种: '巽', 夏至: '巽', 小暑: '巽', 大暑: '巽',
		立秋: '坤', 处暑: '坤', 白露: '坤', 秋分: '坤', 寒露: '坤', 霜降: '坤', 立冬: '乾', 小雪: '乾', 大雪: '乾', 冬至: '乾', 小寒: '乾', 大寒: '乾' };
	const BAJIE = { 立春: '艮', 春分: '震', 立夏: '巽', 夏至: '离', 立秋: '坤', 秋分: '兑', 立冬: '乾', 冬至: '坎' };
	const JQ24 = ['冬至', '小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪'];
	const bajieOf = (jq)=>BAJIE[JQ24[Math.floor(JQ24.indexOf(jq) / 3) * 3]];
	const expectJi = (v, chart)=>({ kun: '坤', gen: '艮', yang_gen_yin_kun: chart.yang ? '艮' : '坤', yang_kun_yin_gen: chart.yang ? '坤' : '艮', siwei: SEASON[chart.jieqi], bajie: bajieOf(chart.jieqi) })[v];
	test('奇门齿轮语义·中宫寄宫 六档 与 寄干:中五地盘干寄在所选寄宫;天盘随从寄宫出发的那颗星落宫', async ()=>{
		const charts = [YANG, YIN, QINGMING, DONGZHI, LIXIA];
		for(const tech of TECHS){
			for(const v of values(tech, 'jiGongMode')){
				const seen = new Set();
				for(const chart of charts){
					const pan = await gearPan(tech, chart, { jiGongMode: other(tech, 'jiGongMode', v), showJiGan: 0 }, { jiGongMode: v, showJiGan: 1 });
					const ji = expectJi(v, chart);
					seen.add(ji);
					const earth = byGua(pan, 'diGan'); const sky = byGua(pan, 'tianGan');
					const center = earth['中'];
					const diCell = pan.cells.find((c)=>c.jiDiGan);
					expect(`${tech}.${v}@${chart.jieqi}:${diCell && diCell.palaceName}`).toBe(`${tech}.${v}@${chart.jieqi}:${ji}`);
					expect(diCell.jiDiGan).toBe(center);
					const tianCell = pan.cells.find((c)=>c.jiTianGan);
					expect(sky[tianCell.palaceName]).toBe(earth[ji]);
					expect(tianCell.jiTianGan).toBe(center);
					expect(pan.options.jiGongModeLabel).toBe(labelOf(tech, 'jiGongMode', v));
				}
				// 同一档在五张盘上的寄宫与标签规则一致;随遁 / 随季 / 随节的档在这五张盘上确实分出不同寄宫
				if(!['kun', 'gen'].includes(v)){ expect(seen.size).toBeGreaterThan(1); }
			}
		}
	});
	test('奇门齿轮语义·寄干 / 天禽 开关:关 = 盘上无寄干、无天禽标记;开 = 寄干在寄宫,天禽随寄宫之星落宫', async ()=>{
		for(const tech of TECHS){
			for(const name of ['showJiGan', 'showTianQin']){
				const off = await gearPan(tech, YANG, { [name]: 1 }, { [name]: 0 });
				expect(off.jiGan).toBeUndefined();
				expect(off.cells.some((c)=>c.jiDiGan || c.jiTianGan || c.tianQin)).toBe(false);
				const on = await gearPan(tech, YANG, { [name]: 0 }, { [name]: 1 });
				const earth = byGua(on, 'diGan'); const sky = byGua(on, 'tianGan');
				const tianGua = RING.find((g)=>sky[g] === earth['坤']);   // 缺省寄坤:天芮(天禽同行)把坤宫地盘干带到的宫
				if(name === 'showJiGan'){
					expect(on.cells.find((c)=>c.jiDiGan).palaceName).toBe('坤');
					expect(on.cells.find((c)=>c.jiTianGan).palaceName).toBe(tianGua);
					expect(on.cells.some((c)=>c.tianQin)).toBe(false);
				}else{
					expect(on.cells.filter((c)=>c.tianQin).map((c)=>c.palaceName)).toEqual([tianGua]);
					expect(on.cells.some((c)=>c.jiDiGan)).toBe(false);
				}
			}
		}
	});
});

describe('奇门齿轮语义 · 暗干 / 暗支', ()=>{
	const TEN = GAN;
	function expectedAnGan(v, pan, chart){
		const { time } = pillars(chart);
		const earth = byGua(pan, 'diGan'); const sky = byGua(pan, 'tianGan'); const doors = byGua(pan, 'door');
		const shiGan = time[0];
		const zsGua = guaOfNum(pan, pan.zhiShiPalace);
		const step = chart.yang ? 1 : -1;
		const out = {};
		if(v === 'off'){ return null; }
		if(v === 'dipan'){   // 每宫暗干 = 本宫之门的本位宫地盘干
			RING.forEach((g)=>{ const d = `${doors[g]}`.charAt(0); if(DOOR_HOME_GUA[d]){ out[g] = earth[DOOR_HOME_GUA[d]]; } });
			return out;
		}
		if(v === 'manpan_fei'){   // 时柱旬首遁仪(值符)的地盘宫起甲,十干依洛书序飞满九宫(阳顺阴逆)
			const dun = DUNYI[xunHead(time)];
			const s = LUOSHU_SEQ.indexOf(LUOSHU_SEQ.find((g)=>earth[g] === dun));
			for(let i = 0; i < 9; i += 1){ out[LUOSHU_SEQ[((s + step * i) % 9 + 9) % 9]] = TEN[i % 10]; }
			return out;
		}
		if(v === 'tianpan_zhuan'){   // 时干在天盘的位置起,按天盘干在八宫的实际排列整圈转到值使宫(寄宫连寄干:中五干随天芮所到之宫)
			const jiTian = RING.find((g)=>sky[g] === earth['坤']);
			const cellOf = (g)=>`${sky[g] || ''}${g === jiTian ? earth['中'] : ''}`;
			const i0 = RING.findIndex((g)=>cellOf(g).indexOf(shiGan) >= 0);
			const z = RING.indexOf(zsGua);
			for(let k = 0; k < 8; k += 1){ out[RING[(z + k) % 8]] = cellOf(RING[(i0 + k) % 8]); }
			return out;
		}
		// 六仪三奇序飞布三说 + 阴盘隐干:时干(甲时取旬首遁仪)起,干序戊己庚辛壬癸丁丙乙飞满九宫(阳顺阴逆),三说只差「何时入中」
		if(v.indexOf('zhishi_fei_yiqi') === 0 || v === 'yinpan_yingan'){
			const YIQI = ['戊', '己', '庚', '辛', '壬', '癸', '丁', '丙', '乙'];
			const gan = shiGan === '甲' ? DUNYI[xunHead(time)] : shiGan;
			const quan = RING.every((g)=>sky[g] === earth[g]);   // 全伏吟:天盘干与地盘干八宫全同(值符值使都没动)
			let first = gan;
			let from = zsGua;
			if(v === 'yinpan_yingan'){
				if(!quan){ return expectedAnGan('tianpan_zhuan', pan, chart); }
				from = '中';
				if(gan === earth['中']){ first = earth['坤']; }
			}
			if(v === 'zhishi_fei_yiqi' && earth[zsGua] === gan){ from = '中'; }
			if(v === 'zhishi_fei_yiqi_quan' && quan){ from = '中'; }
			if(v === 'zhishi_fei_yiqi_tong'){
				const n = (x)=>(x === '中' ? '坤' : x);
				if(n(guaOfNum(pan, pan.zhiFuPalace)) === n(zsGua)){ from = (shiGan === '甲' && gan === earth['中']) ? zsGua : '中'; }
			}
			const s = LUOSHU_SEQ.indexOf(from);
			const yi = YIQI.indexOf(first);
			for(let i = 0; i < 9; i += 1){ out[LUOSHU_SEQ[((s + step * i) % 9 + 9) % 9]] = YIQI[(yi + i) % 9]; }
			return out;
		}
		let start = zsGua;
		if(earth[start] === shiGan){ start = '中'; }   // 伏吟:时干入中再布
		const gi = TEN.indexOf(shiGan);
		if(v === 'zhishi_fei'){
			const s = LUOSHU_SEQ.indexOf(start);
			for(let i = 0; i < 9; i += 1){ out[LUOSHU_SEQ[((s + step * i) % 9 + 9) % 9]] = TEN[(gi + i) % 10]; }
			return out;
		}
		const ring = chart.yang ? RING : [...RING].reverse();   // zhishi_zhuan:八卦轮转,中宫不入
		const rs = ring.indexOf(start === '中' ? '坤' : start);
		for(let i = 0; i < 8; i += 1){ out[ring[(rs + i) % 8]] = TEN[(gi + i) % 10]; }
		return out;
	}
	// 十档全证,阳遁 / 阴遁两张盘各一遍:时干加值使·飞布 / 转布、满盘旋转飞、六仪三奇序飞布要阳顺阴逆(起盘传的遁向是「阳遁 / 阴遁」两字,引擎只看首字)
	const ANGAN_ALL = ['off', 'dipan', 'zhishi_fei', 'zhishi_zhuan', 'manpan_fei', 'tianpan_zhuan', 'zhishi_fei_yiqi', 'zhishi_fei_yiqi_quan', 'zhishi_fei_yiqi_tong', 'yinpan_yingan'];
	test('奇门齿轮语义·暗干 十档:逐宫与古法定义相等(飞布 / 转布 / 满盘旋转飞 / 六仪三奇序飞布阳遁顺、阴遁逆)', async ()=>{
		for(const tech of TECHS){
			expect(values(tech, 'anGanMode')).toEqual(ANGAN_ALL);
			for(const v of ANGAN_ALL){
				for(const chart of [YANG, YIN]){
					const pan = await gearPan(tech, chart, { anGanMode: other(tech, 'anGanMode', v) }, { anGanMode: v });
					// 两张盘的值使门都不落中宫、时干都不在中宫天盘(定义里的寄宫分支不触发,期望可直接按宫写)
					expect(guaOfNum(pan, pan.zhiShiPalace)).not.toBe('中');
					const want = expectedAnGan(v, pan, chart);
					if(want === null){ expect(pan.anGan).toBeNull(); expect(pan.cells.every((c)=>c.anGan === '')).toBe(true); }
					else{ expect(pan.anGan).toEqual(want); }
					expect(pan.options.anGanModeLabel).toBe(labelOf(tech, 'anGanMode', v));
				}
			}
		}
	});
	test('奇门齿轮语义·暗支 开关:开 = 每宫暗干配时柱所在旬内同干之支;关 = 不出暗支', async ()=>{
		for(const tech of TECHS){
			for(const chart of [YANG, YIN]){
				const { time } = pillars(chart);
				const head = xunHead(time);
				const off = await gearPan(tech, chart, { anGanMode: 'zhishi_fei', showAnZhi: 1 }, { showAnZhi: 0 });
				expect(off.anZhi).toBeNull();
				const on = await gearPan(tech, chart, { anGanMode: 'zhishi_fei', showAnZhi: 0 }, { showAnZhi: 1 });
				Object.keys(on.anGan).forEach((g)=>{
					expect(on.anZhi[g]).toBe(ZHI[(ZHI.indexOf(head[1]) + GAN.indexOf(on.anGan[g])) % 12]);
				});
				expect(Object.keys(on.anZhi).length).toBe(9);
			}
		}
	});
});

describe('奇门齿轮语义 · 值使取法(值符为天禽时)', ()=>{
	// 阳二局 2026-02-17 03:30 壬寅时(甲午旬 → 辛,辛在中五);阴九局 2026-06-22 09:30 乙巳时(甲辰旬 → 壬,壬在中五)
	const QIN_YANG = { at: '2026-02-17 03:30:00', jieqi: '立春', yang: true };
	const QIN_YIN = { at: '2026-06-22 09:30:00', jieqi: '夏至', yang: false };
	// 八节寄宫之门(一节三气):冬至坎休 / 立春艮生 / 春分震伤 / 立夏巽杜 / 夏至离景 / 立秋坤死 / 秋分兑惊 / 立冬乾开
	const JIEQI_DOOR = { 立春: '生', 夏至: '景' };
	test('奇门齿轮语义·值使 天禽值符四档:死门 / 阴阳遁(阳生阴死)/ 节气(八节寄宫之门)/ 阳遁死门阴遁生门', async ()=>{
		for(const tech of TECHS){
			for(const chart of [QIN_YANG, QIN_YIN]){
				const { time } = pillars(chart);
				for(const v of values(tech, 'zhiShiType')){
					const pan = await gearPan(tech, chart, { qijuMethod: 'zhirun', zhiShiType: other(tech, 'zhiShiType', v) }, { zhiShiType: v });
					// 前提:时柱旬首遁仪正在中五宫地盘 → 值符为天禽
					expect(byGua(pan, 'diGan')['中']).toBe(DUNYI[xunHead(time)]);
					const want = [ '死', chart.yang ? '生' : '死', JIEQI_DOOR[chart.jieqi], chart.yang ? '死' : '生' ][v];
					expect(`${tech}.${v}@${chart.jieqi}:${pan.zhiShi}`).toBe(`${tech}.${v}@${chart.jieqi}:${want}门`);
				}
			}
		}
	});
});

describe('奇门齿轮语义 · 推演 / 十二建星', ()=>{
	const LUOSHU_CN = '一二三四五六七八九';
	test('奇门齿轮语义·推演用神宫 十一档:时干落宫 = 天盘时干所在宫;值符 / 值使落宫;指定宫 = 标签所写的那一宫(卦名 + 洛书数)', async ()=>{
		for(const tech of TECHS){
			for(const chart of [YANG, YIN]){
				const { time } = pillars(chart);
				for(const v of values(tech, 'tuiYanGong')){
					const pan = await gearPan(tech, chart, { tuiYanView: 'zhuan', tuiYanGong: other(tech, 'tuiYanGong', v) }, { tuiYanGong: v });
					const sky = byGua(pan, 'tianGan');
					const label = labelOf(tech, 'tuiYanGong', v);
					let wantGua;
					if(v === 'shigan'){ wantGua = RING.find((g)=>sky[g] === time[0]); }
					else if(v === 'zhifu'){ wantGua = guaOfNum(pan, pan.zhiFuPalace); }
					else if(v === 'zhishi'){ wantGua = guaOfNum(pan, pan.zhiShiPalace); }
					else{
						wantGua = label.charAt(0);
						expect(LUOSHU_CN.charAt(LUOSHU[wantGua] - 1)).toBe(label.charAt(1));   // 标签里的洛书数 = 该卦宫数
					}
					expect(`${tech}.${v}:${guaOfNum(pan, pan.tuiYan.start)}`).toBe(`${tech}.${v}:${wantGua}`);
				}
			}
		}
	});
	test('奇门齿轮语义·推演显示 常规 / 翻宫 / 转宫:翻宫上翻取天盘干找地盘同干之宫、下翻反之;转宫 = 空亡宫转对冲宫', async ()=>{
		for(const tech of TECHS){
			for(const chart of [YANG, YIN]){
				const off = await gearPan(tech, chart, { tuiYanView: 'fan' }, { tuiYanView: 'off' });
				expect(off.tuiYan).toBeUndefined();
				const fan = await gearPan(tech, chart, { tuiYanView: 'off' }, { tuiYanView: 'fan' });   // 用神宫缺省 = 时干落宫
				const sky = byGua(fan, 'tianGan'); const earth = byGua(fan, 'diGan');
				// 寄干参与匹配:中五干是寄宫(坤)地盘的第二个干、天芮所到之宫天盘的第二个干
				const jiTian = RING.find((g)=>sky[g] === earth['坤']);
				const skyAt = (g)=>[`${sky[g]}`.charAt(0)].concat(g === jiTian ? [earth['中']] : []);
				const earthAt = (g)=>[`${earth[g]}`.charAt(0)].concat(g === '坤' ? [earth['中']] : []);
				// 外八宫按盘面格序(巽离坤兑乾坎艮震)找第一处同干之宫,最多三步、不回头
				const SCAN = ['巽', '离', '坤', '兑', '乾', '坎', '艮', '震'];
				const walk = (fromAt, toAt)=>{
					const steps = []; const seen = new Set([guaOfNum(fan, fan.tuiYan.start)]); let cur = guaOfNum(fan, fan.tuiYan.start);
					for(let i = 0; i < 3; i += 1){
						const gan = fromAt(cur)[0];
						const next = SCAN.find((g)=>toAt(g).indexOf(gan) >= 0);
						if(!next || seen.has(next)){ break; }
						steps.push([next, gan]); seen.add(next); cur = next;
					}
					return steps;
				};
				expect(fan.tuiYan.view).toBe('fan');
				expect(fan.tuiYan.fan.fuyin).toBe(false);
				expect(fan.tuiYan.fan.up.map((s)=>[guaOfNum(fan, s.num), s.gan])).toEqual(walk(skyAt, earthAt));
				expect(fan.tuiYan.fan.down.map((s)=>[guaOfNum(fan, s.num), s.gan])).toEqual(walk(earthAt, skyAt));
				expect(fan.tuiYan.fan.up.length).toBeGreaterThan(0);
				const zhuan = await gearPan(tech, chart, { tuiYanView: 'fan' }, { tuiYanView: 'zhuan' });
				const kong = zhuan.kongWangPalaces.map((n)=>guaOfNum(zhuan, n)).filter((g)=>g !== '中');
				expect(zhuan.tuiYan.zhuan.kong.map((k)=>[guaOfNum(zhuan, k.from), guaOfNum(zhuan, k.to)])).toEqual(kong.map((g)=>[g, OPPOSITE[g]]));
				expect(zhuan.tuiYan.zhuan.kong.length).toBeGreaterThan(0);
			}
		}
	});
	test('奇门齿轮语义·十二建星 开关:开 = 日值以月建起建顺数日支、时值以日支为建顺数时支;关 = 不出', async ()=>{
		const NAMES = ['建', '除', '满', '平', '定', '执', '破', '危', '成', '收', '开', '闭'];
		// YANG 盘:立春后寅月;YIN 盘:芒种后午月(都不在交节当天)
		const MONTH_ZHI = { [YANG.at]: '寅', [YIN.at]: '午' };
		for(const tech of TECHS){
			for(const chart of [YANG, YIN]){
				const { day, time } = pillars(chart);
				const off = await gearPan(tech, chart, { showJianChu: 1 }, { showJianChu: 0 });
				expect(off.jianChu).toBeUndefined();
				const on = await gearPan(tech, chart, { showJianChu: 0 }, { showJianChu: 1 });
				const mz = MONTH_ZHI[chart.at];
				expect(on.jianChu.day.name).toBe(NAMES[(ZHI.indexOf(day[1]) - ZHI.indexOf(mz) + 12) % 12]);
				expect(on.jianChu.hour.name).toBe(NAMES[(ZHI.indexOf(time[1]) - ZHI.indexOf(day[1]) + 12) % 12]);
				ZHI.forEach((z)=>expect(on.jianChu.byZhi[z].name).toBe(NAMES[(ZHI.indexOf(z) - ZHI.indexOf(mz) + 12) % 12]));
			}
		}
	});
});

describe('奇门页面同名参数:页面起盘走同一个本地 calcDunJia', ()=>{
	test('奇门页面路由·飞盘细项 / 飞转四层 / 刻家两项 / 值使 / 置闰天数 / 八神 / 寄宫 / 空亡并标 / 移星值符 取非缺省值时页面走本地 calcDunJia,缺省与齿轮缺省相同', ()=>{
		const { DEFAULT_OPTIONS } = require('../../components/dunjia/main/options');
		const CASES = {
			feiXingShun: [{ school: '飞盘' }, [true]], feiMenShun: [{ school: '飞盘' }, [true]], feiShenShun: [{ school: '飞盘' }, [true]],
			feiMenZhongCan: [{ school: '飞盘' }, [false, true]],
			mixTian: [{ school: '混合' }, ['', 'zhuan', 'fei']], mixXing: [{ school: '混合' }, ['', 'zhuan', 'fei']],
			mixMen: [{ school: '混合' }, ['', 'zhuan', 'fei']], mixShen: [{ school: '混合' }, ['', 'zhuan', 'fei']],
			keJiaFenDun: [{ paiPanType: 4 }, ['zihou', 'jieqi']], keZiZhengHuanShi: [{ paiPanType: 4 }, [false, true]],
			zhiShiType: [{}, [1, 2, 3]], zhirunLeapDays: [{ qijuMethod: 'zhirun' }, [8, 10]], godsPreset: [{}, ['system', 'gouchen_zhuque']],
			jiGongMode: [{}, ['yang_gen_yin_kun', 'yang_kun_yin_gen', 'gen', 'siwei', 'bajie']], kongMarkBoth: [{}, [true]],
			shiftZhiFuMode: [{ shiftPalace: 3 }, ['recalc']],
		};
		Object.keys(CASES).forEach((k)=>{
			const [ctx, vals] = CASES[k];
			vals.forEach((v)=>expect(`${k}=${v}:${QC.isQimenLocalRoute({ ...DEFAULT_OPTIONS, ...ctx, [k]: v })}`).toBe(`${k}=${v}:true`));
			const gearDefault = fieldOf('qimen', k).default;
			expect(`${k}:${JSON.stringify(norm('qimen', k, DEFAULT_OPTIONS[k]))}`).toBe(`${k}:${JSON.stringify(norm('qimen', k, gearDefault))}`);
		});
	});
});
