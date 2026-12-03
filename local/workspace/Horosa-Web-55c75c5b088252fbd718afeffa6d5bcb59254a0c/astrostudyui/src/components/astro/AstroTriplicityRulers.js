import { Component } from 'react';
import { Row, Col } from 'antd';
import * as AstroConst from '../../constants/AstroConst';
import { saveModuleAISnapshot } from '../../utils/moduleAiSnapshot';
import { buildTriplicityPeriods, buildTriplicityRulersSnapshotText, TRIPLICITY_DIVISIONS, TRIPLICITY_SYSTEMS, TRIPLICITY_SYSTEM_HINTS, TRIPLICITY_HOUSE_SIGS, TRIPLICITY_DEFAULT_OPTS, PLANETARY_PERIOD_YEARS } from '../../utils/triplicityRulers';
import { symbolWithMeaning } from './AstroExtraCommon';
import { XQSelect as Select, XQSegmented, XQInputNumber } from '../xq-ui';
import styles from '../../css/styles.less';
import { DIRECTION_PAGE_SETTINGS } from '../../utils/directionPageSettings';
import { markPanelReady } from '../../utils/perfMark';

const Option = Select.Option;
// 三分体系切换项（默认多罗特＝现状）。
const TRIP_SYSTEM_OPTIONS = Object.keys(TRIPLICITY_SYSTEMS).map((k) => ({ value: k, label: TRIPLICITY_SYSTEMS[k] }));
const ANGULARITY_COLOR = { angular: 'var(--horosa-direction-level-1, #2e7d32)', succedent: 'var(--horosa-direction-level-3, #b8860b)', cadent: 'var(--horosa-cinnabar, #b71c1c)' };
const ANGULARITY_CN = { angular: '角宫·旺', succedent: '续宫·中', cadent: '果宫·衰' };

// 划分法禁用说明的 id 序号(每个实例一个,同页开两份也不撞;不用随机数)
let divisionHintSeq = 0;

class AstroTriplicityRulers extends Component{
	constructor(props){
		super(props);
		// 划分法禁用说明的 id(每个实例一个,同页开两份也不撞)
		divisionHintSeq += 1;
		this.divisionHintId = `horosa-trip-division-na-${divisionHintSeq}`;
		// 三分体系初值单源=本盘排盘实用值(chartObj.params.triplicity,即 fields.triplicity 回显);
		// 缺则取 app.tripSystem 镜像(流派预设);再缺用现状默认 Dorothean(零回归)。
		const chartTrip = props.value && props.value.params ? props.value.params.triplicity : null;
		const initSystem = (chartTrip && TRIPLICITY_SYSTEMS[chartTrip]) ? chartTrip
			: ((props.tripSystem && TRIPLICITY_SYSTEMS[props.tripSystem]) ? props.tripSystem : TRIPLICITY_DEFAULT_OPTS.system);
		// 划分法 / 寿命基准 = 上次亲手设的值;三分体系不保留(初值随本盘排盘口径,见上)
		const savedDir = DIRECTION_PAGE_SETTINGS.load();
		this.state = { opts: { ...TRIPLICITY_DEFAULT_OPTS, division: savedDir.triplicityDivision, lifespan: savedDir.triplicityLifespan, system: initSystem }, data: null };
		this.rebuild = this.rebuild.bind(this);
		this.changeOpt = this.changeOpt.bind(this);
		this.saveAISnapshot = this.saveAISnapshot.bind(this);
		this.handleSnapshotRefreshRequest = this.handleSnapshotRefreshRequest.bind(this);
	}

	componentDidMount(){
		this.rebuild();
		this.saveAISnapshot();
		if(typeof window !== 'undefined'){ window.addEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest); }
	}

	componentDidUpdate(prevProps){
		// 流派预设切换 → 联动三分体系(用户随后仍可用下方分段控件本地覆盖)。
		if(prevProps.tripSystem !== this.props.tripSystem && this.props.tripSystem && TRIPLICITY_SYSTEMS[this.props.tripSystem] && this.props.tripSystem !== this.state.opts.system){
			const opts = { ...this.state.opts, system: this.props.tripSystem };
			this.setState({ opts }, () => { this.rebuild(); this.saveAISnapshot(); });
		}
		// 本盘排盘三分制(chartObj.params.triplicity)变了 → 同步(排盘真值优先于镜像)。
		const prevTrip = prevProps.value && prevProps.value.params ? prevProps.value.params.triplicity : null;
		const curTrip = this.props.value && this.props.value.params ? this.props.value.params.triplicity : null;
		if(prevTrip !== curTrip && curTrip && TRIPLICITY_SYSTEMS[curTrip] && curTrip !== this.state.opts.system){
			const opts = { ...this.state.opts, system: curTrip };
			this.setState({ opts }, () => { this.rebuild(); this.saveAISnapshot(); });
		}
		if(prevProps.value !== this.props.value || prevProps.showAstroMeaning !== this.props.showAstroMeaning){
			this.rebuild();
			if(prevProps.value !== this.props.value){
				// horosa_panel_ready_v1:本技法无自有请求,数据整份派生自 chartObj —— 「落定」= 拿到新盘那次提交。
				markPanelReady('direction');
				this.saveAISnapshot();
			}
		}
	}

	componentWillUnmount(){
		if(typeof window !== 'undefined'){ window.removeEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest); }
	}

	saveAISnapshot(){
		const txt = buildTriplicityRulersSnapshotText(this.props.value, this.state.opts);
		saveModuleAISnapshot('triplicityrulers', txt, { tab: 'triplicityrulers' });
		return txt;
	}

	handleSnapshotRefreshRequest(evt){
		if(!evt || !evt.detail || evt.detail.module !== 'triplicityrulers'){ return; }
		const txt = this.saveAISnapshot();
		if(txt){ evt.detail.snapshotText = txt; }
	}

	rebuild(){
		this.setState({ data: buildTriplicityPeriods(this.props.value, this.state.opts) });
	}

	changeOpt(key, val){
		if(key === 'division'){ DIRECTION_PAGE_SETTINGS.save({ triplicityDivision: val }); }
		if(key === 'lifespan'){ DIRECTION_PAGE_SETTINGS.save({ triplicityLifespan: val }); }
		const opts = { ...this.state.opts, [key]: val };
		this.setState({ opts }, () => { this.rebuild(); this.saveAISnapshot(); });
	}

	renderPeriod(p, i){
		const q = p.quality || {};
		const col = q.angularity ? ANGULARITY_COLOR[q.angularity] : 'var(--horosa-text-soft)';
		return (
			<div key={i} style={{ border: '1px solid rgba(128,128,128,0.16)', borderLeft: `3px solid ${col}`, borderRadius: 8, padding: '10px 14px', marginBottom: 10 }}>
				<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
					<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
						<span style={{ fontFamily: AstroConst.AstroFont, fontSize: 18 }}>{symbolWithMeaning(p.ruler, this.props.showAstroMeaning)}</span>
						<span style={{ fontSize: 14, fontWeight: 700, fontFamily: AstroConst.NormalFont }}>{p.rulerCn}</span>
						<span style={{ fontSize: 11.5, color: 'var(--horosa-text-secondary)' }}>{p.role}</span>
					</div>
					<span style={{ fontSize: 12.5, fontWeight: 600 }}>{p.fromAge.toFixed(0)}–{p.toAge.toFixed(0)} 岁</span>
				</div>
				<div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 6, fontSize: 11.5, opacity: 0.8 }}>
					{p.fromDate ? <span>{p.fromDate} ~ {p.toDate}</span> : null}
					{q.house ? <span style={{ color: col }}>第{q.house}宫 · {ANGULARITY_CN[q.angularity]}</span> : null}
					{q.dignity ? <span>{q.dignity}</span> : null}
					{q.retro ? <span style={{ color: 'var(--horosa-cinnabar, #b71c1c)' }}>逆行</span> : null}
					<span style={{ color: 'var(--horosa-text-secondary)' }}>行星期 {PLANETARY_PERIOD_YEARS[p.ruler]} 年</span>
				</div>
			</div>
		);
	}

	render(){
		const height = this.props.height ? this.props.height : 760;
		const opts = this.state.opts;
		const d = this.state.data;
		return (
			<div className={`${styles.scrollbar} horosa-balbillus-shell`} style={{ height: `${height - 20}px`, overflowY: 'auto', overflowX: 'hidden', paddingRight: 8 }}>
				{/* 与界推运等表页同一套头卡(标题 · 副标题 · 说明 · 控件) */}
				<div className="horosa-balbillus-head">
				<div className="horosa-balbillus-title">三分主星推运<span className="horosa-balbillus-sub">区间光体三分主星 · 人生阶段</span></div>
				<div className="horosa-balbillus-desc" style={{ marginBottom: 10 }}>昼生看太阳所在座、夜生看月亮所在座，取该座三颗三分主星按昼夜换序分掌人生各阶段；落角宫主鼎盛、果宫主衰减。</div>
				<div style={{ marginBottom: 12 }}>
					<div className="horosa-balbillus-label">三分体系</div>
					<XQSegmented value={opts.system} options={TRIP_SYSTEM_OPTIONS} onChange={(e) => this.changeOpt('system', e && e.target ? e.target.value : e)} />
					<div className="horosa-balbillus-hint">{TRIPLICITY_SYSTEM_HINTS[opts.system] || TRIPLICITY_SYSTEM_HINTS.Dorothean}</div>
				</div>
				<Row gutter={12} style={{ marginBottom: 12 }}>
					<Col span={14}>
						<div className="horosa-balbillus-label">划分法</div>
						{/* 划分法只对多罗特三主有意义:托勒密体系只有二主(或单主),按上下半生分,两档算出来一样 —— 不适用时禁用并写明 */}
						<Select value={opts.division} onChange={(v) => this.changeOpt('division', v)} style={{ width: '100%' }} disabled={opts.system !== 'Dorothean'} aria-describedby={opts.system !== 'Dorothean' ? this.divisionHintId : undefined}>
							{Object.keys(TRIPLICITY_DIVISIONS).map((k) => <Option value={k} key={k}>{TRIPLICITY_DIVISIONS[k]}</Option>)}
						</Select>
						{opts.system !== 'Dorothean' ? <div id={this.divisionHintId} className="horosa-balbillus-hint">划分法只对多罗特三主起作用。托勒密体系是二主各掌上下半生（区间光体落在单主的座时一主贯穿全程）</div> : null}
					</Col>
					<Col span={10}>
						<div className="horosa-balbillus-label">寿命基准（岁）</div>
						<XQInputNumber value={opts.lifespan} min={30} max={120} style={{ width: '100%' }} onChange={(v) => this.changeOpt('lifespan', v)} />
					</Col>
				</Row>
				</div>
				{d && d.periods && d.periods.length ? (
					<div>
						<div style={{ fontSize: 12, opacity: 0.7, marginBottom: 8 }}>{d.isDiurnal ? '昼' : '夜'}生盘 · 区间光体 <b>{d.sectLightCn}</b>（{d.signCn}）</div>
						{d.periods.map((p, i) => this.renderPeriod(p, i))}
						<div style={{ fontSize: 12.5, fontWeight: 700, margin: '14px 0 8px', opacity: 0.8 }}>逐宫三分主星象征（古典应用）</div>
						<div style={{ border: '1px solid rgba(128,128,128,0.12)', borderRadius: 8, overflow: 'hidden' }}>
							{Object.keys(TRIPLICITY_HOUSE_SIGS).map((h, i) => {
								const s = TRIPLICITY_HOUSE_SIGS[h];
								return (
									<div key={h} style={{ display: 'flex', gap: 8, padding: '5px 10px', fontSize: 11, borderTop: i ? '1px solid rgba(128,128,128,0.06)' : 'none' }}>
										<span style={{ minWidth: 26, flex: '0 0 auto', whiteSpace: 'nowrap', fontWeight: 700, color: 'var(--horosa-text-secondary)' }}>{h}宫</span>
										<span style={{ flex: 1, opacity: 0.85 }}>一主：{s.first}{s.second && s.second !== '—' ? `；二主：${s.second}` : ''}{s.third && s.third !== '—' ? `；三主：${s.third}` : ''}</span>
									</div>
								);
							})}
						</div>
					</div>
				) : (
					<div style={{ fontSize: 12.5, color: 'var(--horosa-text-secondary)', padding: '12px 0' }}>缺区间光体星座数据，无法切分。请确认本命盘已排出。</div>
				)}
			</div>
		);
	}
}

export default AstroTriplicityRulers;
