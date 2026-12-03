// 全站下拉菜单统一件 XQDropdown:Esc 只收起这一个菜单(弹窗 / 抽屉不跟着关)、焦点回按钮;选中菜单项后收起、
// 处理函数当拍执行、焦点回按钮;调用方受控的照样收到 onOpenChange(false);老式 overlay 菜单点了也收起。
// 另锁全站不再直接用 antd 的 Dropdown
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import fs from 'fs';
import path from 'path';
import { Drawer, Menu } from 'antd';
import { XQDropdown } from '..';
import { useEscapeClose } from '../../../utils/useEscapeClose';

if(!window.matchMedia){
	window.matchMedia = (q)=>({ matches: false, media: q, onchange: null, addListener: ()=>{}, removeListener: ()=>{}, addEventListener: ()=>{}, removeEventListener: ()=>{}, dispatchEvent: ()=>false });
}
const flush = async (ms = 0)=>{ await act(async ()=>{ await new Promise((r)=>setTimeout(r, ms)); }); };
const click = async (el)=>{ await act(async ()=>{ el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const esc = async (el)=>{ await act(async ()=>{ el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true })); }); };
const openMenus = ()=>Array.from(document.querySelectorAll('.ant-dropdown')).filter((d)=>!d.classList.contains('ant-dropdown-hidden'));
const items = [{ key: 'a', label: '甲' }, { key: 'b', label: '乙' }];

let host;
beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; });

test('🔴 抽屉里:焦点在菜单里按 Esc 只收起菜单,抽屉还开着,焦点回按钮', async ()=>{
	const closed = [];
	await act(async ()=>{ ReactDOM.render(<Drawer open title="命盘列表" onClose={()=>closed.push(1)}><XQDropdown trigger={['click']} menu={{ items }}><button type="button" id="t">数据管理</button></XQDropdown></Drawer>, host); });
	await flush(30);
	const t = document.querySelector('#t');
	t.focus();
	await click(t);
	await flush(30);
	expect(openMenus().length).toBe(1);
	const item = openMenus()[0].querySelector('.ant-dropdown-menu-item');
	item.focus();
	await esc(item);
	await flush(30);
	expect(closed.length).toBe(0);
	expect(openMenus().length).toBe(0);
	expect(document.activeElement).toBe(t);
});

test('🔴 抽屉里:焦点还在按钮上(菜单开着)按 Esc 也只收起菜单', async ()=>{
	const closed = [];
	await act(async ()=>{ ReactDOM.render(<Drawer open title="x" onClose={()=>closed.push(1)}><XQDropdown trigger={['click']} menu={{ items }}><button type="button" id="t">导出</button></XQDropdown></Drawer>, host); });
	await flush(30);
	const t = document.querySelector('#t');
	t.focus();
	await click(t);
	await flush(30);
	await esc(t);
	await flush(30);
	expect(closed.length).toBe(0);
	expect(openMenus().length).toBe(0);
	expect(document.activeElement).toBe(t);
});

test('🔴 选中菜单项:处理函数当拍执行、菜单收起、焦点回按钮', async ()=>{
	const picked = [];
	await act(async ()=>{ ReactDOM.render(<XQDropdown trigger={['click']} menu={{ items, onClick: ({ key })=>picked.push(key) }}><button type="button" id="t">更多</button></XQDropdown>, host); });
	const t = host.querySelector('#t');
	t.focus();
	await click(t);
	await flush(30);
	const item = openMenus()[0].querySelectorAll('.ant-dropdown-menu-item')[1];
	item.focus();
	act(()=>{ item.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	expect(picked).toEqual(['b']);                  // 当拍
	await flush(30);
	expect(openMenus().length).toBe(0);
	expect(document.activeElement).toBe(t);
});

test('🔴 鼠标点开(WebKit 不把焦点给按钮,焦点在抽屉根上)按 Esc:只收菜单、抽屉还开着、焦点回按钮', async ()=>{
	const closed = [];
	await act(async ()=>{ ReactDOM.render(<Drawer open title="命盘列表" onClose={()=>closed.push(1)}><XQDropdown trigger={['click']} menu={{ items }}><button type="button" id="t">数据管理</button></XQDropdown></Drawer>, host); });
	await flush(30);
	const root = document.querySelector('.ant-drawer');
	if(!root.hasAttribute('tabindex')){ root.setAttribute('tabindex', '-1'); }
	root.focus();
	expect(document.activeElement).toBe(root);
	await click(document.querySelector('#t'));
	await flush(30);
	expect(openMenus().length).toBe(1);
	await esc(root);
	await flush(30);
	expect(closed.length).toBe(0);
	expect(openMenus().length).toBe(0);
	expect(document.activeElement).toBe(document.querySelector('#t'));
});

test('🔴 与自绘浮层同一套 Esc 层栈:先开浮层、后开菜单,第一下 Esc 只收菜单,第二下才关浮层', async ()=>{
	const layerClosed = [];
	function Float(){ useEscapeClose(()=>layerClosed.push(1), true); return <div id="float">浮层</div>; }
	await act(async ()=>{ ReactDOM.render(<div><Float /><XQDropdown trigger={['click']} menu={{ items }}><button type="button" id="t">方案</button></XQDropdown></div>, host); });
	const t = host.querySelector('#t');
	t.focus();
	await click(t);
	await flush(30);
	await esc(t);
	await flush(30);
	expect([openMenus().length, layerClosed.length]).toEqual([0, 0]);
	await esc(t);
	expect(layerClosed.length).toBe(1);
});

test('🔴 调用方受控、在抽屉里:Esc 收到 onOpenChange(false)、抽屉不关;老式 overlay 菜单点了也收起', async ()=>{
	const changes = [];
	const closed = [];
	function Controlled(){
		const [open, setOpen] = React.useState(false);
		return <XQDropdown trigger={['click']} open={open} onOpenChange={(v)=>{ changes.push(v); setOpen(v); }} menu={{ items }}><button type="button" id="c">受控</button></XQDropdown>;
	}
	await act(async ()=>{ ReactDOM.render(<Drawer open title="x" onClose={()=>closed.push(1)}><Controlled /><XQDropdown trigger={['click']} overlay={<Menu items={items} />}><button type="button" id="o">老式</button></XQDropdown></Drawer>, host); });
	await flush(30);
	const c = document.querySelector('#c');
	c.focus();
	await click(c);
	await flush(30);
	await esc(c);
	await flush(30);
	expect(changes).toEqual([true, false]);
	expect(closed.length).toBe(0);
	const o = document.querySelector('#o');
	await click(o);
	await flush(30);
	await click(openMenus()[0].querySelector('.ant-dropdown-menu-item'));
	await flush(30);
	expect(openMenus().length).toBe(0);
});

const SRC = path.resolve(__dirname, '..', '..', '..');
function walk(dir, out){
	fs.readdirSync(dir, { withFileTypes: true }).forEach((e)=>{
		const p = path.join(dir, e.name);
		if(e.isDirectory()){ if(!['__tests__', 'node_modules'].includes(e.name) && !e.name.startsWith('.umi')){ walk(p, out); } return; }
		if(/\.jsx?$/.test(e.name)){ out.push(p); }
	});
	return out;
}
test('🔴 全站下拉菜单一律走 XQDropdown(只有统一件自己从 antd 取 Dropdown)', ()=>{
	const offenders = walk(SRC, []).filter((p)=>{
		if(p.endsWith(`${path.sep}XQDropdown.js`)){ return false; }
		const s = fs.readFileSync(p, 'utf8');
		return /import\s*\{[^}]*\bDropdown\b[^}]*\}\s*from\s*['"]antd['"]/.test(s) || /from\s*['"]antd\/(es|lib)\/dropdown['"]/.test(s);
	}).map((p)=>path.relative(SRC, p));
	expect(offenders).toEqual([]);
});
