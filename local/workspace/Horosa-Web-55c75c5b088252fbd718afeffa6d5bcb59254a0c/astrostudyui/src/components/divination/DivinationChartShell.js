import { Component } from 'react';
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { Modal } from 'antd';
import AstroChart from '../astro/AstroChart';
import PlusMinusTime from '../astro/PlusMinusTime';
import TimeFieldTrigger from '../comp/QuickTimeField';
import GeoCoordModal from '../amap/GeoCoordModal';
import { convertLatToStr, convertLonToStr } from '../astro/AstroHelper';
import { resolveGeoZone } from '../../utils/timezone';
import { geoNameRawPatch } from '../../utils/geoName';
import { casePlaceGroup, caseDivTimeUsable, parseCaseDivTimeInto } from '../../utils/kentangCaseSave';
import { getHousesOption } from '../comp/CompHelper';
import { XQButton, XQSelect, XQSideSection } from '../xq-ui';
import { sideSectionIcon } from '../../constants/sideSectionIcons';
import XQIcon from '../xq-icons';
import * as AstroConst from '../../constants/AstroConst';
import { fetchChart } from '../../services/astro';
import { buildChartParams } from '../../divination/engine/chartRequest';
import { submitStepPrefetch } from '../../utils/stepPrefetch';
import { stepSelectPrefetchEnabled } from '../../utils/perfFlags';
import DateTime from '../comp/DateTime';
import { GLOSSARY } from '../../divination/data/glossary';
import { openDivinationCaseDrawer, getDivinationSavedCasePayload } from '../../utils/divinationCaseSave';
import { getClassicalChartGlobals, CLASSICAL_GLOBALS_EVENT, CLASSICAL_GLOBAL_DEFAULTS, CHART_ORB_KEYS, chartOrbOverridesFromFields, chartOrbSignature } from '../../utils/classicalChartGlobals';
import { mergeGlobalSetupWrite, readGlobalSetupField } from '../../utils/globalSetupStore';
import { DIVINATION_CASE_SETTING_KEYS } from '../../utils/divinationCaseSave';
import { MODULE_SNAPSHOT_PREPARE_EVENT, settleWithin } from '../../utils/moduleSnapshotRefresh';

// 盘面美术 / 外环样式跨会话:本壳非 connect 组件,直接读写 globalSetup 里的对应键(与 app model 同一存储,口径一致)。
// 存储不可用时读回 undefined(由各自的归一化给缺省)、写入静默:本会话内 state 仍生效。
function readGlobalSetupKey(key){
	try{
		return readGlobalSetupField(key);   // 全局设置单源的内存镜像(与写入同一单源)
	}catch(e){
		return undefined;
	}
}

// 写入走全局设置落盘单源(以存储现值为底只改这一键;全量恢复期间冻结;存储不可用时静默)
function writeGlobalSetupKey(key, value){
	mergeGlobalSetupWrite({ [key]: value });
}

function readStoredWheelArt(){ return AstroConst.normalizeWheelArt(readGlobalSetupKey('wheelArt')); }
function writeStoredWheelArt(wheelArt){ writeGlobalSetupKey('wheelArt', AstroConst.normalizeWheelArt(wheelArt)); }
// 外环样式读回原值(调用方归一化),写入前归一化。
function readStoredChartStyle(){ return readGlobalSetupKey('chartStyle'); }
function writeStoredChartStyle(chartStyle){ writeGlobalSetupKey('chartStyle', AstroConst.normalizeChartStyle(chartStyle)); }

// 「设置→星盘设置」全局古典参数 → 本盘热同步键集(缺省=全量;卜卦页收窄——
// 流派学理绑定的键(界系/双子界序/福点反转/宫制/星群)恒以流派为准,不被全局改动冲掉)。
const DEFAULT_GLOBAL_SYNC_KEYS = ['termsVariant', 'geminiBoundEmended', 'westNodeType', 'sectBuffer', 'leoBoundFirst', 'triplicity', 'lotReversal',
	'houseCuspAdvance', 'cazimiOrb', 'combustOrb', 'underBeamsOrb', 'vocMode', 'vocIncludeOuter', 'fixedStarOrb', 'fixedStarOrbMode', 'antisciaOrb',
	// 二批第十键与三流派开关此前漏在热同步集外(非流派绑定键,应随全局)。
	'viaCombustaVariant', 'lotsDocReverse', 'nodeExaltation',
	// 天文口径批(同为非流派绑定键)
	'combustOwnChariotExempt', 'westLilithType', 'topocentricMoon', 'stationMarking',
	'hermeticLotsReversal', 'erosConstruction', 'lotFortuneVariant', 'lotFatherCombustAlt', 'lotProjection',
	'dignityDebilities', 'almutenTripMode', 'planetaryHourMethod', 'sunriseMode',
	'orbSystem', 'luminaryOrbBonus',
	'aspectIncludeCusps', 'aspectIncludeLots', 'aspectIncludeMidpoints',
	'solarReturnVariant', 'returnLatitudeMode',
	'vulcanCalc'];

const Option = XQSelect.Option;
const OptGroup = XQSelect.OptGroup;

// 步长步进(y/M/d/h/m 档;m 档=4分钟×n,与 DateTimeSelector 分钟档一致)。
// changeTime 的 settle 后预取与 handleStepSelect 的选步长预取共用此单源,防两处加法漂移。
function stepDt(dt, unit, dir){
	if(!dt || typeof dt.clone !== 'function'){ return null; }
	const nd = dt.clone();
	if(unit === 'y'){ nd.addYear(dir); }
	else if(unit === 'M'){ nd.addMonth(dir); }
	else if(unit === 'd'){ nd.addDate(dir); }
	else if(unit === 'h'){ nd.addHour(dir); }
	else if(unit === 'm'){ nd.addMinute(4 * dir); }
	else { return null; }
	return nd;
}

// 宿主可给 saveOmitExtraKeys:页面「存为事盘」时不随 extra 存下去的键(载入的事盘可能带着只对建档那一刻作数的键,
// 页面存的事盘按定义以页面所见为准 —— 如世俗盘的问事时刻对 castTime / castTimeFor)。不给 = 原样存。
function omitExtraKeys(extra, keys){
	if(!Array.isArray(keys) || !keys.length || !extra || typeof extra !== 'object'){ return extra; }
	const out = { ...extra };
	keys.forEach((k)=>{ delete out[k]; });
	return out;
}

// 卜卦盘 / 择日盘 共用的自包含三栏页（左设置+调时 / 中圆盘 / 右判断）。
// 时间/地点/设置全部用本地 state，独立于「占星」主盘，不回灌父级 astro model。
class DivinationChartShell extends Component{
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

		// 以父级 fields 为种子，覆盖本技法默认（传统守护 + 整宫制 + 回归黄道）。
		// 只新建被覆盖/会变更的 wrapper，绝不修改父级共享对象。
		const seed = { ...(props.fields || {}) };
		const defs = props.defaults || {};
		seed.tradition = { value: defs.tradition !== undefined ? defs.tradition : 1, name: ['tradition'] };
		seed.zodiacal = { value: defs.zodiacal !== undefined ? defs.zodiacal : 0, name: ['zodiacal'] };
		seed.siderealAyanamsa = { value: defs.siderealAyanamsa !== undefined ? defs.siderealAyanamsa : '', name: ['siderealAyanamsa'] };
		if(defs.hsys !== undefined){
			seed.hsys = { value: defs.hsys, name: ['hsys'] };
		}
		// 其余 defaults 键通用播种(卜卦档随带 termsVariant/lotReversal 等后端键 —— 使首帧排盘
		// 即与所选流派学理一致,不再依赖用户切档触发 patch;election 等未传的技法零行为)。
		Object.keys(defs).forEach((k)=>{
			if(k === 'tradition' || k === 'zodiacal' || k === 'siderealAyanamsa' || k === 'hsys'){ return; }
			if(defs[k] === undefined || defs[k] === null){ return; }
			seed[k] = { value: defs[k], name: [k] };
		});

		// 卜卦/择日默认起盘时刻 = 此刻（保留父级地点/时区）。父级 date.value 常为当日 0 点、
		// time.value 才含真实时分，两者分离；这里统一用一个完整的「此刻」DateTime，避免错位。
		const now = new DateTime();
		const pdate = props.fields && props.fields.date && props.fields.date.value;
		const pzone = (pdate && pdate.zone) || (props.fields && props.fields.zone && props.fields.zone.value);
		if(pzone){ now.setZone(pzone); }
		seed.date = { value: now, name: ['date'] };
		seed.time = { value: now.clone(), name: ['time'] };
		seed.ad = { value: now.ad, name: ['ad'] };
		seed.zone = { value: now.zone, name: ['zone'] };

		this.state = {
			fields: seed,
			chart: null,
			busy: false,
			err: null,
			// 外环样式初值此前恒 normalizeChartStyle(undefined),不读全局 → 占星页设的样式在三页失效;
			// 宿主(辅盘)补传后以全局值开盘,之后由 componentDidUpdate 跟随全局变更。
			// 宿主没传(如天星择日)时自己读全局 —— 与下面盘面美术的兜底同律;否则这类宿主页改了外环样式、写进了全局,重开却读不回。
			chartStyle: AstroConst.normalizeChartStyle(props.chartStyle !== undefined && props.chartStyle !== null ? props.chartStyle : readStoredChartStyle()),
			// 盘面美术:非 connect 组件,挂载时从 globalSetup 读跨会话值;变更走 changeWheelArt(有 dispatch 则同步 app model)。
			// 宿主传了就以宿主(= app model 全局)为准,两处同源。
			wheelArt: props.wheelArt !== undefined && props.wheelArt !== null
				? AstroConst.normalizeWheelArt(props.wheelArt)
				: readStoredWheelArt(),
			extra: props.initialExtra || {},
			glossaryOpen: false,
		};

		this._reqSeq = 0;
		this._appliedCaseVersion = null;

		this.refetch = this.refetch.bind(this);
		this.saveCase = this.saveCase.bind(this);
		this.changeTime = this.changeTime.bind(this);
		this.changeGeo = this.changeGeo.bind(this);
		this.changeField = this.changeField.bind(this);
		this.changeChartStyle = this.changeChartStyle.bind(this);
		this.changeWheelArt = this.changeWheelArt.bind(this);
		this.castNow = this.castNow.bind(this);
		this.setExtra = this.setExtra.bind(this);
		this.setTimeDt = this.setTimeDt.bind(this);
		this.quickCommitTime = this.quickCommitTime.bind(this);
		this.patchFields = this.patchFields.bind(this);
		this.handleStepSelect = this.handleStepSelect.bind(this);
		this._lastStepSel = null;   // 选步长 5s 去重态(同 unit 反复点不重复排队)
	}

	// 双击时间字段键入 14 位数字 → 与弹窗「确定」同路(changeTime → patchFields 重取盘)
	quickCommitTime(dt){
		this.changeTime({ time: dt, ad: dt.ad, confirmed: true });
	}

	setTimeDt(dt){
		if(!dt){ return; }
		this.changeTime({ time: dt, ad: dt.ad });
	}

	// 「存为事件盘」：把当前时间/地点/设置/类别写进 App 事件盘库（与占星盘同一管道）。
	async saveCase(){
		if(!this.props.dispatch || !this.props.saveModule){
			return;
		}
		// 补算期间再点不重复发起(否则并发请求、抽屉开两次)
		if(this._savingCase){
			return;
		}
		this._savingCase = true;
		const saveSeq = (this._saveCaseSeq || 0) + 1;
		this._saveCaseSeq = saveSeq;
		try{
			// 宿主可传 beforeSaveCase(chart, fields, extra):存案前补齐快照要用、但页面上还没算的内容(如世俗盘周期表)。
			// 与导出前补算同一上限:补不上 / 宿主中途卸载(回调永不回来)也按已有的存,只少那一段
			if(typeof this.props.beforeSaveCase === 'function' && this.state.chart){
				let pending = null;
				try{ pending = this.props.beforeSaveCase(this.state.chart, this.state.fields, this.state.extra); }catch(e){ pending = null; }
				await settleWithin(pending);
			}
			// 补算回来时宿主已卸 / 已不是这一次存案 → 不开抽屉
			if(!this._mounted || saveSeq !== this._saveCaseSeq){
				return;
			}
			// astro 类事盘(如世俗盘)可传 buildAiSnapshot(chart, fields) → 存档即带格式化 AI 快照,挂载更全面。
			let aiSnapshot;
			if(typeof this.props.buildAiSnapshot === 'function' && this.state.chart){
				try{ aiSnapshot = this.props.buildAiSnapshot(this.state.chart, this.state.fields, this.state.extra); }catch(e){ aiSnapshot = undefined; }
			}
			openDivinationCaseDrawer({
				dispatch: this.props.dispatch,
				fields: this.state.fields,
				module: this.props.saveModule,
				extra: omitExtraKeys(this.state.extra, this.props.saveOmitExtraKeys),
				aiSnapshot,
			});
		}finally{
			if(saveSeq === this._saveCaseSeq){ this._savingCase = false; }
		}
	}

	componentDidMount(){
		this._mounted = true;
		this.handleSnapshotRefreshRequest = this.handleSnapshotRefreshRequest.bind(this);
		this.handleSnapshotPrepareRequest = this.handleSnapshotPrepareRequest.bind(this);
		this.handleClassicalGlobalsChanged = this.handleClassicalGlobalsChanged.bind(this);
		if(typeof window !== 'undefined'){
			window.addEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
			window.addEventListener(MODULE_SNAPSHOT_PREPARE_EVENT, this.handleSnapshotPrepareRequest);
			window.addEventListener(CLASSICAL_GLOBALS_EVENT, this.handleClassicalGlobalsChanged);
		}
		if(!this.applyRestoreIfAny()){
			this.refetch();
		}
	}

	componentWillUnmount(){
		this._mounted = false;
		if(typeof window !== 'undefined'){
			if(this.handleSnapshotRefreshRequest){ window.removeEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest); }
			if(this.handleSnapshotPrepareRequest){ window.removeEventListener(MODULE_SNAPSHOT_PREPARE_EVENT, this.handleSnapshotPrepareRequest); }
			if(this.handleClassicalGlobalsChanged){ window.removeEventListener(CLASSICAL_GLOBALS_EVENT, this.handleClassicalGlobalsChanged); }
		}
	}

	// 「设置→星盘设置」改古典参数 → 本盘热同步:仅收编 globalSyncKeys 白名单键
	// (卜卦页传收窄集,流派绑定键不被冲);与当前值相同则不动(零无谓重排)。
	handleClassicalGlobalsChanged(){
		const keys = Array.isArray(this.props.globalSyncKeys) ? this.props.globalSyncKeys : DEFAULT_GLOBAL_SYNC_KEYS;
		const g = getClassicalChartGlobals();
		const patch = {};
		keys.forEach((k)=>{
			if(g[k] === undefined){ return; }
			const cur = this.state.fields[k] && this.state.fields[k].value !== undefined ? this.state.fields[k].value : undefined;
			// fields 缺键(cur=undefined)语义=「随全局」:全局值仍为默认时不物化进 fields——
			// 否则任一次全局改动会把 26 个 conditional 键的默认值 wrapper 写进 fields,
			// 存案时被「present 才落档」钉死成当日默认,「缺键=随全局」被静默转「钉死」。
			if(cur === undefined && k in CLASSICAL_GLOBAL_DEFAULTS && g[k] === CLASSICAL_GLOBAL_DEFAULTS[k]){ return; }
			if(cur !== g[k]){ patch[k] = g[k]; }
		});
		if(Object.keys(patch).length){ this.patchFields(patch); }
	}

	// AI导出:在本模块 tab(如世俗盘)导出时响应刷新事件,用 buildAiSnapshot 把格式化快照写回 detail.snapshotText。
	// 导出前补算:与存案前同一个宿主钩子 beforeSaveCase(世俗盘周期类补「世运周期表」),导出与存案的正文一致
	handleSnapshotPrepareRequest(evt){
		if(!evt || !evt.detail || !Array.isArray(evt.detail.pending) || !this.props.saveModule || evt.detail.module !== this.props.saveModule){ return; }
		if(typeof this.props.beforeSaveCase === 'function' && this.state.chart){
			try{ evt.detail.pending.push(this.props.beforeSaveCase(this.state.chart, this.state.fields, this.state.extra)); }catch(e){ /* 补不上只少那一段 */ }
		}
	}

	handleSnapshotRefreshRequest(evt){
		if(!evt || !evt.detail || !this.props.saveModule || evt.detail.module !== this.props.saveModule){ return; }
		if(typeof this.props.buildAiSnapshot === 'function' && this.state.chart){
			try{ evt.detail.snapshotText = this.props.buildAiSnapshot(this.state.chart, this.state.fields, this.state.extra) || ''; }catch(e){ /* keep empty */ }
		}
	}

	// 壳此前只在构造时读一次全局美术:停在卜卦/择日/世俗页时改「设置→星盘设置」的
	// 盘面美术 / 外环样式,app model 变了而本页不动(左栏下拉也仍显旧值),要重挂载才跟上。
	// 改为订阅宿主透传的全局值——只在全局值本身发生变化(prev→next)时同步,页内手动改的档位不被回冲。
	componentDidUpdate(prevProps){
		// (PERF-R12 W3b-Z5 评估后不做:同一挂载期第二次「应用案例」正是靠这里轮询新 caseVersion
		// 被拾起 —— 任何「已应用即跳过」式守卫都会吞掉它 = 功能降级;每 update 一次 localStorage
		// 读是它换来的正确性成本,保留。)
		if(prevProps && prevProps.wheelArt !== this.props.wheelArt && this.props.wheelArt !== undefined && this.props.wheelArt !== null){
			const nextArt = AstroConst.normalizeWheelArt(this.props.wheelArt);
			if(nextArt !== this.state.wheelArt){ this.setState({ wheelArt: nextArt }); }
		}
		if(prevProps && prevProps.chartStyle !== this.props.chartStyle && this.props.chartStyle !== undefined && this.props.chartStyle !== null){
			const nextStyle = AstroConst.normalizeChartStyle(this.props.chartStyle);
			if(nextStyle !== this.state.chartStyle){ this.setState({ chartStyle: nextStyle }); }
		}
		this.syncHostOrbsIfChanged(prevProps);
		this.applyRestoreIfAny();
	}

	// 「设置 → 容许度设置」写的是宿主(主盘)的 fields。壳在构造时把它抄进自己的 fields,之后不再看:
	// 停在卜卦 / 择日 / 世俗页时改容许度,本页相位照旧。这里只在宿主值本身变了(prev→next)时跟一次并重排;
	// 页内没有单独的容许度控件,所以不存在回冲页内选择的问题。
	syncHostOrbsIfChanged(prevProps){
		const prevSig = chartOrbSignature(chartOrbOverridesFromFields(prevProps && prevProps.fields));
		const nextSig = chartOrbSignature(chartOrbOverridesFromFields(this.props.fields));
		if(prevSig === nextSig){ return; }
		if(nextSig === chartOrbSignature(chartOrbOverridesFromFields(this.state.fields))){ return; }
		const host = this.props.fields || {};
		const patch = {};
		CHART_ORB_KEYS.forEach((k)=>{ patch[k] = host[k] && host[k].value !== undefined && host[k].value !== null ? host[k].value : undefined; });
		this.patchFields(patch);
	}

	// 从事件盘列表「应用」一条卜卦/择日案例后，把保存的时间/地点/设置/类别还原到本盘。
	// 用 caseVersion 防重复灌入（之后手动调时间不会被反复覆盖）。
	applyRestoreIfAny(){
		const mod = this.props.saveModule;
		if(!mod){
			return false;
		}
		let c = null;
		try{ c = getDivinationSavedCasePayload(mod); }catch(e){ c = null; }
		if(!c || !c.caseVersion || c.caseVersion === this._appliedCaseVersion){
			return false;
		}
		this._appliedCaseVersion = c.caseVersion;
		const patch = {};
		// 时间：保存为 'YYYY-MM-DD HH:mm:ss' 字符串，按 user/applyCase 同法(kentangCaseSave.parseCaseDivTimeInto)解析回 DateTime;没有起课时间(空 / 认不出)= 此刻,与主盘载入同口径
		// (此前跳过,壳里留着上一张盘的时刻,与左栏的「此刻」对不上)。
		{
			const dt = new DateTime();
			const zone = c.zone || (this.state.fields.zone && this.state.fields.zone.value);
			if(zone){ dt.setZone(zone); }
			const parsed = caseDivTimeUsable(c) ? parseCaseDivTimeInto(dt, c.divTime) : dt;
			if(parsed){
				patch.date = parsed;
				patch.time = parsed.clone ? parsed.clone() : parsed;
				patch.ad = parsed.ad;
				if(zone){ patch.zone = zone; }
			}
		}
		// 地点当一组(kentangCaseSave.casePlaceGroup,与择日宿主同判据):经纬串缺或空 → 整组沿用壳里现有的地点;
		// 否则经纬 / 数值经纬(缺则由串换算)/ 地名一起写,地名空串也写 —— 此前逐键跳空:北京坐标配上一条的伦敦地名、伦敦经度配北京纬度
		const place = casePlaceGroup(c);
		if(place){ Object.keys(place).forEach((k)=>{ patch[k] = place[k]; }); }
		// 技法设置（黄道/宫制/守护 + 古典占星参数）随案还原（present 才还原,老案例缺键零行为）。
		const settings = (c.payload && c.payload.settings) || null;
		if(settings){
			if(settings.zodiacal !== undefined){ patch.zodiacal = settings.zodiacal; }
			if(settings.siderealAyanamsa !== undefined){ patch.siderealAyanamsa = settings.siderealAyanamsa; }
			if(settings.hsys !== undefined){ patch.hsys = settings.hsys; }
			if(settings.tradition !== undefined){ patch.tradition = settings.tradition; }
			// 还原白名单与保存侧同源(此前手抄 17 键=27 键「存而不还原」:事盘重开
			// 回本机全局值、与 AI 挂载文本口径矛盾;自定义界表/user 岁差事盘换机静默降级)。
			DIVINATION_CASE_SETTING_KEYS.forEach((k)=>{
				if(settings[k] !== undefined && settings[k] !== null){ patch[k] = settings[k]; }
			});
		}
		// 还原基线(宿主页给):事盘里**没有**的设置键回出厂值,而不是留着本机保存的偏好。
		// 本页的缺省现在跨会话保留(可能已被改成别的流派 / 宫制 / 判读参数),而存案只记「当时显式有的键」——
		// 按出厂口径存下的旧案不带流派键,不回出厂就会被按你现在的流派改判、AI 快照也跟着错。
		const baseline = this.props.restoreBaseline || null;
		if(baseline && baseline.fields){
			Object.keys(baseline.fields).forEach((k)=>{ if(patch[k] === undefined){ patch[k] = baseline.fields[k]; } });
		}
		// 问题类别(horary) / 用事类型(election) + 通用 extra(世俗盘 ingress* 等) 还原到 extra。
		const ex = (c.payload && c.payload.extra && typeof c.payload.extra === 'object') ? { ...c.payload.extra } : {};
		if(c.payload && c.payload.questionCategory){ ex.questionCategory = c.payload.questionCategory; }
		if(c.payload && c.payload.topicId){ ex.topicId = c.payload.topicId; }
		const exAll = (baseline && baseline.extra) ? { ...baseline.extra, ...ex } : ex;
		if(Object.keys(exAll).length){ this.setExtra(exAll); }
		if(Object.keys(patch).length){
			this.patchFields(patch);
			return true;
		}
		return false;
	}

	refetch(){
		const params = buildChartParams(this.state.fields);
		const seq = ++this._reqSeq;
		this.setState({ busy: true, err: null });
		fetchChart(params, { cache: true }).then((rsp)=>{
			if(seq !== this._reqSeq || !this._mounted){
				return; // 过期请求或已卸载，丢弃
			}
			const chart = (rsp && rsp.Result) ? rsp.Result : null;
			this.setState({ chart, busy: false, err: chart ? null : 'no-result' }, ()=>{ this._warmAdjacent(); });
		}).catch((e)=>{
			if(seq !== this._reqSeq || !this._mounted){
				return;
			}
			console.error('DivinationChartShell fetchChart failed', e);
			this.setState({ busy: false, err: 'fetch-failed' });
		});
	}

	// 替换 fields 中若干 wrapper（新对象），再重算。
	patchFields(patch, cb){
		this.setState((s)=>{
			const fields = { ...s.fields };
			Object.keys(patch).forEach((k)=>{
				fields[k] = { value: patch[k], name: [k] };
			});
			return { fields };
		}, ()=>{ this.refetch(); if(cb){ cb(); } });
	}

	changeTime(res){
		const dt = res.time;
		if(!dt){ return; }
		this.patchFields({
			date: dt,
			time: dt.clone ? dt.clone() : dt,
			// zone 兜底:部分态 DateTime 缺 zone 时保留原值,防 undefined 入 fields(请求缺 zone 键)
			zone: dt.zone || (this.state.fields.zone && this.state.fields.zone.value),
			ad: res.ad,
		});
		// 步进方向预取(主链 WP-P1 同款下放):连续步进第二击起在途/缓存命中,出盘近乎瞬间。
		// 预取失败无害(正式请求照常);fetchChart cache:true 经请求缓存在途共享。
		if(res.step && res.step.unit && res.step.dir && dt.clone){
			try{
				this._curUnit = res.step.unit;   // 记住实际步进档(settle 后 ±1 预热用)
				const nd = stepDt(dt, res.step.unit, res.step.dir);
				if(!nd){ return; }
				const nextFields = { ...this.state.fields };
				nextFields.date = { value: nd, name: ['date'] };
				nextFields.time = { value: nd.clone(), name: ['time'] };   // nd 恒为 stepDt 返回的 DateTime
				fetchChart(buildChartParams(nextFields), { cache: true, silent: true }).catch(()=>{ /* 预取静默 */ });
			}catch(e){ /* 预取失败无害 */ }
		}
	}

	// 以当前 fields 为基,按步长档构预取任务(键=真点同一 buildChartParams 路径,逐字节等;
	// chartMem/在途去重承接命中)。handleStepSelect(±1±2) 与 _warmAdjacent(±1) 共用此单源。
	_buildStepTasks(unit, plan){
		const dt0 = this.state.fields.date && this.state.fields.date.value;
		if(!dt0 || typeof dt0.clone !== 'function'){ return []; }
		const tasks = [];
		for(const pl of plan){
			let nd = dt0;
			for(let i = 0; i < pl.k && nd; i += 1){ nd = stepDt(nd, unit, pl.dir); }
			if(!nd){ continue; }
			const f2 = { ...this.state.fields };
			f2.date = { value: nd, name: ['date'] };
			f2.time = { value: nd.clone(), name: ['time'] };   // nd 恒为 stepDt 返回的 DateTime
			let params;
			try{ params = buildChartParams(f2); }catch(e){ continue; }   // 非法日期静默跳过
			tasks.push({
				name: `divchart${pl.dir > 0 ? '+' : '-'}${pl.k}${unit}`,
				path: '/chart',   // R4-B1 运行时白名单契约:无 path 的任务会被 submitStepPrefetch 丢弃
				// silent+零重试:预取失败静默、绝不退避风暴(主链纪律同款)
				run: ()=>fetchChart(params, { cache: true, silent: true, retry: { retries: 0 } }),
			});
		}
		return tasks;
	}

	// 选步长即预取(卜卦/择日/世俗三盘):本盘 fields 自持(与全局 store 无关),
	// 全局 handler(store fields+fieldsToParams)对本盘是【错键空烧】——必须走本地构参。
	// 经共享调度器(idle+latest-wins+预算4+150ms 间隔)排队;同 unit 5s 去重防抖;开关同主链。
	handleStepSelect(unit){
		try{
			if(!stepSelectPrefetchEnabled() || !unit){ return; }
			this._curUnit = unit;
			const now = Date.now();
			if(this._lastStepSel && this._lastStepSel.unit === unit && (now - this._lastStepSel.at) < 5000){ return; }
			this._lastStepSel = { unit, at: now };
			const tasks = this._buildStepTasks(unit, [{ k: 1, dir: 1 }, { k: 1, dir: -1 }, { k: 2, dir: 1 }, { k: 2, dir: -1 }]);
			if(tasks.length){ submitStepPrefetch(tasks, { budget: 4 }); }
		}catch(e){ /* 预取失败无害 */ }
	}

	// settle 后 ±1 预热:主盘取回后把当前步长档(未选过=默认 m 四分钟)前后各一步备好 ——
	// 进页/换地点/改设置后的【第一下】步进也命中缓存(与主链 settle 后预取同范式;
	// submitStepPrefetch 内部已按 stepPrefetchEnabled 总闸门控,关=零行为)。
	_warmAdjacent(){
		try{
			const tasks = this._buildStepTasks(this._curUnit || 'm', [{ k: 1, dir: 1 }, { k: 1, dir: -1 }]);
			if(tasks.length){ submitStepPrefetch(tasks, { budget: 2 }); }
		}catch(e){ /* 预取失败无害 */ }
	}

	castNow(){
		// 「此刻起卦」：取当前时刻，保留当前时区。
		const now = new DateTime();
		const z = this.state.fields.zone && this.state.fields.zone.value;
		if(z){ now.setZone(z); }
		this.changeTime({ time: now, ad: now.ad });
	}

	changeGeo(rec){
		const patch = {
			lon: convertLonToStr(rec.lng),
			lat: convertLatToStr(rec.lat),
			gpsLon: rec.gpsLng,
			gpsLat: rec.gpsLat,
		};
		// 选地点 → 时区自动校正:重锚 date/time 到新偏移(setZone 只改时区标签、保留钟面时刻);
		// 手动改过时区则沿用 rec.zone。卜卦/择日按当地民用时起盘,选异地后时刻随之归入当地时区。
		const cur = this.state.fields.date && this.state.fields.date.value;
		const ds = (cur && cur.format) ? cur.format('YYYY-MM-DD') : null;
		const z = resolveGeoZone(rec, ds);
		if(z && cur && cur.setZone){
			const nd = cur.clone ? cur.clone() : cur;
			nd.setZone(z);
			patch.date = nd;
			patch.time = nd.clone ? nd.clone() : nd;
			patch.ad = nd.ad;
			patch.zone = z;
		}
		Object.assign(patch, geoNameRawPatch(rec));
		this.patchFields(patch);
	}

	changeField(key, val){
		this.patchFields({ [key]: val });
	}

	changeChartStyle(val){
		// XQSegmented 的 onChange 传的是事件 e（非裸值），须取 e.target.value，否则 chartStyle 变成事件对象、normalize 永远兜回 current → 样式无效。
		const chartStyle = val && val.target ? val.target.value : val;
		this.setState({ chartStyle });
		// 与同卡的「盘面美术」、占星主页的同名控件同一口径:写进全局星盘设置 → 重开软件仍在。
		// (此前只改本壳 state:辅盘三页改了外环样式,重开即回全局旧值,而旁边的盘面美术却留得住。)
		if(this.props.dispatch){
			this.props.dispatch({ type: 'app/save', payload: { chartStyle } });
		}else{
			writeStoredChartStyle(chartStyle);
		}
	}

	changeWheelArt(val){
		const wheelArt = AstroConst.normalizeWheelArt(val && val.target ? val.target.value : val);
		this.setState({ wheelArt });
		// 有 dispatch 走 app/save(写 model+globalSetup 一致);无 dispatch 直接写 globalSetup —— 两路都跨会话。
		if(this.props.dispatch){
			this.props.dispatch({ type: 'app/save', payload: { wheelArt } });
		}else{
			writeStoredWheelArt(wheelArt);
		}
	}

	// 用户亲手改了本壳左栏的盘面字段(黄道 / 宫制)→ 告诉宿主页,由宿主决定要不要跨会话保留。
	// 只在这两个控件的 onChange 里调;载入事盘回灌、换流派联动、全局古典参数热同步都走 patchFields,不经这里。
	notifyUserFieldChange(patch){
		if(typeof this.props.onUserFieldChange === 'function'){
			try{ this.props.onUserFieldChange(patch); }catch(e){ /* 宿主落盘失败不影响本次改动 */ }
		}
	}

	setExtra(patch, cb){
		this.setState((s)=>({ extra: { ...s.extra, ...patch } }), cb);
	}

	renderInputPanel(){
		const fields = this.state.fields;
		const dt = fields.date ? fields.date.value : null;
		const timeText = dt && dt.format ? dt.format('YYYY-MM-DD HH:mm:ss') : '—';
		const lon = fields.lon ? fields.lon.value : '';
		const lat = fields.lat ? fields.lat.value : '';
		const pos = fields.pos && fields.pos.value ? fields.pos.value : '当地时间';
		const timeEditor = (
			<div className="horosa-time-popover">
				<PlusMinusTime value={dt} onChange={this.changeTime} onStepSelect={this.handleStepSelect} />
			</div>
		);
		return (
			<div className="horosa-astro-context-panel horosa-astro-input-panel">
				<div className="horosa-panel-head">
					<div>
						<div className="horosa-panel-kicker">{this.props.kicker || '起盘设置'}</div>
						<div className="horosa-panel-title">{this.props.title}</div>
					</div>
				</div>

				<XQSideSection iconName={sideSectionIcon('time')} title="时间与地点" collapsible={false}>
				{!this.props.hideTime ? (
					<div className="horosa-field-block">
						<div className="horosa-field-label">时间</div>
						<TimeFieldTrigger value={dt} zone={fields.zone ? fields.zone.value : undefined} timeText={timeText} popoverContent={timeEditor} onQuickCommit={this.quickCommitTime} />
						<div className="horosa-time-adjust-inline">
							<PlusMinusTime value={dt} onChange={this.changeTime} onStepSelect={this.handleStepSelect} adjustOnly />
						</div>
						{this.props.castNowLabel ? (
							<XQButton size="small" iconName="refresh" onClick={this.castNow} style={{ marginTop: 6 }}>
								{this.props.castNowLabel}
							</XQButton>
						) : null}
					</div>
				) : null}

				<div className="horosa-field-block">
					<div className="horosa-field-label">地点</div>
					<GeoCoordModal
						onOk={this.changeGeo}
						lat={fields.gpsLat ? fields.gpsLat.value : null}
						lng={fields.gpsLon ? fields.gpsLon.value : null}
					>
						<button type="button" className="horosa-unified-field horosa-place-field">
							<XQIcon name="locastro" />
							<span>
								<strong>{pos}</strong>
								<small>{lon} · {lat}</small>
							</span>
							<XQIcon name="globe" />
						</button>
					</GeoCoordModal>
				</div>
				</XQSideSection>

				{typeof this.props.renderLeftExtra === 'function'
					// wheelArt 透传:非经典美术(方形盘)走 AstroWheelArtChart,不读 horaryOverlay / keyPlanets / hideBodies,
					// 子页据此把只影响圆盘的勾选置灰(与本壳「外环样式」同一手法)。
					? this.props.renderLeftExtra({ extra: this.state.extra, setExtra: this.setExtra, fields, chart: this.state.chart, setTime: this.setTimeDt, patchFields: this.patchFields, wheelArt: this.state.wheelArt })
					: null}

				<XQSideSection iconName={sideSectionIcon('school')} title="盘面参数" storageKey="divination.chartopts" className="horosa-side-input-section">
				<div className="horosa-field-grid">
					<div className="horosa-field-block">
						<div className="horosa-field-label">黄道</div>
						<XQSelect style={{ width: '100%' }} size="small"
							value={AstroConst.zodiacSelectValue(fields.zodiacal ? fields.zodiacal.value : 0, fields.siderealAyanamsa && fields.siderealAyanamsa.value)}
							dropdownMatchSelectWidth={false}
							onChange={(val)=>{ const p = AstroConst.parseZodiacSelectValue(val); const patch = { zodiacal: p.zodiacal, siderealAyanamsa: p.siderealAyanamsa }; this.notifyUserFieldChange(patch); this.patchFields(patch); }}>
							{AstroConst.groupOptions(AstroConst.buildZodiacOptions()).map((grp)=>(
								<OptGroup label={grp.group} key={grp.group}>
									{grp.items.map((item)=>(<Option value={item.value} key={item.value}>{item.label}</Option>))}
								</OptGroup>
							))}
						</XQSelect>
					</div>
					<div className="horosa-field-block">
						<div className="horosa-field-label">宫制</div>
						<XQSelect style={{ width: '100%' }} size="small"
							value={fields.hsys ? fields.hsys.value : 0}
							onChange={(val)=>{ this.notifyUserFieldChange({ hsys: val }); this.changeField('hsys', val); }}>
							{getHousesOption(true)}
						</XQSelect>
					</div>
				</div>

				{/* 辅盘左栏「盘面参数」里的「星盘样式」小标题多余(与上方黄道/宫制同属一卡,
				    标题只挤占一行还压着「外环样式」),按用户要求去掉;两个字段紧接黄道/宫制网格之下(仅此辅盘壳,
				    占星主页左栏那张独立的「星盘样式」卡不动)。 */}
				<div className="horosa-chart-style-block" style={{ marginTop: 7 }}>
					<div className="horosa-field-grid">
						<div className="horosa-field-block" title={this.state.wheelArt === AstroConst.WHEEL_ART_CLASSIC ? undefined : '方形盘不分外环样式,仅经典圆盘下生效'}>
							<div className="horosa-field-label">外环样式</div>
							<XQSelect
								style={{width: '100%'}}
								size="small"
								value={this.state.chartStyle}
								onChange={this.changeChartStyle}
								dropdownMatchSelectWidth={false}
								disabled={this.state.wheelArt !== AstroConst.WHEEL_ART_CLASSIC}
							>
								{AstroConst.CHART_STYLE_OPTIONS.map((item)=>(<XQSelect.Option value={item.value} key={item.value}>{item.label}</XQSelect.Option>))}
							</XQSelect>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label">盘面美术</div>
							<XQSelect
								style={{width: '100%'}}
								size="small"
								value={this.state.wheelArt}
								onChange={this.changeWheelArt}
								dropdownMatchSelectWidth={false}
							>
								{AstroConst.WHEEL_ART_OPTIONS.map((item)=>(<XQSelect.Option value={item.value} key={item.value}>{item.label}</XQSelect.Option>))}
							</XQSelect>
						</div>
					</div>
				</div>
				</XQSideSection>

				<XQButton className="horosa-recalculate-button" size="small" iconName="refresh"
					onClick={this.refetch} loading={this.state.busy}>
					重算星盘
				</XQButton>
				<XQButton size="small" iconName="help" onClick={() => this.setState({ glossaryOpen: true })} style={{ marginTop: 6 }}>
					术语速查
				</XQButton>
				{(this.props.dispatch && this.props.saveModule) ? (
					<XQButton size="small" iconName="save" onClick={this.saveCase} style={{ marginTop: 6 }}>
						存为事盘
					</XQButton>
				) : null}
			</div>
		);
	}

	render(){
		const rootClass = `horosa-astro-page horosa-astro-redesign horosa-astro-no-bottom-dock ${this.props.pageClass || ''}`.trim();
		const chartObj = this.state.chart;
		return (
			<div className={rootClass} style={{ width: '100%', flex: '1 1 auto', minWidth: 0, ...(this.props.height ? { height: this.props.height } : {}) }}>
				<div className="horosa-astro-layout horosa-astro-redesign-layout">
					<div className="horosa-astro-redesign-grid">
						{this.renderInputPanel()}
						<div className="horosa-chart-stage horosa-chart-stage-redesign">
							{chartObj ? (
								<AstroChart value={chartObj}
									chartDisplay={this.props.chartDisplay}
									chartStyle={this.state.chartStyle}
									wheelArt={this.state.wheelArt}
									planetDisplay={this.props.planetDisplay}
									lotsDisplay={this.props.lotsDisplay}
									showAstroMeaning={this.props.showAstroMeaning}
									// 键星聚焦叠层(卜卦征象宫高亮):函数型按当前盘/extra 求值;
									// 不传=undefined → AstroChart 渲染路径与既有逐字节一致(零回归)。
									keyPlanets={typeof this.props.keyPlanets === 'function' ? this.props.keyPlanets(chartObj, this.state.extra) : this.props.keyPlanets}
									// 判读叠层(完成法连线/映点/界环着色/恒星):同款函数型求值;
									// 不传=undefined → 零回归(仅卜卦页提供)。
									horaryOverlay={typeof this.props.horaryOverlay === 'function' ? this.props.horaryOverlay(chartObj, this.state.extra) : this.props.horaryOverlay}
									// 世俗盘流派渲染白名单(古典派中盘隐外行星 glyph+相位线):同款函数型;
									// 不传=undefined → 零回归(仅世俗盘提供)。
									hideBodies={typeof this.props.hideBodies === 'function' ? this.props.hideBodies(chartObj, this.state.extra) : this.props.hideBodies}
									height="100%"
								/>
							) : (
								<div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: 320, color: 'var(--horosa-text-secondary)', fontSize: 13, padding: 16, textAlign: 'center' }}>
									{this.state.busy ? '排盘中…' : (this.state.err ? '排盘失败：请确认本地服务运行后点「重算星盘」。' : '排盘中…')}
								</div>
							)}
						</div>
						<div className="horosa-inspector-panel horosa-astro-content-panel">
							{typeof this.props.renderRight === 'function'
								? this.props.renderRight({ chart: chartObj, fields: this.state.fields, extra: this.state.extra, setExtra: this.setExtra, busy: this.state.busy, setTime: this.setTimeDt, patchFields: this.patchFields })
								: null}
						</div>
					</div>
				</div>
				{this.state.glossaryOpen ? (
					<Modal title="术语速查（西洋卜卦/择日）" open={this.state.glossaryOpen} onCancel={() => this.setState({ glossaryOpen: false })} footer={null} width={480}>
						<div style={{ maxHeight: 'calc(62 * var(--horosa-lvh, 1vh))', overflow: 'auto' }}>
							{Object.keys(GLOSSARY).map((id) => (
								<div key={id} style={{ padding: '6px 2px', borderBottom: '1px dashed var(--horosa-border)', fontSize: 13, lineHeight: 1.65 }}>
									<b>{GLOSSARY[id].cn}</b>：{GLOSSARY[id].def}
								</div>
							))}
						</div>
					</Modal>
				) : null}
			</div>
		);
	}
}

export default DivinationChartShell;
