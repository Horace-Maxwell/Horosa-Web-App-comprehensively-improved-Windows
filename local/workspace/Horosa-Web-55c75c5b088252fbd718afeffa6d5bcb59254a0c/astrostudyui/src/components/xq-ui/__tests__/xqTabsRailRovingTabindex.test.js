// 右侧页签列只占一个 Tab 停点(当前页签;WAI-ARIA APG《Tabs》),其余页签用方向键 / Home / End 走到
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { XQTabs } from '../index';

global.React = React;

it('只有当前页签 tabIndex=0;↓ / End 把焦点移过去', async ()=>{
	const host = document.createElement('div');
	document.body.appendChild(host);
	const items = [{ key: 'a', label: '甲' }, { key: 'b', label: '乙' }, { key: 'c', label: '丙' }];
	await act(async ()=>{ ReactDOM.render(<XQTabs tabPosition="right" activeKey="b" items={items} />, host); });
	const btns = Array.from(host.querySelectorAll('.xq-tab-rail .ant-tabs-tab-btn'));
	expect(btns.map((b)=>b.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
	btns[1].focus();
	await act(async ()=>{ btns[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); });
	expect(document.activeElement).toBe(btns[2]);
	await act(async ()=>{ btns[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })); });
	expect(document.activeElement).toBe(btns[0]);
	ReactDOM.unmountComponentAtNode(host);
});
