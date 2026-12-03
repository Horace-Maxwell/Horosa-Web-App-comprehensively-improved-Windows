import { Component } from 'react';
import { XQPolarityMark } from '../xq-icons';
import { XQTabs, XQSegmented } from '../xq-ui';
import { runElection, ELECTION_TIMING_EMPTY } from '../../divination/election/electionEngine';
import { judgeLayerOverrides } from '../../utils/judgeLayerOverrides';
import { CLASSICAL_GLOBALS_EVENT } from '../../utils/classicalChartGlobals';
import { DIVINATION_JUDGE_EVENT } from '../../utils/divinationJudgeGlobals';
import { buildElectionSnapshot } from '../../divination/election/electionSnapshot';
import { saveModuleAISnapshot } from '../../utils/moduleAiSnapshot';
import { lotDerivedHouses } from '../../divination/election/lotsEngine';
import { essentialMatrix, accidentalTable, receptionReport, facePositions } from '../../divination/election/dignityReport';
import { agrippaFaceImage } from '../../divination/data/decanImages';
import { PLANETS } from '../../divination/data/planets';
import { labelCellStyle, withLabelCell } from '../../utils/labelCell';
import { ELECTION_PARAM_BY_KEY } from '../../divination/election/electionParams';

// 「合参」页的引导文字(路径 / 按钮名与左栏实际控件一一对应;左栏改名时这里同改)
export const HESHEN_GUIDE = {
	legend: '合参四段 ＝ 本命过运（永久过运）／时主吉运期（年月日限·法达大运子运·ZR L1/L2）／回归盘与主限／时势合参。事在人为 ＋ 本命盘 ＞ 择日盘。前三段先在左栏「本命合参」点「选本命盘」；第三段再点「拉日/月返盘」「拉主限命中」；第四段在左栏「时势合参」点「拉时势盘」。',
	natalEmpty: '左栏「本命合参」点「选本命盘」后，显示择日 × 本命过运。',
	timelordEmpty: '选本命盘后，显示年/月/日限、法达大运子运、ZR L1/L2 与其主星在事盘的状态。',
	timelordNote: '左栏「流派口径」里的「法达夜生交点位」「ZR 起算点」两项可切换口径。',
	returnEmpty: '选本命盘后，左栏点「拉日/月返盘」，显示择日时刻所处日返 / 月返之利钝（日返 365.25 日、月返 27.3 恒星月还度）。',
	pdEmpty: '选本命盘后，左栏点「拉主限命中」，列出择日日期前后 ±240 日的主限命中。',
	mundaneEmpty: '左栏「时势合参」点「拉时势盘」后，显示择日命度 × 时势盘（入宫 / 新满月 / 食）。',
};
// 主限时间钥匙的可见说明行:说清它管什么、什么时候才用得上(没选本命盘时直说)
export function pdTimeKeyNote(eff, hasNatal){
	const spec = ELECTION_PARAM_BY_KEY.pdTimeKey;
	const v = eff && eff.pdTimeKey !== undefined ? eff.pdTimeKey : spec.default;
	const opt = (spec.options || []).find((o) => o.value === v);
	const head = `主限时间钥匙（左栏「流派口径」里，当前 ${opt ? opt.label : v}）：主限弧几度折一年，只影响这里的主限命中`;
	// 改了钥匙,已拉的那份随即作废、左栏按钮回到「拉主限命中」(不是「重拉主限」)—— 说明照按钮实际文字写
	return hasNatal ? `${head}；改了之后已拉的主限命中作废，要再点一次「拉主限命中」才生效。` : `${head}；还没选本命盘，这一项暂时用不上。`;
}

const TabPane = XQTabs.TabPane;
let _lastElectionSnap = '';
function cn(k){ return (PLANETS[k] || {}).cn || k; }
const ASPECT_CN = { 0: '合相', 60: '六合', 90: '四分(刑)', 120: '三合', 180: '对分(冲)' };

const SEV = {
	critical: { cn: '严重·红线', cls: 'sev-critical' },
	high: { cn: '较重', cls: 'sev-high' },
	medium: { cn: '中等', cls: 'sev-medium' },
	low: { cn: '轻微', cls: 'sev-low' },
	info: { cn: '注记', cls: 'sev-info' },
};
// 评级 / 吉凶色走主题语义色(亮 / 暗各一份,layouts/app/01-base.less);分数字与药丸底同色,药丸上的字 = on-solid。
const VERD = { good: { cn: '吉', color: 'var(--horosa-grade-excellent, #2f9e6f)' }, neutral: { cn: '平', color: 'var(--horosa-grade-fair, #3b82f6)' }, caution: { cn: '留意', color: 'var(--horosa-sev-medium, #d2a01f)' }, bad: { cn: '凶', color: 'var(--horosa-grade-bad, #cf5b45)' } };
const GRADE = {
	excellent: { cn: '极佳', color: 'var(--horosa-grade-excellent, #2f9e6f)', desc: '窗口内难得的好时刻。' },
	good: { cn: '不错', color: 'var(--horosa-grade-good, #1aa3b8)', desc: '吉多于凶，可用。' },
	fair: { cn: '中等', color: 'var(--horosa-grade-fair, #3b82f6)', desc: '吉凶参半，可再优化。' },
	poor: { cn: '欠佳', color: 'var(--horosa-grade-poor, #e07a3b)', desc: '凶多于吉，建议换时刻。' },
	disqualified: { cn: '不宜（含红线）', color: 'var(--horosa-grade-bad, #cf3b3b)', desc: '命中硬伤，强烈建议另择时刻。' },
};
function lineCls(pol){ return 'horosa-divi-testi' + (pol === 'positive' ? ' is-pos' : (pol === 'negative' ? ' is-neg' : '')); }
function barColor(verdict){ return (VERD[verdict] || VERD.neutral).color; }

class ElectionJudgment extends Component{
	constructor(props){
		super(props);
		// 阿拉伯点页的纯视图态(分组/派生宫开关),不入存档。
		this.state = { lotGroup: 'hermetic', lotDerive: 'none' };
	}
	componentDidMount(){
		this.saveSnap();
		// 判读在 render 现取双 store 全局键(peregrineScore/almuten 口径/judge 键),
		// 但改档不触发本组件任何 React 更新 → 双事件监听补重渲(与 AstroAspect 同范式)。
		this._onGlobals = () => this.forceUpdate();
		if(typeof window !== 'undefined'){
			window.addEventListener(CLASSICAL_GLOBALS_EVENT, this._onGlobals);
			window.addEventListener(DIVINATION_JUDGE_EVENT, this._onGlobals);
		}
	}
	componentWillUnmount(){
		if(typeof window !== 'undefined' && this._onGlobals){
			window.removeEventListener(CLASSICAL_GLOBALS_EVENT, this._onGlobals);
			window.removeEventListener(DIVINATION_JUDGE_EVENT, this._onGlobals);
		}
	}
	componentDidUpdate(){ this.saveSnap(); }

	// 尊贵强弱页:五重本质矩阵 + 偶然满分表 + Almuten 五点矩阵 + 接纳五级 + 面神像(折叠)。
	renderDignityTab(j){
		const facts = j.facts;
		const eff = j.calibre && j.calibre.eff;
		const ess = essentialMatrix(facts, eff);
		const acc = accidentalTable(facts, eff);
		const recs = receptionReport(facts);
		const af = facts.almuten || null;
		const faces = facePositions(facts);
		const dot = (v) => (v ? '●' : '');
		const AF_SEVEN = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'];
		return (
			<div className="horosa-divi-judge">
				<div className="horosa-divi-card">
					<div className="horosa-divi-card-head">五重本质尊贵矩阵 <span style={{ color: 'var(--horosa-text-secondary)', fontWeight: 400 }}>界/三分随流派口径；庙5 旺4 三分3 界2 面1／陷−5 弱−4 外来−5</span></div>
					<div style={{ overflowX: 'auto' }}>
						<table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse', textAlign: 'center' }}>
							<thead><tr style={{ color: 'var(--horosa-text-secondary)' }}>
								<th style={withLabelCell({ padding: '3px 4px', textAlign: 'left' }, '星')}>星</th><th style={labelCellStyle('落座')}>落座</th><th style={labelCellStyle('庙')}>庙</th><th style={labelCellStyle('旺')}>旺</th><th style={labelCellStyle('三分')}>三分</th><th style={labelCellStyle('界')}>界</th><th style={labelCellStyle('面')}>面</th><th style={labelCellStyle('陷')}>陷</th><th style={labelCellStyle('弱')}>弱</th><th style={labelCellStyle('外来')}>外来</th><th style={labelCellStyle('小计')}>小计</th>
							</tr></thead>
							<tbody>
								{ess.map((r) => (
									<tr key={r.key} style={{ borderTop: '1px dashed var(--horosa-border)' }}>
										<td style={withLabelCell({ padding: '3px 4px', textAlign: 'left', fontWeight: 600 }, r.cn)}>{r.cn}</td>
										<td>{r.signCn} {r.signlon !== undefined ? Math.floor(r.signlon) + '°' : ''}</td>
										<td style={{ color: 'var(--horosa-jx-ji)' }}>{dot(r.domicile)}</td>
										<td style={{ color: 'var(--horosa-jx-ji)' }}>{dot(r.exaltation)}</td>
										<td style={{ color: 'var(--horosa-jx-ji)' }}>{r.triplicity ? '●' : (r.triplicityPart ? '共' : '')}</td>
										<td style={{ color: 'var(--horosa-jx-ji)' }}>{dot(r.term)}</td>
										<td style={{ color: 'var(--horosa-jx-ji)' }}>{dot(r.face)}</td>
										<td style={{ color: 'var(--horosa-jx-xiong)' }}>{dot(r.detriment)}</td>
										<td style={{ color: 'var(--horosa-jx-xiong)' }}>{dot(r.fall)}</td>
										<td style={{ color: 'var(--horosa-jx-xiong)' }}>{dot(r.peregrine)}</td>
										<td style={{ fontWeight: 600, color: r.score > 0 ? 'var(--horosa-jx-ji)' : (r.score < 0 ? 'var(--horosa-jx-xiong)' : 'inherit') }}>{r.score > 0 ? '+' : ''}{r.score}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
				<div className="horosa-divi-card">
					<div className="horosa-divi-card-head">偶然尊贵满分表 <span style={{ color: 'var(--horosa-text-secondary)', fontWeight: 400 }}>±38 域·1647 印本全表（宫位/顺逆/迟疾/东出西入/三态/紧密相位/王凶星/围攻）</span></div>
					{acc.map((r) => (
						<details key={r.key} style={{ margin: '2px 0' }}>
							<summary style={{ cursor: 'pointer', fontSize: 12.5, listStyle: 'none' }}>
								<span style={{ fontWeight: 600 }}>{r.cn}</span>
								<span style={{ float: 'right', fontWeight: 700, color: r.total > 0 ? 'var(--horosa-jx-ji)' : (r.total < 0 ? 'var(--horosa-jx-xiong)' : 'inherit') }}>{r.total > 0 ? '+' : ''}{r.total}</span>
							</summary>
							<div style={{ padding: '2px 0 4px 12px' }}>
								{r.items.map((it, i) => (
									<div key={i} className="horosa-divi-line" style={{ fontSize: 11.5, color: it.score > 0 ? 'var(--horosa-jx-ji)' : 'var(--horosa-jx-xiong)' }}>{it.text_zh}</div>
								))}
							</div>
						</details>
					))}
				</div>
				{af ? (
					<div className="horosa-divi-card">
						<div className="horosa-divi-card-head">Almuten Figuris（{af.points.length === 5 ? '五' : '四'}命点逐点计分）</div>
						<div style={{ overflowX: 'auto' }}>
							<table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse', textAlign: 'center' }}>
								<thead><tr style={{ color: 'var(--horosa-text-secondary)' }}>
									<th style={withLabelCell({ padding: '3px 4px', textAlign: 'left' }, '命点')}>命点</th>
									{AF_SEVEN.map((k) => <th key={k} style={labelCellStyle(cn(k))}>{cn(k)}</th>)}
								</tr></thead>
								<tbody>
									{af.points.map((pt) => (
										<tr key={pt.label} style={{ borderTop: '1px dashed var(--horosa-border)' }}>
											<td style={withLabelCell({ padding: '3px 4px', textAlign: 'left' }, pt.label)}>{pt.label}</td>
											{AF_SEVEN.map((k) => <td key={k} style={{ opacity: pt.scores[k] ? 1 : 0.3 }}>{pt.scores[k] || ''}</td>)}
										</tr>
									))}
									<tr style={{ borderTop: '1px solid var(--horosa-border)', fontWeight: 700 }}>
										<td style={withLabelCell({ padding: '3px 4px', textAlign: 'left' }, '合计')}>合计</td>
										{AF_SEVEN.map((k) => <td key={k} style={{ color: af.winners.indexOf(k) >= 0 ? 'var(--horosa-accent-strong)' : 'inherit' }}>{af.totals[k] || ''}</td>)}
									</tr>
								</tbody>
							</table>
						</div>
						<div className="horosa-divi-kv" style={{ marginTop: 4 }}>胜利星：<b style={{ color: 'var(--horosa-accent-strong)' }}>{af.winners.map(cn).join('、')}</b>（{af.best} 分）{af.winners.length > 1 ? '——并列时以得派/近角/近区分光决胜' : ''}</div>
						{(af.caveats || []).map((c, i) => <div key={i} className="horosa-divi-note">{c}</div>)}
					</div>
				) : null}
				<div className="horosa-divi-card">
					<div className="horosa-divi-card-head">接纳与互容（五级：庙＞旺＞三分＞界＞面）</div>
					{recs.length ? recs.map((r, i) => (
						<div key={i} className={'horosa-divi-testi ' + (r.harmful ? 'is-neg' : (r.strong ? 'is-pos' : ''))}>
							<span className="dot">{r.harmful ? '✗' : (r.strong ? '✓' : '·')}</span><span>{r.text}</span>
						</div>
					)) : <div className="horosa-divi-line">本盘无接纳关系回传。</div>}
				</div>
				<details className="horosa-divi-card" style={{ display: 'block' }}>
					<summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 12.5 }}>面神像（上升度／月亮度所在十分度形像·默认收起）</summary>
					{faces.map((f, i) => {
						const img = agrippaFaceImage(f.sign, f.faceIndex);
						return (
							<div key={i} style={{ marginTop: 6 }}>
								<div className="horosa-divi-kv"><b>{f.label}</b>：{f.signCn} 第 {f.faceIndex + 1} 面（面主 {f.rulerCn}）</div>
								{img ? (
									<div style={{ fontSize: 11.5, opacity: 0.8, paddingLeft: 10 }}>
										<div>形像：{img.agrippa}{img.picatrix ? `／又作:${img.picatrix}` : ''}</div>
										<div>征义：{img.meaning}</div>
									</div>
								) : null}
							</div>
						);
					})}
				</details>
			</div>
		);
	}

	// 择前考量页:三组清单 ✓/✗ + 原意 + 本盘实测;第7宫=占星师单独高亮;不计分。
	renderConsiderationsTab(j){
		const c = j.considerations;
		if(!c) return <div className="horosa-divi-judge"><div className="horosa-divi-note">无考量数据。</div></div>;
		const vColor = c.verdict === 'good' ? 'var(--horosa-jx-ji)' : (c.verdict === 'caution' ? 'var(--horosa-sev-medium)' : 'var(--horosa-jx-xiong)');   // 实底 × on-solid 字(主题合同成对算过)
		const row = (it, i) => {
			const info = it.severity === 'info';
			const miss = !it.hit;
			const cls = info ? '' : (it.hit ? ' is-neg' : ' is-pos');
			return (
				<details key={it.key + i} style={{ margin: '1px 0' }}>
					<summary style={{ cursor: 'pointer', listStyle: 'none' }} className={'horosa-divi-testi' + cls}>
						<span className="dot">{info ? '·' : (it.hit ? '✗' : '✓')}</span>
						<span>{it.title}{it.detail ? <span style={{ color: 'var(--horosa-text-secondary)' }}>　{it.detail}</span> : null}</span>
					</summary>
					<div className="horosa-divi-note" style={{ paddingLeft: 22 }}>{it.meaning}{miss && !info ? '（本盘未命中）' : ''}</div>
				</details>
			);
		};
		return (
			<div className="horosa-divi-judge">
				<div className="horosa-divi-card">
					<div className="horosa-divi-banner">
						<span style={{ fontWeight: 700 }}>本盘可判性</span>
						<span className="horosa-divi-sev" style={{ background: vColor, minWidth: 64, fontSize: 12, padding: '2px 10px' }}>{c.verdictCn}</span>
						<span style={{ color: 'var(--horosa-text-secondary)', fontSize: 12 }}>命中 {c.hitCount} 条</span>
					</div>
					{c.astrologer7th.length ? (
						<div className="horosa-divi-kv" style={{ marginTop: 4, color: 'var(--horosa-jx-xiong)' }}>
							⚠ 第 7 宫＝占星师：{c.astrologer7th.map((x) => x.title).join('；')}——判读可靠性受扰（提示,不计入择吉分）。
						</div>
					) : null}
					<div className="horosa-divi-note">择前考量为「暂停反思」的格言式警示,不自动否决;逐条点开看原意。默认不计入总分。</div>
				</div>
				<div className="horosa-divi-card">
					<div className="horosa-divi-card-head">判断前的考量（1647 印本十条＋并列旗标）</div>
					{c.lilly.map(row)}
				</div>
				<div className="horosa-divi-card">
					<div className="horosa-divi-card-head">月之十损（1653 复原本·凡月损必避）</div>
					{c.ramesey.map(row)}
				</div>
				<div className="horosa-divi-card">
					<div className="horosa-divi-card-head">考量书要点（13 世纪一百四十六条精粹）</div>
					{c.bonatti.map(row)}
				</div>
			</div>
		);
	}

	// 「Lot 作上升」派生宫位:none/fortune/spirit。
	renderLotsTab(j){
		const lots = (j.facts && j.facts.lots) || { hermetic: [], topical: [], byId: {} };
		const group = this.state.lotGroup;
		const rows = group === 'hermetic' ? lots.hermetic : (group === 'topical' ? lots.topical : lots.hermetic.concat(lots.topical));
		const deriveKey = this.state.lotDerive;
		const deriveRow = deriveKey !== 'none' ? lots.byId[deriveKey] : null;
		const derived = deriveRow ? lotDerivedHouses(j.facts, deriveRow.lon) : null;
		const topicIds = j.facts.topicLotIds || [];
		return (
			<div className="horosa-divi-judge">
				<div className="horosa-divi-legend">
					公式一律 上升＋X−Y（对 360° 取模），夜生按各点传统决定是否对调；福点与盘面同源，精神点为福点关于上升之镜像。婚姻/爱欲构造可在左栏「流派口径」切换。
				</div>
				<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
					<XQSegmented size="small" value={group}
						options={[{ label: '七赫尔墨斯', value: 'hermetic' }, { label: '分科点', value: 'topical' }, { label: '全部', value: 'all' }]}
						onChange={(e) => this.setState({ lotGroup: (e && e.target) ? e.target.value : e })} />
					<XQSegmented size="small" value={deriveKey}
						options={[{ label: '不派生', value: 'none' }, { label: '福点作升', value: 'fortune' }, { label: '精神作升', value: 'spirit' }]}
						onChange={(e) => this.setState({ lotDerive: (e && e.target) ? e.target.value : e })} />
				</div>
				<div className="horosa-divi-card">
					<div className="horosa-divi-card-head">阿拉伯点位置表{topicIds.length ? <span style={{ color: 'var(--horosa-text-secondary)', fontWeight: 400 }}>　本用事关联：{topicIds.map((id) => (lots.byId[id] ? lots.byId[id].cn : id)).join('、')}</span> : null}</div>
					<div style={{ overflowX: 'auto' }}>
						<table className="horosa-divi-table" style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
							<thead>
								<tr style={{ color: 'var(--horosa-text-secondary)', textAlign: 'left' }}>
									<th style={withLabelCell({ padding: '4px 6px' }, '点')}>点</th>
									<th style={withLabelCell({ padding: '4px 6px' }, '位置')}>位置</th>
									<th style={withLabelCell({ padding: '4px 6px' }, '落宫')}>落宫</th>
									<th style={withLabelCell({ padding: '4px 6px' }, '定位星')}>定位星</th>
									<th style={withLabelCell({ padding: '4px 6px' }, '司掌')}>司掌</th>
								</tr>
							</thead>
							<tbody>
								{rows.map((r) => (
									<tr key={r.id} style={{ borderTop: '1px dashed var(--horosa-border)', background: topicIds.indexOf(r.id) >= 0 ? 'var(--horosa-accent-soft, rgba(184,134,11,0.08))' : 'transparent' }}>
										<td style={{ padding: '4px 6px', fontWeight: topicIds.indexOf(r.id) >= 0 ? 600 : 400 }}>{r.cn}{r.note ? <span style={{ color: 'var(--horosa-text-secondary)' }}>（{r.note}）</span> : ''}</td>
										<td style={{ padding: '4px 6px' }}>{r.signCn} {r.signlon}°</td>
										<td style={{ padding: '4px 6px', whiteSpace: 'nowrap' }}>{r.house ? `${r.house} 宫` : '—'}</td>
										<td style={withLabelCell({ padding: '4px 6px' }, r.dispositorCn)}>{r.dispositorCn}</td>
										<td style={{ padding: '4px 6px', opacity: 0.75 }}>{r.use}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</div>
				{derived ? (
					<div className="horosa-divi-card">
						<div className="horosa-divi-card-head">派生整宫（以{deriveRow.cn}所在 {deriveRow.signCn} 为第 1 位）</div>
						{['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'].map((k) => (
							derived[k] ? <div key={k} className="horosa-divi-testi"><span className="dot">·</span><span>{cn(k)} 在自{deriveRow.cn}起第 {derived[k]} 位{derived[k] === 1 || derived[k] === 10 ? '（要位）' : (derived[k] === 11 ? '（获取之所）' : '')}</span></div> : null
						))}
						<div className="horosa-divi-note">自福点数第 10/1 位重物质显达、第 11 位为获取之所；自精神点同法论心智与事业行动。</div>
					</div>
				) : null}
			</div>
		);
	}
	saveSnap(){
		if(!this._j) return;
		// 回归盘/主限命中为页面按需拉取物 → 随 extra 进快照(与右栏合参卡三同源)。
		try{ const t = buildElectionSnapshot(this._j, { returnSet: this.props.returnSet, pdHits: this.props.pdHits }); if(t && t !== _lastElectionSnap){ _lastElectionSnap = t; saveModuleAISnapshot('election', t, {}); } }catch(e){ /* noop */ }
	}
	render(){
		const { chart, topicId, natalFacts, mundaneSet, westSchool, surgeryPart, crisisBase, electionParams, tradeSide, talismanStar, surgeryPartOpposite } = this.props;
		let j = null; let err = null;
		// 判读全局层(judgeLayerOverrides 只含用户改过的键;默认 {} = 行为字节不变)
		// + 左栏「流派口径」逐项覆盖(electionParams;''=随流派)+分科专属输入(买卖方向/护符主星/部位对宫)。
		try{ j = chart ? runElection(chart, topicId, natalFacts, mundaneSet, { westSchool, surgeryPart, crisisBase, ...judgeLayerOverrides(), electionParams: electionParams || null, tradeSide: tradeSide || '', talismanStar: talismanStar || null, surgeryPartOpposite: !!surgeryPartOpposite }) : null; }catch(e){ err = e; console.error('runElection failed', e); }
		this._j = j;
		if(!chart) return <div className="horosa-divi-judge"><div className="horosa-divi-note">排盘中…</div></div>;
		if(err || !j) return <div className="horosa-divi-judge"><div className="horosa-divi-note">判断生成失败：{String((err && err.message) || err || '无结果')}</div></div>;

		const o = j.overall;
		const g = GRADE[o.grade] || GRADE.fair;
		// 应期列表 = 引擎 j.timing(与快照 [应期] 同一份:月亮将成的托勒密主相位,随用星集与容许度档)
		const moonApply = j.timing || [];
		const critCount = j.hard_flags.filter((f) => f.severity === 'critical').length;
		const highCount = j.hard_flags.filter((f) => f.severity === 'high').length;
		const tp = j.topicPack;

		return (
			<XQTabs defaultActiveKey="overall" className="horosa-inspector-tabs horosa-content-tabs">
				<TabPane tab="总评" key="overall">
					<div className="horosa-divi-judge">
						<div className="horosa-divi-card">
							<div className="horosa-divi-banner">
								<span className="horosa-divi-score" style={{ color: g.color }}>{o.score}<small> /100</small></span>
								<span className="horosa-divi-sev" style={{ background: g.color, minWidth: 64, fontSize: 12, padding: '2px 10px' }}>{g.cn}</span>
							</div>
							<div className="horosa-divi-kv" style={{ opacity: 0.8 }}>{g.desc}</div>
							<div className="horosa-divi-kv" style={{ marginTop: 4 }}>{o.headline}</div>
							{(critCount || highCount) ? <div className="horosa-divi-kv" style={{ marginTop: 2 }}>红线命中：{critCount ? `严重 ${critCount} 项` : ''}{critCount && highCount ? '、' : ''}{highCount ? `较重 ${highCount} 项` : ''}（详见「红线」页）</div> : null}
						</div>
						<div className="horosa-divi-card">
							<div className="horosa-divi-card-head">起盘时刻（哪一刻 ＝ 这张盘）</div>
							<div className="horosa-divi-line">{j.castMoment}</div>
						</div>
						<div className="horosa-divi-card">
							<div className="horosa-divi-card-head">各分项评分（满分 100）</div>
							{j.sections.map((s) => (
								<div key={s.key} className="horosa-divi-barrow">
									<span className="lbl">{s.title}</span>
									<span className="horosa-divi-bar"><i style={{ width: s.score + '%', background: barColor(s.verdict) }} /></span>
									<span className="num">{s.score}</span>
								</div>
							))}
						</div>
						<div className="horosa-divi-note">{o.no_perfect_chart_note}</div>
					</div>
				</TabPane>

				<TabPane tab="红线" key="flags">
					<div className="horosa-divi-judge">
						<div className="horosa-divi-legend">
							「红线」＝ 对本用事的硬伤。<b style={{ color: 'var(--horosa-grade-bad, #cf3b3b)' }}>严重</b>＝几乎应避开或换时辰；<b style={{ color: 'var(--horosa-grade-poor, #e07a3b)' }}>较重</b>＝明显代价；<b style={{ color: 'var(--horosa-sev-medium, #d2a01f)' }}>中等</b>/<b style={{ color: 'var(--horosa-sev-low, #93a1b0)' }}>轻微</b>＝小瑕疵。命中越多越重，分数越低。
						</div>
						<div className="horosa-divi-card">
							{j.hard_flags.length === 0
								? <div className="horosa-divi-testi is-pos"><span className="dot">✓</span><span>未命中任何红线，无明显硬伤。</span></div>
								: j.hard_flags.map((f, i) => {
									const sev = SEV[f.severity] || SEV.low;
									return (
										<div key={i} className="horosa-divi-flag">
											<span className={'horosa-divi-sev ' + sev.cls}>{sev.cn}</span>
											<span className="msg">{f.message}</span>
										</div>
									);
								})}
						</div>
					</div>
				</TabPane>

				<TabPane tab="分项" key="sections">
					<div className="horosa-divi-judge">
						<div className="horosa-divi-legend">按择日优先级排序：月亮 ＞ 命主星 ＞ 命度 ＞ 徵象星 ＞ 角宫… 每项满分 100。</div>
						{j.sections.map((s) => {
							const verd = VERD[s.verdict] || VERD.neutral;
							return (
								<div key={s.key} className="horosa-divi-card">
									<div className="horosa-divi-card-head">{s.title} <span className="horosa-divi-sev" style={{ background: verd.color, minWidth: 34 }}>{verd.cn}</span> <span style={{ color: 'var(--horosa-text-secondary)', fontWeight: 400 }}>{s.score}/100</span></div>
									{s.findings.length ? s.findings.map((f, i) => <div key={i} className={lineCls(f.polarity)}><span className="dot"><XQPolarityMark polarity={f.polarity} /></span><span>{f.text_zh || f.message}</span></div>) : <div className="horosa-divi-line">无特别证词，状态平平。</div>}
									{s.detail_md ? <div className="horosa-divi-muted">{s.detail_md}</div> : null}
								</div>
							);
						})}
						{tp ? (
							<div className="horosa-divi-card">
								<div className="horosa-divi-card-head">用事专属条件（{j.topic.cn}） <span style={{ color: 'var(--horosa-text-secondary)', fontWeight: 400 }}>满足 {tp.passed}/{tp.total}</span></div>
								{tp.items.length ? tp.items.map((it, i) => (
									<div key={'tp' + i} className={'horosa-divi-testi ' + (it.pass ? 'is-pos' : 'is-neg')}>
										<span className="dot">{it.pass ? '✓' : '✗'}</span>
										<span><b>{it.kind === 'avoid' ? '忌' : '宜'}</b>：{it.label}</span>
									</div>
								)) : <div className="horosa-divi-line">本用事暂无可量化的专属条件。</div>}
								{tp.notes ? <div className="horosa-divi-note">{tp.notes}</div> : null}
							</div>
						) : null}
					</div>
				</TabPane>

				<TabPane tab="尊贵强弱" key="dignity">
					{this.renderDignityTab(j)}
				</TabPane>

				<TabPane tab="阿拉伯点" key="lots">
					{this.renderLotsTab(j)}
				</TabPane>

				<TabPane tab="择前考量" key="considerations">
					{this.renderConsiderationsTab(j)}
				</TabPane>

				<TabPane tab="应期" key="timing">
					<div className="horosa-divi-judge">
						<div className="horosa-divi-card">
							<div className="horosa-divi-card-head">月亮入相位（应期：约 1°≈1 时间单位）</div>
							{moonApply.length ? moonApply.map((a, i) => <div key={i} className="horosa-divi-testi"><span className="dot">·</span><span>月 → {a.otherCn} {ASPECT_CN[a.angle] || a.angle + '°'}（尚差 {a.orb != null ? Number(a.orb).toFixed(1) : '—'}°）</span></div>) : <div className="horosa-divi-line">{ELECTION_TIMING_EMPTY}</div>}
						</div>
						{j.crisis ? (
							<div className="horosa-divi-card">
								<div className="horosa-divi-card-head">危象日参照（手术·~7 日律）</div>
								<div className="horosa-divi-line">{j.crisis.text}</div>
								<div className="horosa-divi-note" style={{ marginTop: 4 }}>月自病始每行 45°（约 3.5 日）为一危象节点：45/90/180/270°。手术宜避危象节点前后，纯参照不计分。</div>
							</div>
						) : null}
						<div className="horosa-divi-note">把择日盘当事件本命盘：宫内星＝初期，宫主星＝后期；多个相位在同一时段成正相位 → 该期影响显著。</div>
					</div>
				</TabPane>

				<TabPane tab="合参" key="heshen">
						<div className="horosa-divi-judge">
							<div className="horosa-divi-legend">{HESHEN_GUIDE.legend}</div>
							{(() => {
								const notes = (j.natal && j.natal.available && j.natal.notes) || [];
								const transitNotes = notes.filter((n) => n.kind !== 'timelord');
								const tlNotes = notes.filter((n) => n.kind === 'timelord');
								const row = (n, i, pre) => (
									<div key={pre + i} className={'horosa-divi-testi ' + (n.pol === 'positive' ? 'is-pos' : (n.pol === 'negative' ? 'is-neg' : ''))}>
										<span className="dot"><XQPolarityMark polarity={n.pol} /></span><span>{n.text}</span>
									</div>
								);
								return (
									<>
										<div className="horosa-divi-card">
											<div className="horosa-divi-card-head">一 · 本命过运</div>
											{j.natal && j.natal.available
												? (transitNotes.length ? transitNotes.map((n, i) => row(n, i, 'n')) : <div className="horosa-divi-line">未见明显过运合参要点。</div>)
												: <div className="horosa-divi-line">{HESHEN_GUIDE.natalEmpty}</div>}
										</div>
										<div className="horosa-divi-card">
											<div className="horosa-divi-card-head">二 · 时主吉运期（择吉须落在当事人吉运期内）</div>
											{j.natal && j.natal.available
												? (tlNotes.length ? tlNotes.map((n, i) => row(n, i, 't')) : <div className="horosa-divi-line">本命出生数据不足，时主段未解。</div>)
												: <div className="horosa-divi-line">{HESHEN_GUIDE.timelordEmpty}</div>}
											<div className="horosa-divi-note">{HESHEN_GUIDE.timelordNote}</div>
										</div>
									</>
								);
							})()}
							{(() => {
								const { judgeReturnFacts } = require('../../divination/election/returnCharts');
								const rs = this.props.returnSet;
								const pd = this.props.pdHits;
								const rows = [];
								if(rs && rs.solar){ rows.push(...judgeReturnFacts('日返', rs.solar)); }
								if(rs && rs.lunar){ rows.push(...judgeReturnFacts('月返', rs.lunar)); }
								return (
									<div className="horosa-divi-card">
										<div className="horosa-divi-card-head">三 · 回归盘与主限（按需拉取）</div>
										{rows.length ? rows.map((n, i) => (
											<div key={'r' + i} className={'horosa-divi-testi ' + (n.pol === 'positive' ? 'is-pos' : (n.pol === 'negative' ? 'is-neg' : ''))}>
												<span className="dot"><XQPolarityMark polarity={n.pol} /></span><span>{n.text}</span>
											</div>
										)) : <div className="horosa-divi-line">{HESHEN_GUIDE.returnEmpty}</div>}
										{pd ? (
											pd.length ? (
												<div style={{ marginTop: 6 }}>
													<div className="horosa-divi-kv" style={{ fontWeight: 600 }}>择日日期前后主限命中（±240 日内最近 {pd.length} 条）：</div>
													{pd.map((h, i) => (
														<div key={'pd' + i} className="horosa-divi-testi"><span className="dot">·</span>
															<span>{h.date}（{h.deltaDays >= 0 ? '+' : ''}{h.deltaDays} 日）：{h.significator} ← {h.promissor}{h.method ? `（${h.method}）` : ''}</span>
														</div>
													))}
												</div>
											) : <div className="horosa-divi-line" style={{ marginTop: 6 }}>±240 日内无主限命中回传。</div>
										) : <div className="horosa-divi-line" style={{ marginTop: 6 }}>{HESHEN_GUIDE.pdEmpty}</div>}
										<div className="horosa-divi-note">{pdTimeKeyNote(j.calibre && j.calibre.eff, !!natalFacts)}</div>
									</div>
								);
							})()}
							<div className="horosa-divi-card">
								<div className="horosa-divi-card-head">四 · 时势合参</div>
								{j.mundane && j.mundane.available ? (
									j.mundane.notes.length ? j.mundane.notes.map((n, i) => (
										<div key={'m' + i} className={'horosa-divi-testi ' + (n.pol === 'positive' ? 'is-pos' : (n.pol === 'negative' ? 'is-neg' : ''))}>
											<span className="dot"><XQPolarityMark polarity={n.pol} /></span><span>{n.text}</span>
										</div>
									)) : <div className="horosa-divi-line">未见明显时势合参要点。</div>
								) : <div className="horosa-divi-line">{HESHEN_GUIDE.mundaneEmpty}</div>}
							</div>
						</div>
					</TabPane>

				<TabPane tab="建议" key="advice">
					<div className="horosa-divi-judge">
						<div className="horosa-divi-card">
							<div className="horosa-divi-card-head">建议与取舍</div>
							{j.recommendations.map((r, i) => <div key={i} className="horosa-divi-testi"><span className="dot">·</span><span>{r}</span></div>)}
						</div>
						<div className="horosa-divi-muted">消去法多候选并排比较见左栏「本日逐时择优 / 未来14日」。</div>
					</div>
				</TabPane>
			</XQTabs>
		);
	}
}

export default ElectionJudgment;
