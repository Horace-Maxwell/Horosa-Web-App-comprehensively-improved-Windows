// 「占几成」的区间:把内核同一个精确二项检验倒过来求、水平与结论同一档 —— 区间不含对照比例 ⇔ 判「显著」。
// 扫 n ≤ 200 的每一个 k、三个方向、两档门槛、两个对照比例:一处都不许打架
import * as K from '../../../headless/verifyKernel';
import { rateInterval, settleInterval, pctNear } from '../verify/verifyStats';

const excludes = (iv, alt, p0)=>(alt === 'greater' ? p0 < iv.lo : (alt === 'less' ? p0 > iv.hi : (p0 < iv.lo || p0 > iv.hi)));

test('单侧就是 Clopper–Pearson 精确界:5/10 的 95% 区间 0.1871–0.8129(通行统计软件同值)', ()=>{
	const lo = rateInterval(5, 10, 'greater', 0.025).lo;
	const hi = rateInterval(5, 10, 'less', 0.025).hi;
	expect(lo).toBeCloseTo(0.187086, 5);
	expect(hi).toBeCloseTo(0.812914, 5);
	expect(rateInterval(5, 10, 'greater', 0.025).level).toBeCloseTo(0.95, 12);
	expect(rateInterval(5, 10, 'two-sided', 0.05).level).toBeCloseTo(0.95, 12);
	expect(rateInterval(3, 0, 'greater', 0.05)).toBe(null);
});

test('🔴 区间与裁决不打架:n ≤ 200 全扫(单侧 / 双侧 × α 0.05 / 0.01 × p0 1/2 / 1/12)', ()=>{
	let checks = 0; let contradictions = 0; let ties = 0;
	const bad = [];
	['greater', 'less', 'two-sided'].forEach((alt)=>{
		['0.05', '0.01'].forEach((a)=>{
			const [an, ad] = K.parseRational(a);
			for(let n = 1; n <= 200; n += 1){
				for(let k = 0; k <= n; k += 1){
					const raw = rateInterval(k, n, alt, Number(a));
					[['1/2', 0.5], ['1/12', 1 / 12]].forEach(([p0t, p0])=>{
						const [r, s] = K.parseRational(p0t);
						const pe = K.binomialExact(k, n, r, s, alt);
						const significant = K.ratCmp(pe.num, pe.den, an, ad) <= 0;
						const iv = settleInterval(raw, alt, p0, significant);
						checks += 1;
						if(iv.tie){ ties += 1; }
						if(!iv.tie && excludes(iv, alt, p0) !== significant){ contradictions += 1; if(bad.length < 5){ bad.push(`${alt} α${a} ${k}/${n} p0=${p0t}`); } }
					});
				}
			}
		});
	});
	expect(bad).toEqual([]);
	expect(contradictions).toBe(0);
	// 要靠「以精确裁决为准」补上的只是极少数(双侧接受域有缺口、浮点贴着门槛)
	expect(ties / checks).toBeLessThan(1e-4);
}, 180000);

test('区间端点贴着对照比例时多写几位,看得出谁大谁小', ()=>{
	expect(pctNear(0.20049, 0.2)).toBe('20.05%');
	expect(pctNear(0.25, 0.2)).toBe('25.0%');
});
