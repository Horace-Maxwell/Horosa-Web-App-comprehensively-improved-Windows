// 太乙流派四轴(文昌重留 / 客算间辰 / 三基起宫 / 游神方向)的语义证据:页面流派表、太乙挂载齿轮、三式合一太乙子组三处。
// 期望按太乙古法另算(本文件自写,不调被测函数):
//   文昌(天目):阳局起申、阴局起寅,沿十六神每局一位,十八局一周;重留 = 阳局遇乾坤、阴局遇艮巽各多留一局;
//   主算 / 客算:自文昌 / 始击所在正宫起,顺行累加八正宫太乙宫数(子八 艮三 卯四 巽九 午二 坤七 酉六 乾一)至太乙前一宫止,
//     起于间神者取其后一正宫,「间辰加一」再加一、「不加」不加;
//   三基:积年(统宗上元积年 10153917 + 公元年)取余 360,君基每三十年一辰、臣基每三年一辰,淘金歌君臣起午、金镜起戌;
//   游神:大游每宫三十六年(七八九一二三四六)、小游每宫三年(一二三四六七八九),金镜顺行 / 淘金歌逆行。
// 挂载两处都走真合并(mergeOptionsIntoPayload)→ 真重算入口(regenerateTaiyiSnapshot / regenerateSanshiUnifiedSnapshot),
// 后端起盘(fetchTaiyiPan)换成固定底盘,截住快照构建前的盘读流派覆盖结果。
jest.mock('../request', () => ({ __esModule: true, default: jest.fn(async () => ({ Result: null })) }));
const cap = { pans: [] };
jest.mock('../../components/taiyi/TaiYiCalc', ()=>{
	const actual = jest.requireActual('../../components/taiyi/TaiYiCalc');
	return { ...actual,
		fetchTaiyiPan: jest.fn(async ()=>JSON.parse(JSON.stringify(global.__g11TaiyiBase))),
		buildTaiyiSnapshotText: jest.fn((pan)=>{ cap.pans.push(pan); return '[起盘信息]\n太乙'; }) };
});

const TMS = require('../techniqueMountSettings');
const { regenerateTaiyiSnapshot, regenerateSanshiUnifiedSnapshot } = require('../aiAnalysisContext/regenDivination');
const { applyTaiyiSchool, TAIYI_SCHOOL_OPTIONS } = require('../../components/taiyi/core/taiyiSchool');
const { deriveShiji } = require('../../components/taiyi/core/TaiYiCore');

const RING16 = ['子', '丑', '艮', '寅', '卯', '辰', '巽', '巳', '午', '未', '坤', '申', '酉', '戌', '乾', '亥'];
const ZHENG = ['子', '艮', '卯', '巽', '午', '坤', '酉', '乾'];
const ZHENG_NUM = { 子: 8, 艮: 3, 卯: 4, 巽: 9, 午: 2, 坤: 7, 酉: 6, 乾: 1 };
const DIZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
const TONGZONG_EPOCH = 10153917;

// —— 古法另算 ——
function wenchangOf(ju, yang, chongLiu){
	const start = RING16.indexOf(yang ? '申' : '寅');
	const twice = chongLiu ? (yang ? ['乾', '坤'] : ['艮', '巽']) : [];
	const seq = [];
	for(let i = start; seq.length < 18; i = (i + 1) % 16){
		seq.push(RING16[i]);
		if(twice.includes(RING16[i]) && seq.length < 18){ seq.push(RING16[i]); }
	}
	return seq[((ju - 1) % 18 + 18) % 18];
}
function suanOf(start, taiyi, addOne){
	let i = RING16.indexOf(start); let extra = 0;
	if(!ZHENG.includes(start)){ while(!ZHENG.includes(RING16[i])){ i = (i + 1) % 16; } extra = addOne ? 1 : 0; }
	let k = ZHENG.indexOf(RING16[i]); let total = extra;
	const stop = ZHENG.indexOf(taiyi);
	// 目落太乙本宫取该宫数(立成表阳遁十七局「主算单七」);间神起而后一正宫即太乙,只得间辰之数、不绕环
	// (加一档得一,立成表阳遁二局客算、定算皆一;不加档照字面少一)
	// (立成表阳遁二局客算、定算皆一)。其余顺数到太乙前一宫止。
	if(k === stop){ return ZHENG.includes(start) ? ZHENG_NUM[ZHENG[k]] : extra; }
	for(let n = 0; n < 8 && k !== stop; n += 1){ total += ZHENG_NUM[ZHENG[k]]; k = (k + 1) % 8; }
	return total;
}
function sanjiOf(year, school){
	const jn = TONGZONG_EPOCH + year;
	const s = DIZHI.indexOf(school === '金镜' ? '戌' : '午');
	return { king: DIZHI[(s + Math.floor((jn % 360) / 30)) % 12], officer: DIZHI[(s + Math.floor((jn % 36) / 3)) % 12] };
}
function youOf(year, dir){
	const jn = TONGZONG_EPOCH + year;
	const big = [7, 8, 9, 1, 2, 3, 4, 6]; const small = [1, 2, 3, 4, 6, 7, 8, 9];
	const kb = Math.floor((jn % 288) / 36); const ks = Math.floor((jn % 24) / 3);
	return dir === '顺' ? { big: big[kb], small: small[ks] } : { big: big[(8 - kb) % 8], small: small[(8 - ks) % 8] };
}

// 固定底盘(后端盘的形态):阳遁 60 局,太乙在艮,文昌在申、始击在寅(间神)
const base = (over)=>({
	taiyiPalace: '艮', taiyiNum: 3, skyeyes: '申', sf: '寅', jigod: '寅',
	homeCal: 16, awayCal: 3, setCal: 22, homeGeneral: 6, awayGeneral: 3,
	kingbase: '子', officerbase: '亥', pplbase: '寅', wufuNum: 1, bigyoNum: 9, smyoNum: 9,
	kook: { num: 60, text: '陽遁六十局', year: '理天' }, ganzhi: { year: '丙午', month: '甲午', day: '庚午', time: '辛巳' },
	dateStr: '2026-06-25', timeStr: '10:30:00', tn: 0, options: { style: 3 }, ...(over || {}),
});

describe('太乙流派 · 页面流派表(applyTaiyiSchool)', ()=>{
	test('太乙流派语义·文昌重留 重留 / 不重留:阳局起申、阴局起寅,一至七十二局逐局与古法天目相等', ()=>{
		expect(TAIYI_SCHOOL_OPTIONS.wenchang.map((o)=>o.value)).toEqual(['default', '重留', '无重留']);
		[true, false].forEach((yang)=>{
			for(let ju = 1; ju <= 72; ju += 1){
				['重留', '无重留'].forEach((v)=>{
					const r = applyTaiyiSchool(base({ kook: { num: ju, text: yang ? `陽遁${ju}局` : `陰遁${ju}局` } }), { wenchang: v });
					expect(`${yang}:${ju}:${v}:${r.pan.skyeyes}`).toBe(`${yang}:${ju}:${v}:${wenchangOf(ju, yang, v === '重留')}`);
				});
			}
		});
	});
	test('太乙流派语义·客算间辰 默认 / 加一 / 不加:始击起间神时客算差一,起正宫时两档同;默认 = 从盘不动', ()=>{
		expect(TAIYI_SCHOOL_OPTIONS.keJianChen.map((o)=>o.value)).toEqual(['default', '加一', '无加一']);
		RING16.forEach((sf)=>{
			['艮', '午', '乾'].forEach((ty)=>{
				const p = base({ sf, taiyiPalace: ty });
				expect(applyTaiyiSchool(p, { keJianChen: 'default' }).pan).toBe(p);
				['加一', '无加一'].forEach((v)=>{
					const r = applyTaiyiSchool(p, { keJianChen: v });
					expect(`${sf}>${ty}:${v}:${r.pan.awayCal}`).toBe(`${sf}>${ty}:${v}:${suanOf(sf, ty, v === '加一')}`);
					expect(r.pan.homeCal).toBe(suanOf(p.skyeyes, ty, true));   // 主算同一几何法(文昌起)
				});
			});
		});
		expect(suanOf('寅', '艮', true) - suanOf('寅', '艮', false)).toBe(1);
	});
	test('太乙流派语义·三基起宫 淘金歌 / 金镜:君基每三十年一辰、臣基每三年一辰,淘金歌起午、金镜起戌', ()=>{
		expect(TAIYI_SCHOOL_OPTIONS.sanji.map((o)=>o.value)).toEqual(['default', '淘金歌', '金镜']);
		[1984, 2000, 2025, 2026, 2033].forEach((y)=>{
			['淘金歌', '金镜'].forEach((v)=>{
				const r = applyTaiyiSchool(base({ dateStr: `${y}-06-25` }), { sanji: v });
				const want = sanjiOf(y, v);
				expect(`${y}:${v}:${r.pan.kingbase}/${r.pan.officerbase}`).toBe(`${y}:${v}:${want.king}/${want.officer}`);
				expect(r.pan.pplbase).toBe('寅');   // 民基两家同起戌,覆盖层不动
			});
		});
	});
	test('太乙流派语义·游神方向 金镜顺行 / 淘金歌逆行:大游每宫三十六年、小游每宫三年', ()=>{
		expect(TAIYI_SCHOOL_OPTIONS.youshen.map((o)=>o.value)).toEqual(['default', '顺', '逆']);
		[1984, 2000, 2025, 2026, 2033].forEach((y)=>{
			['顺', '逆'].forEach((v)=>{
				const r = applyTaiyiSchool(base({ dateStr: `${y}-06-25` }), { youshen: v });
				const want = youOf(y, v);
				expect(`${y}:${v}:${r.pan.bigyoNum}/${r.pan.smyoNum}`).toBe(`${y}:${v}:${want.big}/${want.small}`);
			});
		});
	});
});

describe('太乙流派 · 太乙挂载齿轮与三式合一太乙子组', ()=>{
	const PLACE = { zone: '+08:00', lat: '39n54', lon: '120e00', gpsLat: 39.9, gpsLon: 120, gender: 1 };
	const rec = { cid: 'g11-taiyi', name: 'QA', ...PLACE, divTime: '2026-06-25 10:30:00' };
	const AXES = ['wenchang', 'keJianChen', 'sanji', 'youshen'];
	const OTHER = { wenchang: '重留', keJianChen: '加一', sanji: '金镜', youshen: '逆' };
	// 两处齿轮:独立太乙 school_<轴>(存档 options.school 对象)/ 三式合一 taiyiSchool_<轴>(存档 options.taiyiSchool 对象)
	const SITES = [
		{ tech: 'taiyi', key: (ax)=>`school_${ax}`, storedKey: 'school', run: (p)=>regenerateTaiyiSnapshot(rec, p) },
		{ tech: 'sanshiunited', key: (ax)=>`taiyiSchool_${ax}`, storedKey: 'taiyiSchool', run: (p)=>regenerateSanshiUnifiedSnapshot(rec, p) },
	];
	const fieldOf = (tech, name)=>(TMS.getTechniqueSettingsSchema(tech).fields || []).find((f)=>f.name === name);
	const expectFor = (ax, v, b)=>{
		if(v === 'default'){ return { skyeyes: b.skyeyes, awayCal: b.awayCal, homeCal: b.homeCal, kingbase: b.kingbase, officerbase: b.officerbase, bigyoNum: b.bigyoNum, smyoNum: b.smyoNum }; }
		if(ax === 'wenchang'){ const wc = wenchangOf(b.kook.num, true, v === '重留'); return { skyeyes: wc, homeCal: suanOf(wc, b.taiyiPalace, true), awayCal: suanOf(deriveShiji(wc, b.jigod), b.taiyiPalace, true) }; }   // 文昌一挪,始击(计神加艮看文昌所临)跟着重推,客算从新始击数
		if(ax === 'keJianChen'){ return { skyeyes: b.skyeyes, awayCal: suanOf(b.sf, b.taiyiPalace, v === '加一'), homeCal: suanOf(b.skyeyes, b.taiyiPalace, true) }; }
		if(ax === 'sanji'){ const s = sanjiOf(2026, v); return { kingbase: s.king, officerbase: s.officer }; }
		const y = youOf(2026, v); return { bigyoNum: y.big, smyoNum: y.small };
	};
	beforeEach(()=>{ window.localStorage.clear(); cap.pans.length = 0; global.__g11TaiyiBase = base(); });
	test('太乙流派语义·挂载齿轮 文昌 / 客算间辰 / 三基 / 游神 每一档:真合并 → 真重算入口 → 流派覆盖结果与古法相等;默认档 = 从盘(存档里的非默认被盖回从盘)', async ()=>{
		for(const site of SITES){
			for(const ax of AXES){
				const f = fieldOf(site.tech, site.key(ax));
				// 齿轮档位表 = 页面流派表(值 + 标签)
				expect(f.options.map((o)=>[o.value, o.label])).toEqual(TAIYI_SCHOOL_OPTIONS[ax].map((o)=>[o.value, o.label]));
				for(const v of f.options.map((o)=>o.value)){
					const storedV = v === OTHER[ax] ? 'default' : OTHER[ax];
					const merged = TMS.mergeOptionsIntoPayload({ options: { style: 3, [site.storedKey]: { [ax]: storedV } } }, site.tech, { [site.key(ax)]: v });
					expect(`${site.tech}.${ax}=${merged.options[site.key(ax)]}`).toBe(`${site.tech}.${ax}=${v}`);
					cap.pans.length = 0;
					await site.run(merged);
					expect(cap.pans.length).toBe(1);
					const got = cap.pans[0];
					const want = expectFor(ax, v, base());
					Object.keys(want).forEach((k)=>expect(`${site.tech}.${ax}=${v}:${k}=${got[k]}`).toBe(`${site.tech}.${ax}=${v}:${k}=${want[k]}`));
				}
			}
		}
	});
});
