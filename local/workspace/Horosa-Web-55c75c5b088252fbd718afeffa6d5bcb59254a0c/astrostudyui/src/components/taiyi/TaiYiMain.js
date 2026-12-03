import { lockDayBoundary, dayBoundaryLockHeld } from '../../utils/dayBoundaryLock';
import { Component, createRef } from 'react';
import { claimTrigger, settleTrigger, identityOf } from '../../utils/singleTrigger';   // 双触发收敛
import { message } from 'antd';
import { XQButton as Button, XQSelect as Select, XQTabs as Tabs, XQSideSection, XQSpin } from '../xq-ui';
import { saveModuleAISnapshotLazy, saveModuleAISnapshot } from '../../utils/moduleAiSnapshot';
import { loadFreshModuleAISnapshot } from '../../utils/moduleSnapshotRefresh';
import { fetchPreciseNongli } from '../../utils/preciseCalcBridge';
import GeoCoordModal from '../amap/GeoCoordModal';
import PlusMinusTime from '../astro/PlusMinusTime';
import DateTime from '../comp/DateTime';
import QuickDockBar from '../common/QuickDockBar';
import SpaceTimePanel from '../comp/SpaceTimePanel';
import { sideSectionIcon } from '../../constants/sideSectionIcons';
import { FreezeSubTab } from '../comp/FreezeInactive';
import { markPanelReady } from '../../utils/perfMark';
import { convertLatToStr, convertLonToStr } from '../astro/AstroHelper';
import { geoNameFieldPatch } from '../../utils/geoName';
import { resolveGeoZone } from '../../utils/timezone';
import XQIcon from '../xq-icons';
import { computeTaiyiShuli, shuliTone } from './core/taiyiShuli';
import { computeGeju } from './core/taiyiGeju';
import TaiyiBoardSvg, { TAIYI_FONT } from './TaiyiBoardSvg';
import { computeVictory, computeFenye, computeShenSuan, computeTaisuiAlias, activeDoorJixiong, computeEhui, computeSanyuan, computeLimitYun, computeShiJing, computeWuziyuan, computeHeShen } from './core/taiyiDuanfa';
import { computeTaiyiNayin } from './core/taiyiNayin';
import { applyTaiyiSchool, DEFAULT_TAIYI_SCHOOL, TAIYI_SCHOOL_OPTIONS, normalizeTaiyiSchool, dunOfKook } from './core/taiyiSchool';
import {
	STYLE_OPTIONS,
	METHOD_OPTIONS,
	TIME_BASIS_OPTIONS,
	DAY_SWITCH_OPTIONS,
	GAME_THEORY_OPTIONS,
	fetchTaiyiPan,
	buildTaiyiSnapshotText,
	getStyleLabel,
	getMethodLabel,
	getMethodSource,
} from './TaiYiCalc';
import { openKentangCaseDrawer, getKentangSavedCasePayload, getKentangSavedCaseFieldsPatch } from '../../utils/kentangCaseSave';
import { defaultAfter23NewDay, defaultLateZiHourUseNextDay } from '../../utils/dayBoundary';
import { chartDrawGuardEnabled, stepPrefetchEnabled, kentangCacheEnabled, stepSelectPrefetchEnabled } from '../../utils/perfFlags';
// R4-B2(horosa_prefetch_registry_v1):太乙 stage-1 步进预取登记。
import { registerStepPrefetcher, unregisterStepPrefetcher } from '../../utils/stepPrefetch';
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { getEffectiveScale } from '../../utils/zoomDomain';
import { definePageSettings } from '../../utils/pageSettingsStore';

import { notePendingTime, pendingTimePatch, clearPendingTimeOnFieldsChange } from '../../utils/pendingTimeDraft';
import { sendScopedFields } from '../../utils/scopedFieldsSink';
import { zeriLockProps, zeriRestoredLockMarks, clearZeriLockMarks, TAIYI_RETIRED_OPTION_KEYS, withoutKeys } from '../../divination/zeri/zeriPageCalibre';
import { resolveAfter23NewDay } from '../../utils/dayBoundaryResolve';
import { createDeferredResizeObserver } from '../../utils/deferredResizeObserver';
import { castSourceKey, pickKeyedDerived } from '../../utils/derivedChartSource';
const { Option } = Select;
const { TabPane } = Tabs;
// 按 12地支+4卦固定分野（从午位开始顺时针）
// 午大威，子地主
// 🔴 索引 1–7 曾整体错位一位(「大义」被塞到未位,把天道…阴德逐格挤下,亥位丢「大义」);
// 标准序=单一真值表(地主子/阳德丑/和德艮/吕申寅/高丛卯/太阳辰/大炅巽/大神巳/大威午/
// 天道未/大武坤/武德申/太簇酉/阴主戌/阴德乾/大义亥),按 LAYER3 支序(自午起)排列。
const PRECISE_NONGLI_TIMEOUT_MS = 3500;

function withTimeout(promise, timeoutMs) {
	return Promise.race([
		promise,
		new Promise((resolve) => {
			setTimeout(() => resolve(null), timeoutMs);
		}),
	]);
}

// —— R4-B3:太乙 stage-1(/nongli/time)构参的模块级纯函数(组件 genParams 纯委托)。
//    抽出来的唯一目的:预热要在【组件之外】构出与首点逐字节同键的 body。语义逐字节不变。
function buildTaiYiNongliParamsPure(flds, options) {
	if (!flds) {
		return null;
	}
	const opts = options || {};
	return {
		date: flds.date.value.format('YYYY-MM-DD'),
		time: flds.time.value.format('HH:mm:ss'),
		ad: (flds.ad && flds.ad.value !== undefined) ? flds.ad.value : (flds.date.value.ad || 1),
		zone: flds.zone.value,
		lon: flds.lon.value,
		lat: flds.lat.value,
		gpsLat: flds.gpsLat.value,
		gpsLon: flds.gpsLon.value,
		gender: flds.gender.value,
		after23NewDay: resolveAfter23NewDay(opts.after23NewDay),
	};
}

// R4-B3(数据层空闲预热):太乙 stage-1 = /nongli/time(确定性历法计算)。
// after23NewDay 取 defaultAfter23NewDay() —— 与组件构造时 state.options 的初值同一口径,
// 故 key/body 与用户首点逐字节一致。
// 🔴 绝不预热 /taiyi/pan:它吃 stage-1 结果 + 组件态(积年/流派),提前构不出同键。
export async function warmTaiYiStage1(fields) {
	try {
		if (!fields || !fields.date || !fields.date.value || !fields.date.value.format) {
			return null;
		}
		const params = buildTaiYiNongliParamsPure(fields, { after23NewDay: defaultAfter23NewDay() });
		if (!params) {
			return null;
		}
		return await fetchPreciseNongli(params);
	} catch (e) {
		return null;   // 预热失败静默:首点回到冷即付的现状
	}
}

// 排盘设置跨会话保留(用户实报:排盘设置改了之后每次重开软件都要重设;太乙与六壬 / 遁甲同病)。
// 只收口径与显示偏好。性别随盘、23 点换日 / 晚子时归全局设置管(全局现值为准),都不进。
// 载入事盘回灌(setState)、工作台下发口径(applyOptions)与全局广播(fromGlobal)不落盘。
// 🔴 只有**独立太乙页**读写这份保存值;太乙择日里内嵌的那份既不读也不写(见 usesSavedSettings):
// 择日的扫描引擎把盘式钉在时计、时基钉在钟表时,内嵌盘若继承了独立页保存的「年计」之类,点选命中行看到的就不是扫描判定的那一盘。
export const TAIYI_PAGE_SETTINGS = definePageSettings('horosa.taiyi.settings.v1', {
	style: { def: 3, oneOf: STYLE_OPTIONS.map((o)=>o.value) },
	tn: { def: 0, oneOf: METHOD_OPTIONS.map((o)=>o.value) },
	timeBasis: { def: 'direct', oneOf: TIME_BASIS_OPTIONS.map((o)=>o.value) },
	gameTheory: { def: 0, oneOf: GAME_THEORY_OPTIONS.map((o)=>o.value) },
	showBoardMark: { label: '盘面标注', def: false },
	school: { type: 'map', keys: Object.keys(DEFAULT_TAIYI_SCHOOL).reduce((acc, k)=>{
		acc[k] = { def: DEFAULT_TAIYI_SCHOOL[k], oneOf: (TAIYI_SCHOOL_OPTIONS[k] || []).map((o)=>o.value) };
		return acc;
	}, {}) },
});

// 盘的 gender(1 男 / 0 女 / -1 未知)→ 太乙命法的 sex 文案('男' / '女';未知按男,与全站口径同)
export function taiyiSexFromGender(gender){
	return (gender === 0 || gender === '0' || gender === '女') ? '女' : '男';
}

class TaiYiMain extends Component {
	constructor(props) {
		super(props);
		// 上次亲手设的排盘口径 —— 只有独立太乙页读;太乙择日里内嵌的那份恒从出厂值起(与扫描引擎的钉死口径一致)。
		const savedSet = this.usesSavedSettings() ? TAIYI_PAGE_SETTINGS.load() : TAIYI_PAGE_SETTINGS.defaults();

		this.state = {
			loading: false,
			nongli: null,
			nongliSig: '',	// nongli 出自哪一课(起课签名):换了起课时刻 / 地点后不拿上一课的农历立这一课
			pan: null,
			options: {
				style: savedSet.style,
				tn: savedSet.tn,
				// 命法性别初值随盘的性别:此前写死「男」且全文件无从 fields.gender 初始化 →
				//   全局女命主切到「太乙命法」即以 sex='男' 请求 taiyi_life,事盘还把「男」写进 payload.options。
				sex: taiyiSexFromGender(props && props.fields && props.fields.gender ? props.fields.gender.value : undefined),
				timeBasis: savedSet.timeBasis,
				after23NewDay: defaultAfter23NewDay(),
				lateZiHourUseNextDay: defaultLateZiHourUseNextDay(),
				gameTheory: savedSet.gameTheory,
				school: { ...DEFAULT_TAIYI_SCHOOL, ...savedSet.school },
				showBoardMark: savedSet.showBoardMark, // 盘面标注(分野/落宫高亮/主客标记/格局连线/点击)默认关→盘面简洁不被灰字标注/连线压住;左栏可手动开
			},
			rightPanelTab: 'overview',
			schoolOverrides: null,
			selectedPalace: null,
		};

		this.unmounted = false;
		this.timeHook = {};
		this.taiyiRequestSeq = 0;   // 立局(recalc)代次
		this._nongliReqSeq = 0;   // 取历法(requestNongli)代次
		// 格局缓存(单槽,按 pan 引用):render() 内 computeGeju(pan) 被调 3 次(格局连线 + 点击面板筛选 + 右栏 geju),
		// 切右栏 tab/选宫/开关标注等任意 setState 重渲都把这纯函数重算 3 遍。pan 是后端每次起盘返回的新对象,
		// 引用稳定即结果稳定;按引用缓存 → 同 pan 只算一次、跨重渲复用(byte-perfect:同输入同输出)。
		this._gejuCache = null;
		this.gejuOf = this.gejuOf.bind(this);
		// 顶部遮挡兜底:实测盘面可视盒,svg 用显式像素钳进盒内(见 componentDidMount 的 measure)。
		this.boardHostRef = createRef();
		this.boardSize = null;
		this.boardObserver = null;
		this.onOptionChange = this.onOptionChange.bind(this);
		this.onFieldsChange = this.onFieldsChange.bind(this);
		this.onTimeChanged = this.onTimeChanged.bind(this);
		this.prefetchStepSelect = this.prefetchStepSelect.bind(this);
		this.getTimeFieldsFromSelector = this.getTimeFieldsFromSelector.bind(this);
		this.clickPlot = this.clickPlot.bind(this);
		this.onGenderChange = this.onGenderChange.bind(this);
		this.changeGeo = this.changeGeo.bind(this);
		this.requestNongli = this.requestNongli.bind(this);
		this.genParams = this.genParams.bind(this);
		this.recalc = this.recalc.bind(this);
		this.restoreFromCurrentCase = this.restoreFromCurrentCase.bind(this);
		this.clickSaveCase = this.clickSaveCase.bind(this);
		this.setRightPanelTab = this.setRightPanelTab.bind(this);
		this.navigateFeature = this.navigateFeature.bind(this);
		this.handleSnapshotRefreshRequest = this.handleSnapshotRefreshRequest.bind(this);

		if (this.props.hook) {
			this.props.hook.fun = (fields) => {
				if (this.unmounted) {
					return;
				}
				this.requestNongli(fields || this.props.fields);
			};
			// 择日宿主载入存案时调:本页按 fields 引用变化才还原,宿主传下的 fields 走记忆化、载入事盘时引用不变 → 此前不还原
			this.props.hook.restoreCase = () => (this.unmounted ? false : this.restoreFromCurrentCase(false));
			// 择日宿主取当前页面选项(流派六轴 school / 换日 / 晚子时…):扫描与所见盘同口径。
			this.props.hook.getOptions = () => ({ ...(this.state.options || {}) });
			// R4-B3(A6):太乙同为【两段式】—— stage-1(/nongli/time)先回来盘才能推。
			// 与主 /chart 无关,在 /chart 返回之前并行发出即把 stage-1 摘出关键路径
			// (latency sum→max)。闸:horosa.perf.prewarmRequests(关=此函数不被调用,逐字节旧序)。
			// 择日宿主 pick 前把工作台扫描口径(古法公式 tn)回写到左栏选项,再以冻结 fields 起盘:
			// 显示盘/母快照=命中判定口径(此前 fields 不透传 tn,显示盘按左栏旧档自排,挂载文本两套口径并存且不标)。
			// 已剔除的死键(十精 / 转盘)不收:旧方案 / 历史里带着的不再写进本页 options、随存案落盘
			this.props.hook.applyOptions = (partial) => new Promise((resolve) => {
				const p = withoutKeys(partial, TAIYI_RETIRED_OPTION_KEYS);
				if (this.unmounted || !p || typeof p !== 'object' || !Object.keys(p).length) { resolve(); return; }
				this._zeriRestoredLocks = clearZeriLockMarks(this._zeriRestoredLocks, p);   // 回写过的锁定项不再是「由存案复原」的
				this.setState({ options: withoutKeys({ ...this.state.options, ...p }, TAIYI_RETIRED_OPTION_KEYS) }, resolve);
			});
			this.props.hook.prewarmRequests = (flds) => {
				if (this.unmounted) {
					return;
				}
				try {
					const params = this.genParams(flds || this.props.fields);
					if (params) {
						fetchPreciseNongli(params).catch(() => { /* 预热静默 */ });
					}
				} catch (e) { /* 预热失败无害 */ }
			};
			// R4-B2(horosa_prefetch_registry_v1):只登记 stage-1(/nongli/time,确定性历法计算)。
			// 🔴 绝不预取 /taiyi/pan:它吃 stage-1 结果 + 组件态(积年/局数流派),提前构不出同键。
			if (stepPrefetchEnabled()) {
				this._taiyiStepPrefetcher = (steppedFields) => {
					if (this.unmounted || !steppedFields) {
						return [];
					}
					let params = null;
					try {
						params = this.genParams(steppedFields);
					} catch (e) {
						return [];
					}
					if (!params) {
						return [];
					}
					return [{
						name: 'taiyi:nongli',
						path: '/nongli/time',
						run: () => fetchPreciseNongli(params),
					}];
				};
				registerStepPrefetcher('taiyi', this._taiyiStepPrefetcher);
			}
		}
	}


	// 重 wrapper sCU(照 BaZi/ZiWeiMain 既有范式):全 props 机械浅比(函数型视为恒等,
	// 详 wrapperPropsEqual;开关 horosa.perf.chartSCU 关=恒重渲旧行为),state 引用变照常重渲
	// (setState 恒换引用)。收益:激活态下宿主无关 dispatch 不再整树白跑本重组件。
	shouldComponentUpdate(nextProps, nextState){
		if(nextState !== this.state){
			return true;
		}
		return !wrapperPropsEqual(this.props, nextProps);
	}
	componentDidMount() {
		this.unmounted = false;
		this._after23BoundaryUserOverrode = false; // 用户拍板:左栏改过 after23NewDay 后,全局事件不再覆盖
		this._lateZiHourUserOverrode = false; // v2.2.1: 同款时柱开关局部覆盖语义
		if(typeof window !== 'undefined'){
			this._dayBoundaryListener = (ev) => {
				if(dayBoundaryLockHeld(this, 'after23')) return;
				const v = ev && ev.detail ? ev.detail.after23NewDay : null;
				if(v === 0 || v === 1){
					this.onOptionChange('after23NewDay', v, { fromGlobal: true });
				}
			};
			window.addEventListener('horosa:day-boundary-changed', this._dayBoundaryListener);
			this._lateZiHourListener = (ev) => {
				if(dayBoundaryLockHeld(this, 'lateZi')) return;
				const v = ev && ev.detail ? ev.detail.lateZiHourUseNextDay : null;
				if(v === 0 || v === 1){
					this.onOptionChange('lateZiHourUseNextDay', v, { fromGlobal: true });
				}
			};
			window.addEventListener('horosa:late-zi-hour-mode-changed', this._lateZiHourListener);
			window.addEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
		}
		// 顶部遮挡兜底(双保险):无论哪层容器样式失配,svg 元素都不大于「实测可视盒 ∩ 视口」,
		// meet 模式下视觉等价但顶部(农历行)永不被裁。canvas 在首帧可能尚未渲染(pan 未回来),
		// 故 didMount/didUpdate 都尝试挂载(只挂一次)。
		this.ensureBoardObserver();
		if (this.restoreFromCurrentCase(true)) {
			return;
		}
		if (this.props.fields) {
			this.requestNongli(this.props.fields);
		}
	}

	componentDidUpdate(prevProps, prevState) {
		// 择日宿主:本页选项变了(亲手改 / 宿主回写 / 载入存案)→ 告诉宿主,宿主按同一套过期判据重算「结果已过期」
		if (this.props.onPageCalibreChange && prevState && prevState.options !== this.state.options) {
			this.props.onPageCalibreChange();
		}
		clearPendingTimeOnFieldsChange(this, prevProps);
		this.ensureBoardObserver();
		if (prevProps.fields !== this.props.fields && this.props.fields) {
			// 盘的性别变了(载盘 / 外部改全局)→ 命法性别跟随;用户在本页下拉改过的以本页为准
			//   (onGenderChange 两边同写,故只在「与上一拍的盘性别不同」时同步,不会把用户选择冲掉)。
			const prevG = prevProps.fields && prevProps.fields.gender ? prevProps.fields.gender.value : undefined;
			const nextG = this.props.fields.gender ? this.props.fields.gender.value : undefined;
			if (prevG !== nextG) {
				const sex = taiyiSexFromGender(nextG);
				if (this.state.options && this.state.options.sex !== sex) {
					this.setState((st)=>({ options: { ...st.options, sex } }));
				}
			}
			if (this.restoreFromCurrentCase(false)) {
				return;
			}
			if (this._skipNextFieldsRecompute) {
				this._skipNextFieldsRecompute = false;
				return;
			}
			this.requestNongli(this.props.fields);
		}
	}

	ensureBoardObserver(){
		if(this.unmounted){
			return;
		}
		if(typeof window === 'undefined' || typeof window.ResizeObserver !== 'function' || !this.boardHostRef.current){
			return;
		}
		const el = this.boardHostRef.current;
		// loading/Spin 切换会重建 canvas 子树 → ref 指向新元素而 observer 还盯着旧节点(永不再触发)。
		// 每次 didUpdate 校验观察目标,变了就换绑并立即量一次。
		if(this.boardObserver && this.boardObservedEl === el){
			return;
		}
		const measure = ()=>{
			try{
				const node = this.boardHostRef.current;
				if(!node){
					return;
				}
				// 量容器只用布局域读数(clientWidth/clientHeight);rect 域在标准化 zoom 引擎下已×z,当布局 px 用=盘面大 z 倍被裁(旧引擎 rect=布局值故不显)。
				const zScale = getEffectiveScale() || 1;
				const r = node.getBoundingClientRect();
				const layoutW = node.clientWidth || (r.width / zScale);
				const layoutH = node.clientHeight || (r.height / zScale);
				// 只认宿主自身的布局尺寸(盘 svg 按 viewBox 等比铺满宿主,由样式定高):不再按窗口右 / 下沿钳 ——
				// 整页可滚(放大档矮窗)时按窗口底钳是「盘按窗口底封顶」那一族,窗口余高一律走 utils/viewportCap 单源
				const w = layoutW;
				const h = layoutH;
				if(w > 0 && h > 0 && (!this.boardSize || Math.abs(this.boardSize.w - w) > 2 || Math.abs(this.boardSize.h - h) > 2)){
					this.boardSize = { w, h };
					if(!this.unmounted){
						this.forceUpdate();
					}
				}
			}catch(e){
				// 测量失败维持现状(CSS 100%)
			}
		};
		this.boardMeasure = measure;
		if(!this.boardObserver && typeof window !== 'undefined' && typeof window.ResizeObserver === 'function'){
			this.boardObserver = createDeferredResizeObserver(measure);   // 回调里 forceUpdate 改尺寸:延到下一帧,不构成回环
		}
		if(this.boardObservedEl){
			try{ this.boardObserver.unobserve(this.boardObservedEl); }catch(e){ /* 旧节点可能已脱离 */ }
		}
		this.boardObserver.observe(el);
		this.boardObservedEl = el;
		// window resize 直连兜底:RO 盯的元素若被父级重建(无 React 更新可触发重绑)会失联,
		// window 级监听永不失联——先重绑再量当前 ref。
		if(!this._boardWindowResize){
			this._boardWindowResize = ()=>{
				this.ensureBoardObserver();
				if(this.boardMeasure){
					this.boardMeasure();
				}
			};
			window.addEventListener('resize', this._boardWindowResize);
		}
		measure();
	}

	componentWillUnmount() {
		this.unmounted = true;
		// R4-B2:反注册步进预取器(防卸载后闭包吃到死组件态)。
		if(this._taiyiStepPrefetcher){
			unregisterStepPrefetcher('taiyi', this._taiyiStepPrefetcher);
			this._taiyiStepPrefetcher = null;
		}
		if(this.boardObserver){
			this.boardObserver.disconnect();
			this.boardObserver = null;
		}
		if(typeof window !== 'undefined' && this._boardWindowResize){
			window.removeEventListener('resize', this._boardWindowResize);
			this._boardWindowResize = null;
		}
		if(typeof window !== 'undefined' && this._dayBoundaryListener){
			window.removeEventListener('horosa:day-boundary-changed', this._dayBoundaryListener);
		}
		if(typeof window !== 'undefined' && this._lateZiHourListener){
			window.removeEventListener('horosa:late-zi-hour-mode-changed', this._lateZiHourListener);
		}
		if(typeof window !== 'undefined'){
			window.removeEventListener('horosa:refresh-module-snapshot', this.handleSnapshotRefreshRequest);
		}
	}

	// AI 导出/挂载实时取数:导出侧派发 refresh 事件,这里用当前盘即时构建快照并回填,
	// 保证「显示什么就导出什么」——不依赖懒存缓存是否已物化(rehydrate/未重排时缓存可能为空,
	// 此前缺此监听 → 显示有盘却报「当前页面没有可导出文本」,Win 用户实测)。
	handleSnapshotRefreshRequest(evt){
		const moduleName = evt && evt.detail ? evt.detail.module : '';
		if(moduleName !== (this.props.techniqueScope || 'taiyi')){
			return;
		}
		const pan = this.state ? this.state.pan : null;
		if(!pan){
			return;
		}
		let snapshotText = `${buildTaiyiSnapshotText(pan) || ''}`.trim();
		// 🔴 择日宿主 compose 必须包在**每条**产出路径上(refresh 直答优先级最高——曾唯独
		// 此路漏包:择日页导出/挂载拿到裸太乙文本,择时三段永不出现且覆写完整快照,审查实抓)
		if(snapshotText && typeof this.props.composeAiSnapshot === 'function'){
			try{ snapshotText = `${this.props.composeAiSnapshot(snapshotText) || snapshotText}`; }catch(e){ /* 保底裸文本 */ }
		}
		if(snapshotText){
			saveModuleAISnapshot(this.props.techniqueScope || 'taiyi', snapshotText);
			if(evt && evt.detail && typeof evt.detail === 'object'){
				evt.detail.snapshotText = snapshotText;
			}
		}
	}

	onFieldsChange(field) {
		// 择日宿主内嵌:改动交给宿主的覆盖层(宿主用新 fields 调 hook 重排),不写主盘
		if (sendScopedFields(this.props, field)) {
			return;
		}
		if (this.props.dispatch) {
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

	onTimeChanged(value) {
		notePendingTime(this, value && (value.time || value.value));
		const dt = value.time;
		this.onFieldsChange({
			date: { value: dt.clone() },
			time: { value: dt.clone() },
			ad: { value: dt.ad },
			zone: { value: dt.zone },
			// 步进方向提示透传:驱动 astro model settle 后 /chart ±步预取
			// (fetchByFields 消费后即剥离,绝不落 state.fields)
			...(value.step ? { __stepHint: value.step } : {}),
		});
		// 顺向 +1 步 pan 预取:太乙是「时间变更即重排」流,当前步 T 的 pan 由正式
		// 请求落 kentangCache;此处再静默备下 T+1 —— 连点下一下也命中 ≈ 瞬间。
		this.prefetchNextStepPan(dt, value.step);
	}

	// 与真实链同源:genParams→fetchPreciseNongli→fetchTaiyiPan(同一 builder,
	// 键逐字节等);失败静默,结果只落 kentangCache。防抖 150ms(连点只备最后方向)。
	prefetchNextStepPan(dt, stepHint){
		try{
			if(!stepPrefetchEnabled() || !kentangCacheEnabled()){
				return;
			}
			if(!stepHint || !stepHint.dir || !dt || typeof dt.clone !== 'function'){
				return;
			}
			if(this.prefetchStepTimer){
				clearTimeout(this.prefetchStepTimer);
			}
			this.prefetchStepTimer = setTimeout(()=>{
				this.prefetchStepTimer = null;
				if(this.unmounted){
					return;
				}
				this._prefetchPanAtStep(dt, stepHint.unit || 'm', stepHint.dir, 1);
			}, 150);
		}catch(e){ /* 预取失败无害 */ }
	}

	// 取数内核:以 dt 为基按 unit 走 k 步×dir,同源构参预取该时刻 pan(nongli→pan 链)。
	// prefetchNextStepPan(+1 同向)与 prefetchStepSelect(±1 双向)共用,防两处步进加法漂移。
	_prefetchPanAtStep(dt, unit, dir, k){
		try{
			const dt2 = dt.clone();
			for(let i = 0; i < (k || 1); i += 1){
				if(unit === 'y'){ dt2.addYear(dir); }
				else if(unit === 'M'){ dt2.addMonth(dir); }
				else if(unit === 'd'){ dt2.addDate(dir); }
				else if(unit === 'h'){ dt2.addHour(dir); }
				else { dt2.addMinute(4 * dir); }
			}
			const flds2 = {
				...(this.props.fields || {}),
				date: { value: dt2.clone() },
				time: { value: dt2.clone() },
				ad: { value: dt2.ad },
				zone: { value: dt2.zone },
			};
			const params = this.genParams(flds2);
			if(!params){ return; }
			fetchPreciseNongli(params).then((nongli)=>{
				if(this.unmounted){ return null; }
				return fetchTaiyiPan(flds2, nongli, this.state.options);
			}).catch(()=>null);
		}catch(e){ /* 预取失败无害 */ }
	}

	// 选步长即预取:太乙时间自持(localFields),全局 handler 对本页是错键 ——
	// 以当前时间为基 ±1 双向预热 pan(第一下步进即命中;第二下起 settle 链 +1 同向接管)。
	prefetchStepSelect(unit){
		try{
			if(!stepPrefetchEnabled() || !kentangCacheEnabled() || !stepSelectPrefetchEnabled() || !unit){
				return;
			}
			const now = Date.now();
			if(this._lastStepSel && this._lastStepSel.unit === unit && (now - this._lastStepSel.at) < 5000){ return; }
			this._lastStepSel = { unit, at: now };
			const flds = this.getTimeFieldsFromSelector(this.props.fields) || this.state.localFields || this.props.fields || {};
			const dt = flds.date && flds.date.value;
			if(!dt || typeof dt.clone !== 'function'){ return; }
			this._prefetchPanAtStep(dt, unit, 1, 1);
			this._prefetchPanAtStep(dt, unit, -1, 1);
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
		this.requestNongli(nextFields);
	}

	// 快捷栏契约:「此刻起局」:局时=当下并立即重排,绕过左栏时间草稿(点「此刻」即要 NOW)。
	// 只补 date/time/ad——zone/经纬是用户所在地设置不动;左栏跟显靠 onFieldsChange 受控回流。
	clickPlotNow(){
		const base = this.props.fields;
		if(!base){
			return;
		}
		const now = new DateTime();
		const patch = {
			date: { value: now.clone() },
			time: { value: now.clone() },
			ad: { value: now.ad },
		};
		notePendingTime(this, now);   // 「此刻」也是最新改动:窗口期内再点起盘按此刻,不回到更早的草稿
		this.onFieldsChange(patch);
		this.requestNongli({ ...base, ...patch });
	}

	onGenderChange(val) {
		this.onOptionChange('sex', val === 0 ? '女' : '男');
		this.onFieldsChange({
			gender: { value: val },
		});
	}

	changeGeo(rec) {
		const payload = {
			lon: { value: convertLonToStr(rec.lng) },
			lat: { value: convertLatToStr(rec.lat) },
			gpsLon: { value: rec.gpsLng },
			gpsLat: { value: rec.gpsLat },
		};
		// 选地点 → 时区自动校正 + 重锚 date/time 到新时区(clone+setZone:保留钟面时刻、瞬时随之偏移);
		// 否则排盘仍用 date 实例残留的旧时区算瞬时/真太阳时。手动改过时区则沿用 rec.zone。
		const f = this.props.fields || {};
		const dDt = f.date && f.date.value;
		const tDt = f.time && f.time.value;
		const ds = (dDt && dDt.format) ? dDt.format('YYYY-MM-DD') : null;
		const z = resolveGeoZone(rec, ds);
		if(z){
			payload.zone = { value: z };
			if(dDt && dDt.clone){ const nd = dDt.clone(); nd.setZone(z); payload.date = { value: nd }; payload.ad = { value: nd.ad }; }
			if(tDt && tDt.clone){ const nt = tDt.clone(); nt.setZone(z); payload.time = { value: nt }; }
		}
		Object.assign(payload, geoNameFieldPatch(rec));
		this.onFieldsChange(payload);
	}

	genParams(fields) {
		// R4-B3:构造原样抽为模块级纯函数(预热复用同一路径 ⇒ key/body 逐字节一致);
		// 本方法保持既有签名与 props 兜底语义,纯委托零行为变化。
		return buildTaiYiNongliParamsPure(fields || this.props.fields, this.state.options);
	}

	async recalc(fields, nongli, options) {
		const reqSeq = ++this.taiyiRequestSeq;
		const nextFields = fields || this.props.fields;
		// 调用方给了农历(哪怕是取失败的 null)就用它;没给才取屏上那份 —— 且只认同一课的(换了时刻 / 地点 → 没有)
		const nextNongli = nongli === undefined ? this.castNongliFor(nextFields) : nongli;
		const nextOptions = options || this.state.options;
		if(!nextFields){
			return;
		}
		this.setState({ loading: true });
		let pan = null;
		try{
			pan = await fetchTaiyiPan(nextFields, nextNongli, nextOptions);
		}catch(e){
			console.warn('kintaiyi backend failed', e);
			pan = null;
			if(!this.unmounted && reqSeq === this.taiyiRequestSeq){
				message.error('太乙计算失败：本地太乙服务不可用');
			}
		}
		if(this.unmounted || reqSeq !== this.taiyiRequestSeq){
			return;
		}
		// P1 流派覆盖层:以 kintaiyi base pan 为底,按所选流派开关覆盖受影响神煞 + 几何重算主客算(默认=空操作,字节不变)。
		const ov = pan ? applyTaiyiSchool(pan, nextOptions.school) : { pan, overrides: null };
		const displayPan = ov.pan || pan;
		this.setState({ pan: displayPan, schoolOverrides: ov.overrides, selectedPalace: null, loading: false }, () => {
			// horosa_panel_ready_v1:太乙面板(中栏盘 + 右栏六页签)全部数据来自这一个 pan,
			// 故本次 setState 落定 = 中栏+右栏画完。双 rAF 由 markPanelReady 内部完成。
			markPanelReady('taiyi');
			if (displayPan) {
				// 加性 scope 化(奇门/黄历/八字同律):择日页内嵌实例走独立快照槽+composer。
				saveModuleAISnapshotLazy(this.props.techniqueScope || 'taiyi', ()=>{
					const base = buildTaiyiSnapshotText(displayPan);
					if(typeof this.props.composeAiSnapshot === 'function'){
						try{ return `${this.props.composeAiSnapshot(base) || base}`; }catch(e){ return base; }
					}
					return base;
				});
			}
		});
	}

	setRightPanelTab(key) {
		this.setState({
			rightPanelTab: key,
		});
	}

	navigateFeature(tabKey, subTab) {
		if (this.props.dispatch) {
			const payload = {
				currentTab: tabKey,
			};
			if (subTab) {
				payload.currentSubTab = subTab;
			}
			this.props.dispatch({
				type: 'astro/save',
				payload,
			});
		}
	}

	// 屏上农历只认同一课的:签名对不上本次起课参数 → null(不拿上一课的农历顶)
	castNongliFor(fields) {
		return pickKeyedDerived(this.state.nongli, this.state.nongliSig, castSourceKey(fields || this.props.fields));
	}

	async requestNongli(fields) {
		const params = this.genParams(fields);
		if(!params){
			return;
		}
		// 双触发收敛:挂钩(hook.fun)与 componentDidUpdate(fields 换新)同一次改动各进一次 → 同参(请求参数 / 选项 / fields 身份)第二路跳过
		const nongliTrig = claimTrigger(this, 'requestNongli', JSON.stringify([params, this.state.options]) + '|' + identityOf(fields || this.props.fields));
		if(!nongliTrig){
			return;
		}
		// 只认最后一次发起的取历法:代次在进函数时取(此前只在 recalc 里取号,晚回的那次后调 recalc 反而拿到最大号)。
		// 改档(onOptionChange → recalc)不作废它:回包后按当时的 state.options 重算,最终仍收敛到最新档位。
		const seq = ++this._nongliReqSeq;
		this.setState({ loading: true });
		if (this.unmounted) {
			return;
		}
		let nongli = null;
		try {
			nongli = await withTimeout(fetchPreciseNongli(params), PRECISE_NONGLI_TIMEOUT_MS);
		} catch (e) {
			console.warn('taiyi precise nongli failed, continuing with kintaiyi calendar fields', e);
		}
		if (this.unmounted || seq !== this._nongliReqSeq) {
			return;
		}
		if (!nongli) { settleTrigger(this, 'requestNongli', nongliTrig, false); }   // 历法服务未回 → 同参允许重试
		this.setState({ nongli, nongliSig: castSourceKey(fields || this.props.fields) });
		if(!nongli && this.state.options && this.state.options.timeBasis === 'trueSolar'){
			try{ message.warning('历法服务未在 3.5 秒内返回，真太阳时暂不可得：本次按直接时间立局（概览与交给 AI 的内容已注明）'); }catch(e){ /* 提示失败不阻断 */ }   // 超时显式提示
		}
		await this.recalc(fields || this.props.fields, nongli, this.state.options);
	}

	// 只有独立太乙页读写保存值;太乙择日里内嵌的那份(techniqueScope='taiyizeri')不读不写(理由见 TAIYI_PAGE_SETTINGS 注)。
	usesSavedSettings(){
		return (this.props.techniqueScope || 'taiyi') === 'taiyi';
	}

	onOptionChange(key, value, opts) {
		// 用户拍板: 左栏改过 after23NewDay 后,全局事件不再覆盖。fromGlobal 时不打标记。
		if(key === 'after23NewDay' && !(opts && opts.fromGlobal)){
			lockDayBoundary(this, 'after23');
		}
		// 用户亲手改的口径 → 落盘(全局广播带 fromGlobal,不落;非设置键会被 store 忽略)。
		// 流派六键是一张表:只落这次亲手改的那个子键(opts.subKey),以库里那份为底 —— 当前 state 里的表可能刚被事盘回灌过。
		if(!(opts && opts.fromGlobal) && this.usesSavedSettings()){
			if(key === 'school' && opts && opts.subKey){
				TAIYI_PAGE_SETTINGS.saveMapEntry('school', opts.subKey, (value || {})[opts.subKey]);
			}else{
				TAIYI_PAGE_SETTINGS.save({ [key]: value });
			}
		}
		const options = {
			...this.state.options,
			[key]: value,
		};
		this.setState({ options }, () => {
			// 切到「真太阳时」而历法服务上次超时(nongli 为空)→ 重取一次再立局(requestNongli 内含 recalc),
			// 不再沿用 state 里的 null 静默按直接时间;仍超时则标签如实「本次按直接时间立局」并提示。
			if(key === 'timeBasis' && value === 'trueSolar' && !this.castNongliFor(this.props.fields)){
				this.requestNongli(this.props.fields);
				return;
			}
			this.recalc(this.props.fields, this.castNongliFor(this.props.fields), options);
		});
	}

	restoreFromCurrentCase(force) {
		// 🔴 按本实例 scope 取事盘(曾硬编码 'taiyi':择日宿主实例也吃主太乙事盘——初始盘
		// 被劫持+事盘快照冲进 'taiyizeri' 槽,审查实抓;DunJiaMain scope 判同律)
		const saved = getKentangSavedCasePayload(this.props.techniqueScope || 'taiyi');
		if (!saved || !saved.payload) {
			return false;
		}
		if (!force && this.lastRestoredCaseId === saved.caseVersion) {
			return false;
		}
		const payload = saved.payload;
		// 旧存案里的已剔除死键(十精 / 转盘;后端不读、无人消费)载回时去掉,不再随下一次存案落盘
		const options = payload.options && typeof payload.options === 'object' ? withoutKeys(payload.options, TAIYI_RETIRED_OPTION_KEYS) : {};
		this.lastRestoredCaseId = saved.caseVersion;
		this.taiyiRequestSeq += 1;
		this._nongliReqSeq = (this._nongliReqSeq || 0) + 1;   // 在途的取历法作废:盘由存档复原,回包不得再重算盖掉
		// 择日内嵌:载入存案 = 按存案看盘 —— 宿主覆盖层换成存案那一刻的时间地点(此前亲手改的作废),左栏与之后的重排都回到存案;
		// 盘面由存档复原,宿主因此重渲染带来的这一次 fields 变化不重排(否则按择日页当前时刻重算,存档的盘被换掉)
		// 存案取不出时间地点(补丁为空)时宿主 fields 可能不变,不置跳过标记 —— 否则标记留到下一次真实变化,把那次重起吞掉
		const casePatch = getKentangSavedCaseFieldsPatch(this.props.techniqueScope || 'taiyi') || {};
		if(sendScopedFields(this.props, casePatch, { replace: true, recompute: false }) && Object.keys(casePatch).length){
			this._skipNextFieldsRecompute = true;
		}
		const restoredOptions = withoutKeys({
			...this.state.options,
			// 事盘里没有的口径键回**出厂值**,而不是留着本机保存的偏好:本页口径现在跨会话保留,按出厂口径存下的旧案不带后来才有的键
			// (流派六键等),不回出厂,之后对这份旧案的重排就是按你现在的偏好排的,与存档里的盘 / 快照对不上。
			...TAIYI_PAGE_SETTINGS.defaults(),
			...options,
		}, TAIYI_RETIRED_OPTION_KEYS);
		// 择日内嵌:记下哪些锁定项是由存案复原成非扫描口径的(显式标记,见 zeriLockProps 第四参)
		if (this.props.zeriLocked) { this._zeriRestoredLocks = zeriRestoredLockMarks(this.props.zeriLocked, restoredOptions); }
		this.setState({
			loading: false,
			options: restoredOptions,
			nongli: payload.nongli || null,
			nongliSig: castSourceKey({ ...(this.props.fields || {}), ...casePatch }),   // 存档的农历出自存案那一刻
			pan: payload.pan || null,
			rightPanelTab: 'overview',
		}, () => {
			if (this.state.pan) {
				const pan = this.state.pan;
				saveModuleAISnapshotLazy(this.props.techniqueScope || 'taiyi', ()=>{
					const base = buildTaiyiSnapshotText(pan);
					if(typeof this.props.composeAiSnapshot === 'function'){
						try{ return `${this.props.composeAiSnapshot(base) || base}`; }catch(e){ return base; }
					}
					return base;
				});
			}
		});
		return true;
	}

	clickSaveCase() {
		if (!this.state.pan) {
			message.warning('请先起盘后再保存');
			return;
		}
		// 择日宿主内(techniqueScope='taiyizeri')按宿主键存档:caseType/module=宿主键,快照取宿主槽
		// (composeAiSnapshot 已并入择时三段);此前硬编 'taiyi' → 存成母技法事盘且无择时段。
		const scope = this.props.techniqueScope || 'taiyi';
		// 先请本页按此刻所见重存再读(宿主刚出的择时结果经 composeAiSnapshot 并入;直读槽 = 扫描前的旧文)
		const scopeSnap = scope !== 'taiyi' ? loadFreshModuleAISnapshot(scope) : null;
		openKentangCaseDrawer({
			dispatch: this.props.dispatch,
			fields: this.props.fields,
			module: scope,
			label: scope === 'taiyizeri' ? '太乙择日' : '太乙',
			payload: {
				// 宿主附加负载(择日宿主的工作台态 zeri)先铺底,本页的键恒后置覆盖(与奇门同律,外部键顶不掉本体)
				...(typeof this.props.casePayloadExtra === 'function' ? (this.props.casePayloadExtra() || {}) : {}),
				options: this.state.options,
				nongli: this.castNongliFor(this.props.fields),
				pan: this.state.pan,
				snapshot: (scopeSnap && scopeSnap.content) ? scopeSnap.content : buildTaiyiSnapshotText(this.state.pan),
			},
		});
	}

	polarPoint(cx, cy, r, angleDeg) {
		const rad = angleDeg * Math.PI / 180;
		return {
			x: cx + r * Math.cos(rad),
			y: cy + r * Math.sin(rad),
		};
	}

	// 命法十二宫独立盘(style=5):后端 taiyi_life 数据全现成,纯渲染。与事盘同族(同 token/字体/viewBox 防裁切)。
	// 十二命宫环:命宫金框高亮、身宫次高亮;各宫落神 + 飛祿/飛馬/黑符 markers;中宫命身+性别;底栏行限/年卦月卦。
	renderLifeBoard() {
		const pan = this.state.pan;
		if (!pan) {
			return <div className="horosa-taiyi-empty horosa-taiyi-board-empty">暂无太乙命法盘数据</div>;
		}
		// 4×4 方格布局(十二宫命盘标准式):每宫独立矩形格,宫名/地支/落神竖排分层,中宫 2×2 放命身信息;
		// 彻底消除环形放射的径向文字互相遮挡。地支按传统命盘格位固定(巳午未申 / 辰□□酉 / 卯□□戌 / 寅丑子亥)。
		const W = 720, H = 720, cell = W / 4;   // 每格 180×180
		const stroke = 'var(--horosa-border-strong, #4a4335)';
		const gridLine = 'var(--horosa-border, rgba(150,140,110,0.4))';
		const gold = 'var(--horosa-accent, #d7ad69)';
		const DI_ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
		// 地支→[row,col](传统命盘格位;中央 2×2 留作中宫)
		const GRID = { 巳: [0, 0], 午: [0, 1], 未: [0, 2], 申: [0, 3], 酉: [1, 3], 戌: [2, 3], 亥: [3, 3], 子: [3, 2], 丑: [3, 1], 寅: [3, 0], 卯: [2, 0], 辰: [1, 0] };
		const boardViewBox = `-6 -6 ${W + 12} ${H + 12}`;
		// 十二命宫排列:后端序列化为「子命宮、丑兄弟、…」串 → 解析 地支→宫名。
		const arrStr = this.getSectionValue('十二命宫', '') || this.getSectionValue('十二命宮排列', '');
		const gongOfZhi = {};
		String(arrStr).split(/[、,，]/).forEach((tok) => { const t = tok.trim(); if (t.length >= 2 && DI_ZHI.indexOf(t.charAt(0)) >= 0) { gongOfZhi[t.charAt(0)] = t.slice(1); } });
		const mingZhi = this.getSectionValue('命宫', '') || this.getSectionValue('安命宮', '');
		const shenZhi = this.getSectionValue('身宫', '') || this.getSectionValue('安身宮', '');
		const feiLu = this.getSectionValue('飞禄', '') || this.getSectionValue('飛祿', '');
		const feiMa = this.getSectionValue('飞马', '') || this.getSectionValue('飛馬', '');
		const heiFu = this.getSectionValue('黑符', '');
		const nianGua = this.getSectionValue('年卦', ''), yueGua = this.getSectionValue('月卦', '');
		const sexLabel = (pan.options && pan.options.sexLabel) || pan.sex || '';
		const zao = pan.zhao || (String(sexLabel).indexOf('女') >= 0 ? '坤造' : '乾造');
		const branchItems = {};
		(pan.branch12 || []).forEach((b) => { if (b && b.branch) { branchItems[b.branch] = (b.items || []).filter(Boolean); } });
		const boardSvgStyle = { background: 'transparent', textRendering: 'geometricPrecision' };
		const els = [];
		DI_ZHI.forEach((zhi) => {
			const pos = GRID[zhi]; if (!pos) { return; }
			const [r, c] = pos;
			const x = c * cell, y = r * cell;
			const isMing = zhi === mingZhi, isShen = zhi === shenZhi;
			const gname = gongOfZhi[zhi] || '';
			const items = branchItems[zhi] || [];
			// 格底 + 边框(命宫金框金染、身宫淡金染)
			els.push(<rect key={`lb-bg-${zhi}`} x={x} y={y} width={cell} height={cell} fill={(isMing || isShen) ? gold : 'transparent'} fillOpacity={isMing ? 0.13 : (isShen ? 0.06 : 0)} stroke={isMing ? gold : gridLine} strokeWidth={isMing ? 2 : 1} />);
			// 宫名(左上,醒目)
			els.push(<text key={`lb-g-${zhi}`} x={x + 12} y={y + 30} textAnchor="start" dominantBaseline="middle" fill={isMing ? gold : 'var(--horosa-text, #e8e2d2)'} stroke="none" fontSize="19" fontWeight={isMing ? 700 : 560} fontFamily={TAIYI_FONT}>{gname || '　'}</text>);
			// 地支 + 命/身 徽(右上角)
			const badge = isMing && isShen ? '命身' : (isMing ? '命' : (isShen ? '身' : ''));
			els.push(<text key={`lb-z-${zhi}`} x={x + cell - 10} y={y + 26} textAnchor="end" dominantBaseline="middle" fill={badge ? gold : 'var(--horosa-text-secondary, #8a8a8a)'} stroke="none" fontSize="14" fontFamily={TAIYI_FONT}>{zhi}{badge ? `·${badge}` : ''}</text>);
			// 落神(左列竖排,每神一行,fontSize 12,至多 5 行不溢格)
			items.slice(0, 5).forEach((it, ii) => {
				els.push(<text key={`lb-s-${zhi}-${ii}`} x={x + 12} y={y + 60 + ii * 20} textAnchor="start" dominantBaseline="middle" fill="var(--horosa-text-soft, #9a8f78)" stroke="none" fontSize="12" fontFamily={TAIYI_FONT}>{String(it).slice(0, 4)}</text>);
			});
			// 飛祿/飛馬/黑符 徽(格底右下角,彩色小药丸;字是实底配字 —— 金底 on-accent、其余 on-solid,不写死白)
			const mk = [];
			if (zhi === feiLu) { mk.push(['祿', gold]); }
			if (zhi === feiMa) { mk.push(['馬', 'var(--horosa-info, #4a7fb5)']); }
			if (zhi === heiFu) { mk.push(['符', 'var(--horosa-danger, #c0563a)']); }
			mk.forEach(([lb, col], mi) => {
				const mx = x + cell - 16 - mi * 22, my = y + cell - 16;
				els.push(<circle key={`lb-mk-${zhi}-${mi}`} cx={mx} cy={my} r="9" fill={col} />);
				els.push(<text key={`lb-mkt-${zhi}-${mi}`} x={mx} y={my} textAnchor="middle" dominantBaseline="middle" fill={col === gold ? 'var(--horosa-on-accent)' : 'var(--horosa-on-solid)'} stroke="none" fontSize="11" fontFamily={TAIYI_FONT}>{lb}</text>);
			});
		});
		// 中宫(2×2 合并格):性别乾坤造 + 命身宫 + 命局 + 年卦月卦,居中竖排。
		const cx0 = W / 2, cy0 = H / 2;
		els.push(<rect key="lb-center-bg" x={cell} y={cell} width={cell * 2} height={cell * 2} fill="var(--horosa-surface-raised, #16140f)" fillOpacity="0.35" stroke={stroke} strokeWidth="1.5" />);
		const centerLines = [`${zao} · ${sexLabel}`, `命宫 ${mingZhi || '—'}　身宫 ${shenZhi || '—'}`, `${pan.kook ? pan.kook.text : '—'}`];
		if (nianGua || yueGua) { centerLines.push(`年卦 ${nianGua || '—'}　月卦 ${yueGua || '—'}`); }
		els.push(<text key="lb-center" x={cx0} y={cy0 - (centerLines.length - 1) * 15} textAnchor="middle" fill="var(--horosa-text, #e8e2d2)" stroke="none" fontSize="17" fontFamily={TAIYI_FONT}>{centerLines.map((t, i) => <tspan key={i} x={cx0} dy={i === 0 ? 0 : 30} fontSize={i === 0 ? 19 : (i >= 2 ? 14 : 16)} fill={i >= 2 ? 'var(--horosa-text-secondary, #8a8a8a)' : 'var(--horosa-text, #e8e2d2)'}>{t}</tspan>)}</text>);
		// 外框
		els.push(<rect key="lb-frame" x={0} y={0} width={W} height={H} fill="none" stroke={stroke} strokeWidth="2.5" />);
		return (
			<div className="horosa-taiyi-board-canvas" ref={this.boardHostRef}>
				<div className="horosa-taiyi-board-svg-wrap">
					<svg className="horosa-taiyi-board-svg" viewBox={boardViewBox} preserveAspectRatio="xMidYMid meet" style={boardSvgStyle}>
						{els}
					</svg>
				</div>
			</div>
		);
	}

	renderLeft() {
		// 盘面绘制单源迁至 TaiyiBoardSvg(择日概览共享);此壳只装配实例态,JSX 与迁出前逐节点等价。
		return (
			<TaiyiBoardSvg
				pan={this.state.pan}
				showBoardMark={this.state.options.showBoardMark}
				selectedPalace={this.state.selectedPalace}
				onSelectPalace={(v) => this.setState({ selectedPalace: v })}
				boardHostRef={this.boardHostRef}
				gejuList={this.gejuOf(this.state.pan)}
			/>
		);
	}

	renderInputPanel() {
		const opt = this.state.options;
		const fields = this.props.fields || {};
		const isLifeStyle = opt.style === 5;
		let datetm = new DateTime();
		if (fields.date && fields.time) {
			const str = `${fields.date.value.format('YYYY-MM-DD')} ${fields.time.value.format('HH:mm:ss')}`;
			datetm = datetm.parse(str, 'YYYY-MM-DD HH:mm:ss');
			if (fields.zone) {
				datetm.setZone(fields.zone.value);
			}
		}
		return (
			<div className="horosa-taiyi-input-stack">
				<div>
					<div className="horosa-side-panel-title">太乙设置</div>
					<div className="horosa-side-panel-subtitle">时间、地点与起盘选项</div>
				</div>

{/* [择日宿主] 左栏插槽(主太乙页不传=零渲染) */}
				{typeof this.props.renderLeftExtra === 'function' ? this.props.renderLeftExtra() : null}
				{/* 太乙左栏分段:时间地点(不折叠)/盘式选项(折叠记忆) */}
				<XQSideSection iconName={sideSectionIcon('time')} title="时间与地点" collapsible={false}>
				<SpaceTimePanel
					fields={fields}
					value={datetm}
					onTimeChange={this.onTimeChanged}
					onStepSelect={this.prefetchStepSelect}
					timeHook={this.timeHook}
					onGeoChange={this.changeGeo}
				/>
				</XQSideSection>
				<XQSideSection iconName="taiyi" title="盘式选项" storageKey="taiyi.panshi" className="horosa-taiyi-input-section">
					<div className="horosa-taiyi-select-grid">
						<label className="horosa-taiyi-select-field">
							<span>{isLifeStyle ? '命法性别' : '性别'}</span>
							<Select dropdownMatchSelectWidth={false} dropdownClassName="horosa-taiyi-field-dropdown" value={isLifeStyle ? (opt.sex === '女' ? 0 : 1) : (fields.gender ? fields.gender.value : 1)} onChange={this.onGenderChange}>
								{!isLifeStyle && <Option value={-1}>未知</Option>}
								<Option value={0}>女</Option>
								<Option value={1}>男</Option>
							</Select>
						</label>
						<label className="horosa-taiyi-select-field" title={zeriLockProps(this.props.zeriLocked, 'style', opt.style, this._zeriRestoredLocks).title}>
							<span>盘式</span>
							<Select dropdownMatchSelectWidth={false} dropdownClassName="horosa-taiyi-field-dropdown" value={opt.style} onChange={(v) => this.onOptionChange('style', v)} disabled={!!zeriLockProps(this.props.zeriLocked, 'style', opt.style, this._zeriRestoredLocks).disabled}>
								{STYLE_OPTIONS.map((item) => <Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						{/* 古法公式(tn)已移入下方「流派设置」分组(算法设置派),此处不再重复 */}
						<label className="horosa-taiyi-select-field" title={zeriLockProps(this.props.zeriLocked, 'timeBasis', opt.timeBasis, this._zeriRestoredLocks).title}>
							<span>时间基准</span>
							<Select dropdownMatchSelectWidth={false} dropdownClassName="horosa-taiyi-field-dropdown" value={opt.timeBasis} onChange={(v) => this.onOptionChange('timeBasis', v)} disabled={!!zeriLockProps(this.props.zeriLocked, 'timeBasis', opt.timeBasis, this._zeriRestoredLocks).disabled}>
								{TIME_BASIS_OPTIONS.map((item) => <Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-taiyi-select-field">
							<span>换日</span>
							<Select dropdownMatchSelectWidth={false} dropdownClassName="horosa-taiyi-field-dropdown" value={opt.after23NewDay} onChange={(v) => this.onOptionChange('after23NewDay', v)}>
								{DAY_SWITCH_OPTIONS.map((item) => <Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						{!isLifeStyle && (
							<label className="horosa-taiyi-select-field" title={zeriLockProps(this.props.zeriLocked, 'gameTheory', opt.gameTheory, this._zeriRestoredLocks).title}>
								<span>博弈</span>
								<Select dropdownMatchSelectWidth={false} dropdownClassName="horosa-taiyi-field-dropdown" value={opt.gameTheory} onChange={(v) => this.onOptionChange('gameTheory', v)} disabled={!!zeriLockProps(this.props.zeriLocked, 'gameTheory', opt.gameTheory, this._zeriRestoredLocks).disabled}>
									{GAME_THEORY_OPTIONS.map((item) => <Option key={item.value} value={item.value}>{item.label}</Option>)}
								</Select>
							</label>
						)}
							<label className="horosa-taiyi-select-field">
								<span>盘面标注</span>
								<Select dropdownMatchSelectWidth={false} dropdownClassName="horosa-taiyi-field-dropdown" optionLabelProp="label" value={opt.showBoardMark ? 1 : 0} onChange={(v) => this.onOptionChange('showBoardMark', v === 1)}>
									<Option value={0} label="关(简洁)">关(简洁)</Option>
									<Option value={1} label="开(全标注)">开(分野/高亮/连线/点击)</Option>
								</Select>
							</label>
					</div>
				</XQSideSection>

				{!isLifeStyle && (
					<XQSideSection iconName="taiyi" title="流派设置" storageKey="taiyi.school" className="horosa-taiyi-input-section">
						<div style={{ fontSize: 11, color: 'var(--horosa-text-secondary, #8a8a8a)', marginBottom: 4 }}>默认＝从盘，不改原盘；改文昌重留 / 计神方向 / 客算间辰 / 始击坐标任一项时，主客算改按古法几何逐宫重算；三基、游神只改所涉神煞的落处</div>
						<div className="horosa-taiyi-select-grid">
							{/* 古法公式(积年常数派)归流派设置分组;命法style下前面已隐藏本整段 */}
							<label className="horosa-taiyi-select-field">
								<span>古法公式</span>
								<Select dropdownMatchSelectWidth={false} dropdownClassName="horosa-taiyi-field-dropdown" value={opt.tn} onChange={(v) => this.onOptionChange('tn', v)}>
									{METHOD_OPTIONS.map((item) => <Option key={item.value} value={item.value}>{item.label}</Option>)}
								</Select>
							</label>
							{[['jishen', '计神方向'], ['wenchang', '文昌重留'], ['keJianChen', '客算间辰'], ['sanji', '三基起宫'], ['youshen', '游神方向'], ['shijiCoord', '始击坐标']].map(([k, label]) => {
								const active = ((opt.school || {})[k] || 'default') !== 'default';
								const isExp = k === 'shijiCoord';
								return (
									<label className="horosa-taiyi-select-field" key={`school-${k}`}>
										<span>{label}{isExp ? <span style={{ marginLeft: 4, fontSize: 10, padding: '0 4px', borderRadius: 6, border: '1px solid var(--horosa-danger, #c0563a)', color: 'var(--horosa-danger, #c0563a)' }} title="始击坐标系二式未核实,实验开关;默认仍从盘,勿据以论断">存疑·待源</span> : null}</span>
										<Select dropdownMatchSelectWidth={false} dropdownClassName="horosa-taiyi-field-dropdown" value={(opt.school || {})[k] || 'default'} onChange={(v) => this.onOptionChange('school', { ...normalizeTaiyiSchool(opt.school), [k]: v }, { subKey: k })} style={active ? { fontWeight: 600 } : undefined}>
											{TAIYI_SCHOOL_OPTIONS[k].map((it) => <Option key={it.value} value={it.value}>{it.label}</Option>)}
										</Select>
									</label>
								);
							})}
						</div>
					</XQSideSection>
				)}
				<div className="horosa-taiyi-action-row">
					<Button type="primary" onClick={this.clickPlot}>起盘</Button>
					<Button onClick={this.clickSaveCase}>保存</Button>
				</div>
			</div>
		);
	}

	renderInfoRows() {
		const pan = this.state.pan;
		const opt = this.state.options;
		const fields = this.props.fields || {};
		const panOptions = pan && pan.options ? pan.options : {};
		const isLifeStyle = opt.style === 5;
		// P0 纯派生:数理十类/格局/胜负/分野/诸神之算/太岁古名(据 kintaiyi pan,零碰后端 golden)
		const shuli = pan ? computeTaiyiShuli(pan) : null;
		const geju = this.gejuOf(pan);
		const victory = pan ? computeVictory(pan, geju) : null;
		const fenye = pan ? computeFenye(pan) : null;
		const shenSuan = pan ? computeShenSuan(pan) : null;
		const taisuiAlias = pan ? computeTaisuiAlias(pan) : '';
		const doorJx = pan ? activeDoorJixiong(pan) : null;
		const ehui = pan ? computeEhui(pan) : [];
		const limitYun = pan ? computeLimitYun(pan) : null;
		// 手册补齐:纳音/十精/五子元/合神六合(纯派生,零碰后端 golden)
		const nayin = pan ? computeTaiyiNayin(pan) : null;
		const shijing = pan ? computeShiJing(pan) : null;
		const wuziyuan = pan ? computeWuziyuan(pan) : '';
		const heshen = pan ? computeHeShen(pan) : null;
		const calCell = (num, tags) => (
			<span>
				<span style={{ marginRight: 6 }}>{num === undefined || num === null ? '—' : num}</span>
				{(tags || []).map((t, i) => {
					const tone = shuliTone(t);
					const color = tone === 'bad' ? 'var(--horosa-danger, #c0563a)' : tone === 'good' ? 'var(--horosa-accent, #d7ad69)' : 'var(--horosa-text-secondary, #8a8a8a)';
					return <span key={i} style={{ display: 'inline-block', fontSize: 11, lineHeight: 1.5, padding: '0 5px', marginRight: 4, borderRadius: 7, border: `1px solid ${color}`, color }}>{t}</span>;
				})}
			</span>
		);
		const fieldTime = fields.date && fields.time
			? `${fields.date.value.format('YYYY-MM-DD')} ${fields.time.value.format('HH:mm:ss')}`
			: '—';
		const geo = fields.lon && fields.lat ? `${fields.lon.value} ${fields.lat.value}` : '—';
		const sanyuan = pan ? computeSanyuan(pan) : '';
		// 概览分类成卡片(时空基准/起局/三算胜负/盘面要素/将神与基/风游)，避免一长串平铺。
		const sections = [];
		sections.push({ title: '时空基准', rows: [
			['直接时间', pan ? (pan.clockTime || '—') : '—'],
			['真太阳时', pan ? (pan.realSunTime || '—') : '—'],
			['地点', geo],
			['时间基准', panOptions.timeBasisLabel || '直接时间'],
			['换日', panOptions.daySwitchLabel || '23点算第二天'],
		] });
		if (isLifeStyle) {
			sections.push({ title: '起局·命局', rows: [
				['起盘方式', panOptions.styleLabel || getStyleLabel(opt.style)],
				['历史年号', pan ? (pan.reignYear || this.getSectionValue('年號')) : '—'],
				['太乙纪元', pan ? `${pan.calendarEra || pan.jiyuan || this.getSectionValue('紀元')}${sanyuan ? `·${sanyuan}` : ''}` : '—'],
				['性别', panOptions.sexLabel || opt.sex || '—'],
				['命局', this.getSectionValue('命局', pan && pan.kook ? pan.kook.text : '—')],
				['命宫/身宫', `${this.getSectionValue('安命宮')}/${this.getSectionValue('安身宮')}`],
				['飞禄/飞马', `${this.getSectionValue('飛祿')}/${this.getSectionValue('飛馬')}`],
				['黑符', this.getSectionValue('黑符')],
			] });
			sections.push({ title: '行限', rows: [
				['阳九/百六', `${this.getSectionValue('陽九')}/${this.getSectionValue('百六')}`],
				['阳九行限', this.getSectionValue('陽九行限')],
				['百六行限', this.getSectionValue('百六行限')],
			] });
		} else {
			const dunChar = dunOfKook(pan);
			const dun = dunChar ? `${dunChar}遁` : '—';
			sections.push({ title: '起局', rows: [
				['起盘方式', panOptions.styleLabel || getStyleLabel(opt.style)],
				['历史年号', pan ? (pan.reignYear || this.getSectionValue('年號')) : '—'],
				['太乙纪元', pan ? `${pan.calendarEra || pan.jiyuan || this.getSectionValue('紀元')}${sanyuan ? `·${sanyuan}` : ''}` : '—'],
				['五子元', pan ? (wuziyuan || '—') : '—'],
				['阴阳遁', dun],
				['古法公式', panOptions.methodLabel || panOptions.accumLabel || getMethodLabel(opt.tn)],
				['古法出处', panOptions.methodSource || getMethodSource(opt.tn)],
				['博弈', panOptions.gameTheoryLabel || (opt.gameTheory === 1 ? '开启' : '关闭')],
				['局式', pan ? (pan.kook && pan.kook.text ? pan.kook.text : '—') : '—'],
				['流派', pan && pan._schoolNote ? (<span style={{ color: 'var(--horosa-astro-blue, #7fa8d8)' }} title="左栏「流派设置」非默认;被覆盖神煞与主客算据古法重算">{pan._schoolNote}</span>) : '默认(从盘)'],
			] });
			sections.push({ title: '三算·胜负·格局', rows: [
				['主算', pan ? calCell(pan.homeCal, shuli && shuli.home) : '—'],
				['客算', pan ? calCell(pan.awayCal, shuli && shuli.away) : '—'],
				['定算', pan ? calCell(pan.setCal, shuli && shuli.set) : '—'],
				['胜负', pan && victory ? (
					<span title={victory.reasons.join('\n')} style={{ fontWeight: 640, color: victory.side === '主胜' ? 'var(--horosa-accent, #d7ad69)' : victory.side === '客胜' ? 'var(--horosa-danger, #c0563a)' : 'var(--horosa-text-secondary, #8a8a8a)' }}>{victory.side}</span>
				) : '—'],
				['格局', pan ? (geju.length ? (
					<span>{geju.map((g, i) => (
						<span key={i} title={g.text} style={{ display: 'inline-block', marginRight: 5, marginBottom: 2, padding: '0 6px', borderRadius: 7, fontSize: 11, lineHeight: 1.6, border: '1px solid var(--horosa-danger, #c0563a)', color: 'var(--horosa-danger, #c0563a)' }}>{g.name}</span>
					))}</span>
				) : '无显著掩迫囚格对') : '—'],
				['值使门', pan && doorJx ? `${doorJx.door}门·${doorJx.jixiong}` : '—'],
				['厄会', pan ? (ehui.length ? (<span style={{ color: 'var(--horosa-danger, #c0563a)' }}>{ehui.join('、')}</span>) : '无厄会') : '—'],
				['限运', pan && limitYun ? `大限太乙临${limitYun.daxian.at}(${limitYun.daxian.span})·小限文昌临${limitYun.xiaoxian.at}(${limitYun.xiaoxian.span})·二限大游${limitYun.erxian.dayou}/小游${limitYun.erxian.xiaoyou}` : '—'],
				['阳九/百六', `${this.getSectionValue('陽九')}/${this.getSectionValue('百六')}`],
			] });
			sections.push({ title: '盘面要素', rows: [
				['太乙', pan ? `${pan.taiyiPalace || '—'}宫` : '—'],
				['文昌', pan ? pan.skyeyes : '—'],
				['始击', pan ? pan.sf : '—'],
				['纳音', pan && nayin ? `${nayin.pillar}柱 ${nayin.ganzhi}·${nayin.nayin}` : '—'],
				['分野', pan && fenye && fenye.taiyi ? `太乙临${fenye.taiyi.gong}${fenye.taiyi.gua}·${fenye.taiyi.zhou}(${fenye.taiyi.men}·${fenye.taiyi.qi})·${fenye.taiyi.omen}${fenye.shiji ? `;始击临${fenye.shiji.gong}${fenye.shiji.gua}·${fenye.shiji.zhou}` : ''}` : '—'],
				['太岁', pan ? `${pan.taishui || '—'}${taisuiAlias ? `(${taisuiAlias})` : ''}` : '—'],
				['合神', pan ? `${pan.hegod || '—'}${heshen && heshen.he ? `(六合${heshen.he})` : ''}` : '—'],
				['计神', pan ? pan.jigod : '—'],
				['定目', pan ? (pan.se || '—') : '—'],
				['飞鸟', pan ? (pan.flybird || '—') : '—'],
			] });
			sections.push({ title: '将神与基', rows: [
				['主大将/参将', pan ? `${pan.homeGeneralPalace || '—'}/${pan.homeVGenPalace || '—'}` : '—'],
				['客大将/参将', pan ? `${pan.awayGeneralPalace || '—'}/${pan.awayVGenPalace || '—'}` : '—'],
				['定大将/参将', pan ? `${pan.setGeneralPalace || '—'}/${pan.setVGenPalace || '—'}` : '—'],
				['君臣民基', pan ? `${pan.kingbase || '—'}/${pan.officerbase || '—'}/${pan.pplbase || '—'}` : '—'],
				['诸神之算', pan && shenSuan ? (
					<span>{Object.keys(shenSuan).map((k, i) => (shenSuan[k] ? (
						<span key={i} title={(shenSuan[k].tags || []).join('、')} style={{ marginRight: 8 }}>{k}<strong style={{ color: 'var(--horosa-accent, #d7ad69)' }}>{shenSuan[k].value}</strong></span>
					) : null))}</span>
				) : '—'],
				['四神/天乙/地乙', pan ? `${pan.fgd || '—'}/${pan.skyyi || '—'}/${pan.earthyi || '—'}` : '—'],
				['直符/飞符', pan ? `${pan.zhifu || '—'}/${pan.flyfu || '—'}` : '—'],
				['五福/帝符/太尊', pan ? `${pan.wufuPalace || '—'}/${pan.kingfu || '—'}/${pan.taijun || '—'}` : '—'],
			] });
			if (pan && shijing) {
				// 十精(今义):二目 + 八将,有序 10 项。角色着色:目=金、将=蓝、基=中性。
				sections.push({ title: '十精(二目·八将)', rows: [
					['十精', (
						<span>{shijing.map((it, i) => {
							const color = it.role === '目' ? 'var(--horosa-accent, #d7ad69)' : it.role === '将' ? 'var(--horosa-astro-blue, #7fa8d8)' : 'var(--horosa-text-secondary, #8a8a8a)';
							return <span key={i} style={{ display: 'inline-block', fontSize: 11, lineHeight: 1.7, padding: '0 6px', marginRight: 4, marginBottom: 3, borderRadius: 7, border: `1px solid ${color}`, color }}>{it.name}·{it.at}</span>;
						})}</span>
					)],
				] });
			}
			sections.push({ title: '风游', rows: [
				['三风/五风/八风', pan ? `${this.formatWindValue('threewind')}/${this.formatWindValue('fivewind')}/${this.formatWindValue('eightwind')}` : '—'],
				['大游/小游', pan ? `${this.formatWindValue('bigyo')}/${this.formatWindValue('smyo')}` : '—'],
			] });
		}
		return sections.map((sec) => (
			<div className="horosa-taiyi-info-card horosa-taiyi-section-card" key={sec.title}>
				<div className="horosa-taiyi-info-heading">{sec.title}</div>
				{sec.rows.map(([label, value]) => (
					<div className="horosa-taiyi-info-row" key={label}>
						<span>{label}</span>
						<strong>{value}</strong>
					</div>
				))}
			</div>
		));
	}

	formatWindValue(prefix) {
		const pan = this.state.pan;
		if (!pan) {
			return '—';
		}
		const palaceKey = `${prefix}Palace`;
		const numKey = `${prefix}Num`;
		const palace = pan[palaceKey] || '—';
		const num = pan[numKey];
		return num ? `${palace}(${num})` : palace;
	}

	getSectionValue(sourceKey, fallback = '—') {
		const pan = this.state.pan;
		const sections = pan && pan.sections ? pan.sections : [];
		for (let i = 0; i < sections.length; i += 1) {
			const rows = sections[i].rows || [];
			for (let j = 0; j < rows.length; j += 1) {
				if (rows[j].sourceKey === sourceKey || rows[j].label === sourceKey) {
					return this.formatDisplayValue(rows[j].value);
				}
			}
		}
		return fallback;
	}

	hasSectionTitles(titles) {
		const pan = this.state.pan;
		const sections = pan && pan.sections ? pan.sections : [];
		const titleSet = new Set(titles);
		return sections.some((section) => titleSet.has(section.title));
	}

	renderPalaceRows() {
		const pan = this.state.pan;
		if (!pan || !pan.palace16) {
			return <div className="horosa-taiyi-empty">暂无十六宫数据</div>;
		}
		return pan.palace16.map((item) => (
			<div className="horosa-taiyi-palace-row" key={item.palace}>
				<strong>{item.palace}</strong>
				<span>{(item.items || []).join('、') || '—'}</span>
			</div>
		));
	}

	formatDisplayValue(value) {
		if (value === undefined || value === null || value === '') {
			return '—';
		}
		if (Array.isArray(value)) {
			return value.map((item) => this.formatDisplayValue(item)).filter((item) => item && item !== '—').join('、') || '—';
		}
		if (typeof value === 'object') {
			const text = Object.keys(value).map((key) => {
				const item = this.formatDisplayValue(value[key]);
				if (!item || item === '—') {
					return '';
				}
				return `${key}：${item}`;
			}).filter(Boolean).join('；');
			return text || '—';
		}
		return `${value}`.replace(/得None/g, '未得').replace(/None/g, '未得');
	}

	renderSectionRows(titles) {
		const pan = this.state.pan;
		const sections = pan && pan.sections ? pan.sections : [];
		const titleSet = titles && titles.length ? new Set(titles) : null;
		const filtered = titleSet ? sections.filter((section) => titleSet.has(section.title)) : sections;
		if (!filtered.length) {
			return <div className="horosa-taiyi-empty">暂无输出</div>;
		}
		return filtered.map((section) => (
			<div className="horosa-taiyi-info-card horosa-taiyi-section-card" key={section.title}>
				<div className="horosa-taiyi-info-heading">{section.title}</div>
				{(section.rows || []).map((row) => (
					<div className="horosa-taiyi-info-row" key={`${section.title}_${row.label}`}>
						<span>{row.label}</span>
						<strong>{this.formatDisplayValue(row.value)}</strong>
					</div>
				))}
			</div>
		));
	}

	renderRightPanel() {
		const pan = this.state.pan;
		const showLifeTab = this.hasSectionTitles(['命法', '命宫行限']);
		const showDoorsTab = this.hasSectionTitles(['八门与宿曜']);
		const showRulingsTab = this.hasSectionTitles(['断法', '七大兵法', '博弈']);
		const tabKeys = ['overview', 'palaces', 'spirits'];
		if (showDoorsTab) {
			tabKeys.push('doors');
		}
		if (showRulingsTab) {
			tabKeys.push('rulings');
		}
		if (showLifeTab) {
			tabKeys.push('life');
		}
		const activeKey = tabKeys.indexOf(this.state.rightPanelTab) >= 0 ? this.state.rightPanelTab : 'overview';
		// horosa_freeze_subtabs_v1:右栏六页签 keep-alive,原先每次父重渲(切时间/改选项/换页签)
		// 都把六个面板的 renderPalaceRows/renderSectionRows 全跑一遍。函数式 FreezeSubTab:
		// 非激活时既不求值也不 reconcile;切回时拿本轮最新 children 立即渲一帧(不卸载、不闪烁)。
		return (
			<Tabs activeKey={activeKey} onChange={this.setRightPanelTab} defaultActiveKey="overview" tabPosition="top" className="horosa-taiyi-tabs">
				<TabPane tab="概览" key="overview">
					<FreezeSubTab active={activeKey === 'overview'}>{()=>(
						<div className="horosa-taiyi-overview-stack">
							{this.renderInfoRows()}
						</div>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="十六宫" key="palaces">
					<FreezeSubTab active={activeKey === 'palaces'}>{()=>(
						<div className="horosa-taiyi-palace-list">
							{this.renderPalaceRows()}
						</div>
					)}</FreezeSubTab>
				</TabPane>
				<TabPane tab="神煞" key="spirits">
					<FreezeSubTab active={activeKey === 'spirits'}>{()=>(
						<div className="horosa-taiyi-section-list">
							{this.renderSectionRows(['太乙诸神', '风游', '十二神'])}
						</div>
					)}</FreezeSubTab>
				</TabPane>
				{showDoorsTab && (
					<TabPane tab="八门" key="doors">
						<FreezeSubTab active={activeKey === 'doors'}>{()=>(
							<div className="horosa-taiyi-section-list">
								{this.renderSectionRows(['八门与宿曜'])}
							</div>
						)}</FreezeSubTab>
					</TabPane>
				)}
				{showRulingsTab && (
					<TabPane tab="断法" key="rulings">
						<FreezeSubTab active={activeKey === 'rulings'}>{()=>(
							<div className="horosa-taiyi-section-list">
								{this.renderSectionRows(['断法', '七大兵法', '博弈'])}
							</div>
						)}</FreezeSubTab>
					</TabPane>
				)}
				{showLifeTab && (
					<TabPane tab="命法" key="life">
						<FreezeSubTab active={activeKey === 'life'}>{()=>(
							<div className="horosa-taiyi-section-list">
								{this.renderSectionRows(['命法', '命宫行限'])}
							</div>
						)}</FreezeSubTab>
					</TabPane>
				)}
			</Tabs>
		);
	}

	// 快捷栏契约:右栏 tab 镜像(概览/十六宫/神煞/八门/断法/命法)全撤,只留本页没有的动词。
	renderBottomQuickDock() {
		return (
			<QuickDockBar
				page="taiyi"
				className="horosa-taiyi-quick-dock"
				hasResult={!!this.state.pan}
				primary={{ key: 'plot', label: '起盘', onClick: this.clickPlot }}
				extras={[
					{ key: 'nowPlot', label: '此刻起局', icon: 'quickTransit', needsResult: false, onClick: ()=>this.clickPlotNow() },
				]}
				save={this.clickSaveCase}
				dispatch={this.props.dispatch}
			/>
		);
	}

	// 按 pan 引用缓存 computeGeju(pan):render 内三处共用,同 pan 只算一次、跨重渲复用(byte-perfect)。
	gejuOf(pan) {
		if (!pan) {
			return [];
		}
		if (!chartDrawGuardEnabled()) {
			return computeGeju(pan); // kill-switch:回到每处各自实算
		}
		if (this._gejuCache && this._gejuCache.pan === pan) {
			return this._gejuCache.data;
		}
		const data = computeGeju(pan);
		this._gejuCache = { pan, data };
		return data;
	}

	render() {
		// 修(用户实告:窗口缩放后农历行被中间栏上端裁掉):props.height 来自 model 写死的固定值、
		// 永不随窗口变 → 固定像素页高在矮窗下被 flex 居中裁顶。与遁甲同款修法:有 props.height 时
		// 页高交给 CSS('100%',外层 tabpane 已锁 calc(100vh-72px));minHeight 置 0 移除像素地板。
		let height = this.props.height ? this.props.height : 760;
		if (height === '100%') {
			height = 760;
		} else {
			height = Number(height);
			height = Number.isFinite(height) && height > 0 ? height : 760;
		}
		const pageHeight = this.props.height ? '100%' : height;
		return (
			<div className="horosa-taiyi-page horosa-astro-redesign horosa-taiyi-redesign" style={{ height: pageHeight, minHeight: 0, overflow: 'hidden' }}>
				<div className="horosa-astro-layout horosa-astro-redesign-layout horosa-taiyi-redesign-layout">
					<XQSpin spinning={this.state.loading}>
						<div className="horosa-astro-redesign-grid horosa-taiyi-redesign-grid">
							<div className="horosa-astro-context-panel horosa-astro-input-panel horosa-taiyi-input-panel">
								{this.renderInputPanel()}
							</div>
							<div className="horosa-chart-stage horosa-chart-stage-redesign horosa-taiyi-chart-panel xq-chart-renderer xq-chart-renderer-taiyi">
								<div className="horosa-taiyi-board-host">
									{this.state.options.style === 5 ? this.renderLifeBoard() : this.renderLeft()}
								</div>
							</div>
							<div className="horosa-inspector-panel horosa-astro-content-panel horosa-taiyi-info-panel">
								<div className="horosa-side-panel-heading horosa-taiyi-info-heading">
									<div>
										<div className="horosa-side-panel-title">太乙信息</div>
										<div className="horosa-side-panel-subtitle">概览、十六宫与神煞</div>
									</div>
								</div>
								{this.renderRightPanel()}
							</div>
						</div>
					</XQSpin>
					{this.renderBottomQuickDock()}
				</div>
			</div>
		);
	}
}

export default TaiYiMain;
