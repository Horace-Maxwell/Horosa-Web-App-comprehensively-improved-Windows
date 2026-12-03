// 量化盘挂载齿轮 / 显示口径的判别测试(经挂载合并 → 无头重算 → 快照正文):
//   盘基:[行星图] [映点] 按显示口径的盘基算(与 90° 盘右栏同;齿轮可覆盖),段头写明盘基;每行误差按定义另算(模 B 折叠距);
//   扩展映点轴:页面选 360° 盘并开扩展轴时,映点段连同 15° 固定星座镜轴(镜像 90−λ)一并列出;
//   [90°中点盘] 折叠表含白羊点(与点集同组);
//   汉堡段门控只认与本段内容有关的介入(页面上那七个显示开关不再顺带打开它);
//   TNP 档在宇宙生物学流派下收起(该派不算虚星);其余流派照出;
//   页面取东点 / 宿命点黄经:空值不当 0°;齿轮标签与页面 / 快照段名一致。
import { mergeOptionsIntoRecord, getTechniqueSettingsSchema, isMountFieldVisible } from '../techniqueMountSettings';
import { regenerateChartTechniqueSnapshot } from '../aiAnalysisContext';
import { saveUranianDisplay } from '../../components/germany/UranianDialStyle';
import { uranianFramesLons } from '../../components/germany/UranianDialMain';
import { astroMsgText as msg } from '../../components/astro/AstroHelper';

const requestMod = require('../request');

const RECORD = { cid: 'gb1', name: '丙', birth: '1990-01-01 12:00:00', zone: '+08:00', lat: '31n14', lon: '121e28', gpsLat: 31.23, gpsLon: 121.47, gender: 1 };
// 太阳 10 → 15° 固定轴镜像 = 90 − 10 = 80;木星放 80.4 → 360° 盘上只有扩展轴对上它(基本轴回照 170 无星)
const OBJECTS = { Sun: 10, Moon: 50, Mars: 20, Jupiter: 80.4, Saturn: 85.3, Venus: 62.7, Mercury: 51.85, Uranus: 263.1, Neptune: 281.6, Pluto: 226.9, 'North Node': 307.2, 'South Node': 127.2 };
const ANGLES = { Asc: 171.3, MC: 97.7 };
const CHART = { params: { birth: '1990-01-01 12:00:00', date: '1990/01/01', time: '12:00:00', zone: '+08:00', lat: '31n14', lon: '121e28', hsys: 0, zodiacal: 0 },
	chart: { objects: Object.keys(OBJECTS).map((id)=>({ id, lon: OBJECTS[id], sign: 'Aries', signlon: OBJECTS[id] % 30 })), angles: Object.keys(ANGLES).map((id)=>({ id, lon: ANGLES[id], sign: 'Aries', signlon: ANGLES[id] % 30 })), houses: [] } };
const LON = {};
Object.keys(OBJECTS).forEach((id)=>{ LON[msg(id)] = OBJECTS[id]; });
Object.keys(ANGLES).forEach((id)=>{ LON[msg(id)] = ANGLES[id]; });
LON[msg('AriesPoint')] = 0;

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
const snap = async (gear, cid)=>regenerateChartTechniqueSnapshot(mergeOptionsIntoRecord({ ...RECORD, cid }, 'germany', gear), 'germany');
const norm = (x)=>((x % 360) + 360) % 360;
const dialSep = (a, b, base)=>{ const d = Math.abs(norm(a) - norm(b)) % base; return Math.min(d, base - d); };
const picRows = (text)=>section(text, '[行星图]').split('\n').map((l)=>l.match(/^\| (.+) \+ (.+) − (.+) \| (.+) \| ([\d.]+)° \|$/)).filter(Boolean)
	.map((m)=>({ a: m[1], b: m[2], c: m[3], d: m[4], sep: Number(m[5]) }));
const spRows = (text)=>section(text, '[映点]').split('\n').map((l)=>l.match(/^\| (.+) ⟷ (.+?)(（15°固定轴）)? \| ([\d.]+)° \|$/)).filter(Boolean)
	.map((m)=>({ a: m[1], b: m[2], fixed: !!m[3], sep: Number(m[4]) }));
const fieldOf = (name)=>((getTechniqueSettingsSchema('germany') || {}).fields || []).find((f)=>f.name === name);
const shown = (name, draft)=>isMountFieldVisible(fieldOf(name), draft, getTechniqueSettingsSchema('germany'));

describe('盘基:[行星图] [映点] 按显示口径的盘基算', ()=>{
	test('缺省 90°;齿轮 45° → 段头写盘基,每张行星图误差 = A+B−C 与 D 的模 45° 折叠距', async ()=>{
		const t90 = await snap({}, 'gb-90');
		expect(section(t90, '[行星图]')).toContain('盘基 90°');
		const t45 = await snap({ dialBase: 45 }, 'gb-45');
		expect(section(t45, '[行星图]')).toContain('盘基 45°');
		const rows = picRows(t45);
		expect(rows.length).toBeGreaterThan(0);
		rows.forEach((r)=>{ expect(Math.abs(dialSep(LON[r.a] + LON[r.b] - LON[r.c], LON[r.d], 45) - r.sep)).toBeLessThan(0.006); });
		expect(picRows(t45).map((r)=>`${r.a}${r.b}${r.c}${r.d}`)).not.toEqual(picRows(t90).map((r)=>`${r.a}${r.b}${r.c}${r.d}`));
	});
	test('映点按盘基比:每行误差 = 回照(180−λA)与 λB 的模 B 折叠距;45° 档段头写「回照与对映折叠重合」', async ()=>{
		const t = await snap({ dialBase: 45 }, 'gb-sp45');
		expect(section(t, '[映点]')).toMatch(/盘基 45°，回照与对映折叠重合/);
		spRows(t).forEach((r)=>{ expect(Math.abs(dialSep(180 - LON[r.a], LON[r.b], 45) - r.sep)).toBeLessThan(0.006); });
	});
	test('齿轮空档 = 随页面存的盘基', async ()=>{
		saveUranianDisplay({ dialBase: 22.5 });
		expect(section(await snap({}, 'gb-stored'), '[行星图]')).toContain('盘基 22.5°');
	});
});

describe('扩展映点轴(页面 360° 盘)', ()=>{
	test('360° + 扩展轴:列出 15° 固定轴镜像(90−λA 或 270−λA)对上的一对,误差按定义;不开扩展轴就没有这一行;段头写「只列回照」', async ()=>{
		saveUranianDisplay({ dialBase: 360, extendedAxes: true });
		const on = await snap({}, 'gb-ext1');
		expect(section(on, '[映点]')).toMatch(/盘基 360°，只列回照；含 15° 固定星座镜轴/);
		const fixed = spRows(on).filter((r)=>r.fixed);
		expect(fixed.some((r)=>r.a === msg('Sun') && r.b === msg('Jupiter'))).toBe(true);
		fixed.forEach((r)=>{
			const best = Math.min(Math.abs(dialSep(90 - LON[r.a], LON[r.b], 360) - r.sep), Math.abs(dialSep(270 - LON[r.a], LON[r.b], 360) - r.sep));
			expect(best).toBeLessThan(0.006);
		});
		saveUranianDisplay({ dialBase: 360, extendedAxes: false });
		expect(spRows(await snap({}, 'gb-ext0')).some((r)=>r.fixed)).toBe(false);
	});
	test('90° 盘 + 扩展轴:15° 固定轴镜像与基本轴折叠重合 —— 不另列(映点表逐行同关闭),段头写明不另列', async ()=>{
		saveUranianDisplay({ dialBase: 90, extendedAxes: true });
		const on = await snap({}, 'gb-ext90');
		expect(section(on, '[映点]')).toMatch(/15° 固定星座镜轴在本盘基与基本轴重合，不另列/);
		expect(spRows(on).some((r)=>r.fixed)).toBe(false);
		saveUranianDisplay({ dialBase: 90, extendedAxes: false });
		expect(spRows(on)).toEqual(spRows(await snap({}, 'gb-ext90off')));
	});
	test('180° 盘 + 扩展轴:不整除 90° → 照列固定轴行、段头写「含」', async ()=>{
		saveUranianDisplay({ dialBase: 180, extendedAxes: true });
		expect(section(await snap({}, 'gb-ext180'), '[映点]')).toMatch(/含 15° 固定星座镜轴/);
	});
});

describe('[90°中点盘] 折叠表含白羊点', ()=>{
	test('白羊点 0.00° 与其余因子同表', async ()=>{
		expect(section(await snap({}, 'gb-ap'), '[90°中点盘]')).toContain(`| ${msg('AriesPoint')} | 0.00° |`);
	});
});

describe('汉堡段门控', ()=>{
	test('页面只开了映点 / 中点列表 / 行星图 / 和点 / 差距 / 十字指针 / 扩展映点轴:快照不出 [汉堡学派要素];齿轮开严格因子集才出', async ()=>{
		saveUranianDisplay({ showAntiscia: true, showMidpointList: true, showPlanetPicture: true, showSumPoints: true, showArcOpenings: true, crossPointer: true, extendedAxes: true });
		expect(await snap({}, 'gb-gate0')).not.toContain('[汉堡学派要素]');
		expect(await snap({ strictFactors: 1 }, 'gb-gate1')).toContain('[汉堡学派要素]');
	});
});

describe('齿轮显隐与标签', ()=>{
	test('TNP 档:宇宙生物学流派收起(齿轮选了或页面存的是该派),其余流派照出', ()=>{
		expect(shown('showTnp', {})).toBe(true);
		['classic', 'pure', 'uranian'].forEach((s)=>{ expect(`${s}:${shown('showTnp', { school: s })}`).toBe(`${s}:true`); });
		expect(shown('showTnp', { school: 'cosmo' })).toBe(false);
		saveUranianDisplay({ school: 'cosmo' });
		expect(shown('showTnp', {})).toBe(false);
		expect(shown('showTnp', { school: 'classic' })).toBe(true);
	});
	test('点集一组(TNP 虚星 / 东点 / 宿命点),标签与页面同名;东点不再写六宫框的旧说法;组合盘 / 戴维森盘与快照段名同', ()=>{
		expect(['showTnp', 'showEastPoint', 'showVertex'].map((k)=>fieldOf(k).group)).toEqual(['点集', '点集', '点集']);
		expect(fieldOf('showTnp').label).toBe('TNP 虚星');
		expect(fieldOf('showEastPoint').label).toMatch(/赤道上升/);
		expect(fieldOf('showEastPoint').label).not.toMatch(/六宫框/);
		expect(fieldOf('showVertex').label).toMatch(/^宿命点/);
		expect([fieldOf('showComposite').label, fieldOf('showDavison').label]).toEqual(['组合盘', '戴维森盘']);
	});
});

describe('页面取东点 / 宿命点黄经', ()=>{
	test('空值 / 缺省不当 0°;数值照取', ()=>{
		expect(uranianFramesLons({ eastPoint: null, vertex: '' })).toEqual({ natalEastPoint: null, natalVertex: null });
		expect(uranianFramesLons(null)).toEqual({ natalEastPoint: null, natalVertex: null });
		expect(uranianFramesLons({ eastPoint: 183.6, vertex: 0 })).toEqual({ natalEastPoint: 183.6, natalVertex: 0 });
	});
});
