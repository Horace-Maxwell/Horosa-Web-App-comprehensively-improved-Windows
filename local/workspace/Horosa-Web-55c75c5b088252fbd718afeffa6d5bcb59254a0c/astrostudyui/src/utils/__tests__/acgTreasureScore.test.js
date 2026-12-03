// 寻宝图评分单源:地图热力层与文字版落点评分同一套权重与公式。
// 判据:① 逐点评分与原先写在画图代码里的那套算式逐位相同;② 只计选中的线;③ 逐条贡献加起来等于总分、按贡献大小排;
// ④ 正文里图层开着且做了落点分析才出这一块,线选集随界面状态走。
import * as AstroConst from '../../constants/AstroConst';
import { buildTreasureField, treasureScoreAt, treasureBreakdownAt, buildCurveLUT, TREASURE_PLANET_WEIGHT, TREASURE_ANGLE_WEIGHT, TREASURE_ANGLE_CONST, TREASURE_SIGMA, TREASURE_CUT } from '../acgTreasureScore';
import { buildAcgTextFor } from '../acgSnapshot';

const curve = (lon0, slope)=>{ const pts = []; for(let lat = -60; lat <= 60; lat += 5){ pts.push({ lat, lon: lon0 + slope * lat }); } return pts; };
const DATA = { meta: { mode: 'mundo', coord: 'geo' }, planets: {
	[AstroConst.VENUS]: { lines: { mc: { lon: 121.0 }, ic: { lon: -59.0 }, asc: curve(30, 0.4), desc: curve(-150, -0.4) } },
	[AstroConst.SATURN]: { lines: { mc: { lon: 118.5 }, ic: { lon: -61.5 }, asc: curve(170, 0.6), desc: curve(-10, -0.6) } },   // 上升线跨日界线
	[AstroConst.JUPITER]: { lines: { mc: { lon: -74 }, ic: { lon: 106 }, asc: curve(-120, 0.3), desc: curve(60, -0.3) } },
	[AstroConst.CHIRON]: { lines: { mc: { lon: 121.2 }, ic: { lon: -58.8 } } },   // 不在权重表里的星不计
} };

// 原先写在画图代码里的算式,原样抄在这里当对照
function legacyScore(data, visible, lat, lon){
	const W_PLANET = { [AstroConst.SUN]: 1, [AstroConst.MOON]: 1, [AstroConst.MERCURY]: 0.5, [AstroConst.VENUS]: 2, [AstroConst.MARS]: -1.5, [AstroConst.JUPITER]: 2,
		[AstroConst.SATURN]: -2, [AstroConst.URANUS]: -0.5, [AstroConst.NEPTUNE]: -0.5, [AstroConst.PLUTO]: -1 };
	const W_ANGLE = { mc: 1, asc: 1, ic: 0.75, desc: 0.75 };
	const SIG = 2.5; const CUT = 8;
	const meridians = []; const curves = [];
	Object.keys(W_PLANET).forEach((pk)=>{
		const pd = data.planets[pk];
		if(!pd || !pd.lines){ return; }
		['mc', 'ic', 'asc', 'desc'].forEach((f)=>{
			if(!visible(pk, f)){ return; }
			const wgt = W_PLANET[pk] * W_ANGLE[f];
			if(f === 'mc' || f === 'ic'){ const L = pd.lines[f]; if(L && typeof L.lon === 'number'){ meridians.push({ w: wgt, lon: L.lon }); } }
			else{ const pts = pd.lines[f]; if(pts && pts.length > 2){ curves.push(buildCurveLUT(pts, wgt)); } }
		});
	});
	const cosl = Math.cos(lat * (Math.PI / 180));
	let s = 0;
	for(let i = 0; i < meridians.length; i++){
		let dl = Math.abs(lon - meridians[i].lon) % 360;
		if(dl > 180){ dl = 360 - dl; }
		const d = dl * cosl;
		if(d < CUT){ s += meridians[i].w * Math.exp(-0.5 * (d / SIG) * (d / SIG)); }
	}
	const li = Math.round(lat) + 90;
	for(let i = 0; i < curves.length; i++){
		const clon = curves[i].lut[li];
		if(clon !== clon || clon === undefined){ continue; }
		let dl = Math.abs(lon - clon) % 360;
		if(dl > 180){ dl = 360 - dl; }
		const d = dl * cosl;
		if(d < CUT){ s += curves[i].w * Math.exp(-0.5 * (d / SIG) * (d / SIG)); }
	}
	return s;
}

describe('寻宝图评分', ()=>{
	test('权重表与参数(公开的那一套)', ()=>{
		expect(TREASURE_PLANET_WEIGHT[AstroConst.JUPITER]).toBe(2);
		expect(TREASURE_PLANET_WEIGHT[AstroConst.SATURN]).toBe(-2);
		expect(TREASURE_PLANET_WEIGHT[AstroConst.MARS]).toBe(-1.5);
		expect(TREASURE_ANGLE_WEIGHT).toEqual({ mc: 1, asc: 1, ic: 0.75, desc: 0.75 });
		expect([TREASURE_SIGMA, TREASURE_CUT]).toEqual([2.5, 8]);
		expect(Object.keys(TREASURE_PLANET_WEIGHT)).toHaveLength(10);
	});
	test('🔴 逐点评分与原先画图代码里的算式逐位相同(全线、部分线各取一片网格)', ()=>{
		const all = ()=>true;
		const some = (pk, f)=>!(pk === AstroConst.SATURN && f === 'mc') && f !== 'desc';
		[all, some].forEach((visible)=>{
			const field = buildTreasureField(DATA, visible);
			let n = 0; let nonZero = 0;
			for(let lat = -80; lat <= 80; lat += 7){
				for(let lon = -180; lon < 180; lon += 3.3){
					const a = treasureScoreAt(field, lat, lon);
					const b = legacyScore(DATA, visible, lat, lon);
					expect(Object.is(a, b) || a === b).toBe(true);
					n += 1; if(a !== 0){ nonZero += 1; }
				}
			}
			expect(n).toBeGreaterThan(2000);
			expect(nonZero).toBeGreaterThan(100);   // 网格确实扫到了有线的地方
		});
	});
	test('只计选中的线;不在权重表里的星不计', ()=>{
		const field = buildTreasureField(DATA, (pk, f)=>pk === AstroConst.VENUS && f === 'mc');
		expect(field.meridians).toHaveLength(1); expect(field.curves).toHaveLength(0);
		expect(treasureScoreAt(field, 0, 121.0)).toBeCloseTo(2, 10);            // 正压在金星中天线上 = 权重本身
		expect(treasureScoreAt(field, 0, 121.0 + 9)).toBe(0);                    // 超过 8° 不计
		expect(buildTreasureField(DATA).meridians.some((m)=>m.planet === AstroConst.CHIRON)).toBe(false);
		expect(buildTreasureField(null)).toEqual({ meridians: [], curves: [] });
	});
	test('逐条贡献:按贡献的绝对值从大到小,合计 = 总分;写明是谁的哪条线、离多远', ()=>{
		const field = buildTreasureField(DATA);
		const b = treasureBreakdownAt(field, 31.2, 121.5);
		expect(b.parts.length).toBeGreaterThanOrEqual(2);
		expect(b.parts.map((p)=>Math.abs(p.value))).toEqual(b.parts.map((p)=>Math.abs(p.value)).slice().sort((x, y)=>y - x));
		expect(b.score).toBeCloseTo(treasureScoreAt(field, 31.2, 121.5), 9);
		expect(b.parts[0]).toMatchObject({ planet: AstroConst.VENUS, angle: 'mc' });
		expect(b.parts.find((p)=>p.planet === AstroConst.SATURN && p.angle === 'mc').value).toBeLessThan(0);
		expect(treasureBreakdownAt(field, 0, 0)).toEqual({ score: 0, parts: [] });
	});
});

describe('正文里的寻宝图评分块', ()=>{
	const point = { lat: 31.2, lon: 121.5, orb: 2, hits: [] };
	const allLines = [AstroConst.VENUS, AstroConst.SATURN, AstroConst.JUPITER].reduce((out, pk)=>out.concat(['mc', 'ic', 'asc', 'desc'].map((f)=>`${pk}:${TREASURE_ANGLE_CONST[f]}`)), []);
	test('图层开着且做了落点分析才出;给总分与逐条贡献', ()=>{
		const on = buildAcgTextFor({ data: DATA, uiState: { pointReport: point, showTreasure: true, lines: allLines } });
		expect(on).toContain('◆ 寻宝图评分(落点');
		expect(on).toMatch(/金星中天线:相距 0\.4°,贡献 \+1\.9\d/);
		expect(on).toMatch(/土星中天线:相距 2\.6°,贡献 −1\.1\d/);
		expect(buildAcgTextFor({ data: DATA, uiState: { pointReport: point, showTreasure: false, lines: allLines } })).not.toContain('寻宝图');
		expect(buildAcgTextFor({ data: DATA, uiState: { pointReport: null, showTreasure: true, lines: allLines } })).not.toContain('寻宝图');
	});
	test('只计界面上选中的线;附近没有线时如实说', ()=>{
		const onlyVenusMc = buildAcgTextFor({ data: DATA, uiState: { pointReport: point, showTreasure: true, lines: [`${AstroConst.VENUS}:${TREASURE_ANGLE_CONST.mc}`] } });
		expect(onlyVenusMc).toContain('金星中天线');
		expect(onlyVenusMc).not.toContain('土星中天线');
		const far = buildAcgTextFor({ data: DATA, uiState: { pointReport: { lat: 0, lon: 0, orb: 2, hits: [] }, showTreasure: true, lines: allLines } });
		expect(far).toContain('0(8° 以内没有选中的行星线)');
	});
});
