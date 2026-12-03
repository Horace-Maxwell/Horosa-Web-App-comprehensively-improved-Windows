// 页头「设置」下拉打开的弹窗关掉后,焦点回到「设置」按钮(此前落到 body,下一次 Tab 从页头第一个按钮重来)。
// 走真页头:聚焦「设置」→ 开下拉 → 点菜单项 → 关弹窗 → 等收起完。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import PageHeader from '../PageHeader';
jest.mock('../../../utils/aiExport', ()=>({ ...jest.requireActual('../../../utils/aiExport'), runAIExport: async ()=>({ ok: true, message: '已复制' }) }));


if(!window.matchMedia){
	window.matchMedia = (q)=>({ matches: false, media: q, onchange: null, addListener: ()=>{}, removeListener: ()=>{}, addEventListener: ()=>{}, removeEventListener: ()=>{}, dispatchEvent: ()=>false });
}
const flush = async (ms = 0)=>{ await act(async ()=>{ await new Promise((r)=>setTimeout(r, ms)); }); };
// 照 WebKit 的行为:已收起的下拉菜单里的项聚焦不上(jsdom 不管看不看得见都让聚焦 —— 不这样模拟,测试测不出真浏览器里的丢焦点)
const realFocus = HTMLElement.prototype.focus;
let menuClosed = false;
let focusLog = [];   // 谁被程序聚焦过(按先后)
beforeAll(()=>{ HTMLElement.prototype.focus = function(...a){ focusLog.push(this); if(menuClosed && this.closest && this.closest('.ant-dropdown')){ return undefined; } return realFocus.apply(this, a); }; });
afterAll(()=>{ HTMLElement.prototype.focus = realFocus; });

async function openFromSettings(host, label){
	menuClosed = false;
	const btn = host.querySelector('button[aria-label="设置"]');
	btn.focus();
	await act(async ()=>{ btn.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	await flush();
	const item = Array.from(document.querySelectorAll('.ant-dropdown-menu-item')).find((x)=>(x.textContent || '').indexOf(label) >= 0);
	expect(`${label}:${!!item}`).toBe(`${label}:true`);
	item.focus();   // 键盘走法:下拉打开后焦点在菜单项上,回车选中 —— 弹窗记下的「触发元素」就是这个菜单项
	expect(document.activeElement).toBe(item);
	await act(async ()=>{ item.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	menuClosed = true;   // 菜单项点过即收起
	await flush(50);
	return btn;
}
async function closeTopModal(){
	const wraps = Array.from(document.querySelectorAll('.ant-modal-wrap')).filter((w)=>w.style.display !== 'none');
	const close = wraps[wraps.length - 1].querySelector('.ant-modal-close');
	await act(async ()=>{ close.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	await flush(600);
}

test.each(['全局设置', '关于', 'AI导出设置'])('「设置 → %s」关掉后焦点回到「设置」按钮', async (label)=>{
	const host = document.createElement('div'); document.body.appendChild(host);
	await act(async ()=>{ ReactDOM.render(<PageHeader dispatch={()=>{}} currentTab="astrochart" />, host); });
	const btn = await openFromSettings(host, label);
	expect(document.querySelector('.ant-modal')).toBeTruthy();
	await closeTopModal();
	expect(document.activeElement).toBe(btn);
	act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = '';
});

async function mountHeader(extra = {}){
	const host = document.createElement('div'); document.body.appendChild(host);
	await act(async ()=>{ ReactDOM.render(<PageHeader dispatch={()=>{}} currentTab="astrochart" {...extra} />, host); });
	return host;
}
function unmount(host){ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; }
async function pickMenuItem(trigger, label){
	menuClosed = false;
	trigger.focus();
	await act(async ()=>{ trigger.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	await flush();
	const item = Array.from(document.querySelectorAll('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item')).find((x)=>(x.textContent || '').indexOf(label) >= 0);
	expect(`${label}:${!!item}`).toBe(`${label}:true`);
	item.focus();
	focusLog = [];
	act(()=>{ item.dispatchEvent(new MouseEvent('click', { bubbles: true })); });   // 同步派发:下面紧接着看「当拍」的状态
	menuClosed = true;
	return item;
}

test('🔴 点菜单项的当拍不挪焦点、不开弹窗(下拉还开着时挪焦点会把开合弄反);下一拍先聚焦「设置」再开弹窗', async ()=>{
	const host = await mountHeader();
	const btn = host.querySelector('button[aria-label="设置"]');
	await pickMenuItem(btn, '关于');
	expect(focusLog.includes(btn)).toBe(false);                     // 当拍:还没动
	expect(document.querySelector('.ant-modal-wrap')).toBe(null);
	await flush(50);
	expect(focusLog[0]).toBe(btn);                                  // 下一拍:先把焦点放回「设置」(弹窗记下的就是它)……
	expect(document.querySelector('.ant-modal')).toBeTruthy();      // ……再开弹窗
	unmount(host);
});

test('🔴 「更多命盘操作」按 ref 交回焦点:界面切繁体、读屏名被就地改写后照样找得到', async ()=>{
	const host = await mountHeader();
	const more = host.querySelector('button[aria-label="更多命盘操作"]');
	more.setAttribute('aria-label', '更多命盤操作');   // 界面简繁转换就地改写显示属性(utils/scriptMode TEXT_ATTRS)
	await pickMenuItem(more, '命盘列表');
	await flush(50);
	expect(focusLog.includes(more)).toBe(true);
	unmount(host);
});

test('🔴 「AI导出」选完导出项:焦点回「AI导出」按钮,不停在已收起的菜单项上', async ()=>{
	const host = await mountHeader();
	const btn = host.querySelector('button[aria-label="AI导出"]');
	const first = Array.from(document.querySelectorAll('.ant-dropdown-menu-item'));
	expect(first.length).toBe(0);
	menuClosed = false;
	btn.focus();
	await act(async ()=>{ btn.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	await flush();
	const item = document.querySelector('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item');
	item.focus();
	await act(async ()=>{ item.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	menuClosed = true;
	if(document.activeElement === item){ item.blur(); }   // WebKit:菜单收起后焦点从看不见的菜单项上掉到 body
	await flush(50);
	expect(document.activeElement).toBe(btn);
	unmount(host);
});

test('🔴 账户菜单键盘可用:Tab 停得上、回车开合、选「命盘分布」后焦点回账户钮', async ()=>{
	const picked = [];
	const host = await mountHeader({ onMenuClick: (info)=>picked.push(info.key) });
	const acc = host.querySelector('[aria-haspopup="menu"][role="button"][tabindex="0"]');
	expect(acc && acc.getAttribute('aria-label')).toMatch(/命盘与事盘管理/);
	acc.focus();
	await act(async ()=>{ acc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
	await flush();
	expect(acc.getAttribute('aria-expanded')).toBe('true');
	const item = Array.from(document.querySelectorAll('.ant-dropdown:not(.ant-dropdown-hidden) .ant-dropdown-menu-item')).find((x)=>(x.textContent || '').indexOf('命盘分布') >= 0);
	expect(!!item).toBe(true);
	item.focus();
	focusLog = [];
	await act(async ()=>{ item.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	menuClosed = true;
	await flush(50);
	expect(acc.getAttribute('aria-expanded')).toBe('false');
	expect(picked).toEqual(['chartsgps']);
	expect(focusLog[0]).toBe(acc);
	unmount(host);
});

test('🔴 账户菜单指针悬停展开:焦点不被拉进菜单(正在输入框里打字的不受打扰);键盘回车打开的才进菜单', async ()=>{
	// 下拉库只把「看得见」的元素当可聚焦(量布局盒),jsdom 没有布局:这一条里给元素补上尺寸,让「打开即聚焦菜单」真会发生
	const realRect = Element.prototype.getBoundingClientRect;
	Element.prototype.getBoundingClientRect = function(){ return { x: 0, y: 0, top: 0, left: 0, right: 10, bottom: 10, width: 10, height: 10 }; };
	menuClosed = false;   // 前面用例留下的「已收起菜单聚焦不上」模拟,这条里菜单是开着的
	try{
		const host = await mountHeader();
		const input = document.createElement('input'); document.body.appendChild(input);
		input.focus();
		const acc = host.querySelector('[aria-haspopup="menu"][role="button"][tabindex="0"]');
		await act(async ()=>{ acc.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); acc.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false })); });
		await flush(400);
		expect(acc.getAttribute('aria-expanded')).toBe('true');   // 悬停照样展开
		await flush(200);
		expect(document.activeElement).toBe(input);
		await act(async ()=>{ acc.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); acc.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false })); });
		await flush(400);
		acc.focus();
		await act(async ()=>{ acc.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
		await flush(300);
		const menuEl = Array.from(document.querySelectorAll('.ant-dropdown:not(.ant-dropdown-hidden)')).pop();
		expect(!!(menuEl && menuEl.contains(document.activeElement))).toBe(true);   // 对照:键盘打开的进菜单
		input.remove();
		unmount(host);
	}finally{
		Element.prototype.getBoundingClientRect = realRect;
	}
});
