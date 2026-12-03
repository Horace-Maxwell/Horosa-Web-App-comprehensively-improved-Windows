// 太玄 / 荆诀左栏「按起课时间推出的种子」那一句只在框里的种子真是按起课时间推出的那个数时出
// (AI 按起课时间建的事盘载回时);真随机记录(tr1-…)、手填的、空的都不出 —— 此前那一句常驻,只在载入 AI 事盘时才有用。
import React from 'react';
import TaiXuanMain, { taixuanTimeSeed } from '../TaiXuanMain';
import JingJueMain, { jingjueTimeSeed } from '../../jingjue/JingJueMain';

global.React = global.React || React;
const fmt = (s)=>({ format: ()=>s });
const fields = { date: { value: fmt('2026-05-01') }, time: { value: fmt('10:00:00') } };

[['太玄', TaiXuanMain, taixuanTimeSeed], ['荆诀', JingJueMain, jingjueTimeSeed]].forEach(([name, Comp, timeSeed])=>{
	test(`${name}:按起课时间推出的种子 → 出说明;真随机记录 / 手填别的数 / 空 → 不出`, ()=>{
		const derived = `${timeSeed(fields)}`;
		expect(derived).toMatch(/^\d+$/);
		const check = (seed)=>Comp.prototype.seedIsTimeDerived.call({ state: { seed }, props: { fields } });
		expect(check(derived)).toBe(true);
		expect(check(Number(derived))).toBe(true);
		expect(check('tr1-abcdef0123')).toBe(false);
		expect(check('12345')).toBe(false);
		expect(check('')).toBe(false);
		expect(check(undefined)).toBe(false);
		expect(Comp.prototype.seedIsTimeDerived.call({ state: { seed: derived }, props: {} })).toBe(false);   // 没有起课时间
	});
});
