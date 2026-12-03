// 起局换成 / 换走「阴盘·时间起局」的连带(盘式 / 寄宫 / 八神 / 暗干)在「整份交回」的宿主里与页面左栏同一规则:
//   挂载齿轮只在亲手改时套(合成草稿不重放,应用幂等);三式择日工作台按内嵌三式页的页面键判;时间编辑弹层里下拉展开时 Esc 只收下拉。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { Select } from 'antd';
import { applyTechniqueDraftChange, composeTechniqueDraft } from '../../../utils/techniqueMountSettings/draft';
import { TimeFieldTrigger } from '../../comp/QuickTimeField';
import DateTime from '../../comp/DateTime';

if(!window.matchMedia){
	window.matchMedia = (q)=>({ matches: false, media: q, onchange: null, addListener: ()=>{}, removeListener: ()=>{}, addEventListener: ()=>{}, removeEventListener: ()=>{}, dispatchEvent: ()=>false });
}
const flush = async (ms = 80)=>{ await act(async ()=>{ await new Promise((r)=>setTimeout(r, ms)); }); };

describe('挂载齿轮:连带只在亲手改时套', ()=>{
	const BASE = { qijuMethod: 'chaibu', school: '飞盘', jiGongMode: 'gen', godsPreset: 'system', anGanMode: 'off' };
	it('亲手选「阴盘·时间起局」→ 连带;从它换走 → 退回阴盘隐干(看改动前的草稿)', ()=>{
		const on = applyTechniqueDraftChange('qimen', BASE, 'qijuMethod', 'yinpan_time');
		expect([on.school, on.jiGongMode, on.godsPreset, on.anGanMode]).toEqual(['转盘', 'kun', 'baihu_xuanwu', 'yinpan_yingan']);
		const off = applyTechniqueDraftChange('qimen', on, 'qijuMethod', 'zhirun');
		expect(off.anGanMode).toBe('off');
		expect(applyTechniqueDraftChange('sanshiunited', { ...BASE, qijuMethod: 'yinpan_time', anGanMode: 'yinpan_yingan' }, 'qijuMethod', 'zhirun').anGanMode).toBe('off');
	});
	it('合成草稿不重放连带:覆盖里只有起局时,其余项照盘现状(= 实际生效值)', ()=>{
		const d = composeTechniqueDraft('qimen', BASE, { qijuMethod: 'yinpan_time' });
		expect(d).toEqual({ ...BASE, qijuMethod: 'yinpan_time' });
		const d2 = composeTechniqueDraft('sanshiunited', BASE, { qijuMethod: 'yinpan_time', anGanMode: 'dipan' });
		expect([d2.school, d2.anGanMode]).toEqual(['飞盘', 'dipan']);
	});
});

describe('三式择日工作台:按内嵌三式页的页面键判连带', ()=>{
	const run = (pageQm, prevOptions, nextOptions, meta)=>{
		const SanshiZeriMain = require('../SanshiZeriMain').default;
		const applied = [];
		let state = null;
		const self = {
			state: { options: prevOptions },
			unmounted: true,
			seedQimenOptions: ()=>pageQm,
			sanshiHook: { applyOptions: (p)=>{ applied.push(p); return Promise.resolve(); } },
			setState: (patch)=>{ state = patch; },
			replotEmbedded: ()=>{},
		};
		SanshiZeriMain.prototype.onWorkbenchOptionsChange.call(self, nextOptions, meta);
		return { applied, options: state && state.options };
	};
	it('换成时间起局:页上自选的暗干不动;寄宫 / 八神回写内嵌页、盘式进工作台参数', ()=>{
		const r = run({ anGanMode: 'zhishi_zhuan', jiGongMode: 'gen', godsPreset: 'system' }, { qijuMethod: 'chaibu', school: '飞盘' }, { qijuMethod: 'yinpan_time', school: '飞盘' });
		expect(r.options.school).toBe('转盘');
		expect(r.applied.length).toBe(1);
		expect(r.applied[0].jiGongMode).toBe('kun');
		expect(r.applied[0].godsPreset).toBe('baihu_xuanwu');
		expect(r.applied[0].anGanMode).toBeUndefined();
	});
	it('页上暗干原来不显示 → 换成阴盘隐干;从时间起局换走 → 退回不显示;方案载入不连带', ()=>{
		const a = run({ anGanMode: 'off', jiGongMode: 'kun', godsPreset: 'baihu_xuanwu' }, { qijuMethod: 'chaibu', school: '转盘' }, { qijuMethod: 'yinpan_time', school: '转盘' });
		expect(a.applied[0]).toEqual({ anGanMode: 'yinpan_yingan' });
		const b = run({ anGanMode: 'yinpan_yingan', jiGongMode: 'kun', godsPreset: 'baihu_xuanwu' }, { qijuMethod: 'yinpan_time', school: '转盘' }, { qijuMethod: 'zhirun', school: '转盘' });
		expect(b.applied[0]).toEqual({ anGanMode: 'off' });
		const c = run({ anGanMode: 'off' }, { qijuMethod: 'chaibu' }, { qijuMethod: 'yinpan_time' }, { source: 'scheme' });
		expect(c.options).toEqual({ qijuMethod: 'yinpan_time' });
	});
});

describe('时间编辑弹层里下拉展开时,Esc 只收下拉', ()=>{
	let host;
	beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); });
	afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; });
	it('第一下 Esc 收起弹层里的下拉、弹层仍开;第二下关弹层', async ()=>{
		const d = new DateTime({ ad: 1, zone: '+08:00', year: 2000, month: 1, date: 1, hour: 0, minute: 0, second: 0 }); d.calcJdn();
		const content = <div><Select data-sel="1" style={{ width: 120 }} options={[{ value: 1, label: '一' }, { value: 2, label: '二' }]} /></div>;
		act(()=>{ ReactDOM.render(<TimeFieldTrigger value={d} timeText="t" popoverContent={content} />, host); });
		const trigger = host.querySelector('[data-quick-time-trigger="1"]');
		trigger.getClientRects = ()=>[{ width: 1 }];   // jsdom 无布局:时间按钮是 Esc 层的根,标成看得见
		act(()=>{ trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
		await flush();
		const pop = ()=>document.body.querySelector('.horosa-time-adjust-popover');
		const popOpen = ()=>!!pop() && !pop().classList.contains('ant-popover-hidden');
		expect(popOpen()).toBe(true);
		expect(pop().querySelector('[role="dialog"]')).toBeTruthy();
		const selector = pop().querySelector('.ant-select-selector');
		act(()=>{ selector.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); });
		await flush();
		expect(pop().querySelector('.ant-select-open')).toBeTruthy();
		act(()=>{ window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
		await flush(120);
		expect(pop().querySelector('.ant-select-open')).toBe(null);
		expect(popOpen()).toBe(true);
		act(()=>{ window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); });
		await flush();
		expect(popOpen()).toBe(false);
	});
});
