// 点击浮层统一件 XQPopover 的键盘:缺省(Tab 在浮层里转)与非模态 tabOut(Tab 走出去接回页面)两种走法、
// 打开先给谁(initialFocus / 第一个 Tab 停顿 / 浮层本身)、漫游焦点组里 tabindex=-1 的不算头尾;
// 另锁全站点击弹出的浮层一律走 XQPopover(antd Popover 只留悬停提示用)。
// 依据:WAI-ARIA APG《Dialog (Modal) Pattern》键盘交互、WCAG 2.1.2 无键盘陷阱 / 2.4.3 焦点顺序。
import React from 'react';
import ReactDOM from 'react-dom';
import fs from 'fs';
import path from 'path';
import { act } from 'react-dom/test-utils';
import { XQPopover, tabStopsIn } from '../XQPopover';
const { jsxElements } = require('../../../utils/__tests__/helpers/jsxProps');

if(!window.matchMedia){
	window.matchMedia = (q)=>({ matches: false, media: q, onchange: null, addListener: ()=>{}, removeListener: ()=>{}, addEventListener: ()=>{}, removeEventListener: ()=>{}, dispatchEvent: ()=>false });
}
const flush = async ()=>{ await act(async ()=>{ await new Promise((r)=>setTimeout(r, 60)); }); };
const tab = (shift)=>{ const e = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: !!shift, bubbles: true, cancelable: true }); act(()=>{ document.activeElement.dispatchEvent(e); }); return e; };
const esc = ()=>{ const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); act(()=>{ window.dispatchEvent(e); }); return e; };
const $ = (sel)=>document.body.querySelector(sel);
const popShown = ()=>{ const el = $('.t-pop'); return !!el && !el.classList.contains('ant-popover-hidden'); };

let host;
beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; });

function mount(content, props = {}){
	act(()=>{
		ReactDOM.render(
			<div>
				<button type="button" data-before="1">前</button>
				<XQPopover content={content} ariaLabel="测试浮层" overlayClassName="t-pop" {...props}>
					<button type="button" data-trigger="1">开</button>
				</XQPopover>
				<button type="button" data-after="1">后</button>
			</div>, host);
	});
	const t = $('[data-trigger="1"]');
	t.getClientRects = ()=>[{ width: 1 }];   // jsdom 无布局:触发按钮是 Esc 层的根,标成看得见
	return t;
}
const open = async (t)=>{ act(()=>{ t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); }); await flush(); };
const two = <div><button type="button" data-a="1">甲</button><button type="button" data-b="1">乙</button></div>;

describe('XQPopover · 缺省走法(Tab 在浮层里转)', ()=>{
	it('打开焦点给第一个控件;末项 Tab 回首项、首项 ⇧Tab 到末项;Esc 关并交回触发按钮', async ()=>{
		const t = mount(two);
		await open(t);
		expect(popShown()).toBe(true);
		expect(t.getAttribute('aria-expanded')).toBe('true');
		expect(t.getAttribute('aria-haspopup')).toBe('dialog');
		expect(document.activeElement.getAttribute('data-a')).toBe('1');
		$('[data-b="1"]').focus();
		expect(tab().defaultPrevented).toBe(true);
		expect(document.activeElement.getAttribute('data-a')).toBe('1');
		expect(tab(true).defaultPrevented).toBe(true);
		expect(document.activeElement.getAttribute('data-b')).toBe('1');
		const e = esc(); await flush();
		expect(e.defaultPrevented).toBe(true);
		expect(popShown()).toBe(false);
		expect(document.activeElement).toBe(t);
	});
	it('浮层的可读名与角色在浮层根上', async ()=>{
		const t = mount(two);
		await open(t);
		const dlg = $('.t-pop [role="dialog"]');
		expect(dlg).toBeTruthy();
		expect(dlg.getAttribute('aria-label')).toBe('测试浮层');
	});
	it('里面一个控件都没有:焦点给浮层本身(读屏念得到内容),Tab 不跑出去', async ()=>{
		const t = mount(<p>只有说明文字</p>);
		await open(t);
		const dlg = $('.t-pop [role="dialog"]');
		expect(document.activeElement).toBe(dlg);
		expect(tab().defaultPrevented).toBe(true);
		expect(document.activeElement).toBe(dlg);
	});
	it('漫游焦点组里 tabindex=-1 的不算 Tab 停顿:末项按选中的那一个认', async ()=>{
		const t = mount(<div>
			<button type="button" data-a="1">甲</button>
			<div role="radiogroup" aria-label="组"><button type="button" role="radio" aria-checked="true" tabIndex={0} data-on="1">选中</button><button type="button" role="radio" aria-checked="false" tabIndex={-1} data-off="1">未选</button></div>
		</div>);
		await open(t);
		const pop = $('.t-pop');
		expect(tabStopsIn(pop).map((x)=>x.textContent)).toEqual(['甲', '选中']);
		$('[data-on="1"]').focus();
		expect(tab().defaultPrevented).toBe(true);
		expect(document.activeElement.getAttribute('data-a')).toBe('1');
	});
	it('同组已有选中项时,没选中的单选不算 Tab 停顿;一组都没选时第一个算', ()=>{
		const box = document.createElement('div');
		box.innerHTML = '<input type="radio" name="g" value="1"><input type="radio" name="g" value="2" checked><input type="radio" name="h" value="3"><input type="radio" name="h" value="4">';
		document.body.appendChild(box);
		expect(tabStopsIn(box).map((x)=>x.value)).toEqual(['2', '3', '4']);
	});
});

describe('XQPopover · tabOut(非模态:Tab 走出去接回页面)', ()=>{
	it('末项 Tab:收起,焦点到触发按钮后面的下一个控件;首项 ⇧Tab:收起,回到触发按钮', async ()=>{
		const t = mount(two, { tabOut: true });
		await open(t);
		$('[data-b="1"]').focus();
		expect(tab().defaultPrevented).toBe(true);
		await flush();
		expect(popShown()).toBe(false);
		expect(document.activeElement.getAttribute('data-after')).toBe('1');
		await open(t);
		expect(document.activeElement.getAttribute('data-a')).toBe('1');
		expect(tab(true).defaultPrevented).toBe(true);
		await flush();
		expect(popShown()).toBe(false);
		expect(document.activeElement).toBe(t);
	});
	it('中间的控件按 Tab 照常往下走(不拦)', async ()=>{
		const t = mount(<div><button type="button" data-a="1">甲</button><button type="button" data-m="1">中</button><button type="button" data-b="1">乙</button></div>, { tabOut: true });
		await open(t);
		$('[data-m="1"]').focus();
		expect(tab().defaultPrevented).toBe(false);
		expect(popShown()).toBe(true);
	});
	it('受控用法:收起经 onOpenChange(false) 交回页面', async ()=>{
		const seen = [];
		function Host(){
			const [o, setO] = React.useState(false);
			return (<div>
				<XQPopover content={two} ariaLabel="受控" overlayClassName="t-pop" tabOut open={o} onOpenChange={(v)=>{ seen.push(v); setO(v); }}>
					<button type="button" data-trigger="1">开</button>
				</XQPopover>
				<button type="button" data-after="1">后</button>
			</div>);
		}
		act(()=>{ ReactDOM.render(<Host />, host); });
		const t = $('[data-trigger="1"]');
		t.getClientRects = ()=>[{ width: 1 }];
		await open(t);
		$('[data-b="1"]').focus();
		tab(); await flush();
		expect(seen).toEqual([true, false]);
		expect(document.activeElement.getAttribute('data-after')).toBe('1');
	});
});

describe('XQPopover · 焦点在浮层本身、里面有控件(点了浮层里的字;macOS WebKit 点按钮也落在这里)', ()=>{
	const three = <div><button type="button" data-a="1">甲</button><p data-txt="1">说明</p><button type="button" data-b="1">乙</button><button type="button" data-c="1">丙</button></div>;
	const dlg = ()=>$('.t-pop [role="dialog"]');
	const down = (el)=>{ act(()=>{ el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); }); };
	it('没点过:Tab 到第一个控件,⇧Tab 到最后一个(缺省走法),浮层不收', async ()=>{
		const t = mount(three);
		await open(t);
		dlg().focus();
		expect(tab().defaultPrevented).toBe(true);
		expect(document.activeElement.getAttribute('data-a')).toBe('1');
		dlg().focus();
		tab(true);
		expect(document.activeElement.getAttribute('data-c')).toBe('1');
		expect(popShown()).toBe(true);
	});
	it('点过某处:从点的位置接着走(Tab 下一个、⇧Tab 上一个)', async ()=>{
		const t = mount(three, { tabOut: true });
		await open(t);
		down($('[data-txt="1"]')); dlg().focus();
		tab();
		expect(document.activeElement.getAttribute('data-b')).toBe('1');
		down($('[data-txt="1"]')); dlg().focus();
		tab(true);
		expect(document.activeElement.getAttribute('data-a')).toBe('1');
		// 点在按钮上(WebKit 不给按钮焦点):Tab 到它后面那个
		down($('[data-b="1"]')); dlg().focus();
		tab();
		expect(document.activeElement.getAttribute('data-c')).toBe('1');
		expect(popShown()).toBe(true);
	});
	it('tabOut:点在最后一个控件上再 Tab 才收起走到页面上的下一个;没点过 ⇧Tab 回触发按钮', async ()=>{
		const t = mount(three, { tabOut: true });
		await open(t);
		down($('[data-c="1"]')); dlg().focus();
		tab(); await flush();
		expect(popShown()).toBe(false);
		expect(document.activeElement.getAttribute('data-after')).toBe('1');
		await open(t);
		dlg().focus();
		tab(true); await flush();
		expect(popShown()).toBe(false);
		expect(document.activeElement).toBe(t);
	});
});

describe('XQPopover · initialFocus', ()=>{
	it('打开先给 initialFocus 指的那一个(如当前选中的一档)', async ()=>{
		const t = mount(<div><button type="button" data-a="1">甲</button><button type="button" aria-pressed="true" data-on="1">选中</button></div>, { initialFocus: (pop)=>pop.querySelector('[aria-pressed="true"]') });
		await open(t);
		expect(document.activeElement.getAttribute('data-on')).toBe('1');
	});
	it('initialFocus 找不到时回落第一个 Tab 停顿', async ()=>{
		const t = mount(two, { initialFocus: ()=>null });
		await open(t);
		expect(document.activeElement.getAttribute('data-a')).toBe('1');
	});
});

// ── 全站点击浮层一律走统一件 ──
const SRC = path.resolve(__dirname, '..', '..', '..');
function walk(dir, out){
	fs.readdirSync(dir, { withFileTypes: true }).forEach((e)=>{
		const p = path.join(dir, e.name);
		if(e.isDirectory()){ if(!['__tests__', 'node_modules'].includes(e.name) && !e.name.startsWith('.umi')){ walk(p, out); } return; }
		if(/\.jsx?$/.test(e.name)){ out.push(p); }
	});
	return out;
}
test('🔴 全站点击弹出的浮层一律走 XQPopover(antd Popover 只留悬停提示;统一件自己除外)', ()=>{
	const offenders = [];
	walk(SRC, []).forEach((p)=>{
		if(p.endsWith(`${path.sep}XQPopover.js`)){ return; }
		const s = fs.readFileSync(p, 'utf8');
		if(s.indexOf('<Popover') < 0 || s.indexOf('click') < 0){ return; }
		jsxElements(s, 'Popover').forEach((a)=>{
			if(/click/.test(`${a.trigger || ''}`)){ offenders.push(`${path.relative(SRC, p)} trigger=${a.trigger}`); }
		});
	});
	expect(offenders).toEqual([]);
});
