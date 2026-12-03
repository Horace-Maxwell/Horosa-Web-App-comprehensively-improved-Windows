import { Component } from 'react';
import { safeLocalStorageSet as rawLocalStorageSet } from '../../utils/safeStorage';
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { Collapse, Tooltip, message } from 'antd';
import {convertLatToStr, convertLonToStr} from '../astro/AstroHelper';
import { dstAwareZoneAt } from '../../utils/timezone';
import { geoNameFieldPatch } from '../../utils/geoName';
import * as ZWCont from '../../constants/ZWConst';
import * as ZiWeiHelper from './ZiWeiHelper';
import ZWSihuaCustomModal from './ZWSihuaCustomModal';
import ZWBrightnessCustomModal from './ZWBrightnessCustomModal';
import { reassertZiweiTempOverrides } from './ziweiTempOverrideScope';
import { normalizeBrightnessCustomTable, resetBrightnessCustomCache, ZWBrightnessCustom } from './data/ziweiTables';
import { mirrorZiweiCustomTable, restoreZiweiCustomTablesOnce } from '../../utils/ziweiCustomTablesPersist';
import { ZIWEI_RECORD_SETTINGS, ZIWEI_RECORD_SETTINGS_EVENT, registerZiweiEngineAdapter, noteZiweiUserPrefWrite, clearZiweiSessionTables } from '../../utils/ziweiRecordSettings';
import DateTime from '../comp/DateTime';
import SpaceTimePanel from '../comp/SpaceTimePanel';
// R4-B2(S1 止血):紫微是 chartFree(本页不消费 /chart),旧默认让选步长走全局 handler
// 预取 4 个 /chart = 纯空烧;函数型 onStepSelect 屏蔽全局,改走武装引擎(skipChart,
// 只预取登记的 /ziwei/birth ±depth)。
import { armStepPrefetch } from '../../utils/stepPrefetchArm';
import { XQSelect as Select, XQSideSection, XQCheckbox, XQButton } from '../xq-ui';
import { sideSectionIcon } from '../../constants/sideSectionIcons';
import XQIcon from '../xq-icons';
import { ZWEngineOptions, DAXIAN_SPAN_OPTIONS, TIANMA_BASIS_OPTIONS, STAR_SET_OPTIONS, SANPAN_OPTIONS, SHANGSHI_OPTIONS, LEAP_MONTH_OPTIONS, LATE_ZI_OPTIONS, YEAR_BOUNDARY_OPTIONS, HUOLING_OPTIONS, KONG_NAMING_OPTIONS, BRIGHTNESS_SOURCE_OPTIONS, LIFE_MASTER_BY_OPTIONS, LIU_YUE_BASIS_OPTIONS, LIUNIAN_SIHUA_GAN_OPTIONS, CHANGSHENG_START_OPTIONS, CHANGSHENG_DIRECTION_OPTIONS, KUIYUE_OPTIONS, KONGWANG_STYLE_OPTIONS, ziweiEngineYearOutOfRange } from './ziweiOptions';
import { ZW_DISPLAY_PRESETS, ZW_DISPLAY_PRESET_KEYS, displayPresetOf, ZIWEI_SCHOOL_PRESETS, ZIWEI_PRESET_OPTIONS, presetOf, legacyPresetMatches } from './ziweiPresets';
// 越界年份(公元 1~9999 年之外)置灰项的说明:一句话,不放长文
const ENGINE_OUT_OF_RANGE_TIP = '本盘年份超出本地排盘范围(公元 1~9999 年),置灰的排盘设置本盘不生效,按缺省口径排';

const {Option} = Select;

// 套流派预设时写进单例与本机偏好的键(ZiWeiInput 选预设、升级迁移共用;键集与 ziweiPresets 的 OPT_KEYS 同集,哨兵 ziweiOptionWiring 锁)
const lsMap = { daxianSpan: 'ziweiDaxianSpan', tianmaBasis: 'ziweiTianmaBasis', starSet: 'ziweiStarSet', sanPan: 'ziweiSanPan', shangShi: 'ziweiShangShi', leapMonth: 'ziweiLeapMonth', lateZi: 'ziweiLateZi', yearBoundary: 'ziweiYearBoundary', huoling: 'ziweiHuoling', kongNaming: 'ziweiKongNaming', brightnessSource: 'ziweiBrightnessSource', lifeMasterBy: 'ziweiLifeMasterBy', liuYueBasis: 'ziweiLiuYueBasis', liunianSihuaGan: 'ziweiLiunianSihuaGan', changshengStart: 'ziweiChangshengStart', changshengDirection: 'ziweiChangshengDirection', kuiYue: 'ziweiKuiYue', kongwangStyle: 'ziweiKongwangStyle', xiaoxianMode: 'ziweiXiaoxianYinyang' };
// 6 显示 overlay 开关(bool):套 preset 时一并设。
const boolMap = { flowLuanXi: 'ziweiFlowLuanXi', flowHuoLing: 'ziweiFlowHuoLing', flowShenshaOnChart: 'ziweiFlowShenshaOnChart', childLimit: 'ziweiChildLimit', zhongxian: 'ziweiZhongxian', huoPan: 'ziweiHuoPan', qishuWei: 'ziweiQishuWei', borrowPalace: 'ziweiBorrowPalace', taiSuiRuGua: 'ziweiTaiSuiRuGua' };
function writePresetPrefs(p){
	Object.keys(lsMap).forEach((k)=>{ ZWEngineOptions[k] = p[k]; safeLocalStorageSet(lsMap[k], String(p[k])); });
	Object.keys(boolMap).forEach((k)=>{ ZWEngineOptions[k] = !!p[k]; safeLocalStorageSet(boolMap[k], p[k] ? 1 : 0); });
}
// 升级迁移(只做一次):天马 / 命主缺省改按《全书》、钦天派改十年一限、全书派长生改男顺女逆之后,
// 之前套过预设的人本机存的是旧预设的整套显式值 → 预设一栏会显示「自定义…」。所选预设的值仍是那套旧组合时,
// 改套该预设的新组合(选的是流派,不是逐项开关);改过任何一项(不再是旧组合)的不动。
const PRESET_GEN_MIGRATED_KEY = 'ziweiPresetGenMigrated';
const PRESET_GEN = '2';
function migrateLegacyPreset(school){
	if(localStorage.getItem(PRESET_GEN_MIGRATED_KEY) === PRESET_GEN){ return; }
	safeLocalStorageSet(PRESET_GEN_MIGRATED_KEY, PRESET_GEN);
	const picked = localStorage.getItem('ziweiPreset');
	if(!picked || picked === 'custom' || !ZIWEI_SCHOOL_PRESETS[picked]){ return; }
	if(legacyPresetMatches(picked, school, ZWEngineOptions)){ writePresetPrefs(ZIWEI_SCHOOL_PRESETS[picked]); }
}

// 紫云太岁关系人生肖(下拉单选,地支+生肖)。
const SHENGXIAO_OPTIONS = [
	{ value: '', label: '（无）' },
	{ value: '子', label: '子（鼠）' }, { value: '丑', label: '丑（牛）' }, { value: '寅', label: '寅（虎）' },
	{ value: '卯', label: '卯（兔）' }, { value: '辰', label: '辰（龙）' }, { value: '巳', label: '巳（蛇）' },
	{ value: '午', label: '午（马）' }, { value: '未', label: '未（羊）' }, { value: '申', label: '申（猴）' },
	{ value: '酉', label: '酉（鸡）' }, { value: '戌', label: '戌（狗）' }, { value: '亥', label: '亥（猪）' },
];


// 本页写偏好一律经此:写完若是随盘的排盘设置键,同步记进「你自己的设置」(新盘种子)。
// 载入记录时的还原由单源件直接写偏好,不经这里 —— 所以只有你在本页亲手改的才算你自己的设置。
function safeLocalStorageSet(key, value){
	const ok = rawLocalStorageSet(key, value);
	if(ok){ try{ noteZiweiUserPrefWrite(key); }catch(e){ /* 记种子失败不影响本次改设置 */ } }
	return ok;
}

// 紫微排盘设置随盘:载入命盘还原设置时,本模块已加载就同步写引擎单例(四化流派另刷新四化缓存);偏好由单源件写
registerZiweiEngineAdapter({
	write(spec, value){
		if(spec.opt === '@school'){
			ZWCont.ZWSchool.school = value;
			ZWCont.refreshActiveSiHua();
			ZiWeiHelper.resetHuaMap();
			return;
		}
		ZWEngineOptions[spec.opt || spec.key] = value;
	},
	// 载入记录带来的会话临时表(不写本机):注入 / 撤掉引擎的覆盖槽并失效相关缓存
	setSessionTable(kind, text){
		if(kind === 'brightness'){
			ZWBrightnessCustom.override = text ? normalizeBrightnessCustomTable(text) : null;
			resetBrightnessCustomCache();
			return;
		}
		ZWCont.ZWSihuaCustom.override = text ? ZWCont.normalizeSihuaCustomTable(text) : null;
		ZWCont.refreshActiveSiHua();
		ZiWeiHelper.resetHuaMap();
	},
});

class ZiWeiInput extends Component{
	
	constructor(props) {
		super(props);

		let showTips = true;
		let tips = localStorage.getItem('ziweiTips');
		if(tips !== undefined && tips !== null){
			if(tips+'' === '1'){
				showTips = true;
			}else{
				showTips = false;
			}
		}

		let showOthers = true;
		let so = localStorage.getItem('ziweiShowOthers');
		if(so !== null){ showOthers = (so + '' === '1'); }
		let showSmall = false;
		let ss = localStorage.getItem('ziweiShowSmall');
		if(ss !== null){ showSmall = (ss + '' === '1'); }
		let showStarLight = true;
		let ssl = localStorage.getItem('ziweiShowStarLight');
		if(ssl !== null){ showStarLight = (ssl + '' === '1'); }

		// 宿主管着引擎单例(截图挂载按这张盘的随盘紫微设置临时覆盖):下面照常按本机偏好同步一遍,随后放回宿主的值,
		// 左栏显示取单例现值 —— 此前构造这一步把截图要用的随盘设置冲成了本机偏好
		const hostEngine = props && props.keepEngine ? { school: ZWCont.ZWSchool.school, opts: { ...ZWEngineOptions } } : null;
		// P1-A 四化流派：默认 beipai（=现状）；立即同步全局单例 + 兼容垫片 + 失效四化缓存。
		let sihuaSchool = localStorage.getItem('ziweiSihuaSchool') || 'beipai';
		ZWCont.ZWSchool.school = sihuaSchool;
		ZWCont.refreshActiveSiHua();
		ZiWeiHelper.resetHuaMap();
		// 小限顺逆：'0'=男顺女逆(现状) / '1'=阳男阴女顺、阴男阳女逆
		let xiaoxianMode = localStorage.getItem('ziweiXiaoxianYinyang') || '0';
		ZWEngineOptions.xiaoxianMode = xiaoxianMode;   // 单例为消费真值(ZWLuckPanel 读它);LS 键沿用

		// 传本/排盘开关(本地引擎):大限跨度/天马依据/星集/三盘。读 localStorage→同步可变单例 ZWEngineOptions(默认=现状零回归)。
		const lsNum = (k, def)=>{ const v = localStorage.getItem(k); return v === null ? def : (v === 'ju' ? 'ju' : (Number.isNaN(Number(v)) ? v : Number(v))); };
		ZWEngineOptions.daxianSpan = lsNum('ziweiDaxianSpan', 10);
		ZWEngineOptions.tianmaBasis = localStorage.getItem('ziweiTianmaBasis') || 'year';
		ZWEngineOptions.starSet = localStorage.getItem('ziweiStarSet') || 'full';
		ZWEngineOptions.sanPan = localStorage.getItem('ziweiSanPan') || 'tian';
		ZWEngineOptions.shangShi = localStorage.getItem('ziweiShangShi') || 'fixed';
		ZWEngineOptions.leapMonth = localStorage.getItem('ziweiLeapMonth') || 'mid_split';
		// 晚子时默认档改「跟随全局」:存量 LS 'zi_chu'(旧默认,从未有人显式选过强制档)一次性迁移
		// 'global' 并落哨兵键;迁移后用户再显式选「子初换日(强制)」存 'zi_chu' 不再被吞。
		{
			const lzRaw = localStorage.getItem('ziweiLateZi');
			let migrated = null;
			try{ migrated = localStorage.getItem('ziweiLateZiMigrated'); }catch(e){ /* noop */ }
			if(lzRaw === 'zi_chu' && !migrated){
				safeLocalStorageSet('ziweiLateZi', 'global');
				safeLocalStorageSet('ziweiLateZiMigrated', '1');
				ZWEngineOptions.lateZi = 'global';
			}else{
				if(!migrated){ safeLocalStorageSet('ziweiLateZiMigrated', '1'); }
				ZWEngineOptions.lateZi = lzRaw || 'global';
			}
		}
		ZWEngineOptions.yearBoundary = localStorage.getItem('ziweiYearBoundary') || 'lunar_1_1';
		ZWEngineOptions.huoling = localStorage.getItem('ziweiHuoling') || 'sanhe';
		ZWEngineOptions.kongNaming = localStorage.getItem('ziweiKongNaming') || 'modern';
		// 亮度源(WP-L) + 6 显示 overlay 开关(WP-1..6) + 紫云关系人列表(WP-6)。默认全关/空=零回归。
		ZWEngineOptions.brightnessSource = localStorage.getItem('ziweiBrightnessSource') || 'zi_jian';
		ZWEngineOptions.lifeMasterBy = localStorage.getItem('ziweiLifeMasterBy') || 'ming_branch';
		ZWEngineOptions.liuYueBasis = localStorage.getItem('ziweiLiuYueBasis') || 'doujun';
		ZWEngineOptions.liunianSihuaGan = localStorage.getItem('ziweiLiunianSihuaGan') || 'year_gan';
		ZWEngineOptions.changshengStart = localStorage.getItem('ziweiChangshengStart') || 'shui_tu';
		ZWEngineOptions.kuiYue = localStorage.getItem('ziweiKuiYue') || 'jia_wu_geng';
		ZWEngineOptions.changshengDirection = localStorage.getItem('ziweiChangshengDirection') || 'yinyang';
		ZWEngineOptions.kongwangStyle = localStorage.getItem('ziweiKongwangStyle') || 'double';
		const lsBool = (k)=>localStorage.getItem(k) === '1';
		ZWEngineOptions.childLimit = lsBool('ziweiChildLimit');
		ZWEngineOptions.zhongxian = lsBool('ziweiZhongxian');
		ZWEngineOptions.huoPan = lsBool('ziweiHuoPan');
		ZWEngineOptions.qishuWei = lsBool('ziweiQishuWei');
		ZWEngineOptions.borrowPalace = lsBool('ziweiBorrowPalace');
		ZWEngineOptions.taiSuiRuGua = lsBool('ziweiTaiSuiRuGua');
		ZWEngineOptions.flowLuanXi = lsBool('ziweiFlowLuanXi');
		ZWEngineOptions.flowHuoLing = lsBool('ziweiFlowHuoLing');
		ZWEngineOptions.flowShenshaOnChart = lsBool('ziweiFlowShenshaOnChart');
		try{ ZWEngineOptions.taiSuiRelatives = JSON.parse(localStorage.getItem('ziweiTaiSuiRelatives') || '[]') || []; }catch(e){ ZWEngineOptions.taiSuiRelatives = []; }
		migrateLegacyPreset(sihuaSchool);   // 一次性:旧预设组合 → 该预设的新组合(读偏好之后、宿主放回之前)
		xiaoxianMode = ZWEngineOptions.xiaoxianMode;
		if(hostEngine){
			Object.keys(hostEngine.opts).forEach((k)=>{ ZWEngineOptions[k] = hostEngine.opts[k]; });
			ZWCont.ZWSchool.school = hostEngine.school;
			ZWCont.refreshActiveSiHua();
			ZiWeiHelper.resetHuaMap();
			sihuaSchool = hostEngine.school;
			xiaoxianMode = ZWEngineOptions.xiaoxianMode;
		}

		this.state = {
			showTips: showTips,
			showOthers: showOthers,
			showSmall: showSmall,
			showStarLight: showStarLight,
			// 开关族A(纯显示层;默认=现状零回归)
			showLaiyin: ZiWeiHelper.zwShowLaiyin(),
			showBodyPalace: ZiWeiHelper.zwShowBodyPalace(),
			sixEvilBlack: ZiWeiHelper.zwSixEvilBlack(),
			showShaHuagai: ZiWeiHelper.zwShowShaHuagai(),
			showShaSande: ZiWeiHelper.zwShowShaSande(),
			showShaTaizuo: ZiWeiHelper.zwShowShaTaizuo(),
			zihuaAlways: ZiWeiHelper.zwZihuaAlways(),
			showMingSihua: ZiWeiHelper.zwShowMingSihua(),
			showDaySihua: ZiWeiHelper.zwShowDaySihua(),
			showYearAges: ZiWeiHelper.zwShowYearAges(),
			showXiaoxianAges: ZiWeiHelper.zwShowXiaoxianAges(),
			showXiaoxianLayer: ZiWeiHelper.zwShowXiaoxianLayer(),
			showSfszLine: ZiWeiHelper.zwShowSfszLine(),
			centerContent: ZiWeiHelper.zwCenterContent(),
			sihuaSchool: sihuaSchool,
			xiaoxianMode: xiaoxianMode,
			sihuaCustomOpen: false,
			brightnessCustomOpen: false,
			daxianSpan: ZWEngineOptions.daxianSpan,
			tianmaBasis: ZWEngineOptions.tianmaBasis,
			starSet: ZWEngineOptions.starSet,
			sanPan: ZWEngineOptions.sanPan,
			shangShi: ZWEngineOptions.shangShi,
			leapMonth: ZWEngineOptions.leapMonth,
			lateZi: ZWEngineOptions.lateZi,
			yearBoundary: ZWEngineOptions.yearBoundary,
			huoling: ZWEngineOptions.huoling,
			kongNaming: ZWEngineOptions.kongNaming,
			brightnessSource: ZWEngineOptions.brightnessSource,
			lifeMasterBy: ZWEngineOptions.lifeMasterBy,
			liuYueBasis: ZWEngineOptions.liuYueBasis,
			liunianSihuaGan: ZWEngineOptions.liunianSihuaGan,
			changshengStart: ZWEngineOptions.changshengStart,
			kuiYue: ZWEngineOptions.kuiYue,
			changshengDirection: ZWEngineOptions.changshengDirection,
			kongwangStyle: ZWEngineOptions.kongwangStyle,
			childLimit: ZWEngineOptions.childLimit,
			zhongxian: ZWEngineOptions.zhongxian,
			huoPan: ZWEngineOptions.huoPan,
			qishuWei: ZWEngineOptions.qishuWei,
			borrowPalace: ZWEngineOptions.borrowPalace,
			taiSuiRuGua: ZWEngineOptions.taiSuiRuGua,
			flowLuanXi: ZWEngineOptions.flowLuanXi,
			flowHuoLing: ZWEngineOptions.flowHuoLing,
			flowShenshaOnChart: ZWEngineOptions.flowShenshaOnChart,
			taiSuiRelatives: ZWEngineOptions.taiSuiRelatives,
			zwPresetPicked: localStorage.getItem('ziweiPreset') || 'sanhe',
		}
		// 左栏显示按本机偏好(上面已取);若此刻有按盘临时覆盖在途(截图正在出图),把它压回引擎单例(宿主管着时上面已放回宿主值)
		if(!hostEngine){
			reassertZiweiTempOverrides();
		}

        this.tmHook = {
            getValue: null,
        }

		this.onTimeChanged = this.onTimeChanged.bind(this);
		this.changeGeo = this.changeGeo.bind(this);

		this.onGenderChange = this.onGenderChange.bind(this);
		this.onTimeAlgChange = this.onTimeAlgChange.bind(this);
		this.onChartTypeChange = this.onChartTypeChange.bind(this);
		this.onTipsChange = this.onTipsChange.bind(this);
		this.onShowOthersChange = this.onShowOthersChange.bind(this);
		this.onShowSmallChange = this.onShowSmallChange.bind(this);
		this.onShowStarLightChange = this.onShowStarLightChange.bind(this);
		this.redrawChart = this.redrawChart.bind(this);
		this.onSihuaSchoolChange = this.onSihuaSchoolChange.bind(this);
		this.onXiaoxianModeChange = this.onXiaoxianModeChange.bind(this);
		this.onSihuaCustomOk = this.onSihuaCustomOk.bind(this);
		this.onSihuaCustomCancel = this.onSihuaCustomCancel.bind(this);
		this.onDaxianSpanChange = this.onDaxianSpanChange.bind(this);
		this.onTianmaBasisChange = this.onTianmaBasisChange.bind(this);
		this.onStarSetChange = this.onStarSetChange.bind(this);
		this.onSanPanChange = this.onSanPanChange.bind(this);
		this.onShangShiChange = this.onShangShiChange.bind(this);
		this.onLeapMonthChange = this.onLeapMonthChange.bind(this);
		this.onLateZiChange = this.onLateZiChange.bind(this);
		this.onYearBoundaryChange = this.onYearBoundaryChange.bind(this);
		this.onHuolingChange = this.onHuolingChange.bind(this);
		this.onKongNamingChange = this.onKongNamingChange.bind(this);
		this.onBrightnessSourceChange = this.onBrightnessSourceChange.bind(this);
		this.onLifeMasterByChange = this.onLifeMasterByChange.bind(this);
		this.onChangshengStartChange = this.onChangshengStartChange.bind(this);
		this.onKuiYueChange = this.onKuiYueChange.bind(this);
		this.onChangshengDirectionChange = this.onChangshengDirectionChange.bind(this);
		this.onKongwangStyleChange = this.onKongwangStyleChange.bind(this);
		this.onLiuYueBasisChange = this.onLiuYueBasisChange.bind(this);
		this.onLiunianSihuaGanChange = this.onLiunianSihuaGanChange.bind(this);
		this.onOverlayToggle = this.onOverlayToggle.bind(this);
		this.onTaiSuiRelativesChange = this.onTaiSuiRelativesChange.bind(this);
		this.onTaiSuiRelativeEdit = this.onTaiSuiRelativeEdit.bind(this);
		this.onPresetChange = this.onPresetChange.bind(this);

		let type = localStorage.getItem('ziweiChartType');
		if(type !== undefined && type !== null){
			ZWCont.ZWChart.chart = parseInt(type+'');
		}

	}

	// [Windows-only] horosa_ziwei_input_scu_v1(补接):左栏纯 props 浅比 sCU。
	// 病灶:本组件 ~540 行(Collapse + 十余个 Select + SpaceTimePanel/DateTime),此前零 sCU ——
	// 宿主 ZiWeiMain 的任意 setState(点星改 tips、updating 角标、换右栏页签、大限/流曜选取…)
	// 都让整张左表重渲一遍,而左栏的输入只有 props.fields 一项。
	// 语义:
	//   - state 变一律返回 true(本组件自身 setState 恒新引用 → 十余个开关/流派预设/自定义四化弹层
	//     的即时反馈零延迟;它们改的可变单例 ZWEngineOptions / ZWChart.chart / getActiveSiHuaGan()
	//     也只由本组件自己写,且每次都紧跟 setState 或 onFieldsChange,故不存在「外部改了单例、
	//     本组件却不重渲」的陈旧面)。
	//   - props 用 wrapperPropsEqual 机械全覆盖浅比(免手抄 keys 的漏渲风险):props 只有
	//     fields(dva 每次 astro/save 都 {...fields,...patch} 新建 → 引用必变)与函数型
	//     onFieldsChange(视为恒等,详 wrapperPropsEqual)。
	// kill-switch 同 chartSCU(horosa.perf.chartSCU 关 = 恒重渲的旧行为)。
	shouldComponentUpdate(nextProps, nextState){
		if(nextState !== this.state){ return true; }
		return !wrapperPropsEqual(this.props, nextProps);
	}

	onChartTypeChange(val){
		ZWCont.ZWChart.chart = val;
		safeLocalStorageSet('ziweiChartType', val);
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				zwchart: {
					value: val,
				},
				date: {
					value: dt.clone(),
				},
				time:{
					value: dt.clone(),
				},
				ad:{
					value: dt.ad,
				},
				zone:{
					value: dt.zone,
				},

			});
		}
	}

	onGenderChange(val){
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				gender: {
					value: val,
				},
				date: {
					value: dt.clone(),
				},
				time:{
					value: dt.clone(),
				},
				ad:{
					value: dt.ad,
				},
				zone:{
					value: dt.zone,
				},

			});
		}
	}
	
	onTimeAlgChange(val){
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				timeAlg: {
					value: val,
				},
				date: {
					value: dt.clone(),
				},
				time:{
					value: dt.clone(),
				},
				ad:{
					value: dt.ad,
				},
				zone:{
					value: dt.zone,
				},
			});
		}
	}

	onTimeChanged(value){
		if(this.props.onFieldsChange){
			let dt = value.time;

			this.props.onFieldsChange({
				__confirmed: !!value.confirmed,
				...(value.step ? { __stepHint: value.step } : {}),
				date: {
					value: dt.clone(),
				},
				time:{
					value: dt.clone(),
				},
				ad:{
					value: dt.ad,
				},
				zone:{
					value: dt.zone,
				}
			});
		}
	}



	onTipsChange(e){
		let val = e.target.checked;
		safeLocalStorageSet('ziweiTips', val ? 1 : 0);
		this.setState({
			showTips: val,
		});
	}

	// P0-4：杂曜/十二神显示开关 — 写 localStorage 后触发盘面重绘（后端缓存命中，仅刷新渲染）。
	redrawChart(){
		if(this.props.onFieldsChange && this.tmHook && this.tmHook.getValue){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				date: { value: dt.clone() },
				time: { value: dt.clone() },
				ad: { value: dt.ad },
				zone: { value: dt.zone },
			});
		}
	}

	// 杂曜/十二神是纯显示层:不进排盘请求体,故 redrawChart()(重传同一份时间字段)对它们无效——
	// 参数逐字节相等会被 requestDedupe 命中,chart 不变则盘面不重渲染。改发显示层广播强制重绘。
	onShowOthersChange(e){
		let val = e.target.checked;
		safeLocalStorageSet('ziweiShowOthers', val ? 1 : 0);
		this.setState({ showOthers: val });
		ZiWeiHelper.bumpZwDisplayRev('showOthers', val);
	}

	onShowSmallChange(e){
		let val = e.target.checked;
		safeLocalStorageSet('ziweiShowSmall', val ? 1 : 0);
		this.setState({ showSmall: val });
		ZiWeiHelper.bumpZwDisplayRev('showSmall', val);
	}

	onShowStarLightChange(e){
		let val = e.target.checked;
		safeLocalStorageSet('ziweiShowStarLight', val ? 1 : 0);
		this.setState({ showStarLight: val });
		ZiWeiHelper.bumpZwDisplayRev('showStarLight', val);
	}

	// 开关族A通用 handler:纯显示层(写 LS+广播;不进排盘请求体故不必 redrawChart)。
	onDisplayFlagToggle(lsKey, stateKey, checked){
		safeLocalStorageSet(lsKey, checked ? 1 : 0);
		this.setState({ [stateKey]: checked });
		ZiWeiHelper.bumpZwDisplayRev(stateKey, checked);
	}

	// 显示预设(完整/标准/精简):批量写 LS+批量 setState+🔴单次 bump(逐键 bump 会连环重绘)。
	applyDisplayPreset(name){
		const p = ZW_DISPLAY_PRESETS[name];
		if(!p){ return; }
		ZW_DISPLAY_PRESET_KEYS.forEach((k)=>{ safeLocalStorageSet(k, p.flags[k] ? 1 : 0); });
		this.setState({
			showOthers: !!p.flags.ziweiShowOthers,
			showSmall: !!p.flags.ziweiShowSmall,
			showStarLight: !!p.flags.ziweiShowStarLight,
			showLaiyin: !!p.flags.ziweiShowLaiyin,
			showBodyPalace: !!p.flags.ziweiShowBodyPalace,
			showShaHuagai: !!p.flags.ziweiShowShaHuagai,
			showShaSande: !!p.flags.ziweiShowShaSande,
			showShaTaizuo: !!p.flags.ziweiShowShaTaizuo,
			showYearAges: !!p.flags.ziweiShowYearAges,
			showXiaoxianAges: !!p.flags.ziweiShowXiaoxianAges,
			showXiaoxianLayer: !!p.flags.ziweiShowXiaoxianLayer,
			zihuaAlways: !!p.flags.ziweiZihuaAlways,
			showSfszLine: !!p.flags.ziweiShowSfszLine,
		});
		ZiWeiHelper.bumpZwDisplayRev('displayPreset', name);
	}

	// 盘面显示预设下拉:选三档即套组合;「自定义」=当前混合态的显示占位,选中零动作。
	onDisplayPresetChange(val){
		if(val === 'custom'){ return; }
		this.applyDisplayPreset(val);
	}

	// 当前命中的显示预设(全键相等才亮;无 LS 键按各开关默认值读)。
	currentDisplayPreset(){
		const DFLT_ON = ['ziweiShowOthers', 'ziweiShowStarLight', 'ziweiShowLaiyin', 'ziweiShowBodyPalace', 'ziweiShowShaHuagai', 'ziweiShowShaSande', 'ziweiShowShaTaizuo', 'ziweiShowSfszLine'];
		return displayPresetOf((lk)=>{
			try{
				const v = localStorage.getItem(lk);
				return v === null ? DFLT_ON.includes(lk) : v === '1';
			}catch(e){ return false; }
		});
	}

	// 中宫内容三档(clean/bazi/full):纯显示层,写 LS+广播。
	onCenterContentChange(val){
		safeLocalStorageSet('ziweiCenterContent', val);
		this.setState({ centerContent: val });
		ZiWeiHelper.bumpZwDisplayRev('centerContent', val);
	}

	// P1-A 四化流派切换：写全局单例 + localStorage + 刷新兼容垫片 + 失效四化缓存。
	// ⚠️ 本函数**不重绘** —— 重绘由各调用方在 setState 之后自行 this.redrawChart()
	// (挂载期那次不能重绘:盘还没起)。四化缓存是 size===0 懒初始化,少了 resetHuaMap
	// 就会「显示换了、算的还是旧流派」;少了调用方的 redrawChart 则相反,故两者都有金标看守
	// (__tests__/ziweiSchoolBrightnessWiring.test.js)。
	applySihuaSchool(val){
		ZWCont.ZWSchool.school = val;
		safeLocalStorageSet('ziweiSihuaSchool', val);
		ZWCont.refreshActiveSiHua();
		ZiWeiHelper.resetHuaMap();
	}

	onSihuaSchoolChange(val){
		if(val === 'custom'){
			// 切到自定义：先标记 + 打开编辑器（保存后才真正生效；未存过则编辑器以当前表预填）。
			this.applySihuaSchool('custom');
			this.setState({ sihuaSchool: 'custom', sihuaCustomOpen: true });
			this.redrawChart();
			return;
		}
		this.applySihuaSchool(val);
		this.setState({ sihuaSchool: val });
		this.redrawChart();
	}

	// WP-D 流派预设:一键套全开关组合(四化 + 全 ZWEngineOptions)。custom 只标记;选 preset 套组合后可再手调单项(→自动判 custom)。
	onPresetChange(val){
		if(val === 'custom'){ this.setState({ zwPresetPicked: 'custom' }); safeLocalStorageSet('ziweiPreset', 'custom'); return; }
		const p = ZIWEI_SCHOOL_PRESETS[val];
		if(!p){ return; }
		this.applySihuaSchool(p.sihua);
		writePresetPrefs(p);
		safeLocalStorageSet('ziweiPreset', val);
		// 回填 state 的键此前是手抄的,漏了 lifeMasterBy / liuYueBasis / liunianSihuaGan /
		// changshengStart / changshengDirection / kuiYue / kongwangStyle / flowLuanXi / flowHuoLing /
		// flowShenshaOnChart 十项 → 引擎与 LS 已按预设、这十个控件仍显示套预设前的值(盘面与界面对不上)。
		// 改为从上面两张映射表机械派生(state 键名与 lsMap/boolMap 的键名同名),此后加键不可能再漏回填。
		const statePatch = { zwPresetPicked: val, sihuaSchool: p.sihua };
		Object.keys(lsMap).forEach((k)=>{ statePatch[k] = p[k]; });
		Object.keys(boolMap).forEach((k)=>{ statePatch[k] = !!p[k]; });
		this.setState(statePatch);
		this.redrawChart();
		// preset 批量套含推演层/显示层键(小限顺逆/流年取干/流月起法/亮度源…)——这些键不进请求体,
		// 两 preset 只差这类键时 redrawChart 会被 requestDedupe 挡住(盘面纹丝不动的死档族病灶)。
		// 补一次广播兜底:盘面强制重绘 + 已选运限快照重派生(rederiveLuckSel);重排真发生时本广播幂等无害。
		ZiWeiHelper.bumpZwDisplayRev('preset', val);
	}

	onSihuaCustomOk(table){
		const json = JSON.stringify(table);
		if(!safeLocalStorageSet('ziweiSihuaCustom', json)){
			message.error('自定义四化表保存失败:本机存储空间不足。请清理缓存后重试,编辑内容已保留在弹窗中。');
			return;
		}
		mirrorZiweiCustomTable('sihua', json);
		clearZiweiSessionTables('sihua');   // 亲手编辑了你自己的四化表 → 只撤载入盘带来的临时四化表(亮度表不动)
		this.applySihuaSchool('custom');
		this.setState({ sihuaSchool: 'custom', sihuaCustomOpen: false });
		this.redrawChart();
	}

	onSihuaCustomCancel(){
		// 取消时若无有效自定义表，回退到 beipai（避免停在空自定义态）。
		const has = !!localStorage.getItem('ziweiSihuaCustom');
		if(!has){
			this.applySihuaSchool('beipai');
			this.setState({ sihuaSchool: 'beipai', sihuaCustomOpen: false });
			this.redrawChart();
			return;
		}
		this.setState({ sihuaCustomOpen: false });
	}

	onXiaoxianModeChange(val){
		ZWEngineOptions.xiaoxianMode = val;
		safeLocalStorageSet('ziweiXiaoxianYinyang', val);
		this.setState({ xiaoxianMode: val });
		// [QA-fix] 同上:运限推演层键只广播,不重提盘请求(保住已选运限)
		ZiWeiHelper.bumpZwDisplayRev('xiaoxianMode', val);
	}

	// 传本/排盘开关:写可变单例 ZWEngineOptions + localStorage,重绘(→requestZiWei 走本地引擎双路)。
	onDaxianSpanChange(val){ ZWEngineOptions.daxianSpan = val; safeLocalStorageSet('ziweiDaxianSpan', String(val)); this.setState({ daxianSpan: val }); this.redrawChart(); }
	onTianmaBasisChange(val){ ZWEngineOptions.tianmaBasis = val; safeLocalStorageSet('ziweiTianmaBasis', val); this.setState({ tianmaBasis: val }); this.redrawChart(); }
	onStarSetChange(val){ ZWEngineOptions.starSet = val; safeLocalStorageSet('ziweiStarSet', val); this.setState({ starSet: val }); this.redrawChart(); }
	onSanPanChange(val){ ZWEngineOptions.sanPan = val; safeLocalStorageSet('ziweiSanPan', val); this.setState({ sanPan: val }); this.redrawChart(); }
	onShangShiChange(val){ ZWEngineOptions.shangShi = val; safeLocalStorageSet('ziweiShangShi', val); this.setState({ shangShi: val }); this.redrawChart(); }
	onLeapMonthChange(val){ ZWEngineOptions.leapMonth = val; safeLocalStorageSet('ziweiLeapMonth', val); this.setState({ leapMonth: val }); this.redrawChart(); }
	onLateZiChange(val){ ZWEngineOptions.lateZi = val; safeLocalStorageSet('ziweiLateZi', val); this.setState({ lateZi: val }); this.redrawChart(); }
	onYearBoundaryChange(val){ ZWEngineOptions.yearBoundary = val; safeLocalStorageSet('ziweiYearBoundary', val); this.setState({ yearBoundary: val }); this.redrawChart(); }
	onHuolingChange(val){ ZWEngineOptions.huoling = val; safeLocalStorageSet('ziweiHuoling', val); this.setState({ huoling: val }); this.redrawChart(); }
	onKongNamingChange(val){ ZWEngineOptions.kongNaming = val; safeLocalStorageSet('ziweiKongNaming', val); this.setState({ kongNaming: val }); this.redrawChart(); }
	// WP-L 亮度源(改安星路径,走本地引擎)。
	// 🔴 亮度源是「渲染层读单例」族:redrawChart(重传同值时间字段)下 chart 引用不变、重绘签名相等,
	// 盘面永远画旧档 —— 与「显示杂曜」同病(既有链,quanshu 仅 3 星 delta 时代未被察觉)。改走显示层广播。
	onBrightnessSourceChange(val){
		if(val === 'custom'){
			// 切自定义:先生效(无存表=逐格回落基表,安全)再开编辑器;保存后立即随盘。
			ZWEngineOptions.brightnessSource = 'custom';
			safeLocalStorageSet('ziweiBrightnessSource', 'custom');
			this.setState({ brightnessSource: 'custom', brightnessCustomOpen: true });
			ZiWeiHelper.bumpZwDisplayRev('brightnessSource', 'custom');
			return;
		}
		ZWEngineOptions.brightnessSource = val; safeLocalStorageSet('ziweiBrightnessSource', val); this.setState({ brightnessSource: val }); ZiWeiHelper.bumpZwDisplayRev('brightnessSource', val);
	}

	componentDidMount(){
		// [跨会话双保险] 启动自愈:localStorage 键意外缺失(配额清理等)而 IDB 镜像在 → 写回。
		// 恢复后失效各自缓存并广播,当前盘立即按恢复表显示;LS 已有值时恒不覆盖(restore 内部保证)。
		restoreZiweiCustomTablesOnce().then((restored)=>{
			if(!restored || !restored.length){ return; }
			if(restored.includes('brightness')){ resetBrightnessCustomCache(); }
			if(restored.includes('sihua')){ ZiWeiHelper.resetHuaMap(); }
			ZiWeiHelper.bumpZwDisplayRev('customTablesRestored', restored.join(','));
		}).catch(()=>{ /* 自愈失败静默:主存路径不受影响 */ });
		// 紫微排盘设置随盘:载入命盘时设置已写回引擎单例与本机偏好(utils/ziweiRecordSettings),这里只把左栏显示对齐;
		// 盘面由载入流程随后按新字段重排(不在此 redrawChart —— 那会把页面上旧盘的时间回写进字段)。
		if(typeof window !== 'undefined' && typeof window.addEventListener === 'function'){
			this._zwRecordSettingsListener = (ev)=>{ this.syncFromEngineOptions(ev && ev.detail ? ev.detail.cid : ''); };
			window.addEventListener(ZIWEI_RECORD_SETTINGS_EVENT, this._zwRecordSettingsListener);
		}
	}

	componentWillUnmount(){
		if(this._zwRecordSettingsListener && typeof window !== 'undefined'){
			window.removeEventListener(ZIWEI_RECORD_SETTINGS_EVENT, this._zwRecordSettingsListener);
			this._zwRecordSettingsListener = null;
		}
	}

	// 左栏各项从引擎单例重读(键名与 state 同名;四化流派走 ZWSchool,小限顺逆走 xiaoxianMode)
	syncFromEngineOptions(cid){
		const patch = { sihuaSchool: ZWCont.ZWSchool.school };
		ZIWEI_RECORD_SETTINGS.forEach((spec)=>{
			if(spec.opt === '@school'){ return; }
			const k = spec.opt || spec.key;
			patch[k] = ZWEngineOptions[k];
		});
		this.setState(patch);
		ZiWeiHelper.bumpZwDisplayRev('recordSettings', cid || '');
	}

	onBrightnessCustomOk(table){
		const json = JSON.stringify(table || {});
		// [跨会话双保险] 主存写失败(本机存储配额满)绝不无声吞:编辑器保持打开,用户成果不丢。
		if(!safeLocalStorageSet('ziweiBrightnessCustom', json)){
			message.error('自定义亮度表保存失败:本机存储空间不足。请清理缓存后重试,编辑内容已保留在弹窗中。');
			return;
		}
		mirrorZiweiCustomTable('brightness', json);   // IDB 镜像(异步尽力而为):LS 意外丢失时启动自愈恢复
		clearZiweiSessionTables('brightness');   // 亲手编辑了你自己的亮度表 → 只撤载入盘带来的临时亮度表(四化表不动)
		resetBrightnessCustomCache();
		this.setState({ brightnessCustomOpen: false });
		ZiWeiHelper.bumpZwDisplayRev('brightnessCustom', 'saved');
	}

	onBrightnessCustomCancel(){
		// 取消时若从未存过表,回退默认源(避免停在「自定义但空表」的迷惑态;空表行为=基表,回退零视觉差)。
		let has = false;
		try{ has = !!localStorage.getItem('ziweiBrightnessCustom'); }catch(e){ /* noop */ }
		if(!has){
			ZWEngineOptions.brightnessSource = 'zi_jian';
			safeLocalStorageSet('ziweiBrightnessSource', 'zi_jian');
			this.setState({ brightnessSource: 'zi_jian', brightnessCustomOpen: false });
			ZiWeiHelper.bumpZwDisplayRev('brightnessSource', 'zi_jian');
			return;
		}
		this.setState({ brightnessCustomOpen: false });
	}
	// 命主取法:数据层在 requestZiWei 后处理(redrawChart 触发重放),但 Java 盘 mutate 同引用不改签名
	// → 追加显示层广播强制重绘中宫(双发)。
	onLifeMasterByChange(val){ ZWEngineOptions.lifeMasterBy = val; safeLocalStorageSet('ziweiLifeMasterBy', val); this.setState({ lifeMasterBy: val }); this.redrawChart(); ZiWeiHelper.bumpZwDisplayRev('lifeMasterBy', val); }
	onKongwangStyleChange(val){ ZWEngineOptions.kongwangStyle = val; safeLocalStorageSet('ziweiKongwangStyle', val); this.setState({ kongwangStyle: val }); this.redrawChart(); }
	onChangshengDirectionChange(val){ ZWEngineOptions.changshengDirection = val; safeLocalStorageSet('ziweiChangshengDirection', val); this.setState({ changshengDirection: val }); this.redrawChart(); }
	onKuiYueChange(val){ ZWEngineOptions.kuiYue = val; safeLocalStorageSet('ziweiKuiYue', val); this.setState({ kuiYue: val }); this.redrawChart(); }
	onChangshengStartChange(val){ ZWEngineOptions.changshengStart = val; safeLocalStorageSet('ziweiChangshengStart', val); this.setState({ changshengStart: val }); this.redrawChart(); }
	// [QA-fix] 运限推演层三键(流年取干/流月起法/小限顺逆)不改盘数据,绝不 redrawChart——
	// 重提盘请求会清空运限选择(用户刚选的流年瞬间被清,切档「看不到效果」的第二层病根);
	// 只 bump 广播:ZiWeiMain 重渲后面板卡/流月轴/盘面滑窗徽全部消费期现算跟随。
	onLiunianSihuaGanChange(val){ ZWEngineOptions.liunianSihuaGan = val; safeLocalStorageSet('ziweiLiunianSihuaGan', val); this.setState({ liunianSihuaGan: val }); ZiWeiHelper.bumpZwDisplayRev('liunianSihuaGan', val); }
	onLiuYueBasisChange(val){ ZWEngineOptions.liuYueBasis = val; safeLocalStorageSet('ziweiLiuYueBasis', val); this.setState({ liuYueBasis: val }); ZiWeiHelper.bumpZwDisplayRev('liuYueBasis', val); }
	// WP-1..6 显示 overlay 开关(纯后处理,不改安星):通用 checkbox → 写单例 + localStorage + 重绘。
	onOverlayToggle(stateKey, optKey, lsKey, checked){
		ZWEngineOptions[optKey] = checked;
		safeLocalStorageSet(lsKey, checked ? 1 : 0);
		this.setState({ [stateKey]: checked });
		this.redrawChart();
		// 统一补显示层广播:overlay 开关多为纯后处理,不进排盘请求体——只靠 redrawChart
		// 会被 requestDedupe 命中导致盘面不刷新(死开关族病灶);广播让盘面组件自重绘兜底。
		ZiWeiHelper.bumpZwDisplayRev(optKey, checked);
	}
	// WP-6 紫云关系人列表(逗号分隔生肖 + 角色 + 性别的简式;存 localStorage,随盘)。
	onTaiSuiRelativeEdit(i, field, val){
		const arr = [...(this.state.taiSuiRelatives || [])];
		if(field === '__remove'){ arr.splice(i, 1); }
		else if(arr[i]){ arr[i] = { ...arr[i], [field]: val }; }
		this.onTaiSuiRelativesChange(arr);
	}
	onTaiSuiRelativesChange(list){
		const arr = Array.isArray(list) ? list : [];
		ZWEngineOptions.taiSuiRelatives = arr;
		safeLocalStorageSet('ziweiTaiSuiRelatives', JSON.stringify(arr));
		this.setState({ taiSuiRelatives: arr });
		this.redrawChart();
	}


	changeGeo(rec){
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			// 选新地点时按新坐标自动校正时区(未在 atlas 内手改时区时)。
			// setZone 仅改时区标签、保留出生钟面时刻(见 DateTime.setZone),不移位时间。
			if(dt && dt.setZone){
				try{
					if(rec.zone){
						dt.setZone(rec.zone);
					}else{
						const ds = dt.format ? dt.format('YYYY-MM-DD') : null;
						const z = dstAwareZoneAt(rec.gpsLat, rec.gpsLng, ds);
						if(z && z.offset){ dt.setZone(z.offset); }
					}
				}catch(e){ /* 推断失败保留原时区 */ }
			}
			this.props.onFieldsChange({
				lon: {
					value: convertLonToStr(rec.lng),
				},
				lat: {
					value: convertLatToStr(rec.lat),
				},
				gpsLon: {
					value: rec.gpsLng
				},
				gpsLat: {
					value: rec.gpsLat
				},
				...geoNameFieldPatch(rec),
				date: {
					value: dt.clone(),
				},
				time:{
					value: dt.clone(),
				},
				ad:{
					value: dt.ad,
				},
				zone:{
					value: dt.zone,
				},

			});
		}
	}

	render(){
		let fields = this.props.fields ? this.props.fields : {};
		let datetm = new DateTime();
		if(fields.date && fields.time){
			let str = fields.date.value.format('YYYY-MM-DD') + ' ' + 
						fields.time.value.format('HH:mm:ss');
			datetm = datetm.parse(str, 'YYYY-MM-DD HH:mm:ss');
			if(fields.zone){
				datetm.setZone(fields.zone.value);
			}
		}

		// 公元 1~9999 年之外本地排盘不适用:盘按缺省口径排,本地排盘才有的开关置灰并说明(命主取法 / 流年四化 / 流月起法 / 小限顺逆 / 亮度照常生效)
		const engineOutOfRange = ziweiEngineYearOutOfRange(fields);

		let zwchart = ZWCont.ZWChart.chart;
		if(fields.zwchart !== undefined && fields.zwchart !== null &&
			fields.zwchart.value !== undefined && fields.zwchart.value !== null){
			zwchart = fields.zwchart.value;
		}
		let timeAlg = fields.timeAlg && fields.timeAlg.value !== undefined && fields.timeAlg.value !== null
			? fields.timeAlg.value
			: 0;
		// 紫微只分真太阳时 / 直接时间(排盘参数把平太阳时等别的档按真太阳时算,buildZiweiBirthParams):显示实际所用口径,不露原始值
		timeAlg = Number(timeAlg) === 1 ? 1 : 0;

		return (
			<div className="horosa-ziwei-input-stack">
				<div className="horosa-side-panel-heading">
					<div>
						<div className="horosa-side-panel-title">紫微设置</div>
						<div className="horosa-side-panel-subtitle">时间、地点与排盘选项</div>
					</div>
				</div>

				<XQSideSection iconName={sideSectionIcon('time')} title="时间与地点" collapsible={false}>
				<SpaceTimePanel
					fields={fields}
					value={datetm}
					onTimeChange={this.onTimeChanged}
					timeHook={this.tmHook}
					onGeoChange={this.changeGeo}
					onStepSelect={(unit)=>{ try{ armStepPrefetch('unit-select', { unit, skipChart: true }); }catch(e){ /* 武装失败静默 */ } }}
				/>
				</XQSideSection>

				<XQSideSection iconName={sideSectionIcon('switches')} title="选项" storageKey="ziwei.options" className="horosa-side-input-section">
					<div className="horosa-ziwei-select-grid">
						{/* 紫微必须男女有别(命局阴阳男女、大限顺逆、小限起宫皆随之):
						    「未知」实际按男排(ZiweiCalc male = gender !== 0,Java 同),但界面此前不说,
						    快照里「性别:未知」与「命局:阳男」并列自相矛盾 —— 选项直接写明按男排。 */}
						<label className="horosa-ziwei-select-field" title="紫微命局阴阳男女、大限顺逆、小限起宫都依性别;选「未知」时一律按男排">
							<span>性别</span>
							<Select value={fields.gender.value} onChange={this.onGenderChange} size='small'>
								<Option value={-1}>未知（按男排）</Option>
								<Option value={0}>女</Option>
								<Option value={1}>男</Option>
							</Select>
						</label>
						<label className="horosa-ziwei-select-field">
							<span>时间算法</span>
							<Select value={timeAlg} onChange={this.onTimeAlgChange} size='small'>
								<Option value={0}>真太阳时</Option>
								<Option value={1}>直接时间</Option>
							</Select>
						</label>
						<label className="horosa-ziwei-select-field">
							<span>盘式</span>
							<Select value={zwchart} onChange={this.onChartTypeChange} size='small'>
								<Option value={ZWCont.ZWChart_SiHua}>四化盘</Option>
								<Option value={ZWCont.ZWChart_SangHe}>三合盘</Option>
							</Select>
						</label>
						<label className="horosa-ziwei-select-field">
							<span>流派预设</span>
							<Select value={presetOf(this.state.sihuaSchool, ZWEngineOptions, this.state.zwPresetPicked)} onChange={this.onPresetChange} size='small'>
								{ZIWEI_PRESET_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-ziwei-select-field">
							<span>四化流派</span>
							<Select value={this.state.sihuaSchool} onChange={this.onSihuaSchoolChange} size='small'>
								<Option value="beipai">通用·飞星(默认)</Option>
								<Option value="zhongzhou">中州派</Option>
								<Option value="quanshu">全书系</Option>
								<Option value="beixiang">北派(天相忌)</Option>
								<Option value="custom">自定义…</Option>
							</Select>
						</label>
						<label className="horosa-ziwei-select-field">
							<span>盘面显示</span>
							<Select value={this.currentDisplayPreset() || 'custom'} onChange={(v)=>this.onDisplayPresetChange(v)} size='small'>
								{Object.keys(ZW_DISPLAY_PRESETS).map((k)=><Option key={k} value={k}>{ZW_DISPLAY_PRESETS[k].label}</Option>)}
								<Option value="custom">自定义</Option>
							</Select>
						</label>
					</div>
					<div className="horosa-ziwei-option-card horosa-ziwei-display-card">
						<XQCheckbox checked={this.state.showTips} onChange={this.onTipsChange}>允许提示</XQCheckbox>
						<XQCheckbox checked={this.state.showOthers} onChange={this.onShowOthersChange}>显示杂曜</XQCheckbox>
						<XQCheckbox checked={this.state.showSmall} onChange={this.onShowSmallChange}>显示十二神</XQCheckbox>
						{/* 庙旺标注只在三合盘(及演禽借宫盘)生效,四化盘不画星名下庙旺(ZWHouse.shouldShowStarLight);
						    四化盘时置灰,勾选值保留(切回三合盘即生效)。说明放悬停提示,不写进标签(格子窄,括注会折成两行)。
						    Tooltip 直接包勾选框:Checkbox 把 onMouseEnter/Leave 挂在外层 label 上,置灰时悬停照样出提示 */}
						<Tooltip title={zwchart === ZWCont.ZWChart_SiHua ? '四化盘不标庙旺;「盘式」切到三合盘后生效' : ''}>
							<XQCheckbox checked={this.state.showStarLight} onChange={this.onShowStarLightChange}
								disabled={zwchart === ZWCont.ZWChart_SiHua}>庙旺标注</XQCheckbox>
						</Tooltip>
						<XQCheckbox checked={this.state.showLaiyin} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowLaiyin', 'showLaiyin', e.target.checked)}>来因标记</XQCheckbox>
						<XQCheckbox checked={this.state.showBodyPalace} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowBodyPalace', 'showBodyPalace', e.target.checked)}>身宫标记</XQCheckbox>
						{/* 对宫指示线同属三合盘专属(ZWCenterHouse.drawSanFanSiZeng 只在三合盘画),四化盘照庙旺标注置灰 */}
						<Tooltip title={zwchart === ZWCont.ZWChart_SiHua ? '四化盘不画对宫指示线;「盘式」切到三合盘后点宫生效' : ''}>
							<XQCheckbox checked={this.state.showSfszLine} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowSfszLine', 'showSfszLine', e.target.checked)}
								disabled={zwchart === ZWCont.ZWChart_SiHua}>对宫指示线</XQCheckbox>
						</Tooltip>
						<XQCheckbox checked={this.state.zihuaAlways} onChange={(e)=>this.onDisplayFlagToggle('ziweiZihuaAlways', 'zihuaAlways', e.target.checked)}>自化常显</XQCheckbox>
						<XQCheckbox checked={this.state.sixEvilBlack} onChange={(e)=>this.onDisplayFlagToggle('ziweiSixEvilBlack', 'sixEvilBlack', e.target.checked)}>六煞黑字</XQCheckbox>
						<XQCheckbox checked={this.state.showShaHuagai} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowShaHuagai', 'showShaHuagai', e.target.checked)}>盖劫咸池</XQCheckbox>
						<XQCheckbox checked={this.state.showShaSande} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowShaSande', 'showShaSande', e.target.checked)}>天月二德</XQCheckbox>
						<XQCheckbox checked={this.state.showShaTaizuo} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowShaTaizuo', 'showShaTaizuo', e.target.checked)}>台座光贵</XQCheckbox>
						<XQCheckbox checked={this.state.showMingSihua} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowMingSihua', 'showMingSihua', e.target.checked)}>命宫四化徽</XQCheckbox>
						<XQCheckbox checked={this.state.showDaySihua} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowDaySihua', 'showDaySihua', e.target.checked)}>日干四化徽</XQCheckbox>
						<XQCheckbox checked={this.state.showYearAges} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowYearAges', 'showYearAges', e.target.checked)}>流年岁数条</XQCheckbox>
						<XQCheckbox checked={this.state.showXiaoxianAges} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowXiaoxianAges', 'showXiaoxianAges', e.target.checked)}>小限岁数条</XQCheckbox>
						<XQCheckbox checked={this.state.showXiaoxianLayer} onChange={(e)=>this.onDisplayFlagToggle('ziweiShowXiaoxianLayer', 'showXiaoxianLayer', e.target.checked)}>小限叠宫层</XQCheckbox>
						<label className="horosa-ziwei-select-field horosa-ziwei-select-field-wide horosa-ziwei-center-select">
							<span>中宫内容</span>
							<Select value={this.state.centerContent} onChange={(v)=>this.onCenterContentChange(v)} size='small'>
								<Option value="clean">简洁(默认)</Option>
								<Option value="bazi">四柱要素</Option>
								<Option value="full">全量信息</Option>
							</Select>
						</label>
					</div>
					<Collapse ghost size="small" className="horosa-ziwei-school-collapse">
						<Collapse.Panel header="流派·传本设置" key="school">
							<div className="horosa-ziwei-select-grid">
							{engineOutOfRange ? (
								<div className="horosa-ziwei-engine-range-note" role="note">{ENGINE_OUT_OF_RANGE_TIP}</div>
							) : null}
							<div style={{ gridColumn: '1 / -1', fontSize: 11, color: 'var(--horosa-text-secondary)', marginTop: 2 }}>定盘口径</div>
							<label className="horosa-ziwei-select-field">
								<span>定年界线</span>
								<Select value={this.state.yearBoundary} onChange={this.onYearBoundaryChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{YEAR_BOUNDARY_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>晚子时</span>
								<Select value={this.state.lateZi} onChange={this.onLateZiChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{LATE_ZI_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>闰月归月</span>
								<Select value={this.state.leapMonth} onChange={this.onLeapMonthChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{LEAP_MONTH_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>命主取法</span>
								<Select value={this.state.lifeMasterBy} onChange={this.onLifeMasterByChange} size='small'>
									{LIFE_MASTER_BY_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<div style={{ gridColumn: '1 / -1', fontSize: 11, color: 'var(--horosa-text-secondary)', marginTop: 2 }}>安星异同</div>
							<label className="horosa-ziwei-select-field">
								<span>天马依据</span>
								<Select value={this.state.tianmaBasis} onChange={this.onTianmaBasisChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{TIANMA_BASIS_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>火铃起宫</span>
								<Select value={this.state.huoling} onChange={this.onHuolingChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{HUOLING_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>魁钺歌诀</span>
								<Select value={this.state.kuiYue} onChange={this.onKuiYueChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{KUIYUE_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>长生十二神</span>
								<Select value={this.state.changshengStart} onChange={this.onChangshengStartChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{CHANGSHENG_START_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>长生顺逆</span>
								<Select value={this.state.changshengDirection} onChange={this.onChangshengDirectionChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{CHANGSHENG_DIRECTION_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>空亡星式</span>
								<Select value={this.state.kongwangStyle} onChange={this.onKongwangStyleChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{KONGWANG_STYLE_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>空劫命名</span>
								<Select value={this.state.kongNaming} onChange={this.onKongNamingChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{KONG_NAMING_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>天伤天使</span>
								<Select value={this.state.shangShi} onChange={this.onShangShiChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{SHANGSHI_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>星集</span>
								<Select value={this.state.starSet} onChange={this.onStarSetChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{STAR_SET_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<div style={{ gridColumn: '1 / -1', fontSize: 11, color: 'var(--horosa-text-secondary)', marginTop: 2 }}>运限推法</div>
							<label className="horosa-ziwei-select-field">
								<span>大限跨度</span>
								<Select value={this.state.daxianSpan} onChange={this.onDaxianSpanChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{DAXIAN_SPAN_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>流年四化</span>
								<Select value={this.state.liunianSihuaGan} onChange={this.onLiunianSihuaGanChange} size='small'>
									{LIUNIAN_SIHUA_GAN_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>流月起法</span>
								<Select value={this.state.liuYueBasis} onChange={this.onLiuYueBasisChange} size='small'>
									{LIU_YUE_BASIS_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>小限顺逆</span>
								<Select value={this.state.xiaoxianMode} onChange={this.onXiaoxianModeChange} size='small'>
									<Option value="0">男顺女逆（默认）</Option>
									<Option value="1">阳男阴女顺（阴男阳女逆）</Option>
								</Select>
							</label>
							<label className="horosa-ziwei-select-field">
								<span>观察盘</span>
								<Select value={this.state.sanPan} onChange={this.onSanPanChange} size='small' disabled={engineOutOfRange} title={engineOutOfRange ? ENGINE_OUT_OF_RANGE_TIP : undefined}>
									{SANPAN_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							<div style={{ gridColumn: '1 / -1', fontSize: 11, color: 'var(--horosa-text-secondary)', marginTop: 2 }}>亮度标注</div>
							<label className="horosa-ziwei-select-field">
								<span>星曜亮度</span>
								<Select value={this.state.brightnessSource} onChange={this.onBrightnessSourceChange} size='small'>
									{BRIGHTNESS_SOURCE_OPTIONS.map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
								</Select>
							</label>
							</div>
							{this.state.sihuaSchool === 'custom' && (
								<button type="button" className="horosa-ziwei-school-edit-btn" onClick={()=>this.setState({ sihuaCustomOpen: true })}>编辑自定义四化表…</button>
							)}
							{this.state.brightnessSource === 'custom' && (
								<button type="button" className="horosa-ziwei-school-edit-btn" onClick={()=>this.setState({ brightnessCustomOpen: true })}>编辑自定义亮度表…</button>
							)}
						</Collapse.Panel>
						<Collapse.Panel header="流派叠层·显示" key="overlay">
							<div className="horosa-ziwei-overlay-card">
								<XQCheckbox checked={this.state.childLimit} onChange={(e)=>this.onOverlayToggle('childLimit', 'childLimit', 'ziweiChildLimit', e.target.checked)}>童限(上大限前逐岁本命宫)</XQCheckbox>
								<XQCheckbox checked={this.state.zhongxian} onChange={(e)=>this.onOverlayToggle('zhongxian', 'zhongxian', 'ziweiZhongxian', e.target.checked)}>沈氏三限(大限细分2.5年中限)</XQCheckbox>
								<XQCheckbox checked={this.state.qishuWei} onChange={(e)=>this.onOverlayToggle('qishuWei', 'qishuWei', 'ziweiQishuWei', e.target.checked)}>河洛气数位(官禄宫干四化回照)</XQCheckbox>
								<XQCheckbox checked={this.state.borrowPalace} onChange={(e)=>this.onOverlayToggle('borrowPalace', 'borrowPalace', 'ziweiBorrowPalace', e.target.checked)}>中州借宫(空宫借对宫正曜)</XQCheckbox>
								<XQCheckbox checked={this.state.huoPan} onChange={(e)=>this.onOverlayToggle('huoPan', 'huoPan', 'ziweiHuoPan', e.target.checked)}>活盘(点宫为太极点重排宫名)</XQCheckbox>
								<XQCheckbox checked={this.state.flowLuanXi} onChange={(e)=>this.onOverlayToggle('flowLuanXi', 'flowLuanXi', 'ziweiFlowLuanXi', e.target.checked)}>流鸾流喜(运限流曜)</XQCheckbox>
								<XQCheckbox checked={this.state.flowHuoLing} onChange={(e)=>this.onOverlayToggle('flowHuoLing', 'flowHuoLing', 'ziweiFlowHuoLing', e.target.checked)}>流火流铃(运限流曜)</XQCheckbox>
								<XQCheckbox checked={this.state.flowShenshaOnChart} onChange={(e)=>this.onOverlayToggle('flowShenshaOnChart', 'flowShenshaOnChart', 'ziweiFlowShenshaOnChart', e.target.checked)}>流年神煞上盘(将前/岁前随流年)</XQCheckbox>
								<XQCheckbox checked={this.state.taiSuiRuGua} onChange={(e)=>this.onOverlayToggle('taiSuiRuGua', 'taiSuiRuGua', 'ziweiTaiSuiRuGua', e.target.checked)}>紫云太岁入卦(关系人生肖落宫)</XQCheckbox>
								{this.state.taiSuiRuGua && (
									<div style={{ marginTop: 4 }}>
										{/* 多关系人列表编辑器:引擎/快照本就支持 [{branch,role,sex}] 多人+南北斗判性
										    (dou=男南斗/女北斗),旧 UI 只给单生肖且 role/sex 恒空=dou 恒「北斗(女)」(复查实锤) */}
										{(this.state.taiSuiRelatives || []).map((r, i)=>(
											<div key={i} style={{ display: 'flex', gap: 4, marginTop: 2, alignItems: 'center' }}>
												<Select value={r.branch || ''} size='small' style={{ flex: 2 }}
													onChange={(v)=>this.onTaiSuiRelativeEdit(i, 'branch', v)}>
													{SHENGXIAO_OPTIONS.filter((o)=>o.value).map((o)=><Option key={o.value} value={o.value}>{o.label}</Option>)}
												</Select>
												<Select value={r.role || ''} size='small' style={{ flex: 2 }}
													onChange={(v)=>this.onTaiSuiRelativeEdit(i, 'role', v)}>
													{['', '父', '母', '配偶', '子', '女', '兄弟', '姊妹', '友'].map((o)=><Option key={o || 'none'} value={o}>{o || '（角色）'}</Option>)}
												</Select>
												<Select value={r.sex || ''} size='small' style={{ flex: 1 }}
													onChange={(v)=>this.onTaiSuiRelativeEdit(i, 'sex', v)}>
													{[{ v: '', l: '（性别）' }, { v: 'male', l: '男' }, { v: 'female', l: '女' }].map((o)=><Option key={o.v || 'none'} value={o.v}>{o.l}</Option>)}
												</Select>
												<XQButton size="small" type="link" aria-label="移除这位关系人" title="移除" onClick={()=>this.onTaiSuiRelativeEdit(i, '__remove')}>✕</XQButton>
											</div>
										))}
										<XQButton size="small" type="link" onClick={()=>this.onTaiSuiRelativesChange([...(this.state.taiSuiRelatives || []), { branch: '子', role: '', sex: '' }])}>＋添加关系人</XQButton>
									</div>
								)}
							</div>
						</Collapse.Panel>
					</Collapse>
					<ZWSihuaCustomModal
						open={this.state.sihuaCustomOpen}
						table={ZWCont.getActiveSiHuaGan()}
						onOk={this.onSihuaCustomOk}
						onCancel={this.onSihuaCustomCancel}
					/>
				<ZWBrightnessCustomModal
					open={this.state.brightnessCustomOpen}
					currentSource={this.state.brightnessSource}
					table={(()=>{ try{ return normalizeBrightnessCustomTable(localStorage.getItem('ziweiBrightnessCustom')); }catch(e){ return null; } })()}
					onOk={(t)=>this.onBrightnessCustomOk(t)}
					onCancel={()=>this.onBrightnessCustomCancel()}
				/>
				</XQSideSection>
			</div>
		);
	}

}

export default ZiWeiInput;
