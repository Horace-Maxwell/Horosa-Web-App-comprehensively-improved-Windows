import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import fs from 'fs';
import path from 'path';
import { captureBootSplashHtml, BootRouteLoadingView } from '../BootRouteLoading';

// horosa_boot_route_loading_v1(Windows overlay 用例):页面代码块载入期间的占位 = 启动骨架本身,不是一行裸的「loading...」。

function docWithSplash(){
	const doc = document.implementation.createHTMLDocument('t');
	doc.body.innerHTML = '<div id="root"><!-- c --><div id="horosa-boot-splash" class="horosa-sg"><div class="horosa-sg-art"><svg><path d="M0 0L1 1"/></svg></div><h1>正在打开星阙</h1></div>'
		+ '<style>.horosa-sg{position:fixed}</style><script>window.__ran = 1;</script></div>';
	return doc;
}

describe('页面代码块载入期间的占位画面', ()=>{
	it('模板里有启动骨架:原样记下(仪器 / 样式都在),脚本不带', ()=>{
		const html = captureBootSplashHtml(docWithSplash());
		expect(html).toContain('id="horosa-boot-splash"');
		expect(html).toContain('<path d="M0 0L1 1"');
		expect(html).toContain('<style>.horosa-sg{position:fixed}</style>');
		expect(html).not.toContain('<script');
	});

	it('模板里没有启动骨架:什么都不记、什么都不画', ()=>{
		const doc = document.implementation.createHTMLDocument('t');
		doc.body.innerHTML = '<div id="root"></div>';
		expect(captureBootSplashHtml(doc)).toBe('');
		const host = document.createElement('div');
		act(()=>{ ReactDOM.render(<BootRouteLoadingView html="" />, host); });
		expect(host.innerHTML).toBe('');
		ReactDOM.unmountComponentAtNode(host);
	});

	it('占位照原样把骨架画回去,不出现「loading...」', ()=>{
		const html = captureBootSplashHtml(docWithSplash());
		const host = document.createElement('div');
		act(()=>{ ReactDOM.render(<BootRouteLoadingView html={html} />, host); });
		expect(host.querySelector('#horosa-boot-splash')).toBeTruthy();
		expect(host.querySelector('#horosa-boot-splash svg path')).toBeTruthy();
		expect(host.textContent).not.toMatch(/loading/i);
		ReactDOM.unmountComponentAtNode(host);
	});

	it('构建配置把页面代码块的占位指到本组件;真模板里确有启动骨架', ()=>{
		const ui = path.resolve(__dirname, '../../../..');
		expect(fs.readFileSync(path.join(ui, '.umirc.js'), 'utf8')).toContain("dynamicImport: { loading: '@/components/common/BootRouteLoading' },");
		expect(fs.readFileSync(path.join(ui, 'src/pages/document.ejs'), 'utf8')).toContain('<div id="horosa-boot-splash"');
	});
});
