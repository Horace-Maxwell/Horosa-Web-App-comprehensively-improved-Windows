// 验证页「只供看」的效应量与区间(不进裁决;裁决只认内核的精确检验)。浮点运算,按四格表现算,不依赖起盘正文。
//
// 依据:
//   · 风险比(两组比例之比)与 Katz 对数区间。
//     零格:只有分子格(a 或 c)为 0 时才各格加 0.5(Katz 标准误只需 a、c > 0);两组都没有结果 = 无法估计,不画
//     —— 同系统综述处理稀有事件的通行做法:两组都无事件的研究不纳入。
//   · 分层合并:Mantel–Haenszel 合并风险比;方差用 Greenland–Robins 公式。按出生年代分层,用来看「年代」这个混杂(出生年代同时影响盘面与生平记载的完整度)。
//   · 偶然时的分布:固定四格表行和、列和时,「有前件且结果是」的人数服从超几何分布 —— 这正是费希尔精确检验的零分布
//     (分类数据的精确推断);这里精确算出它的均值与 2.5% / 97.5% 分位,
//     不用随机打乱(随机打乱只是它的蒙特卡洛近似)。
//   · 零反例的上界:n 例里一例反例都没有时,反例率单侧 95% 上界 = 1 − 0.05^(1/n)(约 3/n,「三定律」)。

const Z95 = 1.959963984540054;

// 风险比 = (a/(a+b)) / (c/(c+d));a = 有前件且结果是、b = 有前件结果否、c = 没前件结果是、d = 没前件结果否
export function riskRatio(a, b, c, d){
	const n1 = a + b; const n0 = c + d;
	if(!n1 || !n0){ return { estimable: false, reason: 'group', n: n1 + n0 }; }
	if(!a && !c){ return { estimable: false, reason: 'no-events', n: n1 + n0 }; }
	const corrected = !a || !c;
	const A = corrected ? a + 0.5 : a; const B = corrected ? b + 0.5 : b; const C = corrected ? c + 0.5 : c; const D = corrected ? d + 0.5 : d;
	const rr = (A / (A + B)) / (C / (C + D));
	const se = Math.sqrt(Math.max(0, 1 / A - 1 / (A + B) + 1 / C - 1 / (C + D)));
	return { estimable: true, rr, lo: Math.exp(Math.log(rr) - Z95 * se), hi: Math.exp(Math.log(rr) + Z95 * se), corrected, n: n1 + n0 };
}

// 分层合并的风险比(Mantel–Haenszel)与 Greenland–Robins 区间;strata = [[a, b, c, d], …]
export function mantelHaenszelRR(strata){
	let num = 0; let den = 0; let v = 0; let used = 0; let n = 0;
	(strata || []).forEach(([a, b, c, d])=>{
		const n1 = a + b; const n0 = c + d; const t = n1 + n0;
		if(!n1 || !n0 || t < 2){ return; }   // 一层里只有一组的,对比较没有信息
		used += 1; n += t;
		num += (a * n0) / t;
		den += (c * n1) / t;
		v += ((n1 * n0 * (a + c)) - (a * c * t)) / (t * t);
	});
	if(!used || num <= 0 || den <= 0){ return { estimable: false, strata: used, n }; }
	const rr = num / den;
	const se = Math.sqrt(Math.max(0, v / (num * den)));
	return { estimable: true, rr, lo: Math.exp(Math.log(rr) - Z95 * se), hi: Math.exp(Math.log(rr) + Z95 * se), strata: used, n };
}

// 偶然时「有前件且结果是」的人数分布(超几何,行和列和固定):均值、2.5% / 97.5% 分位,以及实际值在哪
export function hypergeometricNull(a, b, c, d){
	const n1 = a + b; const n0 = c + d; const m = a + c; const n = n1 + n0;
	if(!n1 || !n0 || !m || m === n){ return null; }
	const lo = Math.max(0, m - n0); const hi = Math.min(n1, m);
	// 用对数阶乘算各点概率(n 到几千也不溢出)
	const lf = []; for(let i = 0; i <= n; i += 1){ lf[i] = i ? lf[i - 1] + Math.log(i) : 0; }
	const lc = (N, K)=>lf[N] - lf[K] - lf[N - K];
	const total = lc(n, m);
	const pmf = [];
	for(let k = lo; k <= hi; k += 1){ pmf.push({ k, p: Math.exp(lc(n1, k) + lc(n0, m - k) - total) }); }
	let acc = 0; let q025 = lo; let q975 = hi; let f025 = false; let f975 = false;
	pmf.forEach((x)=>{ acc += x.p; if(!f025 && acc >= 0.025){ q025 = x.k; f025 = true; } if(!f975 && acc >= 0.975){ q975 = x.k; f975 = true; } });
	const mean = (n1 * m) / n;
	return { n1, mean, q025, q975, actual: a, rateActual: a / n1, rateMean: mean / n1, rate025: q025 / n1, rate975: q975 / n1, pmf };
}

// 若纯属偶然,「有前件且结果是」的人数落在哪些值上不会被判成「支持」(接受域)—— 按命题的检验方向与这一条实际用的门槛
// (α,多条命题时是校正后的门槛)算,与费希尔精确检验同一个判法:
//   greater:P(X ≥ k) > 门槛;less:P(X ≤ k) > 门槛;two-sided:概率不大于 P(X = k) 的各取值之和 > 门槛(相对容差 1e-7,与通行统计软件的费希尔精确检验同)。
// 超几何是单峰的,接受域是一段连续的取值 [loK, hiK];落在里面的机会至少是 1 − 门槛。
// 浮点只供画图;裁决仍只认内核的精确分数(两者只在 p 恰贴着门槛时可能差一格,界面那时照内核说)。
export function nullAcceptance(a, b, c, d, alternative, threshold){
	const nd = hypergeometricNull(a, b, c, d);
	const thr = Number(threshold);
	if(!nd || !(thr > 0 && thr < 1)){ return null; }
	const pmf = nd.pmf;
	const right = new Array(pmf.length); const left = new Array(pmf.length);
	let acc = 0; for(let i = pmf.length - 1; i >= 0; i -= 1){ acc += pmf[i].p; right[i] = acc; }
	acc = 0; for(let i = 0; i < pmf.length; i += 1){ acc += pmf[i].p; left[i] = acc; }
	const two = (i)=>{ const lim = pmf[i].p * (1 + 1e-7); let s = 0; pmf.forEach((x)=>{ if(x.p <= lim){ s += x.p; } }); return s; };
	const pOf = (i)=>(alternative === 'greater' ? right[i] : (alternative === 'less' ? left[i] : two(i)));
	let lo = -1; let hi = -1;
	for(let i = 0; i < pmf.length; i += 1){ if(pOf(i) > thr){ if(lo < 0){ lo = i; } hi = i; } }
	if(lo < 0){ return null; }
	const n1 = nd.n1;
	return { loK: pmf[lo].k, hiK: pmf[hi].k, rateLo: pmf[lo].k / n1, rateHi: pmf[hi].k / n1, level: 1 - thr, n1, actual: a, outside: a < pmf[lo].k || a > pmf[hi].k };
}

// 「至少几成的机会」写成百分数(99%、99.5%、99.75%):不写多余的零
export function levelText(level){ const v = Number(level); return Number.isFinite(v) ? `${Number((v * 100).toPrecision(4))}%` : '—'; }

// 零反例时反例率的单侧 95% 上界
export function zeroCountUpper95(n){ return n > 0 ? 1 - Math.pow(0.05, 1 / n) : 1; }

// 标准正态分布的分位数(Acklam 有理逼近,|误差| < 1.2e-9):算样本量用
export function normalQuantile(p){
	if(!(p > 0 && p < 1)){ return NaN; }
	const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.383577518672690e2, -3.066479806614716e1, 2.506628277459239];
	const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
	const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
	const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
	const lo = 0.02425; const hi = 1 - lo;
	if(p < lo){ const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
	if(p > hi){ const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
	const q = p - 0.5; const r = q * q;
	return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

// 两组比例要差到 p1 对 p0 这么多、判得出来(把握 power,门槛 alpha;单侧 / 双侧),大约每组要几人。
// 正态近似的两比例样本量公式(通行公式,未做连续性校正)。
// 只用于命题里事先写明的效应(「至少多少倍」)—— 不拿这次观测到的差距倒推「人够不够」:那是事后功效,
// 不显著时几乎总说「人不够」,还会诱人加人再跑直到显著。
export function twoProportionSampleSize(p1, p0, alpha, alternative, power = 0.8){
	if(!(p1 >= 0 && p1 <= 1 && p0 >= 0 && p0 <= 1) || p1 === p0){ return null; }
	const a = Number(alpha) > 0 ? Number(alpha) : 0.01;
	const za = normalQuantile(1 - (alternative === 'two-sided' ? a / 2 : a));
	const zb = normalQuantile(power);
	const pbar = (p1 + p0) / 2;
	const num = za * Math.sqrt(2 * pbar * (1 - pbar)) + zb * Math.sqrt(p1 * (1 - p1) + p0 * (1 - p0));
	const n = Math.ceil((num * num) / ((p1 - p0) * (p1 - p0)));
	return Number.isFinite(n) && n > 0 ? n : null;
}

// ── 比例的区间:把这条命题用的同一个精确二项检验倒过来求 ──
// 区间 = 这一档门槛(多条命题时是校正后的门槛)下,检验不会拒绝的那些对照比例:区间不含对照比例 ⇔ 判「显著」,两者不会打架。
//   · 单侧(更高 / 更低):Clopper–Pearson 精确界。每一侧用门槛 α′,
//     合起来是 1 − 2α′ 的区间;「更高」只看下沿(下沿高过对照比例 ⇔ 显著),「更低」只看上沿;
//   · 双侧:内核的双侧检验是「概率不大于观测值那一格的全部取值」(Sterne 双侧检验;通行统计软件二项检验的 p 值同此),
//     它的接受域在个别 (k, n) 上不连成一段(已知的接受域不连续问题),中央 Clopper–Pearson 区间与它不对偶
//     (会出现「显著不同」而区间仍含对照比例)。这里取接受域的外沿,水平 1 − α′;
//   · 在这条命题自己的对照比例上,以内核的精确裁决为准(浮点贴着门槛、接受域有缺口这两种极少的情形):回 tie = true,界面照实写。
// 尾部概率用正则化不完全贝塔函数算(P(X ≥ k) = I_p(k, n − k + 1)),n 到几千也快。
// 热循环里用的数学函数取成模块内常量(不在每一步查全局的 Math:测试环境的沙箱里查全局很慢)
const { log: mLog, exp: mExp, abs: mAbs, floor: mFloor, min: mMin, max: mMax, sin: mSin, PI: M_PI } = Math;
const LN_FACT = [0];
function lnFact(n){ for(let i = LN_FACT.length; i <= n; i += 1){ LN_FACT[i] = LN_FACT[i - 1] + mLog(i); } return LN_FACT[n]; }
function lnGamma(z){
	const g = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
	if(z < 0.5){ return mLog(M_PI / mSin(M_PI * z)) - lnGamma(1 - z); }
	let x = 0.99999999999980993; const zz = z - 1;
	for(let i = 0; i < 8; i += 1){ x += g[i] / (zz + i + 1); }
	const t = zz + 7.5;
	return 0.5 * mLog(2 * M_PI) + (zz + 0.5) * mLog(t) - t + mLog(x);
}
function betaCf(a, b, x){
	const TINY = 1e-300; let c = 1; let d = 1 - ((a + b) * x) / (a + 1);
	if(mAbs(d) < TINY){ d = TINY; }
	d = 1 / d; let h = d;
	for(let m = 1; m <= 500; m += 1){
		const m2 = 2 * m;
		let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
		d = 1 + aa * d; if(mAbs(d) < TINY){ d = TINY; } c = 1 + aa / c; if(mAbs(c) < TINY){ c = TINY; } d = 1 / d; h *= d * c;
		aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
		d = 1 + aa * d; if(mAbs(d) < TINY){ d = TINY; } c = 1 + aa / c; if(mAbs(c) < TINY){ c = TINY; } d = 1 / d;
		const del = d * c; h *= del;
		if(mAbs(del - 1) < 1e-15){ break; }
	}
	return h;
}
// 正则化不完全贝塔 I_x(a, b)
function ibeta(a, b, x){
	if(x <= 0){ return 0; }
	if(x >= 1){ return 1; }
	const lbt = lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * mLog(x) + b * mLog(1 - x);
	return x < (a + 1) / (a + b + 2) ? mExp(lbt) * betaCf(a, b, x) / a : 1 - mExp(lbt) * betaCf(b, a, 1 - x) / b;
}
const binomUpper = (k, n, p)=>(k <= 0 ? 1 : (k > n ? 0 : ibeta(k, n - k + 1, p)));      // P(X ≥ k)
const binomLower = (k, n, p)=>(k >= n ? 1 : (k < 0 ? 0 : 1 - ibeta(k + 1, n - k, p)));  // P(X ≤ k)
const lnPmf = (x, n, p)=>lnFact(n) - lnFact(x) - lnFact(n - x) + x * mLog(p) + (n - x) * mLog(1 - p);
// 双侧 p(概率不大于 P(X = k) 的全部取值之和):分布单峰,另一侧从峰往外二分找「不大于」的起点
function binomTwoSided(k, n, p){
	if(p <= 0){ return k === 0 ? 1 : 0; }
	if(p >= 1){ return k === n ? 1 : 0; }
	const lk = lnPmf(k, n, p) + 1e-9;   // 精确相等(如 p = 1/2 时左右对称的两格)在浮点里差最后几位:按相等算
	const mode = mMin(n, mMax(0, mFloor((n + 1) * p)));
	if(k <= mode){
		let lo = mMax(mode, k + 1); let hi = n + 1;
		while(lo < hi){ const m = (lo + hi) >> 1; if(lnPmf(m, n, p) <= lk){ hi = m; }else{ lo = m + 1; } }
		return mMin(1, binomLower(k, n, p) + (lo <= n ? binomUpper(lo, n, p) : 0));
	}
	let lo = -1; let hi = mMin(mode, k - 1);
	while(lo < hi){ const m = (lo + hi + 1) >> 1; if(lnPmf(m, n, p) <= lk){ lo = m; }else{ hi = m - 1; } }
	return mMin(1, binomUpper(k, n, p) + (lo >= 0 ? binomLower(lo, n, p) : 0));
}
// 在 [a, b] 上二分 accept 的分界:回分界上 accept 等于 wantAcceptAtB 的那一侧
function bisect(a, b, accept, wantAcceptAtB){
	let lo = a; let hi = b;
	for(let i = 0; i < 64; i += 1){ const m = (lo + hi) / 2; if(accept(m) === wantAcceptAtB){ hi = m; }else{ lo = m; } }
	return hi;
}
// 双侧接受域的外沿:从 0(或 1)往估计值走,先粗扫找到第一个接受的点,再在它与前一个点之间二分
function outerEdge(from, to, accept){
	const STEPS = 48;
	let prev = from;
	if(accept(from)){ return from; }
	for(let i = 1; i <= STEPS; i += 1){
		const x = from + ((to - from) * i) / STEPS;
		if(accept(x)){ return from < to ? bisect(prev, x, accept, true) : bisect(x, prev, accept, false); }
		prev = x;
	}
	return to;
}
// k / n,检验方向,这一条实际用的门槛 α′;opts = { p0, significant } 时在对照比例上以内核的精确裁决为准。回 { lo, hi, level, tie } 或 null
export function rateInterval(k, n, alternative, threshold, opts){
	const a = Number(threshold);
	if(!(n > 0) || !Number.isInteger(k) || k < 0 || k > n || !(a > 0 && a < 1)){ return null; }
	const ph = k / n;
	let lo; let hi; let level;
	if(alternative === 'two-sided'){
		const accept = (p)=>binomTwoSided(k, n, p) > a;
		lo = k === 0 ? 0 : outerEdge(0, ph, accept);
		hi = k === n ? 1 : outerEdge(1, ph, accept);
		level = 1 - a;
	}else{
		lo = k === 0 ? 0 : bisect(0, ph, (p)=>binomUpper(k, n, p) > a, true);
		hi = k === n ? 1 : 1 - bisect(0, 1 - ph, (q)=>binomLower(k, n, 1 - q) > a, true);
		level = mMax(0, 1 - 2 * a);
	}
	const iv = { lo, hi, level, tie: false, rate: ph };
	return opts && typeof opts.significant === 'boolean' ? settleInterval(iv, alternative, opts.p0, opts.significant) : iv;
}
// 在对照比例上以内核的精确裁决为准:区间算出来的「含不含对照比例」与裁决不一致时(浮点贴着门槛 / 双侧接受域有缺口),
// 把那一端放到对照比例上、标 tie(界面写「区间的一端正好在对照比例上,按精确检验……」)
export function settleInterval(iv, alternative, p0In, significant){
	const p0 = Number(p0In);
	if(!iv || !Number.isFinite(p0)){ return iv; }
	const excluded = alternative === 'greater' ? p0 < iv.lo : (alternative === 'less' ? p0 > iv.hi : (p0 < iv.lo || p0 > iv.hi));
	if(excluded === significant){ return iv; }
	const lowSide = alternative === 'greater' || (alternative === 'two-sided' && p0 <= iv.rate);
	return { ...iv, tie: true, lo: lowSide ? p0 : iv.lo, hi: lowSide ? iv.hi : p0 };
}

// 区间端点写成百分数:与对照比例贴得近时多写几位,直到看得出谁大谁小(区间与结论不打架,写出来也不打架)
export function pctNear(x, ref){
	if(!Number.isFinite(x)){ return '—'; }
	for(let d = 1; d <= 4; d += 1){ if(!Number.isFinite(ref) || (x * 100).toFixed(d) !== (ref * 100).toFixed(d)){ return `${(x * 100).toFixed(d)}%`; } }
	return `${(x * 100).toFixed(4)}%`;
}
