import QuickDockBar from '../common/QuickDockBar';
import { claimTrigger, settleTrigger } from '../../utils/singleTrigger';   // 双触发收敛
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { Component } from 'react';
import { message } from 'antd';

import DateTime from '../comp/DateTime';
import SpaceTimePanel, { buildDateTimeFromFields, formatSpaceTime } from '../comp/SpaceTimePanel';
import { subscribeRemoteNongli, geoPatchFromRec } from '../../utils/divinationTimeDraft';
import XQIcon from '../xq-icons';
import { XQButton as Button, XQTabs as Tabs, XQSideSection, XQInput, XQSpin } from '../xq-ui';
import { saveModuleAISnapshotLazy, saveModuleAISnapshot, clearModuleAISnapshot } from '../../utils/moduleAiSnapshot';
import { rareSafeDeep } from '../../utils/rareChars';
import { castSourceKey, castFailureKeeps } from '../../utils/derivedChartSource';
import { postKentang } from '../../services/kentangPost';
import { openKentangCaseDrawer, getKentangSavedCasePayload } from '../../utils/kentangCaseSave';
import { formatHumanValue } from '../../utils/humanReadableFields';
import { parseDateParts } from '../../utils/dateStrSafe';
import { castTimeSeed } from '../../utils/fieldsDateTime';
import { notePendingTime, pendingTimePatch, clearPendingTimeOnFieldsChange } from '../../utils/pendingTimeDraft';
import { ownedBoxSizeRef, narrowBoardVars } from '../../utils/boxSizeVars';
import { defaultAfter23NewDay, defaultLateZiHourUseNextDay } from '../../utils/dayBoundary';   // 四柱须吃全局日界/晚子时(此前后端恒取缺省)
import { markPanelReady } from '../../utils/perfMark';
import { FreezeSubTab } from '../comp/FreezeInactive';
import { isEntropySeed, manualSeedInputProblem, newEntropySeed, parseManualSeedInput } from '../../utils/trueRandom';

const { TabPane } = Tabs;

function parseFieldsDateTime(fields){
	if(!fields || !fields.date || !fields.time || !fields.date.value || !fields.time.value){
		return null;
	}
	const dateStr = fields.date.value.format('YYYY-MM-DD');
	const timeStr = fields.time.value.format('HH:mm:ss');
	// BC 安全解析:'-7040-07-19' 裸 split('-') 会撕成 [NaN,7040,7,19](年 NaN 静默传播)
	const _dp = parseDateParts(dateStr);
	const d = _dp ? [_dp.year, _dp.month, _dp.day] : [];
	const t = timeStr.split(':').map((item)=>parseInt(item, 10));
	if(d.length < 3 || t.length < 2){
		return null;
	}
	return {
		year: d[0],
		month: d[1],
		day: d[2],
		hour: t[0],
		minute: t[1],
		second: t[2] || 0,
		date: dateStr,
		time: timeStr,
		zone: fields.zone && fields.zone.value ? fields.zone.value : '',
		// 四柱(年/月/日/时)由后端 extreme_pillars 算,而它此前恒取缺省
		// after23=1 / hour_gan_next=1 / zone_hours=8.0 —— 全局选「24 点换日」时 23 点档的太玄日柱
		// 比八字页多跳一天;非 +08:00 时区的月柱/年柱在交节与立春前后 (8−时区) 小时内可能错一柱。
		// 起筮(种子)本身按钟表日期,不受此三键影响。
		after23NewDay: defaultAfter23NewDay() ? 1 : 0,
		lateZiHourUseNextDay: defaultLateZiHourUseNextDay() ? 1 : 0,
	};
}

// 随机起一次取的真随机记录长度(字节):后端按顺序直接读它定每一次分策(见 astropy/astrostudy/truerandom.py),32 字节读不完。
const CAST_ENTROPY_BYTES = 32;
// 新起一次:当场向系统随机源取一段原始字节作种子(真随机记录),不是按时间或公式推出来的数。
function defaultSeed(){
	return newEntropySeed(CAST_ENTROPY_BYTES);
}

function postTaiXuan(path, payload){ return postKentang('taixuan', path, payload); }

function fmtValue(value){
	return formatHumanValue(value);
}

// [太玄经全文] doctrine 段(默认关段:builder 恒产,导出层按设置控)：与右栏「全文」tab renderAllLines 同源
// pan.taixuan.allLines(当值首九赞初一…上九逐条全文),经文原样引用零改写;数据缺失不产段。
// 独立成块:后端 /taixuan/pan 恒写 pan.snapshot(早返回路径),全文段必须两条路径都拼——
// 初版只挂在 sections 循环之后=永不执行的死码(独立复核咬出)。
function buildTaixuanQuanwenBlock(pan){
	const allLines = pan && pan.taixuan && Array.isArray(pan.taixuan.allLines) ? pan.taixuan.allLines : [];
	if(!allLines.length){
		return '';
	}
	const lines = ['[太玄经全文]'];
	const headName = pan.taixuan && pan.taixuan.gua && pan.taixuan.gua.name ? pan.taixuan.gua.name : '';
	if(headName){
		lines.push(`当值首：${fmtValue(headName)}`);
	}
	allLines.forEach((item)=>{
		// name 也过 fmtValue:后端偶发缺 name(null/undefined)时快照不外泄裸「null/undefined」串(压测边角加固)。
		lines.push(`◆ ${fmtValue(item.name)}：${fmtValue(item.content)}`);
	});
	return lines.join('\n');
}

function buildSnapshotText(pan){
	if(!pan){
		return '暂无太玄数据';
	}
	const quanwen = buildTaixuanQuanwenBlock(pan);
	if(pan.snapshot){
		return quanwen ? `${pan.snapshot}\n\n${quanwen}` : pan.snapshot;
	}
	const lines = [];
	(pan.sections || []).forEach((section)=>{
		lines.push(`[${section.title}]`);
		(section.rows || []).forEach((row)=>{
			lines.push(`${row.label}：${fmtValue(row.value)}`);
		});
		lines.push('');
	});
	if(quanwen){
		lines.push(quanwen);
		lines.push('');
	}
	return lines.join('\n').trim();
}

// 起课时间派生的起筮种子(本页起课时刻的读法 + 共用的派生式 castTimeSeed):挂载没给种子时按它起;
// AI 按起课时间建档时按它写进存档 options.seed —— 页面载回时用存档种子起,与挂载同一卦(页面自己没有「按时间派生」这一档)。
export function taixuanTimeSeed(fields){
	return castTimeSeed(parseFieldsDateTime(fields));
}

// AI 起课时间挂载入口:把当前时间/地点 fields 推到 kentang taixuan 后端起一盘 → 返回快照文本。
// seed 默认由起课时间的 yyyyMMddHHmm 派生(不随 Date.now() 漂移),保证同一时间反复挂载得同一卦,符合「时间起卦」语义。
// opts.seed(用户在挂载设置里覆盖) 优先级最高;opts.seed===undefined 或 0 仍走时间派生。
export async function buildTaiXuanSnapshotForFields(fields, opts){
	const dt = parseFieldsDateTime(fields);
	if(!dt){ return ''; }
	try{
		// 存档里随机起的那一次带的是真随机记录:原样交给后端回放(不能当数字取)
		const optRecord = opts && isEntropySeed(opts.seed) ? opts.seed : null;
		const optSeed = !optRecord && opts && opts.seed !== undefined && opts.seed !== null && opts.seed !== '' ? Number(opts.seed) : null;
		// seed=0 是页面允许输入、后端 random.seed(0) 接受的合法种子;此前 `> 0` 把 0 当未设 → 改走时间派生换卦。
		// 起课种子 BC 安全(派生式见 castTimeSeed):旧式 replace(/-/g,'') 连负号一并抹 → BC 年与同数公元年折叠;AD 年逐位不变。
		const seed = (Number.isFinite(optSeed) && optSeed >= 0)
			? Math.floor(optSeed) % 1000000000
			: castTimeSeed(dt);
		const pan = await postTaiXuan('pan', { ...dt, seed: optRecord || seed });
		return buildSnapshotText(pan);
	}catch(e){ return ''; }
}

class TaiXuanMain extends Component{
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
			seed: defaultSeed(),
		};
		this.unmounted = false;
		this.timeHook = {};
		this.requestSeq = 0;
		this.onTimeChanged = this.onTimeChanged.bind(this);
		this.changeGeo = this.changeGeo.bind(this);
		this.getTimeFieldsFromSelector = this.getTimeFieldsFromSelector.bind(this);
		this.clickPlot = this.clickPlot.bind(this);
		this.randomizeSeed = this.randomizeSeed.bind(this);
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
		if(typeof window !== 'undefined'){
			window.addEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
		}
		if(!this.restoreFromCurrentCase(true)){
			this.fetchPan(this.props.fields);
		}
	}

	componentDidUpdate(prevProps, prevState){
		// 起出新盘 / 换了盘:告诉「其他」容器重读底栏(存为事盘等按「有没有盘」启停;容器只在这一声时重画底栏)
		if(prevState && prevState.pan !== this.state.pan && typeof this.props.onResultChange === 'function'){ this.props.onResultChange(); }
		clearPendingTimeOnFieldsChange(this, prevProps);
		if(prevProps.fields !== this.props.fields && this.props.fields){
			if(!this.restoreFromCurrentCase()){
				this.fetchPan(this.props.fields);
			}
		}
		if(this.skipNextSeedFetch){
			this.skipNextSeedFetch = false;
			return;
		}
		if(prevState.seed !== this.state.seed){
			this.fetchPan(this.props.fields);
		}
	}

	componentWillUnmount(){
		if(this._unsubNongli){ this._unsubNongli(); }
		this.unmounted = true;
		if(typeof window !== 'undefined'){
			window.removeEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
		}
	}

	// AI 导出/挂载实时取数:导出侧派发 refresh 事件,这里用当前显示盘即时构建快照并回填,
	// 保证「显示什么就导出什么」——不依赖懒存缓存是否已物化(rehydrate/未重排时缓存可能为空,
	// 此前缺此监听 → 显示有盘却报「当前页面没有可导出文本」)。
	handleSnapshotRefreshRequest(evt){
		const moduleName = evt && evt.detail ? evt.detail.module : '';
		if(moduleName !== 'taixuan'){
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
			saveModuleAISnapshot('taixuan', text);
			if(evt && evt.detail && typeof evt.detail === 'object'){
				evt.detail.snapshotText = text;
			}
		}
	}

	restoreFromCurrentCase(force){
		const saved = getKentangSavedCasePayload('taixuan');
		if(!saved || !saved.payload){
			return false;
		}
		if(!force && this.lastRestoredCaseId === saved.caseVersion){
			// 与 wuzhao 同类修:去重命中曾返 false → fields 再变时落 else 分支 fetchPan
			// 覆盖已还原冻结盘;已持有盘 → 返 true 拦下,盘丢了才放行向下重还原。
			if(this.state.pan){ return true; }
		}
		const payload = saved.payload;
		const options = payload.options && typeof payload.options === 'object' ? payload.options : {};
		this.lastRestoredCaseId = saved.caseVersion;
		this.requestSeq += 1;
		this.skipNextSeedFetch = true;
		this.setState({
			loading: false,
			pan: payload.pan || null,
			panSig: '',	// 存档盘按存档的时刻,不与此刻的起课参数比:之后起盘取失败时不拿它顶
			seed: options.seed !== undefined ? options.seed : this.state.seed,
		}, ()=>{
			const pan = this.state.pan;
			saveModuleAISnapshotLazy('taixuan', ()=>buildSnapshotText(pan));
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
			// 步进方向提示:驱动 settle 后 /chart ±步预取(消费后即剥离)
			...(value.step ? { __stepHint: value.step } : {}),
		});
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

	// 框里的种子是不是按起课时间推出来的那个数(AI 按起课时间建的事盘载回时就是它):是 = 左栏多一句说明它与 AI 分析同一盘、
	// 重起就不是了;真随机记录(tr1-…)/ 手填的不说
	seedIsTimeDerived(){
		const sd = this.state.seed;
		if(sd === undefined || sd === null || `${sd}` === ''){ return false; }
		let derived = '';
		try{ derived = `${taixuanTimeSeed(this.props.fields)}`; }catch(e){ derived = ''; }
		return !!derived && `${sd}` === derived;
	}

	randomizeSeed(){
		this.setState({ seed: defaultSeed() });
	}

	// horosa_prefetch_registry_v1(PERF-R10 P6):供 CnYiBuMain 'cnyibu' 预取器按活跃子页转发。
	// v3.7.1 政策收敛:/taixuan/pan 按政策表 seedInBody 入【预取禁入】(缓存仍可:同 body 恒同果)
	// —— 旧「seed 取当前值与真点同键」的预取在政策上被否(把带种子的盘提前钉热=旧口径漏洞),
	// 本方法保留(cnyibu 转发契约位)但恒返空:任务从源头不产生,而非依赖白名单闸事后拒发。
	getStepPrefetchTasks(){
		return [];
	}

	async fetchPan(fields){
		const dt = parseFieldsDateTime(fields);
		if(!dt){
			return;
		}
		// 双触发收敛:挂钩与 componentDidUpdate 同一次改动各进一次 → 时刻与种子全同的第二路跳过
		const panTrig = claimTrigger(this, 'fetchPan', JSON.stringify({ ...dt, seed: this.state.seed }));
		if(!panTrig){
			return;
		}
		const castSig = `${castSourceKey(fields)}#${this.state.seed}`;
		const reqSeq = ++this.requestSeq;
		this.setState({ loading: true });
		try{
			const pan = await postTaiXuan('pan', {
				...dt,
				seed: this.state.seed,
			});
			if(this.unmounted || reqSeq !== this.requestSeq){
				return;
			}
			this.setState({ pan, panSig: castSig, loading: false }, ()=>{
				// horosa_panel_ready_v1:pan 落定 = 中栏与右栏(皆由 pan 派生)画完的那一次 setState。
				markPanelReady('cnyibu');
				saveModuleAISnapshotLazy('taixuan', ()=>buildSnapshotText(pan));
			});
		}catch(e){
			settleTrigger(this, 'fetchPan', panTrig, false);
			console.warn('taixuanshifa backend failed', e);
			if(!this.unmounted && reqSeq === this.requestSeq){
				// 取失败:与屏上那张盘同一起课时刻地点(只改了设置)→ 留存;换了时刻 / 地点 → 屏上那张是上一课,清掉(连同 AI 快照槽)
				const keep = castFailureKeeps(this.state.panSig, castSig);
				this.setState(keep ? { loading: false } : { loading: false, pan: null, panSig: '' });
				if(!keep){ clearModuleAISnapshot('taixuan'); }
			}
		}
	}

	clickSaveCase(){
		openKentangCaseDrawer({
			dispatch: this.props.dispatch,
			fields: this.props.fields,
			module: 'taixuan',
			label: '太玄',
			payload: {
				options: {
					seed: this.state.seed,
				},
				pan: this.state.pan,
				snapshot: buildSnapshotText(this.state.pan),
			},
		});
	}

	setRightPanelTab(key){
		this.setState({ rightPanelTab: key });
	}

	// 画面用的盘:经文里本机字体画不出的罕见字换成通行写法 / 拆字说明(见 utils/rareChars)。
	// state.pan 保持后端原文 —— 存档、AI 快照、文本导出都用原字。
	displayPan(){
		const pan = this.state ? this.state.pan : null;
		if(this._displayPanSrc !== pan){
			this._displayPanSrc = pan;
			this._displayPan = rareSafeDeep(pan);
		}
		return this._displayPan;
	}

	renderInputPanel(){
		const fields = this.props.fields || {};
		const datetm = buildDateTimeFromFields(fields);
		return (
			<div className="horosa-huangji-input-stack horosa-taixuan-input-stack">
				<div>
					<div className="horosa-side-panel-title">太玄设置</div>
					<div className="horosa-side-panel-subtitle">时间与起筮复现选项</div>
				</div>
				<SpaceTimePanel
					fields={fields}
					value={datetm}
					timeText={formatSpaceTime(fields, '---- -- -- --:--:--')}
					onTimeChange={this.onTimeChanged}
					timeHook={this.timeHook}
					onGeoChange={this.changeGeo}
				/>
				<XQSideSection iconName="other" title="太玄选项" storageKey="taixuan.opts" className="horosa-huangji-input-section">
					<div className="horosa-huangji-select-grid">
						<label className="horosa-huangji-select-field is-wide">
							<span>起筮种子</span>
							{/* 文本框:随机起的种子是真随机记录(tr1-…),数字框装不下;手填只收数字(0–999999999) */}
							<XQInput value={`${this.state.seed === undefined || this.state.seed === null ? '' : this.state.seed}`}
								onChange={(e)=>{ const bad = manualSeedInputProblem(e.target.value); if(bad){ message.warning(bad); return; } this.setState({ seed: parseManualSeedInput(e.target.value, 999999999) }); }} />
						</label>
					</div>
					<div className="horosa-taixuan-note">太玄筮法本为随机揲筮。每次「重起」都当场取系统的真随机数来揲筮，并把这段真随机记录存进本盘（同一记录再起结果相同）；也可以在「起筮种子」框手填一个数字，得到可重复的一盘。</div>
					{this.seedIsTimeDerived() ? <div className="horosa-taixuan-note">「起筮种子」框里现在是按起课时间推出的数（AI 按起课时间建事盘用的就是它），与 AI 分析读到的是同一盘；点「重起」换成真随机后，就与 AI 分析读到的不是同一盘了。</div> : null}
				</XQSideSection>
				<div className="horosa-huangji-action-row">
					<Button type="primary" onClick={this.clickPlot}>起盘</Button>
					<Button onClick={this.randomizeSeed}>重起</Button>
				</div>
			</div>
		);
	}

	renderLineDiagram(){
		const tx = this.displayPan() && this.displayPan().taixuan ? this.displayPan().taixuan : {};
		const places = tx.fourPlaces || [];
		return (
			<div className="horosa-taixuan-line-stack">
				{places.map((item)=>(
					<div className="horosa-taixuan-line-row" key={item.key}>
						<span>{item.label}</span>
						<strong>{item.symbol || '—'}</strong>
					</div>
				))}
			</div>
		);
	}

	renderCenter(){
		const pan = this.displayPan();
		if(!pan || !pan.taixuan){
			return <div className="horosa-huangji-empty">暂无太玄数据</div>;
		}
		const tx = pan.taixuan || {};
		const gz = pan.ganzhi || {};
		const xh = tx.xuanHead || {};
		const winter = pan.winterSolstice || {};
		const gzItems = [
			{ label: '年柱', value: gz.year },
			{ label: '月柱', value: gz.month },
			{ label: '日柱', value: gz.day },
			{ label: '时柱', value: gz.hour },
		];
		return (
			<div className="horosa-taixuan-board" ref={ownedBoxSizeRef(this, 'board', narrowBoardVars)}>
				<div className="horosa-huangji-board-header">
					<div>
						<h2 className="horosa-taixuan-title">太玄筮法</h2>
					</div>
					<div className="horosa-huangji-board-time">{`${fmtValue(pan.dateStr)} ${fmtValue(pan.hour)}时`}</div>
				</div>
				<div className="horosa-huangji-meta-grid horosa-taixuan-meta-grid">
					<div><span>首</span><strong>{fmtValue(tx.gua && tx.gua.name)}</strong></div>
					<div><span>起筮时段</span><strong>{fmtValue(tx.period)}</strong></div>
					<div><span>玄首</span><strong>{fmtValue(xh.number)}，{fmtValue(xh.relation)}</strong></div>
					<div><span>星宿</span><strong>{fmtValue(tx.starLodge && tx.starLodge.text)}</strong></div>
					<div><span>方州部家</span><strong>{fmtValue(tx.head)}</strong></div>
					<div><span>休咎</span><strong>{fmtValue(xh.judgment)}</strong></div>
					<div><span>占 / 玄赞</span><strong>{fmtValue(tx.zhanNumber)} / {fmtValue(xh.xuanZan)}</strong></div>
					<div><span>冬至起算</span><strong>{winter.date ? `${fmtValue(winter.date)}，${fmtValue(winter.days)}日` : '—'}</strong></div>
					<div className="horosa-huangji-ganzhi-card">
						<span>干支</span>
						<div className="horosa-huangji-ganzhi-grid">
							{gzItems.map((item)=>(
								<div className="horosa-huangji-ganzhi-item" key={item.label}>
									<em>{item.label}</em>
									<strong>{fmtValue(item.value)}</strong>
								</div>
							))}
						</div>
					</div>
				</div>
				<div className="horosa-taixuan-main-grid">
					<div className="horosa-taixuan-symbol-card">
						<div className="horosa-taixuan-symbol-head">
							<span>筮得</span>
							<strong>{fmtValue(tx.zhou)}</strong>
						</div>
						{this.renderLineDiagram()}
					</div>
					<div className="horosa-taixuan-text-card">
						<span>首辞</span>
						<strong>{fmtValue(tx.gua && tx.gua.text)}</strong>
						<div className="horosa-taixuan-selected-lines">
							{(tx.selectedLines || []).map((item)=>(
								<div key={item.name}>
									<em>{item.name}</em>
									<p>{fmtValue(item.content)}</p>
								</div>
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

	renderAllLines(){
		const lines = this.displayPan() && this.displayPan().taixuan ? (this.displayPan().taixuan.allLines || []) : [];
		if(!lines.length){
			return <div className="horosa-huangji-empty">暂无全文</div>;
		}
		return (
			<div className="horosa-taixuan-all-lines">
				{lines.map((item)=>(
					<div className="horosa-huangji-classic-section" key={item.name}>
						<strong>{item.name}</strong>
						<p>{fmtValue(item.content)}</p>
					</div>
				))}
			</div>
		);
	}

	renderClassics(){
		const classics = this.displayPan() && this.displayPan().classics ? this.displayPan().classics : null;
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
		const pan = this.displayPan();
		const activeKey = ['overview', 'head', 'lines', 'fulltext'].indexOf(this.state.rightPanelTab) >= 0 ? this.state.rightPanelTab : 'overview';
		return (
			<Tabs activeKey={activeKey} onChange={this.setRightPanelTab} defaultActiveKey="overview" tabPosition="top" className="horosa-huangji-tabs">
				<TabPane tab="概览" key="overview">
					{/* horosa_freeze_subtabs_v1:右栏非激活子页冻结重渲(冻结≠卸载,切回即拿最新 children) */}
					<FreezeSubTab active={activeKey === 'overview'}>{() => (
						<div className="horosa-huangji-section-list">
							{/* 概览=「起盘」节(sections[0]);玄首/方州部家归各自页签,避免「玄首」节在两个页签重复显示。 */}
							{this.renderRows(pan ? (pan.sections || []).slice(0, 1) : [])}
						</div>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="玄首" key="head">
					{/* horosa_freeze_subtabs_v1:右栏非激活子页冻结重渲(冻结≠卸载,切回即拿最新 children) */}
					<FreezeSubTab active={activeKey === 'head'}>{() => (
						<div className="horosa-huangji-section-list">
							{this.renderRows(pan ? (pan.sections || []).slice(1, 3) : [])}
						</div>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="表" key="lines">
					{/* horosa_freeze_subtabs_v1:右栏非激活子页冻结重渲(冻结≠卸载,切回即拿最新 children) */}
					<FreezeSubTab active={activeKey === 'lines'}>{() => (
						<div className="horosa-huangji-section-list">
							{this.renderRows(pan ? (pan.sections || []).slice(3, 4) : [])}
						</div>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="全文" key="fulltext">
					{/* horosa_freeze_subtabs_v1:右栏非激活子页冻结重渲(冻结≠卸载,切回即拿最新 children) */}
					<FreezeSubTab active={activeKey === 'fulltext'}>{() => (
						<div className="horosa-huangji-section-list">{this.renderAllLines()}</div>
					)}</FreezeSubTab>
				</TabPane>
			</Tabs>
		);
	}

	// 快捷栏契约:右栏 tab 镜像撤除;快捷栏只放本页没有的动词,配置由 cnyibu 容器透传渲染。
	getQuickDockConfig(){
		return {
			hasResult: !!this.state.pan,
			primary: { key: 'reseed', label: '重起', onClick: ()=>this.randomizeSeed() },   // 与左栏同一动作同名(此前底栏叫「起筮」、左栏叫「重起」)
			save: ()=>this.clickSaveCase(),
		};
	}

	renderBottomQuickDock(){
		return (
			<QuickDockBar
				page="taixuan"
				className="horosa-huangji-quick-dock"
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
			<div className={`horosa-huangji-page horosa-astro-redesign horosa-huangji-redesign horosa-taixuan-redesign${embedded ? ' horosa-huangji-embedded' : ''}`} style={pageStyle}>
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
										<div className="horosa-side-panel-title">太玄信息</div>
										<div className="horosa-side-panel-subtitle">玄首、表与全文</div>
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

export default TaiXuanMain;
