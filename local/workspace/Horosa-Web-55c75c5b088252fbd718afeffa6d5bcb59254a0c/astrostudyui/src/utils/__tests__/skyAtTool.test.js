// sky_at:天文馆同一后端;方位换成自正北顺时针(后端自正南起),无星等出「—」,恒星按 id 去重,可按天体 / 地平上筛。
jest.mock('../../services/planetarium', ()=>({ fetchPlanetariumState: jest.fn() }));
import fixture from './__fixtures__/planetariumState_20260301.json';
import skyAt, { skyStateText } from '../aiTools/tools/skyAt';

const { fetchPlanetariumState } = require('../../services/planetarium');
const row = (text, name)=>text.split('\n').find((l)=>l.startsWith(`| ${name} `));

describe('sky_at', ()=>{
	test('方位北起 = 后端南起 + 180;无星等出 —', ()=>{
		const t = skyStateText(fixture, { bodies: ['Moon', 'Jupiter'] });
		const moon = fixture.bodies.find((b)=>b.id === 'Moon');
		expect(row(t, '月')).toContain(`| ${((moon.azimuth + 180) % 360).toFixed(2)}° |`);
		expect(row(t, '月')).toContain('| — |');
		expect(row(t, '日')).toBeUndefined();   // 只要月、木
		expect(t.indexOf('| 月 ')).toBeLessThan(t.indexOf('| 木 '));
	});
	test('恒星按 id 去重;只列地平上', ()=>{
		const t = skyStateText(fixture, { bodies: ['Sun'], fixedStars: true, visibleOnly: true });
		const ids = fixture.stars.fixed.map((s)=>s.id);
		const dup = ids.find((id, i)=>ids.indexOf(id) !== i);
		if(dup){ expect(t.split('\n').filter((l)=>l.includes(`(${dup})`)).length).toBeLessThanOrEqual(1); }
		fixture.stars.fixed.filter((s)=>s.altitudeAppa <= 0).forEach((s)=>{ expect(t).not.toContain(`(${s.id}) |`); });
	});
	test('亮星按星等取前 N,带中文名', ()=>{
		const t = skyStateText(fixture, { bodies: ['Sun'], brightestStars: 2 });
		expect(t).toContain('■ 亮星前 2 颗');
		expect(t).toContain('天狼 Sirius');
	});
	test('起盘:时刻地点下发与天文馆同口径;后端没回 → 可重试失败', async ()=>{
		fetchPlanetariumState.mockResolvedValueOnce({ Result: fixture });
		const r = await skyAt.run({ divTime: '2026-03-01 21:00', gpsLat: 39.9, gpsLon: 116.4, zone: '+08:00' });
		expect(r.ok).toBe(true);
		const body = fetchPlanetariumState.mock.calls[0][0];
		expect(body).toMatchObject({ date: '2026/03/01', time: '21:00:00', zone: '+08:00', zodiacal: 0, siderealAyanamsa: '', includeRiseSet: true, starLimit: 0 });
		fetchPlanetariumState.mockResolvedValueOnce(undefined);
		const bad = await skyAt.run({ divTime: '2026-03-01 21:00', gpsLat: 39.9, gpsLon: 116.4 });
		expect(bad.ok).toBe(false);
		expect(bad.retryable).toBe(true);
	});
});

describe('sky_at · 行星中心视角', ()=>{
	const { signDegText, centerStateText } = require('../aiTools/tools/skyAt');
	const ST = { center: 'mars', bodies: [{ id: 'Sun', lon: 291.6667, lat: -1.63, dist: 1.6176, speed: 0.4632 }, { id: 'Mercury', lon: 281.28, lat: -0.19, dist: 1.39, speed: -0.3453 }],
		aspects: [{ a: 'Sun', b: 'Mercury', aspect: 0, orb: 10.39, applying: false }] };
	test('黄经写成星座度数;逆行标出;相位写成中文名与入 / 离相', ()=>{
		expect(signDegText(291.6667)).toBe('摩羯 21°40′');
		expect(signDegText(359.9999)).toBe('白羊 0°00′');    // 29°59.99′ 进位成下一个星座的 0°
		expect(signDegText(29.9999)).toBe('金牛 0°00′');
		expect(signDegText(-0.5)).toBe('双鱼 29°30′');
		expect(signDegText(0)).toBe('白羊 0°00′');
		const t = centerStateText(ST, 'mars', '2026-11-24 12:00:00');
		expect(t).toContain('■ 火星心视角 · 2026-11-24 12:00:00');
		expect(t).toContain('| 太阳 | 摩羯 21°40′(291.67°) | -1.63° | 1.6176 AU | 0.4632°/日 |');
		expect(t).toContain('| 水星 | 摩羯 11°17′(281.28°) | -0.19° | 1.3900 AU | -0.3453°/日(逆) |');
		expect(t).toContain('- 太阳 合 水星(差 10.39°,离相)');
	});
	test('center 不是地心:走 3D 星盘多中心同一接口;后端没回 → 可重试失败', async ()=>{
		jest.resetModules();
		jest.doMock('../../services/astro3d', ()=>({ fetchChart3DState: jest.fn().mockResolvedValueOnce({ Result: ST }).mockResolvedValueOnce({ err: 'x' }) }));
		jest.doMock('../aiTools/tools/createCaseRecord', ()=>({ resolveCaseTimePlace: async ()=>({ ok: true, divTime: '2026-11-24 12:00:00', z: { zone: '+08:00' }, geo: { lat: '39n54', lon: '116e24', gpsLat: 39.9, gpsLon: 116.4 }, pos: '北京' }) }));
		const tool = require('../aiTools/tools/skyAt').default;
		const { fetchChart3DState } = require('../../services/astro3d');
		const r = await tool.run({ center: 'mars' });
		expect(fetchChart3DState).toHaveBeenCalledWith({ date: '2026/11/24', time: '12:00:00', zone: '+08:00', lat: '39n54', lon: '116e24', center: 'mars', orbitSamples: 8 });
		expect([r.ok, r.data.center]).toEqual([true, 'mars']);
		expect(r.data.content).toContain('火星心视角');
		const bad = await tool.run({ center: 'helio' });
		expect([bad.ok, bad.code, bad.retryable]).toEqual([false, 'E_CAST_BACKEND_FAILED', true]);
	});
});

describe('sky_at · 天象搜索', ()=>{
	const { eclipseKindText, findResultText } = require('../aiTools/tools/skyAt');
	test('食的种类按 Swiss Ephemeris 分类位写成中文(日食另注中心 / 非中心)', ()=>{
		expect(eclipseKindText(9, false)).toBe('日环食(中心食)');
		expect(eclipseKindText(5, false)).toBe('日全食(中心食)');
		expect(eclipseKindText(18, false)).toBe('日偏食(非中心食)');
		expect(eclipseKindText(33, false)).toBe('日全环食(中心食)');
		expect(eclipseKindText(64, true)).toBe('月半影食');
		expect(eclipseKindText(4, true)).toBe('月全食');
		expect(findResultText('azimuth', [], { bodyCn: '火星', targetAz: 90, days: 2, from: 'x', zone: '+08:00' })).toContain('(这段时间里没有到达)');
	});
	test('find 走七政搜索同一后端;参数照下发;后端没回 → 可重试失败', async ()=>{
		jest.resetModules();
		jest.doMock('../../services/qizheng', ()=>({
			fetchQizhengEclipses: jest.fn().mockResolvedValue({ ResultCode: 0, Result: [{ date: '2027-08-02', time: '18:06:41', kindFlag: 5 }] }),
			fetchQizhengAzimuthSearch: jest.fn().mockRejectedValue(new Error('down')),
		}));
		jest.doMock('../aiTools/tools/createCaseRecord', ()=>({ resolveCaseTimePlace: async ()=>({ ok: true, divTime: '2026-11-24 12:00:00', z: { zone: '+08:00' }, geo: { lat: '39n54', lon: '116e24', gpsLat: 39.9, gpsLon: 116.4 }, pos: '北京' }) }));
		const tool = require('../aiTools/tools/skyAt').default;
		const q = require('../../services/qizheng');
		const r = await tool.run({ find: { kind: 'solarEclipse', count: 1 } });
		expect(q.fetchQizhengEclipses).toHaveBeenCalledWith({ date: '2026-11-24', zone: '+08:00', kind: 'solar', count: 1 });
		expect([r.ok, r.data.find, r.data.count]).toEqual([true, 'solarEclipse', 1]);
		expect(r.data.content).toContain('- 2027-08-02 18:06:41 · 日全食(中心食)');
		const bad = await tool.run({ find: { kind: 'azimuth', body: 'Mars', targetAz: 90, days: 2 } });
		expect(q.fetchQizhengAzimuthSearch).toHaveBeenCalledWith({ date: '2026-11-24', time: '12:00:00', zone: '+08:00', gpsLat: 39.9, gpsLon: 116.4, body: '火', targetAz: 90, days: 2 });
		expect([bad.ok, bad.code, bad.retryable]).toEqual([false, 'E_CAST_BACKEND_FAILED', true]);
	});
});
