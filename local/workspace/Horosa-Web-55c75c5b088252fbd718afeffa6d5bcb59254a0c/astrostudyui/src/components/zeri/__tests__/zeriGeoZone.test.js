// 择日工作台的地点与时区:选了新地点,时区跟着新地点(按时间范围起始日,含夏令时)走,不留旧地点的;
// 起始地点跟主盘(没有主盘地点才落北京);时区按地点自动的,起始日换了按那天重求;跨夏令时切换写明。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { zeriGeoFromPick, zeriGeoFromFields, zeriInitialGeo, zeriAutoZoneAt, ZERI_DEFAULT_GEO } from '../zeriHostUtils';
import { resolveGeoZone } from '../../../utils/timezone';

global.React = React;

const NY = { gpsLat: 40.7128, gpsLng: -74.006, lat: 40.7128, lng: -74.006, name: '纽约' };
const nyZone = (d)=>resolveGeoZone({ gpsLat: NY.gpsLat, gpsLng: NY.gpsLng }, d);

describe('zeriGeoFromPick', ()=>{
	test('🔴 没手改时区:按新地点在起始日求(夏令时冬令时各不同),不留旧地点的 +08:00', ()=>{
		const bj = { ...ZERI_DEFAULT_GEO };
		const summer = zeriGeoFromPick(bj, NY, '2026-07-15');
		const winter = zeriGeoFromPick(bj, NY, '2026-01-15');
		expect(summer.zone).toBe(nyZone('2026-07-15'));
		expect(winter.zone).toBe(nyZone('2026-01-15'));
		expect(summer.zone).not.toBe('+08:00');
		expect(summer.zone).not.toBe(winter.zone);
		expect(summer.zoneAuto).toBe(true);
		expect(summer.gpsLat).toBe(NY.gpsLat);
		expect(summer.gpsLon).toBe(NY.gpsLng);
		expect(summer.pos).toBe('纽约');
	});
	test('手改过时区照它;地名缺席 = 只改时区留旧名,空串 = 坐标没有地名据实清空', ()=>{
		const g = zeriGeoFromPick({ ...ZERI_DEFAULT_GEO }, { ...NY, zone: '+09:00' }, '2026-07-15');
		expect(g.zone).toBe('+09:00');
		expect(g.zoneAuto).toBe(false);
		expect(zeriGeoFromPick({ ...ZERI_DEFAULT_GEO }, { gpsLat: 1, gpsLng: 2 }, null).pos).toBe('北京');
		expect(zeriGeoFromPick({ ...ZERI_DEFAULT_GEO }, { gpsLat: 1, gpsLng: 2, name: '' }, null).pos).toBe('');
	});
	test('不带坐标的(方案 / 存案里的地点对象)整份并入', ()=>{
		expect(zeriGeoFromPick({ a: 1, zone: '+08:00' }, { zone: '-03:00', pos: 'X' }, null)).toEqual({ a: 1, zone: '-03:00', pos: 'X', zoneAuto: false });   // 带了时区没写 zoneAuto = 定下的
	});
});

describe('起始地点跟主盘', ()=>{
	const fields = { gpsLat: { value: 40.7128 }, gpsLon: { value: -74.006 }, zone: { value: '-04:00' }, pos: { value: '纽约' }, lat: { value: '40n42' }, lon: { value: '74w00' } };
	test('主盘有经纬与时区 → 用主盘地点(时区标按地点自动);没有 → 北京', ()=>{
		const g = zeriGeoFromFields(fields);
		expect(g).toMatchObject({ gpsLat: 40.7128, gpsLon: -74.006, pos: '纽约', zoneAuto: true });
		expect(zeriGeoFromFields(null)).toBe(null);
		expect(zeriGeoFromFields({ gpsLat: { value: 1 } })).toBe(null);
		expect(zeriInitialGeo(undefined).geo).toEqual({ ...ZERI_DEFAULT_GEO });
		expect(zeriInitialGeo(fields).geo.pos).toBe('纽约');
	});
	test.each(['BaziZeriMain', 'ZiweiZeriMain', 'LiurengZeriMain', 'TaiyiZeriMain', 'SanshiZeriMain', 'QizhengZeriMain', 'IndiaZeriMain'])('🔴 %s:构造时地点取主盘;选地点时区随新地点;「从主盘重载」换回主盘地点', (name)=>{
		const Host = require(`../${name}`).default;
		const h = new Host({ fields });
		expect(h.state.geo.pos).toBe('纽约');
		const h0 = new Host({});
		expect(h0.state.geo.pos).toBe('北京');
		h0.setState = function(p){ this.state = { ...this.state, ...(typeof p === 'function' ? p(this.state) : p) }; };
		h0.state = { ...h0.state, cfg: { ...h0.state.cfg, startDate: '2026-07-15' } };
		h0.onGeoChange(NY);
		expect(h0.state.geo.zone).toBe(nyZone('2026-07-15'));
		expect(h0.state.geo.pos).toBe('纽约');
		h0.props = { fields: { ...fields, pos: { value: '主盘地' } } };
		h0.reloadFromBoard();
		expect(h0.state.geo.pos).toBe('主盘地');
	});
});

describe('工作台:按地点自动的时区随起始日重求,跨夏令时写明', ()=>{
	let host = null;
	beforeEach(()=>{ window.localStorage.clear(); host = document.createElement('div'); document.body.appendChild(host); });
	afterEach(()=>{ ReactDOM.unmountComponentAtNode(host); host.remove(); });
	const props = (over)=>({
		open: true, onClose: jest.fn(),
		cfg: { startDate: '2026-07-01', startTime: '00:00', endDate: '2026-07-02', endTime: '23:59' }, onCfgChange: jest.fn(),
		geo: { gpsLat: NY.gpsLat, gpsLon: NY.gpsLng, zone: nyZone('2026-01-15'), zoneAuto: true, pos: '纽约' }, onGeoChange: jest.fn(),
		options: {}, onOptionsChange: jest.fn(), optionDefaults: {},
		natal: null, natalInput: { date: '', time: '12:00', gender: 1 }, onNatalInputChange: jest.fn(), onResolveNatal: jest.fn(), onClearNatal: jest.fn(), onRestoreNatal: jest.fn(),
		tree: { kind: 'group', children: [] }, onTreeChange: jest.fn(), onRun: jest.fn(), onCancelScan: jest.fn(), onPickInterval: jest.fn(), onExplain: jest.fn(),
		scanning: false, progress: null, results: null, truncated: false, scanErr: '',
		...over,
	});
	const Cmp = ()=>require('../BaziZeriWorkbench').default;
	test('🔴 起始日在夏令时内、存的是冬令时 → 改成夏令时那天的时区', ()=>{
		const p = props();
		act(()=>{ ReactDOM.render(React.createElement(Cmp(), p), host); });
		expect(p.onGeoChange).toHaveBeenCalledWith(expect.objectContaining({ zone: nyZone('2026-07-01') }));
	});
	test('手改过的时区(不是按地点自动)不动', ()=>{
		const p = props({ geo: { gpsLat: NY.gpsLat, gpsLon: NY.gpsLng, zone: '+09:00', pos: '纽约' } });
		act(()=>{ ReactDOM.render(React.createElement(Cmp(), p), host); });
		expect(p.onGeoChange).not.toHaveBeenCalled();
		expect(zeriAutoZoneAt(p.geo, '2026-07-01')).toBe(null);
	});
	test('时间范围跨夏令时切换:写明按起始日时区扫、之后差 1 小时', ()=>{
		const p = props({ cfg: { startDate: '2026-03-01', startTime: '00:00', endDate: '2026-03-31', endTime: '23:59' }, geo: { gpsLat: NY.gpsLat, gpsLon: NY.gpsLng, zone: nyZone('2026-03-01'), zoneAuto: true, pos: '纽约' } });
		act(()=>{ ReactDOM.render(React.createElement(Cmp(), p), host); });
		const note = host.querySelector('.horosa-zeri-dst-note');
		expect(note).toBeTruthy();
		expect(note.textContent).toContain('夏令时');
		const p2 = props({ cfg: { startDate: '2026-07-01', startTime: '00:00', endDate: '2026-07-31', endTime: '23:59' }, geo: { gpsLat: NY.gpsLat, gpsLon: NY.gpsLng, zone: nyZone('2026-07-01'), zoneAuto: true, pos: '纽约' } });
		act(()=>{ ReactDOM.render(React.createElement(Cmp(), p2), host); });
		expect(host.querySelector('.horosa-zeri-dst-note')).toBe(null);
	});
});
