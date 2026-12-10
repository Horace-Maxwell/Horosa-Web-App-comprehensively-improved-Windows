// 证据链:裁决那一行的白话与检验那一步一致(显著但没到要求的倍数 / Holm 逐步校正在前一条就停了 / 真的不显著);
// 前提编号只在这次结果用的就是中栏现在那条命题时标;校正按带检验的命题条数判(「是否全都」不算);检验没过门槛圆点不是绿的。
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import VerifyResults from '../VerifyResults';

const assoc = (extra = {})=>({ id: 's1', kind: 'association', verdict: 'holds', significant: true, p: '1.0000000e-04', threshold: '1.0000000e-02', params: { alternative: 'greater', alpha: '0.01', minCases: 30, minSupport: 5 },
	table: { featureAndLabel: 20, featureOnly: 10, labelOnly: 10, neither: 20 }, rateWithFeature: '0.666667', rateWithoutFeature: '0.333333', n: 60, unknown: 0, ...extra });
const impl = (extra = {})=>({ id: 's2', kind: 'implication', verdict: 'holds', support: 12, counterexamples: 0, ...extra });
const html = (statements, extra = {}, props = {})=>renderToStaticMarkup(<VerifyResults run={{ at: 1, mode: 'app', cases: 60, correction: 'bonferroni', statements, ...extra }} {...props} />);
const endLine = (h)=>{ const m = /<li class="is-end">([\s\S]*?)<\/li>/.exec(h); return m ? m[1].replace(/<[^>]+>/g, '') : ''; };

describe('裁决的白话', ()=>{
	test('显著但没到命题要求的倍数:不说「不显著」', ()=>{
		const h = html([assoc({ verdict: 'not_supported', significant: true, liftOk: false })]);
		expect(endLine(h)).toContain('统计上显著,但没到命题要求的倍数');
		expect(endLine(h)).not.toContain('不显著');
	});
	test('Holm 逐步校正在前一条就停了:照实写', ()=>{
		const h = html([assoc({ verdict: 'not_supported', significant: false, p: '5.0000000e-03' })], { correction: 'holm', hints: { s1: { sequentialStop: true } } });
		expect(endLine(h)).toContain('逐步校正');
		expect(endLine(h)).not.toContain('不显著');
	});
	test('真的不显著:「不显著 —— 说明不了有没有关系」', ()=>{
		const h = html([assoc({ verdict: 'not_supported', significant: false, p: '0.4', rateWithFeature: '0.4', rateWithoutFeature: '0.35' })]);
		expect(endLine(h)).toContain('不显著');
	});
});

describe('前提编号', ()=>{
	test('这次结果用的就是中栏那条命题:标编号(起盘用到 P1 与 P5)', ()=>{
		const h = html([assoc()], {}, { refsFor: 's1' });
		expect(h).toContain('用到前提 </span>P1 P5');
		expect(h).toContain('P6');
	});
	test('没给 refsFor(旧版 / 没存下的那次)、命题改过以后的旧结果、别的命题:一律不标', ()=>{
		expect(html([assoc()])).not.toContain('用到前提');
		expect(html([assoc()], {}, { refsFor: 's1', stale: true })).not.toContain('用到前提');
		expect(html([assoc()], {}, { refsFor: 's9' })).not.toContain('用到前提');
		expect(html([assoc()], {}, { refsFor: 's1', readonly: true })).not.toContain('用到前提');
	});
});

describe('检验那一步', ()=>{
	test('校正只在带检验的命题不止一条时写;「是否全都」不算条数', ()=>{
		expect(html([assoc(), impl()])).not.toContain('条一起判');
		expect(html([assoc(), assoc({ id: 's3' })])).toContain('2 条一起判');
	});
	test('p 没过门槛:圆点不是绿的(不读成「检验通过」)', ()=>{
		const h = html([assoc({ verdict: 'not_supported', significant: false, p: '0.4' })]);
		expect(h).toMatch(/<li class="is-muted"><span class="verify-chain-dot"[^>]*>\d+<\/span><b class="verify-chain-k">检验/);
		expect(html([assoc()])).toMatch(/<li class="is-ok"><span class="verify-chain-dot"[^>]*>\d+<\/span><b class="verify-chain-k">检验/);
	});
	test('判据都有是有否:只说没看出明显写偏,不说「判据没写偏」', ()=>{
		const h = html([assoc({ names: { cond: '条件', result: '结果' } })], { definitions: [{ name: '条件', yes: 30, no: 30 }, { name: '结果', yes: 30, no: 30 }] });
		expect(h).toContain('没看出明显写偏');
		expect(h).not.toContain('判据没写偏');
	});
});
