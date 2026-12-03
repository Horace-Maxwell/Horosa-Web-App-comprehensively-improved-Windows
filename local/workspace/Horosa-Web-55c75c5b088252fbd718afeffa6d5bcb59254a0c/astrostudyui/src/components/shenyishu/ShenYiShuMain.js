import QuickDockBar from '../common/QuickDockBar';
import { claimTrigger, settleTrigger } from '../../utils/singleTrigger';   // 双触发收敛
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { Component } from 'react';

import DateTime from '../comp/DateTime';
import SpaceTimePanel, { buildDateTimeFromFields, formatSpaceTime } from '../comp/SpaceTimePanel';
import { subscribeRemoteNongli, geoPatchFromRec } from '../../utils/divinationTimeDraft';
import XQIcon from '../xq-icons';
import { XQButton as Button, XQSelect as Select, XQTabs as Tabs, XQSideSection, XQInputNumber, XQSpin } from '../xq-ui';
import { saveModuleAISnapshotLazy, saveModuleAISnapshot, clearModuleAISnapshot } from '../../utils/moduleAiSnapshot';
import { castSourceKey, castFailureKeeps } from '../../utils/derivedChartSource';
import { stepPrefetchEnabled, kentangCacheEnabled } from '../../utils/perfFlags';
import { postKentang } from '../../services/kentangPost';   // 本机优先、失败回落远端(多页共用)
import { openKentangCaseDrawer, getKentangSavedCasePayload } from '../../utils/kentangCaseSave';
import { formatHumanValue } from '../../utils/humanReadableFields';
import { parseFieldsDateTimeWithDayBoundary } from '../../utils/fieldsDateTime';   // 起盘参数(含时区与全局日界 / 晚子时)与五兆 / 皇极同源
import { markPanelReady } from '../../utils/perfMark';
import { FreezeSubTab } from '../comp/FreezeInactive';

import { notePendingTime, pendingTimePatch, clearPendingTimeOnFieldsChange } from '../../utils/pendingTimeDraft';
import { ownedBoxSizeRef, narrowBoardVars } from '../../utils/boxSizeVars';
const { TabPane } = Tabs;
const { Option } = Select;

function postShenYiShu(path, payload){ return postKentang('shenyishu', path, payload); }

function fmtValue(value){
	return formatHumanValue(value);
}

function buildSnapshotText(pan){
	if(!pan){
		return '暂无神易数数据';
	}
	if(pan.snapshot){
		return pan.snapshot;
	}
	const lines = [];
	(pan.sections || []).forEach((section)=>{
		lines.push(`[${section.title}]`);
		(section.rows || []).forEach((row)=>{
			lines.push(`${row.label}：${fmtValue(row.value)}`);
		});
		lines.push('');
	});
	return lines.join('\n').trim();
}

// AI 起课时间挂载入口:hourSource/seasonSource 默认 'auto';opts 允许挂载设置里覆盖。
export async function buildShenYiShuSnapshotForFields(fields, opts){
	const dt = parseFieldsDateTimeWithDayBoundary(fields);
	if(!dt){ return ''; }
	try{
		const o = opts || {};
		const hourSource = o.hourSource === 'manual' ? 'manual' : 'auto';
		const manualHour = o.manualHour !== undefined && o.manualHour !== null ? Number(o.manualHour) || 0 : 0;
		const seasonSource = o.seasonSource === 'manual' ? 'manual' : 'auto';
		const manualSeason = ['春', '夏', '秋', '冬'].indexOf(o.manualSeason) >= 0 ? o.manualSeason : '夏';
		const pan = await postShenYiShu('pan', { ...dt, hourSource, manualHour, seasonSource, manualSeason });
		return buildSnapshotText(pan);
	}catch(e){ return ''; }
}

class ShenYiShuMain extends Component{
	// 渲染守卫:宿主无关 dispatch 不再全树重渲(nextState 引用变照常放行;
	// 开关 horosa.perf.chartSCU,语义详 chartUpdateGuard.wrapperPropsEqual)。
	shouldComponentUpdate(nextProps, nextState){
		if(nextState !== this.state){
			return true;
		}
		return !wrapperPropsEqual(this.props, nextProps);
	}

	constructor(props){
		super(props);
		this.state = {
			loading: false,
			pan: null,
			panSig: '',	// 屏上这张盘的起课签名(时刻 + 地点),取失败时据此判留存 / 清掉
			rightPanelTab: 'overview',
			hourSource: 'auto',
			manualHour: 0,
			seasonSource: 'auto',
			manualSeason: '夏',
		};
		this.unmounted = false;
		this.timeHook = {};
		this.requestSeq = 0;
		this.onTimeChanged = this.onTimeChanged.bind(this);
		this.changeGeo = this.changeGeo.bind(this);
		this.getTimeFieldsFromSelector = this.getTimeFieldsFromSelector.bind(this);
		this.clickPlot = this.clickPlot.bind(this);
		this.fetchPan = this.fetchPan.bind(this);
		this.clickSaveCase = this.clickSaveCase.bind(this);
		this.restoreFromCurrentCase = this.restoreFromCurrentCase.bind(this);
		this.setRightPanelTab = this.setRightPanelTab.bind(this);
		this.handleSnapshotRefreshRequest = this.handleSnapshotRefreshRequest.bind(this);

		if(this.props.hook){
			this.props.hook.fun = (fields)=>{
				if(this.unmounted){
					return;
				}
				if(!this.restoreFromCurrentCase()){
					this.fetchPan(fields || this.props.fields);
				}
			};
		}
	}

	componentDidMount(){
		this._unsubNongli = subscribeRemoteNongli(() => this.forceUpdate());
		this.unmounted = false;
		window.addEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
		if(this.restoreFromCurrentCase(true)){
			return;
		}
		const dt = parseFieldsDateTimeWithDayBoundary(this.props.fields);
		this.setState({ manualHour: dt ? dt.hour : 0 }, ()=>{
			this.fetchPan(this.props.fields);
		});
	}

	componentDidUpdate(prevProps, prevState){
		// 起出新盘 / 换了盘:告诉「其他」容器重读底栏(存为事盘等按「有没有盘」启停;容器只在这一声时重画底栏)
		if(prevState && prevState.pan !== this.state.pan && typeof this.props.onResultChange === 'function'){ this.props.onResultChange(); }
		clearPendingTimeOnFieldsChange(this, prevProps);
		if(prevProps.fields !== this.props.fields && this.props.fields){
			const dt = parseFieldsDateTimeWithDayBoundary(this.props.fields);
			const nextState = {};
			if(dt && this.state.hourSource === 'auto' && this.state.manualHour !== dt.hour){
				nextState.manualHour = dt.hour;
			}
			if(Object.keys(nextState).length){
				this.setState(nextState, ()=>{
					if(!this.restoreFromCurrentCase()){
						this.fetchPan(this.props.fields);
					}
				});
			}else{
				if(!this.restoreFromCurrentCase()){
					this.fetchPan(this.props.fields);
				}
			}
		}
		if(this.skipNextOptionFetch){
			this.skipNextOptionFetch = false;
			return;
		}
		if(prevState.hourSource !== this.state.hourSource
			|| prevState.manualHour !== this.state.manualHour
			|| prevState.seasonSource !== this.state.seasonSource
			|| prevState.manualSeason !== this.state.manualSeason){
			this.fetchPan(this.props.fields);
		}
	}

	componentWillUnmount(){
		if(this._unsubNongli){ this._unsubNongli(); }
		this.unmounted = true;
		window.removeEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
	}

	handleSnapshotRefreshRequest(evt){
		const moduleName = evt && evt.detail ? evt.detail.module : '';
		if(moduleName !== 'shenyishu'){
			return;
		}
		const pan = this.state ? this.state.pan : null;
		if(!pan){
			return;
		}
		let text = '';
		try{
			text = `${buildSnapshotText(pan) || ''}`.trim();
		}catch(e){
			text = '';
		}
		if(text){
			saveModuleAISnapshot('shenyishu', text);
			if(evt && evt.detail && typeof evt.detail === 'object'){
				evt.detail.snapshotText = text;
			}
		}
	}

	restoreFromCurrentCase(force){
		const saved = getKentangSavedCasePayload('shenyishu');
		if(!saved || !saved.payload){
			return false;
		}
		if(!force && this.lastRestoredCaseId === saved.caseVersion){
			// 🔴 去重命中曾裸返 false → componentDidUpdate 落 else 分支 fetchPan,
			// 把已还原的冻结盘网络重取覆盖(还原盘≠保存盘)。已持有盘 → 返 true 拦下重取;
			// 盘确实丢了才放行向下重还原。范式同 wuzhao:455-460 / taixuan:258-262。
			if(this.state.pan){ return true; }
			return false;
		}
		const payload = saved.payload;
		const options = payload.options && typeof payload.options === 'object' ? payload.options : {};
		this.lastRestoredCaseId = saved.caseVersion;
		this.requestSeq += 1;
		this.skipNextOptionFetch = true;
		this.setState({
			loading: false,
			pan: payload.pan || null,
			panSig: '',	// 存档盘按存档的时刻,不与此刻的起课参数比:之后起盘取失败时不拿它顶
			hourSource: options.hourSource || this.state.hourSource,
			manualHour: options.manualHour !== undefined ? options.manualHour : this.state.manualHour,
			seasonSource: options.seasonSource || this.state.seasonSource,
			manualSeason: options.manualSeason || this.state.manualSeason,
		}, ()=>{
			const pan = this.state.pan;
			saveModuleAISnapshotLazy('shenyishu', ()=>buildSnapshotText(pan));
		});
		return true;
	}

	onFieldsChange(field){
		if(this.props.dispatch){
			const flds = {
				...(this.props.fields || {}),
				...field,
			};
			this.props.dispatch({
				type: 'astro/fetchByFields',
				payload: flds,
			});
		}
	}

	// [自由起盘] 左栏经纬度选择 → 经纬 + 时区自动校正 + 重锚时间 + 地名(经度影响真太阳时→时柱)。
	changeGeo(rec){
		this.onFieldsChange(geoPatchFromRec(rec, this.props.fields));
	}
	onTimeChanged(value){
		notePendingTime(this, value && (value.time || value.value));
		const dt = value.time;
		this.onFieldsChange({
			date: { value: dt.clone() },
			time: { value: dt.clone() },
			ad: { value: dt.ad },
			zone: { value: dt.zone },
			// 步进方向提示:驱动 astro model settle 后 /chart ±步预取(消费后即剥离)
			...(value.step ? { __stepHint: value.step } : {}),
		});
		this.prefetchDraftPan();
	}

	// 草稿时间一变即预取该时刻 pan:字段源与 clickPlot 完全同源
	// (getTimeFieldsFromSelector),payload 走 buildPanPayload 单源 → 键逐字节等;
	// 用户点「起盘」即缓存命中 ≈ 瞬间。失败静默;开关关=零行为。
	prefetchDraftPan(){
		try{
			if(!stepPrefetchEnabled() || !kentangCacheEnabled()){ return; }
			if(this.prefetchDraftTimer){ clearTimeout(this.prefetchDraftTimer); }
			this.prefetchDraftTimer = setTimeout(()=>{
				this.prefetchDraftTimer = null;
				if(this.unmounted){ return; }
				try{
					const flds = this.getTimeFieldsFromSelector(this.props.fields) || this.props.fields;
					const payload = this.buildPanPayload(flds);
					if(!payload){ return; }
					postShenYiShu('pan', payload).catch(()=>null);
				}catch(e){ /* 预取失败无害 */ }
			}, 150);
		}catch(e){ /* 预取失败无害 */ }
	}

	getTimeFieldsFromSelector(baseFields){
		const _pend = pendingTimePatch(this);   // 改了时间还没等到全局盘回来:以最新改动为准(见 utils/pendingTimeDraft)
		if(_pend){ return { ...(baseFields || {}), ..._pend }; }
		if(!this.timeHook || !this.timeHook.getValue){
			return null;
		}
		const raw = this.timeHook.getValue();
		const dt = raw && raw.value && raw.value instanceof DateTime
			? raw.value
			: (raw && raw.time && raw.time instanceof DateTime ? raw.time : null);
		if(!dt){
			return null;
		}
		const patch = {
			date: { value: dt.clone() },
			time: { value: dt.clone() },
			ad: { value: dt.ad },
			zone: { value: dt.zone },
		};
		return {
			...(baseFields || {}),
			...patch,
		};
	}

	clickPlot(){
		const nextFields = this.getTimeFieldsFromSelector(this.props.fields) || this.props.fields;
		if(!nextFields){
			return;
		}
		if(nextFields.date && nextFields.time && nextFields.zone){
			this.onFieldsChange({
				date: nextFields.date,
				time: nextFields.time,
				ad: nextFields.ad,
				zone: nextFields.zone,
			});
		}
		this.fetchPan(nextFields);
	}

	// pan 请求体单源:fetchPan 与草稿预取共用同一构造 → 缓存键逐字节等(预取生效前提)。
	buildPanPayload(fields){
		const dt = parseFieldsDateTimeWithDayBoundary(fields);
		if(!dt){ return null; }
		return {
			...dt,
			hourSource: this.state.hourSource,
			manualHour: this.state.manualHour,
			seasonSource: this.state.seasonSource,
			manualSeason: this.state.manualSeason,
		};
	}

	// horosa_prefetch_registry_v1(PERF-R10 P6):供 CnYiBuMain 'cnyibu' 预取器按活跃子页转发。
	// 确定性论证:后端无 random/now(结果级缓存已随 v3.5.1 退役,请求走上游 postKentang→kentangCache);构参与 fetchPan 同源。
	getStepPrefetchTasks(steppedFields){
		try{
			const dt = parseFieldsDateTimeWithDayBoundary(steppedFields);
			if(!dt){ return []; }
			const payload = {
				...dt,
				hourSource: this.state.hourSource,
				// 时辰取「自动」时,真实路径先把 manualHour 改成步进后的时辰再取数(componentDidUpdate);这里取同一个值,跨时辰的步进才打得中
				manualHour: this.state.hourSource === 'auto' ? dt.hour : this.state.manualHour,
				seasonSource: this.state.seasonSource,
				manualSeason: this.state.manualSeason,
			};
			return [{
				name: 'shenyishu',
				path: '/shenyishu/pan',
				run: ()=> postShenYiShu('pan', payload).catch(()=>{ /* 预取失败静默 */ }),
			}];
		}catch(e){
			return [];
		}
	}

	async fetchPan(fields){
		const payload = this.buildPanPayload(fields);
		if(!payload){
			return;
		}
		// 双触发收敛:挂钩与 componentDidUpdate(可多达三路)同一次改动各进一次 → 请求体全同的后几路跳过
		const panTrig = claimTrigger(this, 'fetchPan', JSON.stringify(payload));
		if(!panTrig){
			return;
		}
		const castSig = castSourceKey(fields);
		const reqSeq = ++this.requestSeq;
		this.setState({ loading: true });
		try{
			const pan = await postShenYiShu('pan', payload);
			if(this.unmounted || reqSeq !== this.requestSeq){
				return;
			}
			this.setState({ pan, panSig: castSig, loading: false }, ()=>{
				// horosa_panel_ready_v1:pan 落定 = 中栏与右栏(皆由 pan 派生)画完的那一次 setState。
				markPanelReady('cnyibu');
				saveModuleAISnapshotLazy('shenyishu', ()=>buildSnapshotText(pan));
			});
		}catch(e){
			settleTrigger(this, 'fetchPan', panTrig, false);
			console.warn('shenyishu backend failed', e);
			if(!this.unmounted && reqSeq === this.requestSeq){
				// 取失败:与屏上那张盘同一起课时刻地点(只改了设置)→ 留存;换了时刻 / 地点 → 屏上那张是上一课,清掉(连同 AI 快照槽)
				const keep = castFailureKeeps(this.state.panSig, castSig);
				this.setState(keep ? { loading: false } : { loading: false, pan: null, panSig: '' });
				if(!keep){ clearModuleAISnapshot('shenyishu'); }
			}
		}
	}

	clickSaveCase(){
		openKentangCaseDrawer({
			dispatch: this.props.dispatch,
			fields: this.props.fields,
			module: 'shenyishu',
			label: '神易数',
			payload: {
				options: {
					hourSource: this.state.hourSource,
					manualHour: this.state.manualHour,
					seasonSource: this.state.seasonSource,
					manualSeason: this.state.manualSeason,
				},
				pan: this.state.pan,
				snapshot: buildSnapshotText(this.state.pan),
			},
		});
	}

	setRightPanelTab(key){
		this.setState({ rightPanelTab: key });
	}

	renderInputPanel(){
		const fields = this.props.fields || {};
		const datetm = buildDateTimeFromFields(fields);
		return (
			<div className="horosa-huangji-input-stack horosa-shenyishu-input-stack">
				<div>
					<div className="horosa-side-panel-title">神易数设置</div>
					<div className="horosa-side-panel-subtitle">时间与兵占选项</div>
				</div>
				<SpaceTimePanel
					fields={fields}
					value={datetm}
					timeText={formatSpaceTime(fields, '---- -- -- --:--:--')}
					onTimeChange={this.onTimeChanged}
					timeHook={this.timeHook}
					onGeoChange={this.changeGeo}
				/>
				<XQSideSection iconName="quickTransit" title="兵占选项" storageKey="shenyishu.opts" className="horosa-huangji-input-section">
					<div className="horosa-huangji-select-grid">
						<label className="horosa-huangji-select-field is-wide">
							<span>入式小时</span>
							<Select value={this.state.hourSource} onChange={(value)=>this.setState({ hourSource: value })}>
								<Option value="auto">自动取时间小时</Option>
								<Option value="manual">手动指定小时</Option>
							</Select>
						</label>
						<label className="horosa-huangji-select-field">
							<span>手动小时</span>
							<XQInputNumber value={this.state.manualHour} min={0} max={23} disabled={this.state.hourSource !== 'manual'} onChange={(v)=>this.setState({ manualHour: v || 0 })} />
						</label>
						<label className="horosa-huangji-select-field is-wide">
							<span>五行季令</span>
							<Select value={this.state.seasonSource} optionLabelProp="label" onChange={(value)=>this.setState({ seasonSource: value })}>
								<Option value="auto" label="自动（按公历月份）">自动按公历月份取季令（三月一季）</Option>
								<Option value="manual" label="手动指定季令">手动指定季令</Option>
							</Select>
						</label>
						<label className="horosa-huangji-select-field">
							<span>手动季令</span>
							<Select value={this.state.manualSeason} disabled={this.state.seasonSource !== 'manual'} onChange={(value)=>this.setState({ manualSeason: value })}>
								<Option value="春">春</Option>
								<Option value="夏">夏</Option>
								<Option value="秋">秋</Option>
								<Option value="冬">冬</Option>
							</Select>
						</label>
					</div>
				</XQSideSection>
				<div className="horosa-huangji-action-row">
					<Button type="primary" onClick={this.clickPlot}>起盘</Button>
				</div>
			</div>
		);
	}

	renderPillars(){
		const ss = this.state.pan && this.state.pan.shenyishu ? this.state.pan.shenyishu : {};
		return (
			<div className="horosa-shenyishu-pillar-grid">
				{(ss.pillars || []).map((item)=>(
					<div className="horosa-shenyishu-pillar-card" key={item.key}>
						<span>{item.label}</span>
						<strong>{fmtValue(item.ganzhi)}</strong>
						<em>{fmtValue(item.wuxing)}</em>
					</div>
				))}
			</div>
		);
	}

	renderRoles(){
		const ss = this.state.pan && this.state.pan.shenyishu ? this.state.pan.shenyishu : {};
		return (
			<div className="horosa-shenyishu-role-grid">
				{(ss.roles || []).map((item)=>(
					<div className="horosa-shenyishu-role-card" key={item.key}>
						<span>{item.key} · {item.role}</span>
						<strong>{fmtValue(item.number)} → {fmtValue(item.gua)}</strong>
						<em>{fmtValue(item.yinyang)}数</em>
					</div>
				))}
			</div>
		);
	}

	renderCenter(){
		const pan = this.state.pan;
		if(!pan || !pan.shenyishu){
			return <div className="horosa-huangji-empty">暂无神易数数据</div>;
		}
		const ss = pan.shenyishu || {};
		const jixiong = ss.jixiong || {};
		const zhuke = ss.zhuke || {};
		return (
			<div className="horosa-taixuan-board horosa-shenyishu-board" ref={ownedBoxSizeRef(this, 'board', narrowBoardVars)}>
				<div className="horosa-huangji-board-header">
					<div>
						<h2 className="horosa-taixuan-title">神易数</h2>
					</div>
					<div className="horosa-huangji-board-time">{fmtValue(pan.dateStr)} {fmtValue(pan.timeStr)}</div>
				</div>
				<div className="horosa-huangji-meta-grid horosa-taixuan-meta-grid horosa-shenyishu-meta-grid">
					<div><span>入式小时</span><strong>{fmtValue(pan.hour)}时</strong></div>
					<div><span>五行季令</span><strong>{fmtValue(pan.season)}</strong></div>
					<div><span>总数</span><strong>{fmtValue(ss.total)}</strong></div>
					<div><span>连山卦</span><strong>{fmtValue(ss.lianshan)}</strong></div>
					<div><span>归藏卦</span><strong>{fmtValue(ss.guicang)}</strong></div>
					<div><span>八卦</span><strong>{fmtValue(ss.bagua)}</strong></div>
					<div><span>吉凶</span><strong>{fmtValue(jixiong.level)} · {fmtValue(jixiong.score)}</strong></div>
				</div>
				{this.renderPillars()}
				<div className="horosa-taixuan-main-grid horosa-shenyishu-main-grid">
					<div className="horosa-taixuan-symbol-card horosa-shenyishu-symbol-card">
						<div className="horosa-taixuan-symbol-head">
							<span>兵占三位</span>
							<strong>{fmtValue(ss.total)}</strong>
						</div>
						{this.renderRoles()}
					</div>
					<div className="horosa-taixuan-text-card horosa-shenyishu-text-card">
						<span>主客判断</span>
						<strong>{fmtValue(zhuke.結論)}</strong>
						<div className="horosa-shenyishu-reason-list">
							{(zhuke.分析 || []).map((item, idx)=>(
								<p key={`${item}_${idx}`}>{fmtValue(item)}</p>
							))}
						</div>
						<span>吉凶结论</span>
						<strong>{fmtValue(jixiong.detail)}</strong>
						<div className="horosa-shenyishu-reason-list">
							{(jixiong.reasons || []).map((item, idx)=>(
								<p key={`${item}_${idx}`}>{fmtValue(item)}</p>
							))}
						</div>
					</div>
				</div>
			</div>
		);
	}

	renderRows(sections){
		const list = sections || [];
		if(!list.length){
			return <div className="horosa-huangji-empty">暂无数据</div>;
		}
		return list.map((section)=>(
			<div className="horosa-huangji-info-card" key={section.title}>
				<div className="horosa-huangji-info-heading">{section.title}</div>
				{(section.rows || []).map((row, idx)=>(
					<div className="horosa-huangji-info-row" key={`${section.title}_${row.label}_${idx}`}>
						<span>{row.label}</span>
						<strong>{fmtValue(row.value)}</strong>
					</div>
				))}
			</div>
		));
	}

	renderShensha(){
		const ss = this.state.pan && this.state.pan.shenyishu ? this.state.pan.shenyishu : {};
		const list = ss.shensha || [];
		if(!list.length){
			return <div className="horosa-huangji-empty">暂无神煞</div>;
		}
		return (
			<div className="horosa-shenyishu-shensha-grid">
				{list.map((item)=>(
					<div className="horosa-shenyishu-shensha-card" key={item.label}>
						<span>{item.label}</span>
						<strong>{fmtValue(item.value)}</strong>
					</div>
				))}
			</div>
		);
	}

	renderWuxing(){
		const ss = this.state.pan && this.state.pan.shenyishu ? this.state.pan.shenyishu : {};
		const rules = ss.wuxingRules || {};
		return (
			<div className="horosa-huangji-section-list">
				<div className="horosa-huangji-info-card">
					<div className="horosa-huangji-info-heading">五行生克</div>
					<div className="horosa-huangji-info-row"><span>相生</span><strong>{fmtValue(rules.sheng)}</strong></div>
					<div className="horosa-huangji-info-row"><span>相克</span><strong>{fmtValue(rules.ke)}</strong></div>
					<div className="horosa-huangji-info-row"><span>季令</span><strong>{fmtValue(rules.season)}（{rules.seasonSource === 'manual' ? '手动' : '自动'}）</strong></div>
				</div>
				<div className="horosa-shenyishu-shensha-grid">
					{(rules.seasonStrength || []).map((item)=>(
						<div className="horosa-shenyishu-shensha-card" key={item.label}>
							<span>{item.label}</span>
							<strong>{fmtValue(item.value)}</strong>
						</div>
					))}
				</div>
			</div>
		);
	}

	renderClassics(){
		const classics = this.state.pan && this.state.pan.classics ? this.state.pan.classics : null;
		if(!classics || !classics.sections || !classics.sections.length){
			return <div className="horosa-huangji-empty">暂无来源说明</div>;
		}
		return (
			<div className="horosa-huangji-classics">
				{(classics.meta || []).map((item)=>(
					<div className="horosa-huangji-info-card" key={item.key}>
						<div className="horosa-huangji-info-heading">{item.title}</div>
						<div className="horosa-huangji-info-row"><span>作者</span><strong>{item.author}</strong></div>
						<div className="horosa-huangji-info-row"><span>说明</span><strong>{item.description}</strong></div>
					</div>
				))}
				<div className="horosa-huangji-classic-list">
					{classics.sections.map((section)=>(
						<div className="horosa-huangji-classic-section" key={section.title}>
							<strong>{section.title}</strong>
							<p>{section.content}</p>
						</div>
					))}
				</div>
			</div>
		);
	}

	renderRightPanel(){
		const pan = this.state.pan;
		const sections = pan ? (pan.sections || []) : [];
		const activeKey = ['overview', 'pillars', 'wuxing', 'military', 'shensha'].indexOf(this.state.rightPanelTab) >= 0 ? this.state.rightPanelTab : 'overview';
		return (
			<Tabs activeKey={activeKey} onChange={this.setRightPanelTab} defaultActiveKey="overview" tabPosition="top" className="horosa-huangji-tabs">
				<TabPane tab="概览" key="overview">
					{/* horosa_freeze_subtabs_v1:右栏非激活子页冻结重渲(冻结≠卸载,切回即拿最新 children) */}
					<FreezeSubTab active={activeKey === 'overview'}>{() => (
						<div className="horosa-huangji-section-list">
							{this.renderRows(sections.slice(0, 6))}
						</div>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="干支" key="pillars">
					{/* horosa_freeze_subtabs_v1:右栏非激活子页冻结重渲(冻结≠卸载,切回即拿最新 children) */}
					<FreezeSubTab active={activeKey === 'pillars'}>{() => (
						<div className="horosa-huangji-section-list">
							{this.renderRows(sections.slice(1, 3))}
						</div>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="五行" key="wuxing">
					{/* horosa_freeze_subtabs_v1:右栏非激活子页冻结重渲(冻结≠卸载,切回即拿最新 children) */}
					<FreezeSubTab active={activeKey === 'wuxing'}>{() => this.renderWuxing()}</FreezeSubTab>
				</TabPane>
				<TabPane tab="兵占" key="military">
					{/* horosa_freeze_subtabs_v1:右栏非激活子页冻结重渲(冻结≠卸载,切回即拿最新 children) */}
					<FreezeSubTab active={activeKey === 'military'}>{() => (
						<div className="horosa-huangji-section-list">
							{this.renderRows(sections.slice(4, 6))}
						</div>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="神煞" key="shensha">
					{/* horosa_freeze_subtabs_v1:右栏非激活子页冻结重渲(冻结≠卸载,切回即拿最新 children) */}
					<FreezeSubTab active={activeKey === 'shensha'}>{() => (
						<div className="horosa-huangji-section-list">{this.renderShensha()}{this.renderRows(sections.slice(7, 8))}</div>
					)}</FreezeSubTab>
				</TabPane>
			</Tabs>
		);
	}

	// 快捷栏契约:右栏 tab 镜像撤除;快捷栏只放本页没有的动词,配置由 cnyibu 容器透传渲染。
	getQuickDockConfig(){
		return {
			hasResult: !!this.state.pan,
			primary: { key: 'plot', label: '起盘', onClick: ()=>this.clickPlot() },
			save: ()=>this.clickSaveCase(),
		};
	}

	renderBottomQuickDock(){
		return (
			<QuickDockBar
				page="shenyishu"
				className="horosa-huangji-quick-dock horosa-shenyishu-quick-dock"
				dispatch={this.props.dispatch}
				{...this.getQuickDockConfig()}
			/>
		);
	}

	render(){
		const embedded = !!this.props.hideQuickDock;
		let height = this.props.height ? this.props.height : 760;
		let pageStyle = { height, minHeight: height, overflow: 'hidden' };
		if(embedded){
			pageStyle = { height: '100%', minHeight: 0, overflow: 'hidden' };
		}else if(height === '100%'){
			height = 760;
			pageStyle = { height, minHeight: height, overflow: 'hidden' };
		}else{
			height = height - 20;
			pageStyle = { height, minHeight: height, overflow: 'hidden' };
		}
		return (
			<div className={`horosa-huangji-page horosa-astro-redesign horosa-huangji-redesign horosa-taixuan-redesign horosa-shenyishu-redesign${embedded ? ' horosa-huangji-embedded' : ''}`} style={pageStyle}>
				<div className="horosa-astro-layout horosa-astro-redesign-layout horosa-huangji-redesign-layout">
					<XQSpin spinning={this.state.loading}>
						<div className="horosa-astro-redesign-grid horosa-huangji-redesign-grid">
							<div className="horosa-astro-context-panel horosa-astro-input-panel horosa-huangji-input-panel">
								{this.renderInputPanel()}
							</div>
							<div className="horosa-chart-stage horosa-chart-stage-redesign horosa-huangji-chart-panel xq-chart-renderer">
								<div className="horosa-huangji-board-host">{this.renderCenter()}</div>
							</div>
							<div className="horosa-inspector-panel horosa-astro-content-panel horosa-huangji-info-panel">
								<div className="horosa-side-panel-heading horosa-huangji-info-heading-main">
									<div>
										<div className="horosa-side-panel-title">神易数信息</div>
										<div className="horosa-side-panel-subtitle">干支、五行与兵占</div>
									</div>
								</div>
								{this.renderRightPanel()}
							</div>
						</div>
					</XQSpin>
					{!this.props.hideQuickDock && this.renderBottomQuickDock()}
				</div>
			</div>
		);
	}
}

export default ShenYiShuMain;
