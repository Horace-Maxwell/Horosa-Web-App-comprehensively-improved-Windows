import React from 'react';
import { XQButton, XQCheckbox } from '../xq-ui';
import { VERDICT_TEXT, VERDICT_TONE, verdictLabel, castFailures, runIsPartial, partialReason, rateCondition, claimStatements, sentenceNames } from '../../utils/verify/claimDraft';
import { riskRatio, nullAcceptance, levelText, zeroCountUpper95, twoProportionSampleSize, rateInterval, pctNear } from '../../utils/verify/verifyStats';
import { labelCellStyle } from '../../utils/labelCell';
import { createDeferredResizeObserver } from '../../utils/deferredResizeObserver';
import { retryRunDetails } from '../../utils/verify/verifyStore';

export { VERDICT_TEXT, VERDICT_TONE };

// 一次运行的结果。每条命题:先一行结论(图标 + 字)、一句白话理由,再一张比例图;
// 「各组是否一致」「统计细节」「判据有没有写准」各收成一行,点开才看(倒金字塔 + 渐进披露,最多两层)。
// 依据:
//   · 结论只用一个主信号;不显著就说「看不出关系」、用中性色(实验平台结果页的通行做法:不显著变灰,细节悬停或展开);
//   · 效应量用风险比(两组比例之比)配 95% 区间,而不是只给 p(统计学界关于 p 值的通行共识);
//   · 「若纯属偶然」= 费希尔精确检验的零分布(超几何),按这条命题的方向与门槛画接受域 —— 是同一个检验的图示,不是另一项证据;
//   · 零反例时给反例率的 95% 上界(三定律);
//   · 森林图是系统综述展示分组效应的标准图;分组只是看一致不一致,年代分层合并看混杂。
// 不能下结论的两种情形先说清楚、不给裁决:
//   · 盘没起出来(某个技法一例都没起出):判据全是「判不出」,这时的「还判不了」不是断语的事(可用性启发式第 9 条:错误要用白话说清原因与出路);
//   · 只跑了一部分人(试跑 / 中途停下 / 软件里跑不全):只看判据写得对不对 —— 看一部分就下结论是「可选的停止」。
const ALT_TEXT = { greater: '单侧:有条件的人结果更常见', less: '单侧:有条件的人结果更少见', 'two-sided': '双侧:两组不同' };
const RATE_ALT_TEXT = { greater: '单侧:比对照比例高', less: '单侧:比对照比例低', 'two-sided': '双侧:与对照比例不同' };
const CORRECTION_TEXT = { none: '不校正', bonferroni: 'Bonferroni 校正', holm: 'Holm 逐步校正' };
// 圈里的记号与典籍段旁的验证小记号同一套(✓ ✗ – ?);圈本身就是边框,不再往里套 ○ 成双圈
const VERDICT_ICON = { holds: '✓', refuted: '✗', not_supported: '–', insufficient: '?' };
const frac = (t)=>{ const m = /^(-?\d+)\/(\d+)$/.exec(`${t || ''}`); if(m){ const d = Number(m[2]); return d ? Number(m[1]) / d : NaN; } const x = Number(t); return Number.isFinite(x) ? x : NaN; };
const pct = (x)=>(Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '—');
const times = (x)=>(Number.isFinite(x) ? (x >= 10 ? x.toFixed(1) : x.toFixed(2)) : '—');
// p 与门槛用同一种写法:≥ 0.001 写四位小数,更小的写三位有效数字的科学记数(精确值在命题文件与凭据里)
const pfmt = (t)=>{ const x = Number(t); if(!Number.isFinite(x)){ return `${t || '—'}`; } return x >= 0.001 ? x.toFixed(4) : x.toExponential(2); };
const fmtTime = (t)=>new Date(Number(t)).toLocaleString('zh-CN', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
// 句子里的条件 / 结果:有白话短语用短语,没有就用判据名
const phOf = (phrases, s)=>{ const p = (phrases && phrases[s.id]) || {}; return { cond: p.cond || '条件', result: p.result || '结果' }; };
// 短语里已经带「」(词、事件名)的不再套一层
const q = (x)=>(/[「」]/.test(`${x}`) ? `${x}` : `「${x}」`);

// 「还判不了」是哪一种:例数不够 / 条件全有或全无 / 结果全有或全无(多半是判据没写准)/ 检验方向那一格太少
function insufficientReason(s, ph){
	if(s.kind === 'implication'){ return `满足${q(ph.cond)}的只有 ${s.support} 人,至少要 ${(s.params && s.params.minSupport) || 1} 人才下结论`; }
	const t = s.table || {}; const p = s.params || {};
	const a = t.featureAndLabel || 0; const b = t.featureOnly || 0; const c = t.labelOnly || 0; const d = t.neither || 0;
	if(s.kind === 'association'){
		if(!(a + b) || !(c + d)){ return `${q(ph.cond)}在判得出的人里${!(a + b) ? '一个都没有' : '人人都有'}:没有对照,比不出来。先看下面「判据有没有写准」—— 段名或词写偏时常这样`; }
		if(!(a + c) || !(b + d)){ return `${q(ph.result)}在判得出的人里${!(a + c) ? '一个都没有' : '人人都有'}:比不出来。先看下面「判据有没有写准」`; }
		if(s.n < (p.minCases || 0)){ return `判得出的只有 ${s.n} 人,至少要 ${p.minCases} 人`; }
		if(p.alternative === 'greater' && a < (p.minSupport || 0)){ return `有条件、结果也是的只有 ${a} 人,至少要 ${p.minSupport} 人`; }
		if(p.alternative === 'two-sided'){ return `两个方向上「结果是」的都少于 ${p.minSupport} 人`; }
	}
	if(s.kind === 'rate' && s.n < (p.minCases || 0)){ return `判得出的只有 ${s.n} 人,至少要 ${p.minCases} 人`; }
	return '人数不够,检验没有意义';
}

// 比例图:一根从 0 起、上限取整、带刻度的轴(不画满宽底槽 —— 底槽会被读成「满格 = 100%」);两组各一条,数字旁写「几人里几人」
//   (统计图形的图形完整性;共轴位置最易比准;频数比百分比好懂)。0% 画一个空心点,不留空白。
//   「若纯属偶然」= 有条件那一组的比例在零分布下不会被判成「支持」的范围(按这条的方向与门槛),画成那一行条形背后的浅色带,下面一句白话。
const niceTop = (x)=>{ const v = Math.max(x, 0.01); const e = Math.pow(10, Math.floor(Math.log10(v))); const m = v / e; const n = m <= 1 ? 1 : (m <= 2 ? 2 : (m <= 2.5 ? 2.5 : (m <= 5 ? 5 : 10))); return Math.min(1, n * e); };
const pctTick = (x)=>`${Number((x * 100).toFixed(2))}%`;
const scaleOf = (top)=>(v)=>`${Math.max(0, Math.min(100, (v / top) * 100))}%`;
function Axis({ top }){
	const w = scaleOf(top);
	return <span className="verify-axis" aria-hidden="true">{[0, top / 2, top].map((v, i)=><i key={i} style={{ left: w(v) }}>{pctTick(v)}</i>)}</span>;
}
function Bars({ s, ph }){
	const t = s.table || {};
	const a = t.featureAndLabel || 0; const b = t.featureOnly || 0; const c = t.labelOnly || 0; const d = t.neither || 0;
	const r1 = (a + b) ? a / (a + b) : NaN; const r0 = (c + d) ? c / (c + d) : NaN;
	const alt = (s.params && s.params.alternative) || 'greater';
	const thr = Number(s.threshold || (s.params && s.params.alpha));
	// 接受域按四格表与门槛算一次(运行别的断语时进度每跳一下整页都会重画,不每次重算)
	const testable = s.verdict !== 'insufficient';
	const acc = React.useMemo(()=>(testable ? nullAcceptance(a, b, c, d, alt, thr) : null), [testable, a, b, c, d, alt, thr]);
	const top = niceTop(Math.max(Number.isFinite(r1) ? r1 : 0, Number.isFinite(r0) ? r0 : 0, acc ? acc.rateHi : 0) * 1.04);
	const w = scaleOf(top);
	const row = (label, r, k, n, cls, band)=>(
		<React.Fragment>
			<span className="verify-bars-l">{label}</span>
			<span className="verify-track">
				{band ? <i className="is-band" style={{ left: w(band.lo), width: `calc(${w(band.hi)} - ${w(band.lo)})` }} /> : null}
				{r > 0 ? <i className={cls} style={{ width: w(r) }} /> : <i className="is-zero" />}
			</span>
			<b>{pct(r)}<em>{k} / {n} 人</em></b>
		</React.Fragment>
	);
	// 实际落在哪:以内核的裁决为准(浮点画的带只在 p 恰贴着门槛时可能差一格)
	let rel = '';
	if(acc){
		if(s.significant && acc.outside){ rel = '落在带外:纯属偶然很难差到这里'; }
		else if(!s.significant && !acc.outside){ rel = '在带里:纯属偶然也常到这里'; }
		else if(acc.outside){ rel = '落在带外,但这条没算支持(见上面的原因)'; }
		else{ rel = '正好在带的边上'; }
	}
	const bandText = acc ? (alt === 'greater' ? `至多 ${pct(acc.rateHi)}` : (alt === 'less' ? `至少 ${pct(acc.rateLo)}` : `在 ${pct(acc.rateLo)}–${pct(acc.rateHi)}`)) : '';
	return (
		<React.Fragment>
			<div className="verify-bars" role="img" aria-label={`有${q(ph.cond)}的 ${a + b} 人里 ${a} 人${q(ph.result)}(${pct(r1)}),没有的 ${c + d} 人里 ${c} 人(${pct(r0)})${acc ? `;若纯属偶然,有条件那组的比例有 ${levelText(acc.level)} 以上的机会${bandText}` : ''}`}>
				{row('有条件', r1, a, a + b, 'is-a', acc ? { lo: acc.rateLo, hi: acc.rateHi } : null)}
				{row('没条件', r0, c, c + d, 'is-b', null)}
				<span aria-hidden="true" />
				<Axis top={top} />
				<span aria-hidden="true" />
			</div>
			{acc ? <p className="verify-band-note"><i className="verify-band-key" aria-hidden="true" />如果这条断语毫无作用,有条件的 {a + b} 人里{q(ph.result)}的比例有 {levelText(acc.level)} 以上的机会{bandText}(浅色带,按这条的严格程度画);实际 {pct(r1)},{rel}。</p> : null}
		</React.Fragment>
	);
}
// 「占几成」:一条比例 + 对照比例的竖线
function RateBar({ s, ph, hasCond }){
	const r = frac(s.rate); const p0 = frac(s.p0);
	const top = niceTop(Math.max(Number.isFinite(r) ? r : 0, Number.isFinite(p0) ? p0 : 0) * 1.04);
	const w = scaleOf(top);
	return (
		<React.Fragment>
			<div className="verify-bars" role="img" aria-label={`${hasCond ? `有${q(ph.cond)}的` : '样本里'} ${s.n} 人里 ${s.hits} 人${q(ph.result)}(${pct(r)});对照比例 ${pct(p0)}`}>
				<span className="verify-bars-l">{hasCond ? '有条件' : '全样本'}</span>
				<span className="verify-track">{r > 0 ? <i className="is-a" style={{ width: w(r) }} /> : <i className="is-zero" />}{Number.isFinite(p0) ? <i className="is-p0" style={{ left: w(p0) }} /> : null}</span>
				<b>{pct(r)}<em>{s.hits} / {s.n} 人</em></b>
				<span aria-hidden="true" />
				<Axis top={top} />
				<span aria-hidden="true" />
			</div>
			<p className="verify-band-note"><i className="verify-p0-key" aria-hidden="true" />竖线 = 对照比例 {pct(p0)}。</p>
		</React.Fragment>
	);
}

// p 写成白话:「纯属偶然时,出现这样或更极端结果的机会」(p 值的定义;不说成「是偶然的可能」)
const chance = (x)=>{ const v = Number(x); if(!Number.isFinite(v)){ return '—'; } if(v >= 0.1){ return `${Math.round(v * 100)}%`; } if(v >= 0.0001){ return `${Number((v * 100).toPrecision(2))}%`; } return '不到 0.01%'; };

// 森林图:每行方块 = 风险比,横线 = 95% 区间;对数刻度,竖虚线 = 1(两组一样);按「全部 / 资料等级 / 性别 / 年代」分块。
//   图是给看的;读屏用户读同一份数字的表(WCAG 2.2 SC 1.1.1:图要有等价的文字替代)
const FAMILY_LABEL = { all: '', rodden: '资料等级', gender: '性别', era: '出生年代' };
const NOT_ESTIMABLE = { group: '条件在这组里全有或全无,没法比', 'no-events': '两组都没有结果为是的人,无法估计', empty: '这一组没有人' };
function Forest({ rows: rows0, width }){
	// 整个分组维度都没法比(多半是判据本身就按它分,比如条件是「性别是男」再按性别分组):整组不画,下面一句说明
	const famAll = {}; (rows0 || []).forEach((r)=>{ if(r.family !== 'all'){ famAll[r.family] = (famAll[r.family] === undefined ? true : famAll[r.family]) && !r.estimable; } });
	const dropped = Object.keys(famAll).filter((f)=>famAll[f]);
	const rows = (rows0 || []).filter((r)=>dropped.indexOf(r.family) < 0);
	const ok = rows.filter((r)=>r.estimable);
	const hasDiamond = ok.some((r)=>r.key === 'mh-decade');
	const hasCorrected = ok.some((r)=>r.corrected);
	if(!ok.length){ return <p className="verify-hint">各组都没法比(条件或结果在组里全一样)。</p>; }
	// 宽按结果栏量(窄栏 / 放大档不再把整张图缩小、字跟着变小):图放在折叠区里,左边多 24px 内边距,量到的宽先减掉;300–720 之间,字号保持 CSS 像素
	const W = Math.max(300, Math.min(720, Math.round((width || 624) - 24))); const L = Math.min(140, Math.round(W * 0.26)); const R = W - 112; const ROW = 26;
	const lines = []; let fam = '';
	rows.forEach((r)=>{ if(r.family !== fam && FAMILY_LABEL[r.family]){ lines.push({ head: FAMILY_LABEL[r.family] }); } fam = r.family; lines.push(r); });
	const H = ROW * lines.length + 48;
	const lo = Math.min(0.25, ...ok.map((r)=>r.lo)); const hi = Math.max(4, ...ok.map((r)=>r.hi));
	const x = (v)=>L + ((Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * (R - L);
	const ticks = [0.1, 0.25, 0.5, 1, 2, 4, 10, 25].filter((t)=>t >= lo && t <= hi);
	const axisY = ROW * lines.length + 8;
	// 图例只写图上真画出来的记号
	const legend = ['方块 = 各组的倍数,横线 = 95% 区间'].concat(hasCorrected ? ['空心方块(带 *)= 有一格是 0,各格加 0.5 修正后的估计,仅供参考'] : []).concat(hasDiamond ? ['菱形 = 按出生年代分层合并'] : []).join(';');
	return (
		<React.Fragment>
		<svg className="verify-forest" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
			<line x1={x(1)} y1="2" x2={x(1)} y2={axisY} className="verify-forest-one" />
			{lines.map((r, i)=>{
				const y = 15 + i * ROW;
				if(r.head){ return <text key={`h${i}`} x="4" y={y + 4} className="verify-forest-head">{r.head}</text>; }
				const all = r.family === 'all';
				return (
					<g key={r.key}>
						<text x={all ? 4 : 16} y={y + 4} className={`verify-forest-label${all ? ' is-all' : ''}`}>{r.label}</text>
						{r.estimable ? (
							<React.Fragment>
								<line x1={x(Math.max(lo, r.lo))} y1={y} x2={x(Math.min(hi, r.hi))} y2={y} className="verify-forest-ci" />
								{r.key === 'mh-decade'
									? <polygon points={`${x(r.rr)},${y - 6} ${x(r.rr) + 6},${y} ${x(r.rr)},${y + 6} ${x(r.rr) - 6},${y}`} className="verify-forest-pt is-all" />
									: <rect x={x(r.rr) - (all ? 5 : 4)} y={y - (all ? 5 : 4)} width={all ? 10 : 8} height={all ? 10 : 8} className={`verify-forest-pt${all ? ' is-all' : ''}${r.corrected ? ' is-corrected' : ''}`} />}
								<text x={R + 12} y={y + 4} className="verify-forest-axis">{times(r.rr)}{r.corrected ? '*' : ''} · {r.n} 人</text>
							</React.Fragment>
						) : <text x={L} y={y + 4} className="verify-forest-axis">{NOT_ESTIMABLE[r.reason] || '无法估计'}</text>}
					</g>
				);
			})}
			<line x1={L} y1={axisY} x2={R} y2={axisY} className="verify-forest-one is-axis" />
			{ticks.map((t)=><text key={t} x={x(t)} y={axisY + 15} textAnchor="middle" className="verify-forest-axis">{t}</text>)}
			<text x={L} y={axisY + 34} className="verify-forest-axis">← 有条件的人结果更少</text>
			<text x={R} y={axisY + 34} textAnchor="end" className="verify-forest-axis">结果更常见 →</text>
		</svg>
		<table className="verify-sr-only">
			<caption>分组看:各组的倍数(有条件的人结果为是的比例 ÷ 没有条件的人的)与 95% 区间</caption>
			<thead><tr><th scope="col" style={labelCellStyle('组')}>组</th><th scope="col" style={labelCellStyle('倍数')}>倍数</th><th scope="col" style={labelCellStyle('95% 区间')}>95% 区间</th><th scope="col" style={labelCellStyle('人数')}>人数</th></tr></thead>
			<tbody>{rows.map((r)=><tr key={r.key}><th scope="row">{FAMILY_LABEL[r.family] ? `${FAMILY_LABEL[r.family]} · ` : ''}{r.label}</th>{r.estimable ? <React.Fragment><td>{times(r.rr)}{r.corrected ? '(修正后的估计)' : ''}</td><td>{times(r.lo)}–{times(r.hi)}</td><td>{r.n}</td></React.Fragment> : <td colSpan={3}>{NOT_ESTIMABLE[r.reason] || '无法估计'}</td>}</tr>)}</tbody>
		</table>
		<p className="verify-hint">{legend}。各组方向不一致常常只是机会{hasDiamond ? ';「按出生年代分层」与「全部」差得多,说明出生年代(同时影响盘面与生平记载)在里面起作用' : ''}。{dropped.length ? `${dropped.map((f)=>FAMILY_LABEL[f]).join('、')}:判据本身在每组里全有或全无,没法分组比,略去。` : ''}</p>
		</React.Fragment>
	);
}

// 结论下面一行主要数字(大号数字 + 小字名目):比较两组 = 倍数 / 95% 区间 / p 与门槛;占几成 = 比例 / 对照比例 / p 与门槛;
//   是否全都 = 满足条件 / 反例 / 反例率(零反例写 95% 上界)。名目在上、数字在下的定义列表,读屏按「名目:数字」念
function Nums({ items, note }){
	const list = (items || []).filter(Boolean);
	return (
		<React.Fragment>
			<dl className="verify-nums">{list.map(([v, k])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
			{note ? <p className="verify-nums-note">{note}</p> : null}
		</React.Fragment>
	);
}

// 证据链:从起盘到裁决一步一步写出来,每步标出用到哪条前提(P1 样本 / P2 条件 / P3 结果 / P4 没记的事 / P5 排盘设置 / P6 严格程度,
//   与中栏「前提」同一套编号)。编号只在这次结果用的就是中栏现在那条命题时标(refs = true):别的命题(命题文件里的第 2 条起)、
//   旧版留档、没存下的那次、命题改过以后的旧结果,中栏的前提不是它当时的前提,标了反而指错。每一步的数都来自这次运行本身(起盘统计、判据计数、四格表、检验),照着就能复算 ——
//   证明助手「每步引用前提」的做法;细节(精确 p、比值比、分组)仍在下面的折叠里
const sided = (alt)=>(alt === 'two-sided' ? '双侧' : '单侧');
function chainSteps(s, run, nameOf, refs){
	const R = (x)=>(refs ? x : '');
	const steps = [];
	const t = s.table || {};
	const alt = (s.params && s.params.alternative) || (s.kind === 'association' ? 'greater' : 'two-sided');
	const cs = run.cellStats || {};
	const techs = Object.keys(cs);
	if(techs.length){
		const failed = techs.reduce((n, k)=>n + (Number(cs[k].failed) || 0), 0);
		steps.push({ k: '起盘', refs: R('P1 P5'), tone: failed ? 'warn' : 'ok', v: <React.Fragment>{techs.map((k, i)=><React.Fragment key={k}>{i ? ';' : ''}{nameOf(k)} 成功 <b>{cs[k].ok}</b>、失败 <b>{cs[k].failed}</b></React.Fragment>)}{failed ? '(没起出的记作判不出,不进计数)' : ''}</React.Fragment> });
	}else if(Number.isFinite(Number(run.cases))){
		steps.push({ k: '起盘', refs: R('P1 P5'), tone: 'ok', v: <React.Fragment>判了 <b>{run.cases}</b> 人{run.mode === 'certificate' ? '(命令行凭据)' : ''}</React.Fragment> });
	}
	const defs = run.definitions || [];
	const names = s.names || {};
	const byName = {}; defs.forEach((d)=>{ if(d && d.name){ byName[d.name] = d; } });
	const picked = [['条件', names.cond], ['结果', names.result]].filter(([, n])=>typeof n === 'string' && byName[n]).map(([lb, n])=>({ lb, d: byName[n] }));
	const shownDefs = picked.length ? picked : defs.map((d)=>({ lb: d.name, d }));
	if(shownDefs.length){
		const bad = shownDefs.find((x)=>!x.d.yes || !x.d.no);
		steps.push({ k: '判据', refs: R(picked.length ? picked.map((x)=>(x.lb === '条件' ? 'P2' : 'P3')).join(' ') : 'P2 P3'), tone: bad ? 'warn' : 'ok',
			v: <React.Fragment>{shownDefs.map((x, i)=><React.Fragment key={x.lb}>{i ? ';' : ''}<span className={picked.length ? '' : 'horosa-script-keep'}>{x.lb}</span> 是 <b>{x.d.yes}</b> / 否 <b>{x.d.no}</b></React.Fragment>)}{bad ? ` —— 「${bad.lb}」${!bad.d.yes ? '没有一个是' : '没有一个否'}:多半判据没写准` : ' —— 都有是有否(没看出明显写偏;写得准不准看下面「看几例」)'}</React.Fragment> });
	}
	const unknown = (s.unknown || 0) + (s.whereUnknown || 0);
	const unk = unknown ? ` · 判不出 ${unknown} 人不进计数` : '';
	if(s.kind === 'association'){
		steps.push({ k: '计数', refs: R('P4'), tone: 'ok', v: <React.Fragment>四格表 有条件 <b>{t.featureAndLabel || 0}</b> 是 / <b>{t.featureOnly || 0}</b> 否 · 没条件 <b>{t.labelOnly || 0}</b> 是 / <b>{t.neither || 0}</b> 否{unk}</React.Fragment> });
	}else if(s.kind === 'rate'){
		const hasCond = !!(s.params && s.params.hasCond);
		steps.push({ k: '计数', refs: R('P4'), tone: 'ok', v: <React.Fragment>{hasCond ? '有条件的' : '样本'} <b>{s.n}</b> 人里结果为是的 <b>{s.hits}</b> 人{unk}</React.Fragment> });
	}else if(s.kind === 'implication'){
		steps.push({ k: '计数', refs: R('P4'), tone: 'ok', v: <React.Fragment>满足条件 <b>{s.support}</b> 人,其中不满足结果的 <b>{s.counterexamples}</b> 人{unk}</React.Fragment> });
	}
	if(s.verdict !== 'insufficient'){
		if(s.kind === 'association'){
			const rr = riskRatio(t.featureAndLabel || 0, t.featureOnly || 0, t.labelOnly || 0, t.neither || 0);
			const forest = run.extras && run.extras.forest ? run.extras.forest[s.id] : null;
			const sub = (forest || []).filter((r)=>r.family !== 'all' && r.family !== 'mh' && r.key !== 'mh-decade' && r.estimable);
			const same = rr && rr.estimable && sub.length ? sub.every((r)=>(r.rr >= 1) === (rr.rr >= 1)) : null;
			steps.push({ k: '比较', refs: '', tone: 'ok', v: <React.Fragment><b>{pct(frac(s.rateWithFeature))}</b> 对 <b>{pct(frac(s.rateWithoutFeature))}</b>{rr && rr.estimable ? <React.Fragment> · 倍数 <b>{times(rr.rr)}</b>({times(rr.lo)}–{times(rr.hi)}){rr.corrected ? '(修正后的估计)' : ''}</React.Fragment> : ''}{same === null ? '' : ` · 各组方向${same ? '一致' : '不全一致(常常只是机会,见下面「分组看」)'}`}</React.Fragment> });
		}else if(s.kind === 'rate'){
			steps.push({ k: '比较', refs: '', tone: 'ok', v: <React.Fragment><b>{pct(frac(s.rate))}</b> 对 对照比例 <b>{pct(frac(s.p0))}</b></React.Fragment> });
		}else if(s.kind === 'implication' && s.support > 0){
			steps.push({ k: '比较', refs: '', tone: 'ok', v: s.counterexamples ? <React.Fragment>反例率 <b>{pct(s.counterexamples / s.support)}</b></React.Fragment> : <React.Fragment>没有反例;反例率最高也可能到 <b>{pct(zeroCountUpper95(s.support))}</b>(95% 上界)</React.Fragment> });
		}
		if(s.kind === 'implication'){
			steps.push({ k: '检验', refs: R('P6'), tone: 'ok', v: '不做统计检验:一个反例就判「有反例」' });
		}else if(s.threshold){
			const hint = run.hints ? run.hints[s.id] : null;
			const below = s.significant || (hint && hint.sequentialStop);
			// 校正按带检验的命题条数分摊(「是否全都」不检验、不算;与内核 finalizeStatements 同一口径):只有这样的命题不止一条时才写校正
			const nTested = (run.statements || []).filter((x)=>x.kind !== 'implication').length;
			// 圆点:p 过了门槛才是实心绿,没过是灰 —— 不让「检验」这一步读成「检验通过」
			steps.push({ k: '检验', refs: R('P6'), tone: below ? 'ok' : 'muted', v: <React.Fragment>{s.kind === 'association' ? '费希尔' : '二项'}精确检验({sided(alt)})p = <b>{pfmt(s.p)}</b> {below ? '≤' : '>'} 门槛 <b>{pfmt(s.threshold)}</b>{run.correction && run.correction !== 'none' && nTested > 1 ? `(${nTested} 条一起判,${CORRECTION_TEXT[run.correction] || run.correction})` : ''}{s.kind === 'association' && s.significant && s.liftOk === false ? ' · 没到命题要求的倍数' : ''}</React.Fragment> });
		}
	}
	return steps;
}
// 裁决那一行的白话:「不支持」有三种来历,要和上面检验那一步说的一致 —— 显著但没到要求的倍数 / 逐步校正在前一条就停了 / 真的不显著
function verdictGloss(s, against, hint){
	if(s.verdict === 'holds'){ return s.kind === 'implication' ? '没见到反例 —— 不等于已经证明' : '显著:纯属偶然很难差这么多'; }
	if(s.verdict === 'refuted'){ return `有 ${s.counterexamples} 个反例`; }
	if(s.verdict === 'not_supported'){
		if(against){ return '方向与书上相反'; }
		if(hint && hint.sequentialStop){ return 'p 不大于本档门槛,但按 Holm 逐步校正,排在前面的一条没过,这条也到此为止'; }
		if(s.significant && s.liftOk === false){ return '统计上显著,但没到命题要求的倍数'; }
		return '不显著 —— 说明不了有没有关系,不说成「错」';
	}
	if(s.verdict === 'insufficient'){ return '人数或对照不够,检验没有意义'; }
	return '';
}
function EvidenceChain({ s, run, nameOf, against, refs }){
	const steps = chainSteps(s, run, nameOf, refs);
	const hint = run.hints ? run.hints[s.id] : null;
	if(!steps.length){ return null; }
	return (
		<div className="verify-chain-box">
			<h4 className="verify-sub-h">证据链<span>每一步都能照着复算</span></h4>
			<ol className="verify-chain">
				{steps.map((x, i)=>(
					<li key={x.k} className={`is-${x.tone}`}>
						<span className="verify-chain-dot" aria-hidden="true">{i + 1}</span>
						<b className="verify-chain-k">{x.k}</b>
						<span className="verify-chain-v">{x.v}</span>
						<span className="verify-chain-r">{x.refs ? <React.Fragment><span className="verify-sr-only">用到前提 </span>{x.refs}</React.Fragment> : null}</span>
					</li>
				))}
				<li className="is-end">
					<span className="verify-chain-dot" aria-hidden="true">{steps.length + 1}</span>
					<b className="verify-chain-k">裁决</b>
					<span className="verify-chain-v"><b>{verdictLabel(s.kind, s.verdict)}</b>{verdictGloss(s, against, hint) ? ` —— ${verdictGloss(s, against, hint)}` : ''}</span>
					<span className="verify-chain-r" />
				</li>
			</ol>
		</div>
	);
}

function Fold({ title, sub, children, open, className = '' }){
	return (
		<details className={`verify-fold ${className}`.trim()} open={open}>
			<summary><b>{title}</b>{sub ? <span>{sub}</span> : null}</summary>
			<div className="verify-fold-body">{children}</div>
		</details>
	);
}

// 反例名单:点名字看命盘(按样本给去处);资料确有错的可勾几个一起排除(理由必填,由上层弹框问)
function Counterexamples({ s, run, onExclude, onOpenCase, excluded }){
	const cx = s.counterexampleKeys || [];
	const [all, setAll] = React.useState(false);
	const [picked, setPicked] = React.useState([]);
	const names = run.names || {};
	const shown = all ? cx : cx.slice(0, 8);
	const isOut = (k)=>(excluded || []).indexOf(k) >= 0;
	const toggle = (k, on)=>setPicked((p)=>(on ? p.concat(k) : p.filter((x)=>x !== k)));
	const mine = !!(run.sample && run.sample.mine);
	return (
		<div className="verify-cx">
			<div className="verify-cx-head">反例 {s.counterexamples} 人{s.counterexamples > cx.length ? `(列前 ${cx.length} 个)` : ''} · 点名字{mine ? '复制,到「命盘列表」里搜' : '复制,到「数据库」页搜'},看命盘与{mine ? '人生事件' : '生平'}</div>
			<ul>{shown.map((k)=>{ const n = names[k] || {}; const out = isOut(k); return (
				<li key={k}>
					{onExclude && !out ? <XQCheckbox checked={picked.indexOf(k) >= 0} onChange={(e)=>toggle(k, e.target.checked)} aria-label={`选中「${n.name || k}」`} /> : null}
					<button type="button" className="verify-link" onClick={()=>onOpenCase(k, n)}>{n.name || k}</button>
					<span>{n.birth || ''}{n.rodden ? ` · ${n.rodden}` : ''}{out ? ' · 已排除' : ''}</span>
					{onExclude && !out ? <XQButton size="small" type="link" onClick={()=>onExclude([k], names)}>资料有误,排除…</XQButton> : null}
				</li>
			); })}</ul>
			<div className="verify-cx-acts">
				{cx.length > 8 && !all ? <XQButton size="small" type="link" onClick={()=>setAll(true)}>看全部 {cx.length} 个</XQButton> : null}
				{onExclude && picked.length ? <XQButton size="small" onClick={()=>{ onExclude(picked, names); setPicked([]); }}>排除所选 {picked.length} 人…</XQButton> : null}
			</div>
			{onExclude ? <p className="verify-hint">只从反例里排除会让结果偏向「未见反例」:排除要有资料上的理由,理由写进命题,谁来复核都看得到。</p> : null}
		</div>
	);
}

function Statement({ s, run, single, ph, onExclude, onOpenCase, excluded, headingRef, versionLine, actions, width, nameOf = (x)=>x, refs = false }){
	const tone = VERDICT_TONE[s.verdict] || 'muted';
	const forest = run.extras && run.extras.forest ? run.extras.forest[s.id] : null;
	const hint = run.hints ? run.hints[s.id] : null;
	const t = s.table || {};
	const alt = (s.params && s.params.alternative) || (s.kind === 'association' ? 'greater' : 'two-sided');
	const rr = s.kind === 'association' ? riskRatio(t.featureAndLabel || 0, t.featureOnly || 0, t.labelOnly || 0, t.neither || 0) : null;
	const hasCond = s.kind !== 'rate' || !!(s.params && s.params.hasCond);
	let reason = '';
	let key = null;
	let sizeNote = '';
	if(s.verdict === 'insufficient'){ reason = insufficientReason(s, ph); }
	else if(s.kind === 'implication'){
		reason = s.counterexamples
			? `满足${q(ph.cond)}的 ${s.support} 人里,${s.counterexamples} 人不满足${q(ph.result)}(${pct(s.counterexamples / s.support)})。古籍断语多是「大多如此」:想看比例,把问法改成「占几成」。`
			: `满足${q(ph.cond)}的 ${s.support} 人全都满足${q(ph.result)}。这仅说明没见到反例:反例率最高也可能到 ${pct(zeroCountUpper95(s.support))}(95% 上界)。`;
	}else if(s.kind === 'association'){
		const r1 = frac(s.rateWithFeature); const r0 = frac(s.rateWithoutFeature);
		const say = `有${q(ph.cond)}的人里,${q(ph.result)}的占 ${pct(r1)};没有的人里占 ${pct(r0)}`;
		const wrongWay = (alt === 'greater' && r1 < r0) || (alt === 'less' && r1 > r0);
		if(s.verdict === 'holds'){ reason = `${say}:${alt === 'two-sided' ? '两组明显不同' : (alt === 'less' ? '有条件的明显更少' : '有条件的明显更多')},纯属偶然很难差这么多。`; }
		else if(hint && hint.sequentialStop){ reason = `${say}。按 Holm 逐步校正,排在前面的一条没过,这条也到此为止。`; }
		else if(s.significant && s.liftOk === false){ reason = `${say}。统计上显著,但没到命题里要求的倍数。`; }
		else if(wrongWay){ reason = `${say} —— 方向与书上说的相反(书上说${alt === 'less' ? '更少' : '更多'})。这批人不支持这条断语;没有另做反方向的检验,只是照实写出方向。`; }
		else{ const k = (t.featureAndLabel || 0) + (t.labelOnly || 0); reason = `${say}。${k < 20 ? `${q(ph.result)}一共只有 ${k} 人,人数太少,这样的差距纯属偶然也常出现。` : '这点差距,纯属偶然也常出现。'}`; }
		// 「看不出关系」怎么读:看倍数的 95% 区间 —— 没有证据不等于证据表明没有。
		//   区间含 1 = 这批人与「没关系」相容,说明不了有没有;区间的远端 = 按这批人,倍数多半到不了那么远。
		//   不拿这次看到的差距倒推「人够不够」(事后功效:不显著时几乎总说人不够)
		if(s.verdict === 'not_supported' && !wrongWay && rr && rr.estimable && rr.lo <= 1 && rr.hi >= 1){
			const bound = alt === 'less' ? `倍数多半不低于 ${times(rr.lo)} 倍` : (alt === 'greater' ? `倍数多半不超过 ${times(rr.hi)} 倍` : `倍数多半在 ${times(rr.lo)}–${times(rr.hi)} 倍之间`);
			sizeNote = `倍数的 95% 区间是 ${times(rr.lo)}–${times(rr.hi)},含 1 倍(没关系):这批人说明不了有没有关系,不等于书上说错了;按这批人,${bound}。`;
		}
		// 命题里事先写了「至少几倍」:按那个倍数与这一条实际用的门槛,写出要判得出来大约每组要几人(八成把握;按没条件那组的比例估)
		const minLift = frac(s.params && s.params.minLift); const thr = Number(s.threshold);
		if(s.verdict === 'not_supported' && Number.isFinite(minLift) && minLift > 0 && Number.isFinite(r0) && r0 > 0 && thr > 0){
			const target = Math.min(1, r0 * minLift);
			const need = twoProportionSampleSize(target, r0, thr, alt);
			const have = Math.min((t.featureAndLabel || 0) + (t.featureOnly || 0), (t.labelOnly || 0) + (t.neither || 0));
			if(need){ sizeNote = `${sizeNote ? `${sizeNote} ` : ''}命题要求至少 ${times(minLift)} 倍:按没条件那组的 ${pct(r0)} 估,在这一条的门槛(${pfmt(s.threshold)})下要有八成把握判出这样的倍数,每组约需 ${need} 人;这次人少的那组 ${have} 人。`; }
		}
		if(rr && rr.estimable && !rr.corrected){ key = <Nums items={[[times(rr.rr), '倍数'], [`${times(rr.lo)}–${times(rr.hi)}`, '95% 区间'], s.threshold ? [pfmt(s.p), `p · 门槛 ${pfmt(s.threshold)}`] : null]} note={`倍数 = 有条件的人${q(ph.result)}的比例 ÷ 没有的人的(1 = 一样多)· 判得出的 ${s.n} 人`} />; }
		else if(rr && rr.estimable){ key = <p className="verify-key is-soft">算不出可靠的倍数<span>有一组里没有结果为是的人;修正后的估计在「统计细节」里</span></p>; }
	}else if(s.kind === 'rate'){
		const r = frac(s.rate); const p0 = frac(s.p0);
		// 区间与结论同一个检验倒过来求、同一档门槛(单侧 1 − 2α′ / 双侧 1 − α′):区间不含对照比例 ⇔ 判「显著」,两者不会打架
		const iv = s.threshold ? rateInterval(Number(s.hits) || 0, Number(s.n) || 0, alt, s.threshold, { p0, significant: !!s.significant }) : null;
		const ivText = iv ? `(${levelText(iv.level)} 区间 ${pctNear(iv.lo, p0)}–${pctNear(iv.hi, p0)})` : '';
		const say = `${hasCond ? `有${q(ph.cond)}的 ${s.n} 人里` : `样本 ${s.n} 人里`},${q(ph.result)}的 ${s.hits} 人,占 ${pct(r)}${ivText};对照比例 ${pct(p0)}`;
		const wrongWay = (alt === 'greater' && r < p0) || (alt === 'less' && r > p0);
		if(s.verdict === 'holds'){ reason = `${say}:${alt === 'greater' ? '明显更高' : (alt === 'less' ? '明显更低' : '明显不同')},纯属偶然很难差这么多。`; }
		else if(hint && hint.sequentialStop){ reason = `${say}。按 Holm 逐步校正,排在前面的一条没过,这条也到此为止。`; }
		else if(wrongWay){ reason = `${say} —— 方向与书上说的相反(书上说比对照比例${alt === 'less' ? '低' : '高'})。这批人不支持这条断语;没有另做反方向的检验,只是照实写出方向。`; }
		else{ reason = `${say}。这点差距,纯属偶然也常出现。`; }
		if(iv && iv.tie){ reason = `${reason} 区间的一端正好落在对照比例上:按精确检验,这次${s.significant ? '不含' : '含'}对照比例。`; }
		// 全样本里结果本来占几成(判据计数里有):事件本来就少见时,和 1/2 比几乎永远「看不出关系」,用户容易误以为书上说错了
		const base = (run.definitions || []).find((d)=>d.name === s.feature);
		if(base && (base.yes + base.no) > 0){ const br = base.yes / (base.yes + base.no); sizeNote = `参照:整个样本里${q(ph.result)}的占 ${pct(br)}(${base.yes} / ${base.yes + base.no} 人)${Number.isFinite(p0) && Math.abs(br - p0) > 0.15 ? ` —— 和对照比例 ${pct(p0)} 差得远,对照比例取「整个样本的比例」往往更合适` : ''}。`; }
		if(s.verdict !== 'insufficient'){ key = <Nums items={[[pct(r), hasCond ? '有条件的人里占' : '样本里占'], [pct(p0), '对照比例'], s.threshold ? [pfmt(s.p), `p · 门槛 ${pfmt(s.threshold)}`] : null]} />; }
	}
	if(s.kind === 'implication' && s.verdict !== 'insufficient' && s.support > 0){
		key = <Nums items={[[`${s.support}`, '满足条件'], [`${s.counterexamples}`, '反例'], s.counterexamples ? [pct(s.counterexamples / s.support), '反例率'] : [pct(zeroCountUpper95(s.support)), '反例率 95% 上界']]} />;
	}
	const unknown = (s.unknown || 0) + (s.whereUnknown || 0);
	// 门槛比较的符号照实写:Holm 按顺序已停的那条 p 不大于自己那一档门槛,仍判不支持
	const below = s.significant || (hint && hint.sequentialStop);
	// 方向与书上相反的「看不出关系」:结论行直接写出来(不另做检验;比较两组看两组比例,占几成看与对照比例)
	const r1x = s.kind === 'rate' ? frac(s.rate) : frac(s.rateWithFeature); const r0x = s.kind === 'rate' ? frac(s.p0) : frac(s.rateWithoutFeature);
	const against = (s.kind === 'association' || s.kind === 'rate') && s.verdict === 'not_supported' && ((alt === 'greater' && r1x < r0x) || (alt === 'less' && r1x > r0x));
	const acts = [];
	if(actions){
		if(s.verdict === 'refuted' && actions.onAskRate){ acts.push(<XQButton key="rate" size="small" onClick={actions.onAskRate}>改问「占几成」</XQButton>); }
		if(s.verdict === 'holds' && actions.onRetest){ acts.push(<XQButton key="retest" size="small" onClick={actions.onRetest}>换下一批人复验…</XQButton>); }
		if(s.verdict === 'insufficient' && actions.onOpenSample){ acts.push(<XQButton key="sample" size="small" onClick={actions.onOpenSample}>换一个大一点的样本</XQButton>); }
		if((s.verdict === 'insufficient' || s.verdict === 'not_supported') && actions.onOpenDefs){ acts.push(<XQButton key="defs" size="small" type="link" onClick={actions.onOpenDefs}>看判据有没有写准</XQButton>); }
	}
	return (
		<section className={`verify-res is-${tone}`}>
			<h3 className="verify-verdict-line" ref={headingRef} tabIndex={headingRef ? -1 : undefined}><i className={`verify-verdict-ic is-${tone}`} aria-hidden="true">{VERDICT_ICON[s.verdict] || ''}</i>{verdictLabel(s.kind, s.verdict)}{against ? ' · 方向与书上相反' : ''}{s.title && !single ? <span className="horosa-script-keep">{s.title}</span> : null}</h3>
			{versionLine ? <p className="verify-version-line">{versionLine}</p> : null}
			<p className="verify-reason">{reason}</p>
			{sizeNote ? <p className="verify-hint">{sizeNote}</p> : null}
			{acts.length ? <div className="verify-next" role="group" aria-label="下一步">{acts}</div> : null}
			{unknown ? <p className="verify-hint">另有 {unknown} 人判不出(盘没起出来,或资料里没写),没算进计数。</p> : null}
			{key}
			{s.kind === 'association' ? <Bars s={s} ph={ph} /> : null}
			{s.kind === 'rate' && s.verdict !== 'insufficient' ? <RateBar s={s} ph={ph} hasCond={hasCond} /> : null}
			{s.kind === 'implication' && (s.counterexampleKeys || []).length ? <Counterexamples s={s} run={run} onExclude={onExclude} onOpenCase={onOpenCase} excluded={excluded} /> : null}
			<EvidenceChain s={s} run={run} nameOf={nameOf} against={against} refs={refs} />
			{s.kind === 'association' && forest ? (
				<Fold title="各组是否一致" sub={run.sample && run.sample.mine ? '性别 / 出生年代' : '资料等级 / 性别 / 出生年代'}>
					<Forest rows={forest} width={width} />
				</Fold>
			) : null}
			{s.verdict !== 'insufficient' && s.kind !== 'implication' ? (
				<Fold title="统计细节" sub={`纯属偶然时出现这样或更极端结果的机会约 ${chance(s.p)}${s.threshold ? (hint && hint.sequentialStop ? `(没超过本档门槛 ${chance(s.threshold)},但逐步校正在前一条就停了)` : `(${s.significant ? '没超过' : '要不超过'} ${chance(s.threshold)} 才算支持)`) : ''}`}>
					<p className="verify-line">{s.kind === 'association' ? `费希尔精确检验(${ALT_TEXT[alt] || ''})` : `二项精确检验(${RATE_ALT_TEXT[alt] || ''})`}:p = <b>{pfmt(s.p)}</b>{s.threshold ? <React.Fragment> {below ? '≤' : '>'} 门槛 <b>{pfmt(s.threshold)}</b>(α = {(s.params || {}).alpha})</React.Fragment> : null}</p>
					<p className="verify-hint">精确值:p = {s.p}{s.threshold ? `,门槛 = ${s.threshold}` : ''}{hint && hint.pMore ? `(多写几位:p = ${hint.pMore},门槛 = ${hint.thresholdMore})` : ''}</p>
					{s.kind === 'association' ? (
						<React.Fragment>
							<table className="verify-table">
								<caption className="verify-sr-only">四格表:有没有{q(ph.cond)} × 是不是{q(ph.result)}的人数</caption>
								<thead><tr><th scope="col"> </th><th scope="col" style={labelCellStyle('结果是')}>结果是</th><th scope="col" style={labelCellStyle('结果否')}>结果否</th><th scope="col" style={labelCellStyle('结果为是的比例')}>结果为是的比例</th></tr></thead>
								<tbody>
									<tr><th scope="row" style={labelCellStyle('有条件')}>有条件</th><td>{t.featureAndLabel}</td><td>{t.featureOnly}</td><td>{pct(frac(s.rateWithFeature))}</td></tr>
									<tr><th scope="row" style={labelCellStyle('没条件')}>没条件</th><td>{t.labelOnly}</td><td>{t.neither}</td><td>{pct(frac(s.rateWithoutFeature))}</td></tr>
								</tbody>
							</table>
							<p className="verify-line">倍数(风险比){rr && rr.estimable ? ` ${times(rr.rr)}${rr.corrected ? '(有一格是 0,各格加 0.5 修正后的估计,仅供参考)' : ''},95% 区间 ${times(rr.lo)}–${times(rr.hi)}` : ' 无法估计'} · 是总体比例的 {times(frac(s.lift))} 倍 · 比值比 {s.oddsRatio === '无定义' && (t.featureAndLabel * t.neither) > 0 ? '∞' : times(frac(s.oddsRatio))}{s.params && s.params.minLift ? ` · 命题要求 ≥ ${s.params.minLift} 倍` : ''} · 判不出 {s.unknown} 人</p>
							<p className="verify-hint">怎么读:倍数 = 有条件的人里结果的比例 ÷ 没有条件的人里的比例(1 = 一样多,2 = 多一倍);「是总体比例的几倍」= 有条件的人的比例 ÷ 整个样本的比例;比值比 = 两组「是比否」之比再相除,结果少见时与倍数接近。</p>
						</React.Fragment>
					) : null}
					{run.correction ? <p className="verify-line">多条命题的校正:{CORRECTION_TEXT[run.correction] || run.correction}</p> : null}
				</Fold>
			) : null}
		</section>
	);
}

// 白话原因 → 该怎么办(错误信息说清出路:可用性启发式第 9 条)
function castAdvice(reason){
	if(reason === '起盘工具没载入'){ return '多半是软件刚打开、起盘工具还没就绪:再点一次「运行」;还是这样,重启软件。'; }
	if(reason === '本机计算服务没起出盘'){ return '本机计算服务没开或还在启动:稍等半分钟再运行;一直这样,重启软件。'; }
	return '把这个代码和断语名告诉我们;先换一个技法或换个样本试试。';
}

// 判据计数(是 / 否 / 判不出):试跑也看它
function Definitions({ run, open }){
	const defs = run.definitions || [];
	if(!defs.length){ return null; }
	const cs = run.cellStats || {};
	const ex = {}; (run.defExamples || []).forEach((d)=>{ if(d && d.name){ ex[d.name] = d; } });
	const names = (list)=>(list || []).map((x)=>x.name || x.key).join('、');
	return (
		<Fold className="verify-defs" title="判据有没有写准" sub={defs.map((d)=>`${d.name} ${d.yes} 是`).join(' · ')} open={open || defs.some((d)=>!d.yes || !d.no)}>
			<table className="verify-table">
				<caption className="verify-sr-only">每个判据在这批人里判出「是 / 否 / 判不出」各多少人</caption>
				<thead><tr><th scope="col" style={labelCellStyle('判据')}>判据</th><th scope="col" style={labelCellStyle('是')}>是</th><th scope="col" style={labelCellStyle('否')}>否</th><th scope="col" style={labelCellStyle('判不出')}>判不出</th></tr></thead>
				<tbody>{defs.map((d)=><tr key={d.name} className={!d.yes || !d.no ? 'is-warn' : ''}><th scope="row" className="horosa-script-keep">{!d.yes || !d.no ? '! ' : ''}{d.name}</th><td>{d.yes}</td><td>{d.no}</td><td>{d.unknown}</td></tr>)}</tbody>
			</table>
			<p className="verify-hint">「没有一个是」或「没有一个否」多半是判据没写准(段名、词)。</p>
			{Object.keys(ex).length ? (
				<details className="verify-fold verify-defs-ex">
					<summary><b>看几例</b><span>每个判据判成「是 / 否 / 判不出」的各列几个人(判成「是」的附上正文里命中的那一句),对照命盘看判得对不对</span></summary>
					<ul className="verify-defs-ex-list">{defs.map((d)=>(ex[d.name] ? <li key={d.name}><b className="horosa-script-keep">{d.name}</b>{ex[d.name].yes && ex[d.name].yes.length ? (ex[d.name].yes.some((p)=>p.hit) ? (
						// 判成「是」的每人一行:人名 + 命中的那一句(看正文的判据才有;没有命中句的照旧只写名字)
						<div className="verify-ex-yes"><span>是:</span><ul className="verify-ex-hits">{ex[d.name].yes.map((p)=><li key={p.key}><b className="horosa-script-keep">{p.name || p.key}</b>{p.hit ? <span className="verify-ex-hit horosa-script-keep">「{p.hit}」</span> : null}</li>)}</ul></div>
					) : <span>是:{names(ex[d.name].yes)}</span>) : null}{ex[d.name].no && ex[d.name].no.length ? <span>否:{names(ex[d.name].no)}</span> : null}{ex[d.name].unknown && ex[d.name].unknown.length ? <span>判不出:{names(ex[d.name].unknown)}</span> : null}</li> : null))}</ul>
				</details>
			) : null}
			{Object.keys(cs).length ? <p className="verify-hint">起盘:{Object.keys(cs).map((k)=>`${k} 成功 ${cs[k].ok}、失败 ${cs[k].failed}${cs[k].truncated ? `、正文太长截断 ${cs[k].truncated}` : ''}`).join(';')}</p> : null}
		</Fold>
	);
}

// 结果栏多宽(森林图按它画、比例图窄时把标签挪到上一行):量自己的容器,不用视口宽 ÷ 缩放
function useBoxWidth(dep){
	const ref = React.useRef(null);
	const [w, setW] = React.useState(0);
	React.useEffect(()=>{
		const el = ref.current;
		if(!el){ return undefined; }
		setW(el.clientWidth);
		const ro = createDeferredResizeObserver(()=>{ if(ref.current){ setW(ref.current.clientWidth); } });
		if(!ro){ return undefined; }
		ro.observe(el);
		return ()=>ro.disconnect();
	}, [dep]);
	return [ref, w];
}

// refsFor = 证据链标前提编号的那条命题的 id(只有这次结果用的就是中栏现在那条命题时才给;别的情况空着,不标编号)
export default function VerifyResults({ run, stale, staleText, phrases, techName, onExclude, onOpenCase, excluded, headingRef, unsaved, readonly, versionLine, actions, sampleText, refsFor = '' }){
	const [boxRef, width] = useBoxWidth(run ? `${run.at}:${castFailures(run).some((f)=>f.ok === 0)}` : '');
	const [defsOpenTick, setDefsOpenTick] = React.useState(0);
	if(!run){ return <p className="verify-norun">{readonly ? '这一版没跑过。' : '还没跑过。补齐前提里的虚线块,点「运行」;想先看看判据写得对不对,点「先试 60 人」。'}</p>; }
	const nameOf = (t)=>(typeof techName === 'function' ? techName(t) : t);
	const fails = castFailures(run);
	const blocked = fails.filter((f)=>f.ok === 0);
	const partialFails = fails.filter((f)=>f.ok > 0);
	const partial = runIsPartial(run);
	// 读结论必需的前提直接写出来(不藏在悬停提示里:键盘与触控看不到,WCAG 2.2 SC 1.4.13 / 2.1.1)
	const mine = !!(run.sample && run.sample.mine);
	const caveat = run.mode === 'certificate' ? (run.note || '命令行跑出的凭据')
		: (mine ? '结论只代表你存的这批命盘(人数少时偶然的影响很大);命主实况答「不详」、人生事件一条没记的人不进计数;用的是你现在的排盘设置 —— 要可复核的凭据,照「别人怎么复核」导出给命令行跑(会连命例文件一起导出)。'
			: '结论只代表名人库按编号取的这批人;生平里没记的事按「否」算(没记结婚不等于没结婚);用的是你现在的排盘设置,别人复现不了 —— 要可复核的凭据,照「别人怎么复核」导出给命令行跑。');
	const head = (
		<p className="verify-runhead">
			{run.imported ? '导入 · ' : ''}{run.mode === 'certificate' ? '凭据 · 指纹一致' : (run.trial ? '试跑' : (run.imported ? '在别的电脑上运行' : '本机运行'))} · {fmtTime(run.at)}{sampleText ? ` · ${sampleText}` : ''} · 判了 {run.cases} 人{partial && !run.trial ? ` · ${partialReason(run)}` : ''}
		</p>
	);
	// 「看判据有没有写准」:展开判据计数那一块并把焦点挪过去
	const acts = actions ? { ...actions, onOpenDefs: ()=>{ setDefsOpenTick((x)=>x + 1); setTimeout(()=>{ const el = boxRef.current && boxRef.current.querySelector('.verify-defs summary'); if(el && el.focus){ el.focus(); } }, 30); } } : null;
	if(blocked.length){
		// 诊断信息:技法、人数、错误码各多少(一键复制,报告问题时用)
		const diag = blocked.map((f)=>`${f.technique} 失败 ${f.failed}:${Object.entries(((run.cellStats || {})[f.technique] || {}).codes || {}).map(([c, n])=>`${c}×${n}`).join(' ')}`).join(';');
		return (
			<div className="verify-results" ref={boxRef}>
				{head}
				{/* 不用 role=alert:运行结束时焦点已落到这里的标题、状态区也念了一遍,再加 alert 会连念三遍 */}
				<div className="verify-castfail">
					<h3 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>这次没有结论:盘没起出来</h3>
					<ul>{blocked.map((f)=><li key={f.technique}><b>{nameOf(f.technique)}</b>:{f.failed} 人一个都没起出盘 —— {f.reason}。{castAdvice(f.reason)}</li>)}</ul>
					<p>盘没起出来时判据全是「判不出」,算出来的东西说明不了这条断语,所以这次不给结论{unsaved ? ',也没有存;之前的结果不受影响' : ''}。</p>
					{actions ? <div className="verify-next" role="group" aria-label="下一步">
						{actions.onRetry ? <XQButton size="small" type="primary" onClick={actions.onRetry}>再运行一次</XQButton> : null}
						{actions.onCopyDiag ? <XQButton size="small" onClick={()=>actions.onCopyDiag(diag)}>复制诊断信息</XQButton> : null}
					</div> : null}
				</div>
			</div>
		);
	}
	const single = (run.statements || []).length === 1;
	return (
		<div className={`verify-results${stale ? ' is-stale' : ''}${width > 0 && width < 460 ? ' is-narrow' : ''}`} ref={boxRef}>
			{stale ? <p className="verify-stale" role="status">{staleText || '命题改过了,下面是上一次的结果 —— 再运行一次看新的。'}</p> : null}
			{head}
			{/* 逐例明细住 IndexedDB(断语库只存裁决与计数):这台电脑上没有那份明细时照实说,结论本身不受影响 */}
			{run.detailsMissing ? <p className="verify-caveat" role="note">{readonly
				? '这一版留档的逐例明细(人名、例子、分组效应表)不在这台电脑上 —— 换过电脑、恢复过备份,或当时没能存下。下面的裁决与计数不受影响;旧版不能就地重跑。要看明细:回原来那台电脑「⋯ → 导出整条」,再在这里「⋯ → 导入…」选这个文件、点「并入现有这一条」(不是另建副本)。'
				: '这次运行的逐例明细(人名、例子、分组效应表)不在这台电脑上 —— 换过电脑、恢复过备份,或当时没能存下。下面的裁决与计数不受影响;重新运行会按当前设置得到一份新的明细。'}</p> : null}
			{run.detailsUnreadable ? <p className="verify-caveat" role="note">这次运行的逐例明细暂时读不出来(本机的明细库没打开)。下面的裁决与计数不受影响。<XQButton size="small" type="link" onClick={()=>{ retryRunDetails(); }}>重试</XQButton>(几次都不行就重启软件再看)</p> : null}
			{run.detailsVolatile ? <p className="verify-warn" role="note">{readonly
				? '本机存储已满,这一版的逐例明细没能存下,只在这次打开期间看得到;裁决与计数已存好。要留下明细:「⋯ → 导出整条」存成文件。'
				: '本机存储已满,这次运行的逐例明细没能存下,只在这次打开期间看得到;裁决与计数已存好。要留下明细:到「存储健康」腾出空间后重新运行,或「⋯ → 导出整条」存成文件。'}</p> : null}
			{run.detailsLoading ? <p className="verify-caveat" role="status">正在读取这次运行的逐例明细…</p> : null}
			{partialFails.map((f)=><p key={f.technique} className="verify-warn" role="note">{nameOf(f.technique)}有 {f.failed} 人没起出盘({f.reason}):这些人记作「判不出」,没算进下面的计数。</p>)}
			{partial ? (
				<section className="verify-res is-muted">
					<h3 className="verify-verdict-line" ref={headingRef} tabIndex={headingRef ? -1 : undefined}><i className="verify-verdict-ic is-muted" aria-hidden="true">…</i>未跑完 · 不作结论</h3>
					<p className="verify-reason">{partialReason(run)}。只看一部分人,结论会随人数变 —— 先看下面「判据有没有写准」:每个判据都有「是」也有「否」,再{run.capped ? '照「别人怎么复核」导出到命令行跑全量' : '点「运行」跑全量'}。</p>
				</section>
			) : (
				<React.Fragment>
					<p className="verify-caveat">{caveat}</p>
					{(run.statements || []).map((s, i)=><Statement key={s.id} s={s} run={run} single={single} ph={phOf(phrases, s)} onExclude={readonly ? null : onExclude} onOpenCase={onOpenCase} excluded={excluded} headingRef={i === 0 ? headingRef : undefined} versionLine={i === 0 && !stale ? versionLine : ''} actions={readonly || stale ? null : acts} width={width} nameOf={nameOf} refs={!!refsFor && !stale && !readonly && s.id === refsFor} />)}
				</React.Fragment>
			)}
			<Definitions key={defsOpenTick} run={run} open={partial || defsOpenTick > 0} />
		</div>
	);
}

// 给结果页的每条命题补上「占几成有没有条件」与句子里条件 / 结果的判据名(内核结果里没有这两项,按命题补)
export function withRateCond(run, claim){
	if(!run || !claim){ return run; }
	const byId = {}; claimStatements(claim).forEach((st, i)=>{ byId[st.id || `s${i + 1}`] = st; });
	return { ...run, statements: (run.statements || []).map((s)=>{
		const st = byId[s.id];
		const out = { ...s, names: sentenceNames(st) };   // 证据链按名字从判据计数里取条件 / 结果那两行
		return s.kind === 'rate' ? { ...out, params: { ...(s.params || {}), hasCond: !!rateCondition(st) } } : out;
	}) };
}
