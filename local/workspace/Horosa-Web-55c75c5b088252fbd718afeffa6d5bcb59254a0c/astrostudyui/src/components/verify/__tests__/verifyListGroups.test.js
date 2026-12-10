// 验证页左栏按结论分组:「显著支持」与「未见反例」不并组(两种问法的支持不是一回事),每条只落一组,认不出的落「未判」
import { CLAIM_GROUPS, claimGroup } from '../VerifyList';

const ran = (statements, extra)=>({ lastRun: { statements, ...(extra || {}) } });

describe('verify list groups', ()=>{
	test('四组、次序固定,显著支持与未见反例各自一组', ()=>{
		expect(CLAIM_GROUPS.map((g)=>g.label)).toEqual(['显著支持', '未见反例', '未支持', '未判']);
		const keys = CLAIM_GROUPS.map((g)=>g.has).reduce((a, b)=>a.concat(b), []);
		expect(new Set(keys).size).toBe(keys.length);
	});

	test('结论键 → 组', ()=>{
		expect(claimGroup(ran([{ kind: 'association', verdict: 'holds' }]))).toBe('holds');
		expect(claimGroup(ran([{ kind: 'implication', verdict: 'holds' }]))).toBe('unrefuted');
		expect(claimGroup(ran([{ kind: 'implication', verdict: 'refuted' }]))).toBe('fail');
		expect(claimGroup(ran([{ kind: 'association', verdict: 'holds' }], { trial: true }))).toBe('open');
		expect(claimGroup({})).toBe('open');
	});
});
