// 页头「设置 → AI导出设置」:弹窗件按需载入、是静默件(载不下来只记控制台)。载不下来时必须明说并收回「开着」——
// 不留点了没反应的菜单项,也不让后台重试成功后弹窗过一阵突然弹出。走真页头:点「设置」→ 点菜单项。
jest.mock('../../../utils/lazyBoundary', ()=>{
	const actual = jest.requireActual('../../../utils/lazyBoundary');
	return { ...actual, makeLazyBoundary: (factory, opts)=>{
		if(opts && opts.label === 'AI导出设置'){
			const Dead = ()=>null;
			Dead.preload = ()=>Promise.reject(new Error('chunk load failed'));
			return Dead;
		}
		return actual.makeLazyBoundary(factory, opts);
	} };
});
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { message } from 'antd';
import PageHeader from '../PageHeader';

if(!window.matchMedia){
	window.matchMedia = (q)=>({ matches: false, media: q, onchange: null, addListener: ()=>{}, removeListener: ()=>{}, addEventListener: ()=>{}, removeEventListener: ()=>{}, dispatchEvent: ()=>false });
}
const flush = async ()=>{ await act(async ()=>{ await new Promise((r)=>setTimeout(r, 0)); }); };

test('AI导出设置载不下来:提示一句、不留开着', async ()=>{
	const err = jest.spyOn(message, 'error').mockImplementation(()=>{});
	const host = document.createElement('div'); document.body.appendChild(host);
	await act(async ()=>{ ReactDOM.render(<PageHeader dispatch={()=>{}} currentTab="astrochart" />, host); });
	const settingsBtn = host.querySelector('button[aria-label="设置"]');
	expect(settingsBtn).toBeTruthy();
	await act(async ()=>{ settingsBtn.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	await flush();
	const item = Array.from(document.querySelectorAll('.ant-dropdown-menu-item')).find((x)=>(x.textContent || '').indexOf('AI导出设置') >= 0);
	expect(item).toBeTruthy();
	await act(async ()=>{ item.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
	await flush();
	expect(err).toHaveBeenCalledTimes(1);
	expect(`${err.mock.calls[0][0]}`).toMatch(/AI导出设置.*没能载入/);
	act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove();
	err.mockRestore();
});
