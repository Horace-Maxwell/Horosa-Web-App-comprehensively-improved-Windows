// 搜索钮读屏名是中文「搜索」(antd 图标自带英文「search」)
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import { XQSearch } from '../index';

it('只有图标的搜索钮补上中文名,图标不重复念', async ()=>{
	const host = document.createElement('div');
	document.body.appendChild(host);
	await act(async ()=>{ ReactDOM.render(<XQSearch placeholder="找书" />, host); });
	const btn = host.querySelector('.ant-input-search-button');
	expect(btn.getAttribute('aria-label')).toBe('搜索');
	const icon = btn.querySelector('[role="img"]');
	if(icon){ expect(icon.getAttribute('aria-hidden')).toBe('true'); }
	ReactDOM.unmountComponentAtNode(host);
});
