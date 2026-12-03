// 分包加载失败后的重试:
//   · 接线模块(不是组件)走 importWithRetry:失败按间隔再试,成功即止;都失败才把最后一次的错误交出去;
//   · 静默小部件(任务中心铃铛这类浮在角落的)走 makeLazyBoundary({ silent: true }):失败时不占位、不出错误卡,到点自己再试,
//     每次重试换一个新的 React.lazy(旧的已经把失败钉死)。
import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import fs from 'fs';
import path from 'path';
import { importWithRetry, makeLazyBoundary, LAZY_RETRY_DELAYS } from '../lazyBoundary';

const flush = async ()=>{ for(let i = 0; i < 6; i++){ await Promise.resolve(); } };

describe('importWithRetry', ()=>{
	beforeEach(()=>{ jest.useFakeTimers(); });
	afterEach(()=>{ jest.useRealTimers(); });

	test('🔴 头两次失败、第三次成功:按间隔再试,拿到模块;成功之后不再调用', async ()=>{
		let n = 0;
		const factory = jest.fn(()=>{ n += 1; return n < 3 ? Promise.reject(new Error(`ChunkLoadError ${n}`)) : Promise.resolve({ ok: n }); });
		let got = null; let err = null;
		importWithRetry(factory).then((m)=>{ got = m; }, (e)=>{ err = e; });
		await flush();
		expect(factory).toHaveBeenCalledTimes(1);
		jest.advanceTimersByTime(LAZY_RETRY_DELAYS[0] - 1); await flush();
		expect(factory).toHaveBeenCalledTimes(1);          // 没到点不抢跑
		jest.advanceTimersByTime(1); await flush();
		expect(factory).toHaveBeenCalledTimes(2);
		jest.advanceTimersByTime(LAZY_RETRY_DELAYS[1]); await flush();
		expect(factory).toHaveBeenCalledTimes(3);
		expect(got).toEqual({ ok: 3 }); expect(err).toBe(null);
		jest.advanceTimersByTime(600000); await flush();
		expect(factory).toHaveBeenCalledTimes(3);
	});

	test('🔴 一直失败:试满 1 + 重试次数后把最后一次的错误交出去(不无限重试)', async ()=>{
		let n = 0;
		const factory = jest.fn(()=>{ n += 1; return Promise.reject(new Error(`第 ${n} 次`)); });
		let err = null;
		importWithRetry(factory).catch((e)=>{ err = e; });
		await flush();
		for(const d of LAZY_RETRY_DELAYS){ jest.advanceTimersByTime(d); await flush(); }
		expect(factory).toHaveBeenCalledTimes(1 + LAZY_RETRY_DELAYS.length);
		expect(err && err.message).toBe(`第 ${1 + LAZY_RETRY_DELAYS.length} 次`);
	});

	test('第一次就成功:不设任何定时器;工厂同步抛错也按失败重试', async ()=>{
		const ok = jest.fn(()=>Promise.resolve({ a: 1 }));
		await expect(importWithRetry(ok)).resolves.toEqual({ a: 1 });
		expect(jest.getTimerCount()).toBe(0);
		let n = 0;
		const thrower = jest.fn(()=>{ n += 1; if(n === 1){ throw new Error('同步抛'); } return { b: 2 }; });
		let got = null;
		importWithRetry(thrower, [50]).then((m)=>{ got = m; });
		await flush(); jest.advanceTimersByTime(50); await flush();
		expect(got).toEqual({ b: 2 });
	});
});

describe('静默懒边界失败后自己再试', ()=>{
	let host;
	beforeEach(()=>{ jest.useFakeTimers(); host = document.createElement('div'); document.body.appendChild(host); jest.spyOn(console, 'warn').mockImplementation(()=>{}); jest.spyOn(console, 'error').mockImplementation(()=>{}); });
	afterEach(()=>{ act(()=>{ ReactDOM.unmountComponentAtNode(host); }); host.remove(); jest.useRealTimers(); jest.restoreAllMocks(); });

	test('🔴 第一次拉包失败:不占位、不出错误卡;到点换新的加载再试,成功后把小部件渲染出来', async ()=>{
		let n = 0;
		const factory = jest.fn(()=>{ n += 1; return n === 1 ? Promise.reject(new Error('ChunkLoadError')) : Promise.resolve({ default: ()=>React.createElement('span', { id: 'bell' }, '铃') }); });
		const Bell = makeLazyBoundary(factory, { label: '任务中心', silent: true });
		await act(async ()=>{ ReactDOM.render(React.createElement(Bell), host); await flush(); });
		await act(async ()=>{ await flush(); });
		expect(host.innerHTML).toBe('');                      // 失败:什么都不画
		expect(factory).toHaveBeenCalledTimes(1);
		await act(async ()=>{ jest.advanceTimersByTime(LAZY_RETRY_DELAYS[0]); await flush(); });
		await act(async ()=>{ await flush(); });
		expect(factory).toHaveBeenCalledTimes(2);
		expect(host.querySelector('#bell')).not.toBe(null);
	});

	test('卸载时清掉待重试的定时器(不在卸载后的组件上 setState)', async ()=>{
		const factory = jest.fn(()=>Promise.reject(new Error('ChunkLoadError')));
		const Bell = makeLazyBoundary(factory, { label: '任务中心', silent: true });
		await act(async ()=>{ ReactDOM.render(React.createElement(Bell), host); await flush(); });
		await act(async ()=>{ await flush(); });
		const before = jest.getTimerCount();
		expect(before).toBeGreaterThanOrEqual(1);
		act(()=>{ ReactDOM.unmountComponentAtNode(host); });
		expect(jest.getTimerCount()).toBe(before - 1);          // 少掉的正是那个待重试的定时器
		await act(async ()=>{ jest.advanceTimersByTime(600000); await flush(); });
		expect(factory).toHaveBeenCalledTimes(1);                // 卸载后不再去拉
	});

	test('接线:布局层的 AI 助手接线模块经 importWithRetry 加载;任务中心铃铛是静默懒边界', ()=>{
		const src = fs.readFileSync(path.resolve(__dirname, '../../layouts/app.js'), 'utf8');
		expect(src).toMatch(/importWithRetry\(\(\)=>import\(\/\* webpackChunkName: "agent-boot" \*\/ '\.\.\/utils\/aiAgent\/boot'\)\)\.then\(/);
		expect(src).toMatch(/const TaskCenterBell = makeLazyBoundary\([^\n]*silent: true \}\);/);
	});
});
