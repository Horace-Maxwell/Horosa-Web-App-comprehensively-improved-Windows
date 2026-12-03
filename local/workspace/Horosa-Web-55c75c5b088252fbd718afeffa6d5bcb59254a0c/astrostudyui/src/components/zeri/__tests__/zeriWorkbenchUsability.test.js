// 择日工作台(九家共用壳)用起来的几处:
//   编辑页就看得出不能择时的原因(空子分组 / 起止颠倒 / 参数没填)并禁用按钮;本命区有出生地、改了出生信息提示重新解析、
//   解析失败明说;时段预设按工作台地点的「今天」;结果表可按列排序、导出 CSV、标出当前盘所在行;
//   键盘与读屏:已选条件行是「选中」按钮 + 删除按钮(不再按钮套按钮)、选中状态读得出、参数控件有读屏名、
//   概览浮窗是对话框且打开接焦点、关掉交回。
jest.mock('../../../utils/fileSave', ()=>({ saveBlobSmart: jest.fn(()=>'saved') }));

import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { newBaziLeaf, newBaziGroup, compileBaziTree, BAZI_CONDITION_TYPES } from '../../../divination/zeri/baziZeriConditionTypes';
import { zeriNow } from '../zeriHostUtils';
import { civilJdnOfDateStr, civilDateStrOfJdn } from '../../../utils/dateStrSafe';
import { shuziReportProblem } from '../qimenWorkbenchFields';
import ZeriFloatPanel from '../ZeriFloatPanel';

global.React = React;
const { saveBlobSmart } = require('../../../utils/fileSave');

let host = null;
beforeEach(()=>{ window.localStorage.clear(); host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ ReactDOM.unmountComponentAtNode(host); host.remove(); document.body.innerHTML = ''; jest.clearAllMocks(); });

const leaf = ()=>newBaziLeaf('shensha_has');
const props = (over)=>({
	open: true, onClose: jest.fn(),
	cfg: { startDate: '2026-01-01', startTime: '00:00', endDate: '2026-01-02', endTime: '23:59' }, onCfgChange: jest.fn(),
	geo: { gpsLat: 30, gpsLon: 120, zone: '+08:00', pos: '杭州' }, onGeoChange: jest.fn(),
	options: {}, onOptionsChange: jest.fn(), optionDefaults: {},
	natal: null, natalInput: { date: '', time: '12:00', gender: 1, zone: '+08:00' }, onNatalInputChange: jest.fn(), onResolveNatal: jest.fn(()=>null), onClearNatal: jest.fn(), onRestoreNatal: jest.fn(),
	tree: { kind: 'group', children: [leaf()] }, onTreeChange: jest.fn(), onRun: jest.fn(), onCancelScan: jest.fn(), onPickInterval: jest.fn(), onExplain: jest.fn(),
	scanning: false, progress: null, results: null, truncated: false, scanErr: '',
	...over,
});
const render = (file, p)=>act(()=>{ ReactDOM.render(React.createElement(require(`../${file}`).default, p), host); });
const btn = (text, root)=>[...(root || document.body).querySelectorAll('button')].find((b)=>b.textContent.replace(/\s/g, '') === text);

describe('编辑页就看得出为什么不能择时', ()=>{
	test('🔴 子分组空着:按钮禁用并写明「存在空的条件分组」(编译也报同一句,不再报「条件列表为空」)', ()=>{
		const tree = { kind: 'group', children: [leaf(), newBaziGroup('any')] };
		const p = props({ tree });
		render('BaziZeriWorkbench', p);
		expect(btn('择时').disabled).toBe(true);
		expect(host.querySelector('.horosa-zeri-run-problem').textContent).toContain('存在空的条件分组');
		expect(()=>compileBaziTree(tree)).toThrow('存在空的条件分组');
		expect(()=>compileBaziTree({ kind: 'group', children: [] })).toThrow('条件列表为空');
	});
	test('起止颠倒(同一天 18:00 → 06:00):按钮禁用', ()=>{
		render('BaziZeriWorkbench', props({ cfg: { startDate: '2026-01-01', startTime: '18:00', endDate: '2026-01-01', endTime: '06:00' } }));
		expect(btn('择时').disabled).toBe(true);
		expect(host.querySelector('.horosa-zeri-run-problem').textContent).toBe('时间范围无效:结束须晚于起始');
	});
	test('🔴 数字起局没填报数:找局禁用并写明(此前静默退回拆补)', ()=>{
		expect(shuziReportProblem('')).toContain('留空会退回节气拆补');
		expect(shuziReportProblem('12a')).toContain('须全是数字');
		expect(shuziReportProblem('168')).toBe('');
		const { newQimenLeaf } = require('../../../divination/zeri/qimenConditionTypes');
		render('QimenZeriWorkbench', props({ options: { qijuMethod: 'shuzi', shuziReportNumber: '' }, tree: { kind: 'group', children: [newQimenLeaf('pattern_ji')] } }));
		expect(btn('找局').disabled).toBe(true);
		expect(host.querySelector('.horosa-zeri-run-problem').textContent).toContain('报数');
	});
	test('一切就绪:按钮可点、不出原因行', ()=>{
		render('BaziZeriWorkbench', props());
		expect(btn('择时').disabled).toBe(false);
		expect(host.querySelector('.horosa-zeri-run-problem')).toBe(null);
	});
});

describe('本命区', ()=>{
	test('🔴 有出生地与时区;改了出生信息提示重新解析;解析失败明说', ()=>{
		const p = props({ natal: { label: '甲子年 乙丑日' }, natalInput: { date: '1990-01-01', time: '12:00', gender: 1, zone: '+08:00' } });
		render('BaziZeriWorkbench', p);
		expect(btn('出生地…')).toBeTruthy();
		expect(host.textContent).toContain('时区 UTC+08:00');
		expect(host.textContent).not.toContain('出生信息已改');
		render('BaziZeriWorkbench', { ...p, natalInput: { ...p.natalInput, date: '1991-01-01' } });
		expect(host.textContent).toContain('出生信息已改,点「解析本命」更新');
		act(()=>{ btn('解析本命').click(); });
		expect(document.body.textContent).toContain('没解析出本命');
	});
	test('本命用到的时区从输入框来(海外出生不再写死东八区)', ()=>{
		const { resolveNatal } = require('../BaziZeriMain');
		const a = resolveNatal({ date: '1990-02-04', time: '05:30', zone: '+08:00', gender: 1 });
		const b = resolveNatal({ date: '1990-02-04', time: '05:30', zone: '-05:00', gender: 1 });
		expect(a && b).toBeTruthy();
		expect(a.label).not.toBe(b.label);   // 立春前后:按纽约钟面已过立春、按北京未过,年柱不同
	});
});

describe('时段预设', ()=>{
	test('🔴 「今日 / 7天」按工作台地点的今天(不按本机钟面、也不按东八区)', ()=>{
		// 钉住此刻:UTC 2026-06-01 20:00 —— 东八区已是 06-02,西十区还是 06-01
		jest.useFakeTimers('modern');
		jest.setSystemTime(new Date('2026-06-01T20:00:00Z'));
		try{
			const p = props({ geo: { gpsLat: 30, gpsLon: 120, zone: '-10:00' } });
			render('BaziZeriWorkbench', p);
			act(()=>{ btn('7天').click(); });
			const { today } = zeriNow('-10:00');
			expect(today).toBe('2026-06-01');
			expect(p.onCfgChange).toHaveBeenCalledWith(expect.objectContaining({ startDate: '2026-06-01', endDate: civilDateStrOfJdn(civilJdnOfDateStr(today) + 6) }));
		}finally{
			jest.useRealTimers();
		}
	});
	test('黄历预设按实际跨度命名(不再叫「本月」「三月」)', ()=>{
		render('HuangliZeriWorkbench', props({ tree: { kind: 'group', children: [] } }));
		expect(btn('30天')).toBeTruthy();
		expect(btn('三个月')).toBeTruthy();
		expect(btn('本月')).toBeFalsy();
		expect(btn('三月')).toBeFalsy();
	});
});

describe('结果表', ()=>{
	const rows = [
		{ start: '2026-01-01 01:00', end: '2026-01-01 03:00', durationMin: 120, pillarText: '乙' },
		{ start: '2026-01-01 05:00', end: '2026-01-01 05:30', durationMin: 30, pillarText: '甲' },
		{ start: '2026-01-02 07:00', end: '2026-01-02 13:00', durationMin: 360, pillarText: '丙' },
	];
	const firstCol = ()=>[...host.querySelectorAll('[title="以时段起始时刻起盘"]')].map((x)=>x.textContent.slice(0, 16));
	// 结果视图:先过一拍「扫描中」(工作台扫描时切到结果页),再给结果
	const renderResults = (p)=>{ render('BaziZeriWorkbench', { ...p, scanning: true }); render('BaziZeriWorkbench', p); };
	test('🔴 按时长排序(再点反向);序号保留扫描顺序', ()=>{
		renderResults(props({ results: rows }));
		act(()=>{ [...host.querySelectorAll('button.horosa-zeri-sort')].find((b)=>b.textContent.startsWith('时长')).click(); });
		expect(firstCol()).toEqual(['2026-01-01 05:00', '2026-01-01 01:00', '2026-01-02 07:00']);
		act(()=>{ [...host.querySelectorAll('button.horosa-zeri-sort')].find((b)=>b.textContent.startsWith('时长')).click(); });
		expect(firstCol()).toEqual(['2026-01-02 07:00', '2026-01-01 01:00', '2026-01-01 05:00']);
		expect([...host.querySelectorAll('button.horosa-zeri-sort')].find((b)=>b.textContent.startsWith('时长')).getAttribute('aria-label')).toContain('当前降序');
	});
	test('🔴 导出 CSV:走全站保存通道,表头 + 每行一条', ()=>{
		renderResults(props({ results: rows }));
		act(()=>{ btn('导出CSV').click(); });
		expect(saveBlobSmart).toHaveBeenCalledTimes(1);
		const [name, blob] = saveBlobSmart.mock.calls[0];
		expect(name).toMatch(/^八字择日择时结果_\d{4}-\d{2}-\d{2}\.csv$/);
		expect(blob.type).toContain('text/csv');
	});
	test('🔴 点开的那一行标「当前盘」', ()=>{
		const p = props({ results: rows, scanEpoch: 3 });
		renderResults(p);
		act(()=>{ host.querySelectorAll('[title="以时段起始时刻起盘"]')[1].click(); });
		expect(p.onPickInterval).toHaveBeenCalledWith(rows[1], 'start');
		const cur = host.querySelector('[aria-current="true"]');
		expect(cur).toBeTruthy();
		expect(cur.textContent).toContain('当前盘');
		expect(cur.textContent).toContain('2026-01-01 05:00');
	});
	test('判读回包没有树时写明原因(此前只剩一行说明)', async ()=>{
		const p = props({ results: rows, onExplain: jest.fn(async ()=>({ tree: null, err: 'no_pan' })) });
		renderResults(p);
		await act(async ()=>{ [...host.querySelectorAll('button')].find((b)=>b.textContent.replace(/\s/g, '') === '详情').click(); });
		expect(host.textContent).toContain('排不出盘');
	});
});

describe('键盘与读屏', ()=>{
	test('🔴 已选条件:行里「选中」按钮报 aria-pressed,删除是旁边另一个按钮;列表容器不是按钮、不进 Tab 序', ()=>{
		render('BaziZeriWorkbench', props({ tree: { kind: 'group', children: [leaf(), { ...leaf(), joiner: 'any' }] } }));
		const picks = host.querySelectorAll('button.horosa-zeri-cond-pick');
		expect(picks.length).toBe(2);
		expect(picks[0].getAttribute('aria-pressed')).toBe('false');
		act(()=>{ picks[0].click(); });
		expect(host.querySelectorAll('button.horosa-zeri-cond-pick')[0].getAttribute('aria-pressed')).toBe('true');
		picks.forEach((b)=>{ expect(b.querySelector('button')).toBe(null); });
		// 没有任何 role=button 的块里再套按钮
		[...host.querySelectorAll('[role="button"]')].forEach((el)=>{ expect(el.querySelector('button')).toBe(null); });
	});
	test('🔴 条件参数控件有读屏名(同标签文字)', ()=>{
		render('BaziZeriWorkbench', props());
		const spec = BAZI_CONDITION_TYPES.shensha_has;
		const labels = spec.fields.filter((f)=>f.kind !== 'toggle' && (!f.showIf || f.showIf(spec.defaults))).map((f)=>f.label);
		labels.forEach((l)=>{ expect(host.querySelector(`[aria-label="${l}"]`)).toBeTruthy(); });
	});
	test('🔴 概览浮窗:对话框语义,打开把焦点放到关闭钮,关掉交回打开它的按钮', ()=>{
		const opener = document.createElement('button');
		opener.textContent = '盘';
		document.body.appendChild(opener);
		opener.focus();
		const box = document.createElement('div');
		document.body.appendChild(box);
		act(()=>{ ReactDOM.render(<ZeriFloatPanel title="概览 · 测试" onClose={()=>{}}>内容</ZeriFloatPanel>, box); });
		const dlg = box.querySelector('[role="dialog"]');
		expect(dlg.getAttribute('aria-label')).toBe('概览 · 测试');
		expect(document.activeElement).toBe(box.querySelector('.horosa-zeri-float-close'));
		act(()=>{ ReactDOM.unmountComponentAtNode(box); });
		expect(document.activeElement).toBe(opener);
	});
});
