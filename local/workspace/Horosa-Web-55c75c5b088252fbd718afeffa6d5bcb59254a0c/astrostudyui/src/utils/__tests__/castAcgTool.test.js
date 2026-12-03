// cast_acg:请求体 / 界面层状态 / 正文与占星地图页同一份(acgRequestParams / acgSnapshotUiState / buildAcgTextFor);
// 不动页面的「最近一次地图状态」;事盘源拒;落点分析走 /location/acgpoint。
jest.mock('../request', ()=>jest.fn());
import * as Constants from '../constants';
import castAcg, { applyAcgOptions } from '../aiTools/tools/castAcg';
import { acgInitialState, acgRequestParams, ACG_PAGE_SETTINGS } from '../../components/acg/AstroAcg';
import { buildAcgSectionText, clearAcgSnapshot } from '../acgSnapshot';

const request = require('../request');
const PLANETS = { planets: [{ id: 'Sun', mc: 10, ic: -170, asc: [{ lat: 0, lon: 100 }], dsc: [{ lat: 0, lon: -80 }] }], meta: { mode: 'mundo', coord: 'geo' } };
const SRC = { kind: 'natal', birth: '1990-01-01 08:00', gpsLat: 39.9, gpsLon: 116.4, zone: '+08:00' };

describe('cast_acg', ()=>{
	beforeEach(()=>{ request.mockReset(); clearAcgSnapshot(); });
	test('请求体 = 页面同一构参(页面保存的设置);不改页面的最近地图状态', async ()=>{
		request.mockResolvedValue({ [Constants.ResultKey]: PLANETS });
		const r = await castAcg.run({ source: SRC });
		expect(r.ok).toBe(true);
		expect(r.data.content).toMatch(/占星地图/);
		const [url, init] = request.mock.calls[0];
		expect(url).toMatch(/\/location\/acg$/);
		const body = JSON.parse(init.body);
		const st = acgInitialState(ACG_PAGE_SETTINGS.load());
		['mode', 'lsMode', 'coord', 'posType', 'horizon', 'nodeType', 'lilithType', 'draconic', 'midpointMode', 'geodetic', 'geodeticVar', 'hsys'].forEach((k)=>{ expect(`${k}=${body[k]}`).toBe(`${k}=${st[k]}`); });
		expect(body.date).toBe('1990/01/01');
		expect(typeof acgRequestParams).toBe('function');
		expect(buildAcgSectionText()).toBe('');   // 页面快照没被工具写
	});
	test('落点分析:经纬度走 acgpoint,带容许度', async ()=>{
		request.mockImplementation((url)=>Promise.resolve({ [Constants.ResultKey]: /acgpoint$/.test(url) ? { hits: [] } : PLANETS }));
		const r = await castAcg.run({ source: SRC, point: { lat: 31.23, lon: 121.47 }, orb: 3 });
		expect(r.ok).toBe(true);
		const pointCall = request.mock.calls.find((c)=>/acgpoint$/.test(c[0]));
		const pb = JSON.parse(pointCall[1].body);
		expect([pb.clickLat, pb.clickLon, pb.orb]).toEqual([31.23, 121.47, 3]);
		expect(r.data.point).toEqual({ lat: 31.23, lon: 121.47 });
	});
	test('🔴 options 只对这一次覆盖:进请求体、不落盘;认不出的键 / 不合法的值 / 只管画面的键逐条说', async ()=>{
		request.mockResolvedValue({ [Constants.ResultKey]: PLANETS });
		const before = JSON.stringify(ACG_PAGE_SETTINGS.load());
		const r = await castAcg.run({ source: SRC, options: { coord: 'topo', mode: 'zodiac', harmonic: 4, showStars: true, mapStyle: 'classic', nope: 1, nodeType: 'wrong' } });
		expect(r.ok).toBe(true);
		const body = JSON.parse(request.mock.calls[0][1].body);
		expect([body.coord, body.mode, body.harmonic, body.stars]).toEqual(['topo', 'zodiac', '4', '1']);
		expect(r.data.appliedOptions).toEqual({ coord: 'topo', mode: 'zodiac', harmonic: 4, showStars: true, mapStyle: 'classic' });
		expect(r.data.ignoredOptions.map((x)=>`${x.key}:${x.reason}`).sort()).toEqual(['mapStyle:display-only', 'nodeType:invalid', 'nope:unknown']);
		expect(r.data.ignoredOptions.find((x)=>x.key === 'nodeType').message).toContain('mean / true');
		expect(JSON.stringify(ACG_PAGE_SETTINGS.load())).toBe(before);   // 页面保存的设置没被动
	});
	test('applyAcgOptions:线选集随 lines 覆盖一起换', ()=>{
		const st = acgInitialState(ACG_PAGE_SETTINGS.load());
		const one = st.lines[0];
		const r = applyAcgOptions(st, { lines: [one] }, ACG_PAGE_SETTINGS);
		expect(Array.from(r.st.linesSet)).toEqual([one]);
		expect(st.linesSet.size).toBeGreaterThan(1);   // 原状态不被改
	});
	test('时间地图:日期 / 时刻 / 口径进请求体;与事件地图不能同给;公元前与写错的日期当场拒', async ()=>{
		request.mockResolvedValue({ [Constants.ResultKey]: { ...PLANETS, ccg: { date: '2027/03/05', time: '06:30:00', mix: 'transit', planets: {} } } });
		const r = await castAcg.run({ source: SRC, timeMap: { date: '2027-3-5', time: '6:30', mode: 'transit' } });
		const body = JSON.parse(request.mock.calls[0][1].body);
		expect([body.ccgDate, body.ccgTime, body.ccgMix]).toEqual(['2027/03/05', '06:30:00', 'transit']);
		expect(r.data.timeMap).toEqual({ date: '2027/03/05', time: '06:30:00', mode: 'transit' });
		expect(r.data.content).toContain('CCG 时间地图(2027/03/05');
		const dflt = await castAcg.run({ source: SRC, timeMap: { date: '2027-03-05' } });
		expect(dflt.data.timeMap).toEqual({ date: '2027/03/05', time: '12:00:00', mode: 'mixed' });
		expect((await castAcg.run({ source: SRC, timeMap: { date: '2027-03-05' }, mundaneEvent: { kind: 'newmoon' } })).code).toBe('E_ARGS_INVALID');
		expect((await castAcg.run({ source: SRC, timeMap: { date: '-0300-03-05' } })).message).toContain('公元后');
		expect((await castAcg.run({ source: SRC, timeMap: { date: '三月五日' } })).code).toBe('E_ARGS_INVALID');
		expect((await castAcg.run({ source: SRC, timeMap: { date: '2027-03-05', time: '25:00' } })).code).toBe('E_ARGS_INVALID');
	});
	test('世运事件地图:先查事件时刻(缺省从命盘日期起、带命盘时区),再按全行运出那一刻的线', async ()=>{
		request.mockImplementation((url)=>Promise.resolve({ [Constants.ResultKey]: /acgevent$/.test(url) ? { kind: 'solar_eclipse', date: '1990/01/26', time: '03:30:12', zone: '+08:00' } : PLANETS }));
		const r = await castAcg.run({ source: SRC, mundaneEvent: { kind: 'solar_eclipse' } });
		const ev = JSON.parse(request.mock.calls.find((c)=>/acgevent$/.test(c[0]))[1].body);
		expect(ev).toEqual({ kind: 'solar_eclipse', direction: 'next', fromDate: '1990/01/01', ad: 1, zone: '+08:00' });
		const body = JSON.parse(request.mock.calls.find((c)=>/\/location\/acg$/.test(c[0]))[1].body);
		expect([body.ccgDate, body.ccgTime, body.ccgMix]).toEqual(['1990/01/26', '03:30:12', 'transit']);
		expect(r.data.timeMap).toEqual({ date: '1990/01/26', time: '03:30:12', mode: 'transit', event: 'solar_eclipse' });
		request.mockClear();
		await castAcg.run({ source: SRC, mundaneEvent: { kind: 'fullmoon', from: '2026-11-24', direction: 'prev' } });
		expect(JSON.parse(request.mock.calls.find((c)=>/acgevent$/.test(c[0]))[1].body)).toEqual({ kind: 'fullmoon', direction: 'prev', fromDate: '2026/11/24', zone: '+08:00' });
		request.mockImplementation((url)=>Promise.resolve({ [Constants.ResultKey]: /acgevent$/.test(url) ? { err: 'not found' } : PLANETS }));
		const none = await castAcg.run({ source: SRC, mundaneEvent: { kind: 'solar_eclipse' } });
		expect([none.ok, none.code]).toEqual([false, 'E_CAST_BACKEND_FAILED']);
	});
	test('关系盘:对方的出生资料按同一份字段转换下发;对方的档案找不到时原样报出', async ()=>{
		request.mockResolvedValue({ [Constants.ResultKey]: { ...PLANETS, meta: { ...PLANETS.meta, relMode: 'davison', davison: { date: '1991-01-01', time: '00:00', lat: 35, lon: 120 } } } });
		const r = await castAcg.run({ source: SRC, partner: { mode: 'davison', source: { kind: 'natal', birth: '1992-06-15 20:30', gpsLat: 31.23, gpsLon: 121.47, zone: '+08:00', name: '乙' } } });
		const body = JSON.parse(request.mock.calls[0][1].body);
		expect([body.relMode, body.relDate, body.relTime, body.relZone]).toEqual(['davison', '1992/06/15', '20:30:00', '+08:00']);
		expect(typeof body.relLat).toBe('string'); expect(typeof body.relLon).toBe('string');
		expect(body.relLat).not.toBe(body.lat);
		expect(r.data.partner).toEqual({ mode: 'davison', name: '乙' });
		expect(r.data.content).toContain('关系盘 戴维森时空中点盘');
		const bad = await castAcg.run({ source: SRC, partner: { source: { kind: 'record', cid: 'local-no-such-record' } } });
		expect([bad.ok, bad.code]).toEqual([false, 'E_RECORD_NOT_FOUND']);
	});
	test('自定义阿拉伯点:公式进请求体并自动开阿拉伯点线;正文出各点的黄经与中天 / 天底线', async ()=>{
		const lots = { day: false, fortune: { deg: 331.398, mc: { lon: -126.96 }, ic: { lon: 53.04 } }, spirit: { deg: 238.893, mc: { lon: 136.28 }, ic: { lon: -43.72 } },
			classical: { eros: { deg: 352.535, mc: { lon: -107.24 }, ic: { lon: 72.76 } } }, custom: { deg: 12.5, mc: { lon: 10 }, ic: { lon: -170 }, formula: 'asc+venus-sun·sect' } };
		request.mockResolvedValue({ [Constants.ResultKey]: { ...PLANETS, lots } });
		const r = await castAcg.run({ source: SRC, customLot: { a: 'asc', b: 'venus', c: 'sun', reverseAtNight: true } });
		expect(JSON.parse(request.mock.calls[0][1].body).lotsCustom).toBe('asc,venus,sun,sect');
		expect(r.data.content).toContain('◆ 阿拉伯点线(夜生盘');
		expect(r.data.content).toContain('| 福点 | 331.40° |');
		expect(r.data.content).toContain('| 爱欲点 | 352.54° |');
		expect(r.data.content).toContain('| 自定义(asc+venus-sun·sect) | 12.50° |');
		// 没开阿拉伯点线、也没给自定义点:正文里没有这一块
		const plain = await castAcg.run({ source: SRC });
		expect(plain.data.content).not.toContain('阿拉伯点线');
	});
	test('后端没回 → 可重试失败;point 缺坐标 → 参数错', async ()=>{
		request.mockResolvedValue(undefined);
		const bad = await castAcg.run({ source: SRC });
		expect(bad.retryable).toBe(true);
		request.mockResolvedValue({ [Constants.ResultKey]: PLANETS });
		expect((await castAcg.run({ source: SRC, point: {} })).code).toBe('E_ARGS_INVALID');
	});
});
