// 全站确认气泡统一件 XQPopconfirm:每次打开焦点都落「取消」、Tab 在气泡里打转、关后焦点交回、Esc 只关气泡、
// 不可聚焦的触发控件补成键盘打得开;另锁全站不再直接用 antd 的 Popconfirm(新写一处直接用的,这里当场红)
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import fs from 'fs';
import path from 'path';
import { Modal } from 'antd';
import { XQPopconfirm } from '..';

if(!window.matchMedia){
	window.matchMedia = (q)=>({ matches: false, media: q, onchange: null, addListener: ()=>{}, removeListener: ()=>{}, addEventListener: ()=>{}, removeEventListener: ()=>{}, dispatchEvent: ()=>false });
}
const flush = async (ms = 0)=>{ await act(async ()=>{ await new Promise((r)=>setTimeout(r, ms)); }); };
const click = async (el)=>{ await act(async ()=>{ el.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); };
const key = async (el, k)=>{ await act(async ()=>{ el.dispatchEvent(new KeyboardEvent('keydown', { key: k, keyCode: k === 'Escape' ? 27 : 13, bubbles: true, cancelable: true })); }); };
const popButtons = ()=>{
	const pops = Array.from(document.querySelectorAll('.ant-popover')).filter((p)=>!p.classList.contains('ant-popover-hidden'));
	return pops.length ? Array.from(pops[pops.length - 1].querySelectorAll('.ant-popover-buttons button')) : [];
};

let host;
beforeEach(()=>{ host = document.createElement('div'); document.body.appendChild(host); });
afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = ''; });

test('🔴 每次打开焦点都落「取消」(不只第一次);取消后焦点回触发按钮', async ()=>{
	await act(async ()=>{ ReactDOM.render(<XQPopconfirm title="确定重置?" onConfirm={()=>{}}><button type="button" id="t">重置</button></XQPopconfirm>, host); });
	const t = host.querySelector('#t');
	for(let round = 1; round <= 2; round += 1){
		t.focus();
		await click(t);
		await flush(30);
		const [cancel, ok] = popButtons();
		expect(`${round}:${document.activeElement === cancel}`).toBe(`${round}:true`);
		expect(ok.classList.contains('ant-btn-primary')).toBe(true);   // 取消在前、非主按钮
		await click(cancel);
		await flush(30);
		expect(`${round}:${document.activeElement === t}`).toBe(`${round}:true`);
	}
});

test('🔴 弹窗里:Tab / Shift+Tab 在气泡按钮间打转;焦点在气泡里按 Esc 只关气泡、弹窗还开着;确定后触发控件没了,焦点交给弹窗', async ()=>{
	const closed = [];
	function Demo(){
		const [rows, setRows] = React.useState([1]);
		return (
			<Modal open title="设置" onCancel={()=>closed.push(1)} footer={null}>
				{rows.map((r)=>(
					<XQPopconfirm key={r} title="删掉这一行?" onConfirm={()=>setRows([])}><button type="button" id="del">删除</button></XQPopconfirm>
				))}
				<button type="button" id="other">别的按钮</button>
			</Modal>
		);
	}
	await act(async ()=>{ ReactDOM.render(<Demo />, host); });
	await flush(30);
	const del = document.querySelector('#del');
	del.focus();
	await click(del);
	await flush(30);
	let [cancel, okBtn] = popButtons();
	expect(document.activeElement).toBe(cancel);
	okBtn.focus();
	await act(async ()=>{ okBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', keyCode: 9, bubbles: true, cancelable: true })); });
	expect(document.activeElement).toBe(cancel);   // 最后一个往后 → 回到第一个(不跑到遮罩后面)
	await act(async ()=>{ cancel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', keyCode: 9, shiftKey: true, bubbles: true, cancelable: true })); });
	expect(document.activeElement).toBe(okBtn);    // 第一个往前 → 最后一个
	cancel.focus();
	await key(cancel, 'Escape');
	await flush(30);
	expect(closed.length).toBe(0);                       // 外层弹窗没被连带关掉
	expect(popButtons().length).toBe(0);                 // 气泡关了
	expect(document.activeElement).toBe(del);            // 焦点回触发按钮
	await click(del);
	await flush(30);
	const [, ok] = popButtons();
	await click(ok);
	await flush(30);
	expect(document.querySelector('#del')).toBe(null);
	const wrap = document.querySelector('.ant-modal-wrap');
	expect(wrap.contains(document.activeElement)).toBe(true);   // 不落到 body:还在弹窗里,Tab / Esc 照常
});

test('🔴 焦点掉到 body 时按 Esc(WebKit 里点了气泡说明文字):照样只关气泡、焦点回触发按钮;说明文字排在标题下', async ()=>{
	const closed = [];
	await act(async ()=>{ ReactDOM.render(<Modal open title="设置" onCancel={()=>closed.push(1)} footer={null}><XQPopconfirm title="删除这个方案？" description="删除后无法恢复。"><button type="button" id="t">删除</button></XQPopconfirm></Modal>, host); });
	await flush(30);
	const t = document.querySelector('#t');
	await click(t);
	await flush(30);
	const pop = document.querySelector('.ant-popover:not(.ant-popover-hidden)');
	expect(pop.querySelector('.xq-popconfirm-desc').textContent).toBe('删除后无法恢复。');
	document.activeElement.blur();
	expect(document.activeElement).toBe(document.body);
	await key(document.body, 'Escape');
	await flush(30);
	expect(closed.length).toBe(0);
	expect(popButtons().length).toBe(0);
	expect(document.activeElement).toBe(t);
});

test('焦点已被用户放到别处(点了另一个按钮关掉气泡)不抢回', async ()=>{
	await act(async ()=>{ ReactDOM.render(<div><XQPopconfirm title="确定?"><button type="button" id="t">删</button></XQPopconfirm><button type="button" id="o">别处</button></div>, host); });
	const t = host.querySelector('#t');
	const o = host.querySelector('#o');
	t.focus();
	await click(t);
	await flush(30);
	o.focus();
	await act(async ()=>{ document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); o.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); o.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	await flush(30);
	expect(document.activeElement).toBe(o);
});

test('🔴 不可聚焦的触发控件(无 href 的 <a>)补成 Tab 停得上、回车打得开', async ()=>{
	await act(async ()=>{ ReactDOM.render(<XQPopconfirm title="彻底删除?"><a href={null}>彻底删除</a></XQPopconfirm>, host); });
	const a = host.querySelector('a');
	expect([a.getAttribute('tabindex'), a.getAttribute('role')]).toEqual(['0', 'button']);
	a.focus();
	await key(a, 'Enter');
	await flush(30);
	expect(popButtons().length).toBe(2);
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
test('🔴 全站确认气泡一律走 XQPopconfirm(只有统一件自己从 antd 取 Popconfirm)', ()=>{
	const offenders = walk(SRC, []).filter((p)=>{
		if(p.endsWith(`${path.sep}XQPopconfirm.js`)){ return false; }
		const s = fs.readFileSync(p, 'utf8');
		return /import\s*\{[^}]*\bPopconfirm\b[^}]*\}\s*from\s*['"]antd['"]/.test(s) || /from\s*['"]antd\/(es|lib)\/popconfirm['"]/.test(s);
	}).map((p)=>path.relative(SRC, p));
	expect(offenders).toEqual([]);
});
