// 抽屉关掉后焦点交回打开它的控件:antd 抽屉自己会交回「打开那一刻焦点所在」的元素 —— 锁住这条行为。
// 从下拉菜单打开的抽屉,打开那一刻焦点在菜单项上(收起后看不见,交不回去):调用方要先把焦点放回下拉按钮(页头 focusTrigger)
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { XQDrawer } from '..';

if(!window.matchMedia){
	window.matchMedia = (q)=>({ matches: false, media: q, onchange: null, addListener: ()=>{}, removeListener: ()=>{}, addEventListener: ()=>{}, removeEventListener: ()=>{}, dispatchEvent: ()=>false });
}
const flush = async (ms = 0)=>{ await act(async ()=>{ await new Promise((r)=>setTimeout(r, ms)); }); };

function Harness({ open, onAfter }){
	return (
		<div>
			<button type="button" id="opener">打开</button>
			<XQDrawer open={open} title="抽屉" afterOpenChange={onAfter}><button type="button" id="inside">里面的按钮</button></XQDrawer>
		</div>
	);
}

test('打开时焦点在哪,收起完就交回哪;调用方的 afterOpenChange 照样收到', async ()=>{
	const host = document.createElement('div'); document.body.appendChild(host);
	const seen = [];
	await act(async ()=>{ ReactDOM.render(<Harness open={false} onAfter={(o)=>seen.push(o)} />, host); });
	const opener = host.querySelector('#opener');
	opener.focus();
	await act(async ()=>{ ReactDOM.render(<Harness open onAfter={(o)=>seen.push(o)} />, host); });
	await flush(400);
	const inside = document.querySelector('#inside');
	inside.focus();
	expect(document.activeElement).toBe(inside);
	await act(async ()=>{ ReactDOM.render(<Harness open={false} onAfter={(o)=>seen.push(o)} />, host); });
	await flush(600);
	expect(seen).toContain(false);
	expect(document.activeElement).toBe(opener);
	act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); document.body.innerHTML = '';
});
