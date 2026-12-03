// 量化盘挂载齿轮「盘基」「太阳弧换算」的选项语义证(identity):每档经挂载合并 → 无头重算(regenerateChartTechniqueSnapshot)
// → 快照正文,算出来的恰是该档的定义 ——
//   盘基 B:公式求解的落点 = 敏感点与各因子 / 中点在「模 B」意义下的角距 ≤ 容许度(这里按定义另算,逐项比);
//   太阳弧换算:校时预览的弧 = 事件距出生的回归年数 × 该档速率(速率从档位标签的度分秒读出:0°59′08″ / 1° / 0°59′12″)。
// 空档「随全局」= 量化盘显示仓里存什么用什么(全局仓缺省 90° / 均日弧)。太阳弧换算在齿轮上随「差值表 · 出」才显示,这里同开。
// 后端两条请求(/chart、/germany/midpoint)换成固定盘;两项都只在前端成段,与后端无关。
import { mergeOptionsIntoRecord, getTechniqueSettingsSchema, isMountFieldVisible } from '../techniqueMountSettings';
import { regenerateChartTechniqueSnapshot } from '../aiAnalysisContext';
import { saveUranianDisplay } from '../../components/germany/UranianDialStyle';
import { factorLabel } from '../../data/uranianMeanings';

const requestMod = require('../request');

const RECORD = { cid: 'g1', name: '甲', birth: '1990-01-01 12:00:00', zone: '+08:00', lat: '31n14', lon: '121e28', gpsLat: 31.23, gpsLon: 121.47, gender: 1 };
// 敏感点 日 + 月 − 火 = 10 + 50 − 20 = 40°。木 = 40 + 90.4(各盘基都中)、土 = 40 + 45.3(45° 及以下)、
// 金 = 40 + 22.7(22.5° 及以下)、水 = 40 + 11.85(只 11.25°)
const OBJECTS = { Sun: 10, Moon: 50, Mars: 20, Jupiter: 130.4, Saturn: 85.3, Venus: 62.7, Mercury: 51.85, Uranus: 263.1, Neptune: 281.6, Pluto: 226.9, 'North Node': 307.2, 'South Node': 127.2 };
const ANGLES = { Asc: 171.3, MC: 97.7 };
const CHART = { params: { birth: '1990-01-01 12:00:00', date: '1990/01/01', time: '12:00:00', zone: '+08:00', lat: '31n14', lon: '121e28', hsys: 0, zodiacal: 0 },
	chart: { objects: Object.keys(OBJECTS).map((id)=>({ id, lon: OBJECTS[id], sign: 'Aries', signlon: OBJECTS[id] % 30 })), angles: Object.keys(ANGLES).map((id)=>({ id, lon: ANGLES[id], sign: 'Aries', signlon: ANGLES[id] % 30 })), houses: [] } };
const fieldOf = (name)=>((getTechniqueSettingsSchema('germany') || {}).fields || []).find((f)=>f.name === name);

let reqSpy;
beforeEach(()=>{
	window.localStorage.clear();
	reqSpy = jest.spyOn(requestMod, 'default').mockImplementation((url)=>{
		if(/\/chart$/.test(`${url}`)){ return Promise.resolve({ Result: CHART }); }
		if(/\/germany\/midpoint$/.test(`${url}`)){ return Promise.resolve({ Result: { midpoints: [], aspects: {}, tnp: [], declination: { parallel: [], contraParallel: [] } } }); }
		return Promise.resolve({ Result: null });
	});
});
afterEach(()=>{ reqSpy.mockRestore(); });

const section = (text, head)=>{
	const t = `${text || ''}`; const i = t.indexOf(head);
	if(i < 0){ return ''; }
	const rest = t.slice(i + head.length); const j = rest.search(/\n\[[^\]\n]+\]/);
	return j < 0 ? rest : rest.slice(0, j);
};
const snap = async (gear)=>regenerateChartTechniqueSnapshot(mergeOptionsIntoRecord(RECORD, 'germany', gear), 'germany');

// ---- 盘基:按定义另算落点 ----
const norm = (x)=>((x % 360) + 360) % 360;
const dialSep = (a, b, base)=>{ const d = Math.abs(norm(a - b)) % base; return Math.min(d, base - d); };
const nearMid = (a, b)=>{ let m = norm((a + b) / 2); if(Math.abs(m - norm(a)) > 90 && Math.abs(m - norm(a)) < 270){ m = norm(m + 180); } return m; };
function expectedHits(base, orb){
	const pts = [...Object.entries(OBJECTS), ...Object.entries(ANGLES), ['AriesPoint', 0]];
	const S = norm(OBJECTS.Sun + OBJECTS.Moon - OBJECTS.Mars);
	const out = [];
	pts.forEach(([id, lon])=>{ const s = dialSep(S, lon, base); if(s <= orb){ out.push([factorLabel(id), s]); } });
	for(let i = 0; i < pts.length; i++){
		for(let j = i + 1; j < pts.length; j++){
			const s = dialSep(S, nearMid(pts[i][1], pts[j][1]), base);
			if(s <= orb){ out.push([`${factorLabel(pts[i][0])}/${factorLabel(pts[j][0])}`, s]); }
		}
	}
	return out.sort((x, y)=>x[1] - y[1]).map(([n, s])=>`${n} ${s.toFixed(2)}°`);
}
const formulaHits = (text)=>{
	const line = section(text, '[公式求解]').split('\n').find((l)=>l.startsWith('落点：')) || '';
	return line.replace(/^落点：/, '').split('；').filter(Boolean);
};

describe('盘基 5 档:公式求解按模 B 比距', ()=>{
	test('档位 = 随全局 + 90° / 45° / 22.5° / 11.25°(谐波 4 / 8 / 16 / 32)', ()=>{
		expect(fieldOf('dialBase').options.map((o)=>[o.value, o.label])).toEqual([['', '随全局(默认 90°)'], [90, '90°'], [45, '45°'], [22.5, '22.5°'], [11.25, '11.25°']]);
	});
	[90, 45, 22.5, 11.25].forEach((base)=>{
		test(`盘基档 ${base}°:落点 = 模 ${base}° 角距 ≤ 1° 的因子与中点`, async ()=>{
			const text = await snap({ formula: '日+月−火', dialBase: base });
			const head = section(text, '[公式求解]').split('\n').find((l)=>l.startsWith('公式：')) || '';
			expect(head).toContain('敏感点 40.00°');
			expect(formulaHits(text)).toEqual(expectedHits(base, 1));
			// 四颗试星的归属正好随盘基收放:木 90.4 · 土 45.3 · 金 22.7 · 水 11.85
			const names = formulaHits(text).map((h)=>h.replace(/ [\d.]+°$/, ''));
			expect(names.includes(factorLabel('Jupiter'))).toBe(true);
			expect(names.includes(factorLabel('Saturn'))).toBe(base <= 45);
			expect(names.includes(factorLabel('Venus'))).toBe(base <= 22.5);
			expect(names.includes(factorLabel('Mercury'))).toBe(base <= 11.25);
		});
	});
	test('盘基档 随全局:全局仓空 = 90°;全局仓存 45° 时随之', async ()=>{
		expect(formulaHits(await snap({ formula: '日+月−火', dialBase: '' }))).toEqual(expectedHits(90, 1));
		saveUranianDisplay({ dialBase: 45 });
		expect(formulaHits(await snap({ formula: '日+月−火', dialBase: '' }))).toEqual(expectedHits(45, 1));
		// 齿轮给了就盖过全局
		expect(formulaHits(await snap({ formula: '日+月−火', dialBase: 11.25 }))).toEqual(expectedHits(11.25, 1));
	});
});

// ---- 太阳弧换算:弧 = 回归年数 × 速率(速率从标签读) ----
const dmsRate = (label)=>{
	const m = `${label}`.match(/(?:(\d+)°)?(?:(\d+)′)?(?:(\d+)″)?\/年/);
	return m ? Number(m[1] || 0) + Number(m[2] || 0) / 60 + Number(m[3] || 0) / 3600 : null;
};
const RATE_OF = { naibod: 59 / 60 + 8 / 3600, oneDeg: 1, cardan: 59 / 60 + 12 / 3600 };
const EVENT = '升职@2040-01-01@事业';
const YEARS = (Date.UTC(2040, 0, 1, -8) - Date.UTC(1990, 0, 1, 4)) / (86400000 * 365.2422);   // 出生 1990-01-01 12:00 东八区 → 事件当地 0 点
const rectifyArc = (text)=>{
	const row = section(text, '[校时预览]').split('\n').find((l)=>l.startsWith('| 升职 |')) || '';
	return Number(row.split('|')[4]);
};

describe('太阳弧换算 4 档:校时弧 = 年数 × 速率', ()=>{
	test('档位标签里的速率就是定义值(均日弧 0°59′08″、1°、0°59′12″)', ()=>{
		const opts = fieldOf('saKey').options;
		expect(opts.map((o)=>o.value)).toEqual(['', 'naibod', 'oneDeg', 'cardan']);
		opts.filter((o)=>o.value).forEach((o)=>expect([o.value, dmsRate(o.label)]).toEqual([o.value, expect.any(Number)]));
		opts.filter((o)=>o.value).forEach((o)=>expect(Math.abs(dmsRate(o.label) - RATE_OF[o.value])).toBeLessThan(1e-9));
	});
	['naibod', 'oneDeg', 'cardan'].forEach((key)=>{
		test(`太阳弧换算档 ${key}:校时弧 = ${YEARS.toFixed(3)} 年 × 该档速率`, async ()=>{
			const arc = rectifyArc(await snap({ rectifyEvents: EVENT, showDiffList: 1, saKey: key }));
			expect(Math.abs(arc - YEARS * RATE_OF[key])).toBeLessThan(0.011);
			// 与另两档分得开(50 年里均日弧与 59′12″ 差约 0.05°)
			Object.keys(RATE_OF).filter((k)=>k !== key).forEach((k)=>expect(Math.abs(arc - YEARS * RATE_OF[k])).toBeGreaterThan(0.03));
		});
	});
	test('太阳弧换算档 随全局:全局仓空 = 均日弧;全局仓存 1°/年 时随之', async ()=>{
		expect(Math.abs(rectifyArc(await snap({ rectifyEvents: EVENT, showDiffList: 1, saKey: '' })) - YEARS * RATE_OF.naibod)).toBeLessThan(0.011);
		saveUranianDisplay({ saKey: 'oneDeg' });
		expect(Math.abs(rectifyArc(await snap({ rectifyEvents: EVENT, showDiffList: 1, saKey: '' })) - YEARS * RATE_OF.oneDeg)).toBeLessThan(0.011);
		expect(Math.abs(rectifyArc(await snap({ rectifyEvents: EVENT, showDiffList: 1, saKey: 'cardan' })) - YEARS * RATE_OF.cardan)).toBeLessThan(0.011);
	});
	test('只填校时事件、不开差值表:太阳弧换算照样生效(此前这一项随差值表一起被剪掉,校时预览静默用全局率)', async ()=>{
		for(const key of ['oneDeg', 'cardan']){
			const arc = rectifyArc(await snap({ rectifyEvents: EVENT, saKey: key }));
			expect([key, Math.abs(arc - YEARS * RATE_OF[key]) < 0.011]).toEqual([key, true]);
		}
	});
});

describe('齿轮显隐随「实际会不会出」:空档跟着页面存的显示口径(差值表 / 校时事件)', ()=>{
	const schema = ()=>getTechniqueSettingsSchema('germany');
	const shown = (name, draft)=>isMountFieldVisible(fieldOf(name), draft, schema());
	test('都没有:太阳弧换算 / 差值表目标年龄藏起(没有消费方)', ()=>{
		expect([shown('saKey', {}), shown('diffTargetAge', {})]).toEqual([false, false]);
	});
	test('页面开着差值表、齿轮空档:太阳弧换算 / 目标年龄 / 盘基照出;齿轮明说「不出」则藏', ()=>{
		saveUranianDisplay({ showDiffList: true });
		expect([shown('saKey', {}), shown('diffTargetAge', {}), shown('dialBase', {})]).toEqual([true, true, true]);
		expect([shown('saKey', { showDiffList: 0 }), shown('diffTargetAge', { showDiffList: 0 })]).toEqual([false, false]);
	});
	test('页面「校时」页签存着事件、齿轮校时事件空:太阳弧换算照出,快照也真用这一档', async ()=>{
		saveUranianDisplay({ rectifyEvents: [{ label: '升职', date: '2040-01-01', type: 'career' }] });
		expect(shown('saKey', {})).toBe(true);
		const arc = rectifyArc(await snap({ saKey: 'oneDeg' }));
		expect(Math.abs(arc - YEARS * RATE_OF.oneDeg)).toBeLessThan(0.011);
	});
	test('盘基恒显示:行星图 / 映点两段恒按它算(与页面右栏同),时间层各段也用它 —— 不给时间层也有载体', ()=>{
		expect(shown('dialBase', {})).toBe(true);
		expect(shown('dialBase', { synastryPartnerId: 'c42' })).toBe(true);
		expect(shown('dialBase', { rectifyEvents: '升职@2040-01-01' })).toBe(true);
	});
	test('汉堡要素的口径行:太阳弧速率只在差值表开着时写(没有消费方时不写;校时预览自己那行另写速率)', async ()=>{
		const sec = (t)=>section(t, '[汉堡学派要素]');
		saveUranianDisplay({ school: 'pure', saKey: 'oneDeg' });
		const t1 = await regenerateChartTechniqueSnapshot(mergeOptionsIntoRecord({ ...RECORD, cid: 'g-sa-1' }, 'germany', {}), 'germany');
		expect(sec(t1)).not.toBe('');                       // 汉堡段在(由非缺省流派带出),口径行不写一个没人用的速率
		expect(/太阳弧速率/.test(sec(t1))).toBe(false);
		const t2 = await regenerateChartTechniqueSnapshot(mergeOptionsIntoRecord({ ...RECORD, cid: 'g-sa-2' }, 'germany', { showDiffList: 1 }), 'germany');
		expect(/口径:.*太阳弧速率:1°\/年|口径：.*太阳弧速率:1°\/年/.test(sec(t2))).toBe(true);
	});
	test('校时事件标签写明「空 = 随本页」', ()=>{
		expect(fieldOf('rectifyEvents').label).toMatch(/空=随本页/);
	});
});
