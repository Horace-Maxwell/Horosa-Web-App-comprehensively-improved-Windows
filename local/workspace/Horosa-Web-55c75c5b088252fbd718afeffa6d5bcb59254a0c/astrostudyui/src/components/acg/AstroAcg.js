import { Component } from 'react';
import { Row, Col, Input } from 'antd';
import moment from 'moment';
import { labelMomentOfCivilDateStr, addLabelMonths } from '../../utils/civilMoment';
import AcgD3Map, { STYLES, acgColors } from './AcgD3Map';
import AcgCompassDial from './AcgCompassDial';
import AcgPointPanel from './AcgPointPanel';
import AcgReferencePanel from './AcgReferencePanel';
import request from '../../utils/request';
import { setAcgSnapshot } from '../../utils/acgSnapshot';
import { markPanelReady } from '../../utils/perfMark';
import { CLIMES_MODES, CLIMES_OBLIQUITY, ECLIPSE_MODES, ECLIPSE_FILTERS } from '../../utils/acgLayers';
import DateTimeInfo from '../comp/DateTimeInfo';
import * as Constants from '../../utils/constants';
import AstroLinesSelector from './AstroLinesSelector';
import { getAllLines, getAsteroidLines, hasAsteroidLine } from './AcgHelper';
import { definePageSettings } from '../../utils/pageSettingsStore';
import { convertLatStrToDegree, convertLonStrToDegree } from '../astro/AstroHelper';
import { dstAwareZoneAt } from '../../utils/timezone';
import * as AstroConst from '../../constants/AstroConst';
import { XQButton, XQCheckItem, XQCheckList, XQDatePicker, XQDrawer, XQPanel, XQSegmented, XQSelect, XQSwitch, XQSlider } from '../xq-ui';
import XQIcon from '../xq-icons';

// 全 25 宫制(后端 HSYS_MAP 已备 23 友好名 + 单字码透传;落点报告高纬失效自动回退 Porphyry)。
const HSYS_OPTIONS = [
	['placidus', '普拉西德'], ['koch', '柯赫'], ['whole', '整宫'], ['equal', '等宫(ASC)'],
	['equalmc', '等宫(MC)'], ['vehlow', '维洛'], ['aries', '0°白羊等宫'],
	['porphyry', '波菲利'], ['regiomontanus', '雷乔蒙'], ['campanus', '坎帕努斯'],
	['alcabitius', '阿卡比特'], ['topocentric', '站心'], ['meridian', '子午宫'], ['morinus', '莫林'],
	['krusinski', '克鲁辛斯基'], ['apc', 'APC'], ['horizon', '地平宫'], ['gauquelin', '高奎林'],
	['carter', '卡特'], ['sunshine', 'Sunshine'], ['sripati', 'Sripati'],
	['pullensd', 'Pullen SD'], ['pullensr', 'Pullen SR'],
];

// 世运事件快捷(§19):选事件→后端查精确时刻→自动填入 CCG(全行运)= 事件时刻的角化线地图
const MUNDANE_EVENTS = [
	['solar_eclipse', '下次日食'], ['lunar_eclipse', '下次月食'],
	['newmoon', '下次新月'], ['fullmoon', '下次满月'],
	['aries_ingress', '春分入境'], ['cancer_ingress', '夏至入境'],
	['libra_ingress', '秋分入境'], ['capricorn_ingress', '冬至入境'],
];

// 恒星黄道 ayanamsa 读数(复用后端 47 注册表键;''=回归/tropical)。选一档→落点面板加恒星度列、
// 行星线 tooltip 显恒星黄经;物理线不变(恒星只是标注,升落/中天恒相同)。
const AYANAMSA_OPTIONS = [
	['', '回归(默认)'],
	['lahiri', 'Lahiri'], ['lahiri_icrc', 'Lahiri ICRC'], ['lahiri_1940', 'Lahiri 1940'],
	['lahiri_vp285', 'Lahiri VP285'], ['raman', 'Raman'], ['krishnamurti', 'Krishnamurti (KP)'],
	['krishnamurti_vp291', 'KP VP291'], ['yukteshwar', 'Yukteshwar'], ['jn_bhasin', 'J.N. Bhasin'],
	['ushashashi', 'Usha/Shashi'], ['deluce', 'De Luce'], ['djwhal_khul', 'Djwhal Khul'],
	['true_citra', 'True Citra'], ['true_revati', 'True Revati'], ['true_pushya', 'True Pushya'],
	['true_mula', 'True Mula'], ['true_sheoran', 'Vedic/Sheoran'],
	['ss_citra', 'SS Citra'], ['ss_revati', 'SS Revati'],
	['suryasiddhanta', 'Surya Siddhanta'], ['suryasiddhanta_msun', 'Surya Siddhanta(平日)'],
	['aryabhata', 'Aryabhata'], ['aryabhata_msun', 'Aryabhata(平日)'], ['aryabhata_522', 'Aryabhata 522'],
	['fagan_bradley', 'Fagan-Bradley'], ['hipparchos', 'Hipparchos'], ['sassanian', 'Sassanian'],
	['aldebaran_15tau', 'Aldebaran 15°Tau'], ['valens_moon', 'Vettius Valens'],
	['babyl_kugler1', '巴比伦/Kugler1'], ['babyl_kugler2', '巴比伦/Kugler2'], ['babyl_kugler3', '巴比伦/Kugler3'],
	['babyl_huber', '巴比伦/Huber'], ['babyl_etpsc', '巴比伦/ηPsc'], ['babyl_britton', '巴比伦/Britton'],
	['galcent_0sag', '银心 0°Sag'], ['galcent_rgilbrand', '银心(Gil Brand)'],
	['galcent_mula_wilhelm', '银心/Mula(Wilhelm)'], ['galcent_cochrane', '银心(Cochrane)'],
	['galequ_iau1958', '银道赤道(IAU1958)'], ['galequ_true', '银道赤道(真)'],
	['galequ_mula', '银道赤道(Mula)'], ['galequ_fiorenza', '银道赤道(Fiorenza)'],
	['galalign_mardyks', 'Skydram(Mardyks)'],
	['j2000', 'J2000'], ['j1900', 'J1900'], ['b1950', 'B1950'],
];

// B 盘时区:此前 relZone 只读不写、恒随 A 盘时区 → B 盘出生在异时区时按 A 时区钟面解释。
//   现:手填 relZone(+HH:MM)优先;否则按 B 盘经纬(relPos)+ B 盘生日推含夏令时的 UTC 偏移;皆无才随 A 盘。
export function resolveRelZone(relZone, relPos, relDate, fallbackZone){
	const manual = `${relZone || ''}`.trim();
	if(/^[+-]\d{2}:\d{2}$/.test(manual)){ return manual; }
	const pos = `${relPos || ''}`.trim().split(/\s+/);
	if(pos.length === 2 && /^\d+(?:\.\d+)?[nsNS]\d*/.test(pos[0]) && /^\d+(?:\.\d+)?[ewEW]\d*/.test(pos[1])){
		const lat = convertLatStrToDegree(pos[0]);
		const lon = convertLonStrToDegree(pos[1]);
		if(Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180){
			try{
				const ds = relDate && typeof relDate.format === 'function' ? relDate.format('YYYY-MM-DD') : undefined;
				const info = dstAwareZoneAt(lat, lon, ds);
				if(info && info.offset){ return info.offset; }
			}catch(e){ /* 推断失败 → 随 A 盘 */ }
		}
	}
	return fallbackZone;
}

// 出生资料字段 → 请求体里的那几项(页面与 AI 工具 cast_acg 同一份;关系盘对方的资料也经它)
export function fieldsToParams(fields) {
	return {
		ad: fields.date.value.ad,
		date: fields.date.value.format('YYYY/MM/DD'),
		time: fields.time.value.format('HH:mm:ss'),
		zone: fields.date.value.zone,
		lat: fields.lat.value,
		lon: fields.lon.value,
		gpsLat: fields.gpsLat.value,
		gpsLon: fields.gpsLon.value,
		name: fields.name.value,
		pos: fields.pos.value,
	};
}

const ACG_ANGLE_CONST = { asc: AstroConst.ASC, desc: AstroConst.DESC, mc: AstroConst.MC, ic: AstroConst.IC };

// 地图设置跨会话保留(用户实报同类:设置改了之后每次重开软件都要重设)。本页此前零落盘:投影 / 样式 / 三十来个图层与口径
// 每次重开全回出厂值。不保留:CCG 目标时刻、关系盘 B 盘资料、自定义阿拉伯点、落点报告与各抽屉开合(输入 / 视图态)。
//
// 落盘方式与别的页不同 —— 本页改设置的入口有三十多个(toggle / cycle* / changeCalc / changeGeodetic / 内联 setState …),
// 且**没有任何非用户入口会改这些键**(不回灌事盘、不接受宿主下发口径:这一条由登记表合同机械看守),
// 所以在 componentDidUpdate 里统一比对「保留键」的前后值,变了就落盘;新加一个图层开关只要进 schema 就自动保留。
const bool = (def, label)=>(label ? { label, def } : { def });   // label = 页面上这一项的显示名(设置描述 / 审批卡用)
export const ACG_PAGE_SETTINGS = definePageSettings('horosa.acg.settings.v1', {
	lines: { label: '行星线选择', type: 'list', def: getAllLines(), oneOf: getAllLines().concat(getAsteroidLines()) },
	projection: { label: '地图投影', def: 'equirect', oneOf: ['equirect', 'mercator', 'orthographic'] },
	mapStyle: { label: '样式', def: 'classic', oneOf: Object.keys(STYLES) },
	showLabels: bool(true, '标注'),
	showGeo: bool(true, '地理参考线'),
	showLS: bool(false, '本地空间线'),
	showAspects: bool(false, '相位线 60/90/120/45/135'),
	showPoints: bool(false, '东西点·天顶·映点'),
	showMidpoints: bool(false, '中点线'),
	showLots: bool(false, '福点 / 精神点'),
	showCrossings: bool(false, '线交叉点'),
	showCuspLines: bool(false, '十二宫尖线'),
	showStars: bool(false, '固定星线(18 亮星)'),
	showStarParans: bool(false, '星曜交映纬线'),
	showTreasure: bool(false, '寻宝图评分热力'),
	showZones: bool(false, '影响带'),
	zoneWidth: { label: '影响带·带宽', def: 600, type: 'number', min: 400, max: 800 },
	showGeodetic: bool(false, '地理等价线'),
	geodetic: { label: '地理等价·流派', def: 'sepharial', oneOf: ['sepharial', 'mcrae', 'johndro'] },
	geodeticVar: { label: '地理等价·取数', def: 'longitude', oneOf: ['longitude', 'ra'] },
	geodeticZero: { label: '地理等价·0°♈ 子午线', def: '', type: 'string', maxLen: 12 },
	hsys: { def: 'placidus', oneOf: HSYS_OPTIONS.map((o)=>o[0]) },
	orb: { def: 2, type: 'number', min: 0.5, max: 6 },
	mode: { def: 'mundo', oneOf: ['mundo', 'zodiac'] },
	coord: { label: '观测中心', def: 'geo', oneOf: ['geo', 'helio', 'topo'] },
	posType: { label: '位置类型', def: 'apparent', oneOf: ['apparent', 'true', 'j2000'] },
	horizon: { label: '地平（升落）', def: 'geometric', oneOf: ['geometric', 'apparent'] },
	nodeType: { def: 'mean', oneOf: ['mean', 'true'] },
	lilithType: { def: 'mean', oneOf: ['mean', 'true', 'intp', 'body'] },
	draconic: { label: '龙黄道 Draconic', def: 'off', oneOf: ['off', 'mean', 'true'] },
	harmonic: { label: '谐波 Harmonic', def: 1, oneOf: [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 16] },
	showVibration: bool(false, '振动线 5/7/9'),
	midpointMode: { label: '中点口径', def: 'zodiac', oneOf: ['zodiac', 'mundo'] },
	ayanamsa: { label: '恒星黄道读数', def: '', oneOf: AYANAMSA_OPTIONS.map((o)=>o[0]) },
	lsMode: { label: '本地空间线·线型(大圆 / 等角航线)', def: 'great', oneOf: ['great', 'rhumb'] },
	paranMode: { label: '行星交映 Parans', def: 'off', oneOf: ['off', 'lum', 'all'] },
	eclipse: { label: '日食路径', def: 'off', oneOf: ECLIPSE_MODES },
	eclipseFilter: { label: '日食路径·只找中心食', def: 'any', oneOf: ECLIPSE_FILTERS },
	climes: { label: '气候带 / 纬圈', def: 'off', oneOf: CLIMES_MODES },
	climesObliquity: { label: '气候带·黄赤交角(改进 / 经典)', def: 'date', oneOf: CLIMES_OBLIQUITY },
});

// 地图状态初值(页面构造与 AI 工具 cast_acg 同一份):出厂值 + 上次亲手保存的地图设置(保留键以保存值为准)
export function acgInitialState(savedAcg){
	const saved = savedAcg || {};
	const lines = saved.lines;
	return {
		acgData: null,
		drawerVisible: false,
		lines: lines,
		linesSet: new Set(lines),
		projection: 'equirect',
		mapStyle: 'classic',
		showGeo: true,
		showLS: false,
		showAspects: false,   // 相位线(60/90/120/45/135 到 MC/IC)
		showPoints: false,    // 东/西点线 + 天顶点 + OOB 超界标
		showMidpoints: false, // 中点线(主星两两短弧中点)
		showLots: false,      // 阿拉伯点线(福点/精神点)
		showCrossings: false, // 线交叉点(命运点)
		showCuspLines: false, // 十二宫尖线(opt-in·后端重算·依赖宫制)
		showStars: false,     // 固定星线(opt-in·后端重算·18 主要恒星 MC/IC/ASC/DSC)
		showStarParans: false, // 固定星交映 parans(纯渲染;需先开固定星)
		showTreasure: false,  // 寻宝图热力(自研透明评分·纯前端渲染层,零后端)
		showZones: false,     // 影响带(§2.5:线两侧半透明带·纯渲染;宽度可调)
		zoneWidth: 600,       // 行星线影响带宽度(英里,单侧;可调 400-800)
		lsDialOpen: false,    // 本地空间罗盘盘面(360°方位轮·顶栏按钮开/盘内关)
		ccgPlay: false,       // CCG 时间轴播放态(纯前端定时步进 ccgDate)
		ccgDate: null,        // CCG 时间地图目标日期(moment;设了即画,清除即关)
		ccgTime: '12:00:00',  // CCG 目标时刻(世运事件会带精确时刻)
		ccgMix: 'mixed',      // CCG 口径:mixed 内二推外行运(文献标准)/transit/progressed
		relMode: '',          // 关系盘:'' 关 / davison 时空中点 / composite 中点合盘 / synastry 双人叠加
		relDate: null,        // B 盘出生日期(moment)
		relTime: '12:00:00',  // B 盘出生时间
		relPos: '',           // B 盘经纬(如 39n54 116e23;空=同 A 地)
		relZone: '',          // B 盘时区(+HH:MM;空=按 B 盘经纬推断,无经纬随 A 盘)
		hsys: 'placidus',     // 落点报告十二宫尖的宫制(§15)
		showGeodetic: false,  // 地理等价线(§7)
		geodetic: 'sepharial', // 地理等价流派:sepharial/mcrae/johndro
		geodeticZero: '',     // 地理等价任意 0°♈ 子午线偏移(东经度;空=流派缺省)
		orb: 2,               // 落点分析容许度(°;线偏差≤orb 才算命中)
		geodeticVar: 'longitude', // 变体:longitude/ra
		mode: 'mundo',        // 口径:mundo 本体(Jim Lewis 默认) / zodiac 黄道度(β=0)
		coord: 'geo',         // 坐标系:geo 地心(默认) / helio 日心(仅绕日天体) / topo 站心(周日视差)
		posType: 'apparent',  // 位置类型:apparent 视位置(默认) / true 真位置(去光行差) / j2000 历元(仅读数)
		horizon: 'geometric', // 地平:geometric 几何 h=0(默认) / apparent 视地平(折射−34′,仅ASC/DSC)
		nodeType: 'mean',     // 交点:mean 平交点(默认) / true 真交点(振荡)
		lilithType: 'mean',   // 月孛/Lilith:mean 平 / true 真(振荡) / intp 插值 / body 星体(需星历)
		draconic: 'off',      // 龙黄道:off / mean / true(λ'=λ−北交黄经 刚性旋转)
		harmonic: 1,          // 谐波 H(1=关):λ_H=H·λ,β=0
		midpointMode: 'zodiac', // 中点线口径:zodiac 黄经中点(默认) / mundo 赤经中点
		lotsCustom: '',       // 自定义阿拉伯点 A,B,C[,sect]
		showVibration: false, // Cochrane 5/7/9 振动线:渲染层开关,同时下发后端 vibration 参数(页面只有这一个开关,不另存别的键)
		showRelCross: false,  // 关系盘交叉/派状渲染层
		ayanamsa: '',         // 恒星黄道读数(''=回归;选一档→面板/线加恒星度,物理线不变)
		lsMode: 'great',      // 本地空间画法:great 大圆 / rhumb 等角航线
		paranMode: 'off',
		eclipse: 'off',          // 日食路径:off / prenatal 出生前最近一次 / postnatal 出生后最近一次(后端重算)
		eclipseFilter: 'any',    // any 任何日食 / central 只找中心食(全、环、全环)
		climes: 'off',           // 气候带图层:off / klimata 七气候带 / parallels 托勒密纬圈(纯渲染)
		climesObliquity: 'date', // 纬度推算用的黄赤交角:date 出生时刻(改进,缺省)/ ptolemy 托勒密值(经典)
		showLabels: true,
		layersOpen: false,    // 「图层与设置」抽屉(3栏工作台:全部图层/流派/时间/关系盘)
		refOpen: false,       // 含义速查抽屉(右)
		pointReport: null,
		pointOpen: false,
		pointLoading: false,
		clickMarker: null,
		...saved,
	};
}

// /location/acg 请求体(页面 genParams 与 AI 工具 cast_acg 同一份)
export function acgRequestParams(st, fields){
	const p = {
		...fieldsToParams(fields),
		mode: st.mode,
		lsMode: st.lsMode,
		geodetic: st.geodetic,
		geodeticVar: st.geodeticVar,
		geodeticZero: st.geodeticZero || '',
		cuspLines: st.showCuspLines ? '1' : '0',
		hsys: st.hsys,
		coord: st.coord,
		posType: st.posType,
		horizon: st.horizon,
		nodeType: st.nodeType,
		lilithType: st.lilithType,
		draconic: st.draconic,
		harmonic: String(st.harmonic || 1),
		vibration: st.showVibration ? '1' : '0',
		midpointMode: st.midpointMode,
		lotsCustom: st.lotsCustom || '',
		asteroids: hasAsteroidLine(st.linesSet) ? '1' : '0',
		ayanamsa: st.ayanamsa,
		stars: st.showStars ? '1' : '0',
	};
	if (st.eclipse && st.eclipse !== 'off') {   // 日食路径:开了才下发(关=零回归)
		p.eclipse = st.eclipse;
		p.eclipseFilter = st.eclipseFilter || 'any';
	}
	if (st.ccgDate) {   // CCG 时间地图:只在设了日期时下发(未设=零回归)
		p.ccgDate = st.ccgDate.format('YYYY/MM/DD');
		if (st.ccgTime) p.ccgTime = st.ccgTime;
		p.ccgMix = st.ccgMix;
	}
	if (st.relMode && st.relDate) {   // 关系盘:模式+B盘日期都有才下发
		p.relMode = st.relMode;
		p.relDate = st.relDate.format('YYYY/MM/DD');
		p.relTime = st.relTime || '12:00:00';
		p.relZone = resolveRelZone(st.relZone, st.relPos, st.relDate, p.zone);   // 手填 → 随 B 盘地点 → 随 A 盘
		const pos = (st.relPos || '').trim().split(/\s+/);
		if (pos.length === 2) { p.relLat = pos[0]; p.relLon = pos[1]; }
	}
	return p;
}

// 快照的界面层状态(纯渲染开关;页面与 cast_acg 同一份)
export function acgSnapshotUiState(st, pointReport){
	return {
		pointReport,
		paranMode: st.paranMode,
		showStarParans: st.showStars && st.showStarParans,   // 双 opt-in 口径同 AcgD3Map
		// 本地空间线 / 地理等价线 两图层是纯渲染开关(数据恒在后端响应里):开着才进快照,
		// 0°♈ 子午线自定义值不在后端 meta 里,随 uiState 带过去(空=流派缺省)。
		showLS: !!st.showLS,
		showGeodetic: !!st.showGeodetic,
		geodeticZero: st.geodeticZero || '',
		showLots: !!st.showLots,           // 阿拉伯点线:开着才进正文
		showTreasure: !!st.showTreasure,   // 寻宝图评分:开着且做了落点分析才进正文
		lines: st.linesSet ? Array.from(st.linesSet) : (Array.isArray(st.lines) ? st.lines.slice() : null),   // 评分只计选中的行星线
		climes: st.climes || 'off',
		climesObliquity: st.climesObliquity || 'date',
	};
}

class AstroAcg extends Component {
	constructor(props) {
		super(props);
		this.state = acgInitialState(ACG_PAGE_SETTINGS.load());   // 上次亲手设的地图设置(没存过 = 各键出厂值)

		this.unmounted = false;

		this.requestAcg = this.requestAcg.bind(this);
		this.genParams = this.genParams.bind(this);
		this.onFieldsChange = this.onFieldsChange.bind(this);
		this.closeDrawer = this.closeDrawer.bind(this);
		this.openDrawer = this.openDrawer.bind(this);
		this.openLayers = this.openLayers.bind(this);
		this.closeLayers = this.closeLayers.bind(this);
		this.changeLines = this.changeLines.bind(this);
		this.toggleProjection = this.toggleProjection.bind(this);
		this.cycleStyle = this.cycleStyle.bind(this);
		this.cycleParan = this.cycleParan.bind(this);
		this.snapshotUiState = this.snapshotUiState.bind(this);
		this.syncSnapshotUi = this.syncSnapshotUi.bind(this);
		this.toggleStarParans = this.toggleStarParans.bind(this);
		this.cycleMode = this.cycleMode.bind(this);
		this.cycleLsMode = this.cycleLsMode.bind(this);
		this.changeHsys = this.changeHsys.bind(this);
		this.changeGeodetic = this.changeGeodetic.bind(this);
		this.toggleCuspLines = this.toggleCuspLines.bind(this);
		this.cycleCoord = this.cycleCoord.bind(this);
		this.changeAyanamsa = this.changeAyanamsa.bind(this);
		this.toggleStars = this.toggleStars.bind(this);
		this.toggleVibration = this.toggleVibration.bind(this);
		this.changeCcg = this.changeCcg.bind(this);
		this.toggleCcgPlay = this.toggleCcgPlay.bind(this);
		this.changeRel = this.changeRel.bind(this);
		this.changeCalc = this.changeCalc.bind(this);
		this.pickMundane = this.pickMundane.bind(this);
		this.toggle = this.toggle.bind(this);
		this.onMapClick = this.onMapClick.bind(this);
		this.closePoint = this.closePoint.bind(this);

		if (this.props.hook) {
			this.props.hook.fun = () => {
				if (this.unmounted) return;
				this.requestAcg(this.genParams());
			};
		}
	}

	toggleProjection() {
		const order = ['equirect', 'mercator', 'orthographic'];
		const i = order.indexOf(this.state.projection);
		this.setState({ projection: order[(i + 1) % order.length] });
	}

	cycleStyle() {
		const keys = Object.keys(STYLES);
		const i = keys.indexOf(this.state.mapStyle);
		this.setState({ mapStyle: keys[(i + 1) % keys.length] });
	}

	cycleParan() {
		const order = ['off', 'lum', 'all'];
		const i = order.indexOf(this.state.paranMode);
		this.setState({ paranMode: order[(i + 1) % order.length] }, this.syncSnapshotUi);
	}

	// AI 导出 uiState:落点报告 + 交映开关(交映是纯渲染开关、不触发后端重算,须写进快照,导出才知道开没开)
	snapshotUiState(pointReport) {
		return acgSnapshotUiState(this.state, pointReport);
	}

	// 纯前端交映开关变更后重发快照:数据(后端响应)不变,仅刷新 uiState;acgData 未就绪时无事可发
	syncSnapshotUi() {
		if (this.state.acgData) setAcgSnapshot(this.state.acgData, this.snapshotUiState(this.state.pointReport));
	}

	// 星曜交映纬线开关(纯渲染):切换后同步 AI 快照的交映 uiState
	toggleStarParans() {
		this.setState({ showStarParans: !this.state.showStarParans }, this.syncSnapshotUi);
	}

	toggle(key) {
		// 纯渲染图层开关(本地空间线/地理等价线)切换后同步 AI 快照 uiState(同交映开关之例)。
		const sync = (key === 'showLS' || key === 'showGeodetic') ? this.syncSnapshotUi : undefined;
		this.setState({ [key]: !this.state[key] }, sync);
	}

	changeLines(vals) {
		// 主体线切换=纯前端显示过滤(不重算);但小行星启用/关闭状态变化 → 需后端重算出/撤线。
		const hadAst = hasAsteroidLine(this.state.linesSet);
		const nowAst = hasAsteroidLine(vals);
		this.setState({ lines: vals, linesSet: new Set(vals) }, () => {
			if (hadAst !== nowAst) this.requestAcg(this.genParams());
		});
	}

	closeDrawer() { this.setState({ drawerVisible: false }); }
	openDrawer() { this.setState({ drawerVisible: true }); }
	openLayers() { this.setState({ layersOpen: true }); }
	closeLayers() { this.setState({ layersOpen: false }); }
	closePoint() { this.setState({ pointOpen: false }); }

	async requestAcg(params) {
		// 竞态守卫:快速连切开关时,慢响应(如宫尖线 ~0.6s)可能后到;只认最后一次请求
		const seq = (this._acgSeq = (this._acgSeq || 0) + 1);
		// 计算中角标:开日食路径首次要算食带包络(约 2 秒),此前地图没有任何动静
		if (!this.unmounted) { this.setState({ acgLoading: true }); }
		let data;
		try {
			data = await request(`${Constants.ServerRoot}/location/acg`, { body: JSON.stringify(params) });
		} finally {
			if (!this.unmounted && seq === this._acgSeq) { this.setState({ acgLoading: false }); }
		}
		if (this.unmounted || seq !== this._acgSeq) return;
		if(!data){ return; }   // 空载荷守卫:request() 吞错 resolve undefined(网络层失败),此次不更新、重试即恢复
		const acgData = data[Constants.ResultKey];
		// horosa_panel_ready_v1:占星地图(辅盘·占星地图子页)的地图层 + 右栏线表全部由 acgData 派生,
		// 这一次 setState 即「面板数据落定」。技法键=顶层页签 auxchart(唯一宿主 loc/LocAstroMain)。
		this.setState({ acgData }, ()=>{
			markPanelReady('auxchart');
		});
		// AI 导出真值:发布"最近一次地图状态"(单一真值源=后端响应,导出时拼【占星地图】段)
		setAcgSnapshot(acgData, this.snapshotUiState(this.state.pointReport));
	}

	async onMapClick(lat, lon) {
		this.setState({ clickMarker: { lat, lon }, pointOpen: true, pointLoading: true });
		try {
			const params = { ...this.genParams(), clickLat: lat, clickLon: lon, orb: this.state.orb, hsys: this.state.hsys };
			const data = await request(`${Constants.ServerRoot}/location/acgpoint`, { body: JSON.stringify(params) });
			if (this.unmounted) return;
			if(!data){ return; }   // 空载荷守卫:request() 吞错 resolve undefined(网络层失败),此次不更新、重试即恢复
			const pointReport = data[Constants.ResultKey];
			this.setState({ pointReport, pointLoading: false });
			if (this.state.acgData) setAcgSnapshot(this.state.acgData, this.snapshotUiState(pointReport));
		} catch (e) {
			if (!this.unmounted) this.setState({ pointLoading: false });
		}
	}

	genParams() {
		return acgRequestParams(this.state, this.props.fields);
	}

	// 关系盘变更(模式/B盘日期/时间/经纬):重请求
	changeRel(patch) {
		this.setState(patch, () => this.requestAcg(this.genParams()));
	}

	// 通用"改口径即重算"(mode/coord/lsMode 等后端参数;抽屉 Segmented 用)
	changeCalc(patch) {
		this.setState(patch, () => this.requestAcg(this.genParams()));
	}

	// 世运事件快捷:查事件精确时刻→填入 CCG 全行运 = 事件时刻角化线地图(§19)
	async pickMundane(kind) {
		if (!kind) return;
		try {
			// zone 随本命时区下发:后端把事件时刻换算成该时区钟面再回(T-49:此前回 UT、前端原样当本命钟面写进 CCG,事件地图偏移时区小时数)
			const _fp = fieldsToParams(this.props.fields);
			const params = { kind, direction: 'next', fromDate: _fp.date, zone: _fp.zone };
			const data = await request(`${Constants.ServerRoot}/location/acgevent`, { body: JSON.stringify(params) });
			if (this.unmounted) return;
			if(!data){ return; }   // 空载荷守卫:request() 吞错 resolve undefined(网络层失败),此次不更新、重试即恢复
			const ev = data[Constants.ResultKey];
			if (!ev || !ev.date) return;
			const ccgDate = labelMomentOfCivilDateStr(`${ev.date}`);   // 后端民用历日期标签 → 日期控件的标签 moment(不交给引擎解析)
			if (!ccgDate.isValid()) return;   // 日期控件装不下的标签(儒略独有的 2 月 29 日等):与查找失败同样不动主图
			this.setState({
				ccgDate,
				ccgTime: ev.time || '12:00:00',
				ccgMix: 'transit',
			}, () => this.requestAcg(this.genParams()));
		} catch (e) { /* graceful:事件查找失败不影响主图 */ }
	}

	// CCG 日期/口径变更:重请求(清除日期=后端 ccg=None=不画)
	changeCcg(patch) {
		this.setState(patch, () => this.requestAcg(this.genParams()));
	}

	// CCG 时间轴播放(§19.5):定时步进 ccgDate(月)→ 重算角化线地图;_acgSeq 守卫防竞态。
	toggleCcgPlay() {
		if (this.state.ccgPlay) {
			if (this._ccgTimer) { clearInterval(this._ccgTimer); this._ccgTimer = null; }
			this.setState({ ccgPlay: false });
			return;
		}
		if (!this.state.ccgDate) return;
		this.setState({ ccgPlay: true });
		this._ccgTimer = setInterval(() => {
			if (this.unmounted || !this.state.ccgDate) {
				clearInterval(this._ccgTimer); this._ccgTimer = null;
				this.setState({ ccgPlay: false });
				return;
			}
			const next = addLabelMonths(this.state.ccgDate, 1);   // 标签按月步进(跨公元元年不出现 0 年)
			this.setState({ ccgDate: next }, () => this.requestAcg(this.genParams()));
		}, 850);
	}

	// 固定星线开关:opt-in 后端重算(约 0.1s);关时零开销
	toggleStars() {
		this.setState({ showStars: !this.state.showStars }, () => this.requestAcg(this.genParams()));
	}

	// 振动线开关(opt-in·后端算 Cochrane 5/7/9 → 需重算)
	toggleVibration() {
		this.setState({ showVibration: !this.state.showVibration }, () => this.requestAcg(this.genParams()));
	}

	// 坐标系切换:地心↔日心(后端换算,日心仅绕日天体+日→地)
	cycleCoord() {
		this.setState({ coord: this.state.coord === 'helio' ? 'geo' : 'helio' }, () => this.requestAcg(this.genParams()));
	}

	// 恒星黄道读数切换(后端重算 ayanamsa 度数;''=回归)
	changeAyanamsa(v) {
		this.setState({ ayanamsa: v }, () => {
			this.requestAcg(this.genParams());
			const m = this.state.clickMarker;
			if (m) this.onMapClick(m.lat, m.lon);   // 已选点则刷新落点面板恒星列
		});
	}

	changeGeodetic(patch) {
		this.setState(patch, () => this.requestAcg(this.genParams()));
	}

	// 宫尖线开关:opt-in 后端重算(约 0.6s),关时零开销;开时会带上当前宫制
	toggleCuspLines() {
		this.setState({ showCuspLines: !this.state.showCuspLines }, () => this.requestAcg(this.genParams()));
	}

	cycleMode() {
		this.setState({ mode: this.state.mode === 'mundo' ? 'zodiac' : 'mundo' }, () => this.requestAcg(this.genParams()));
	}

	cycleLsMode() {
		this.setState({ lsMode: this.state.lsMode === 'great' ? 'rhumb' : 'great' }, () => this.requestAcg(this.genParams()));
	}

	changeHsys(v) {
		this.setState({ hsys: v }, () => {
			// 宫尖线开着时主图依赖 hsys(后端 _cuspLines 用),必须重算主图
			if (this.state.showCuspLines) this.requestAcg(this.genParams());
			const m = this.state.clickMarker;
			if (m) this.onMapClick(m.lat, m.lon);   // 已选点则按新宫制重算落点宫尖
		});
	}

	onFieldsChange(values) {
		if (this.props.onChange) {
			const flds = this.props.onChange(values);
			this.requestAcg(fieldsToParams(flds));
		}
	}

	// 保留键前后值一比,变了就落盘(见文件头 ACG_PAGE_SETTINGS 注)。lines 是数组,每次改都换新引用,引用比较即可。
	componentDidUpdate(prevProps, prevState) {
		if (prevState === this.state) return;
		const patch = {};
		ACG_PAGE_SETTINGS.fields.forEach((k) => { if (prevState[k] !== this.state[k]) patch[k] = this.state[k]; });
		if (Object.keys(patch).length) ACG_PAGE_SETTINGS.save(patch);
	}

	componentDidMount() {
		this.unmounted = false;
		this.requestAcg(this.genParams());
	}

	componentWillUnmount() { this.unmounted = true; if (this._ccgTimer) { clearInterval(this._ccgTimer); this._ccgTimer = null; } }

	render() {
		const fields = this.props.fields;
		// 此前地图高 =(工作区高 − 50)px:常数与工具条真实高不等(按钮多、窄窗折行时更高),地图底边十几像素被外层裁掉。
		// 改为纵向 flex:工具条按内容定高,地图吃剩余空间(宿主 100%,AcgD3Map 自带 ResizeObserver 直接量宿主),任何缩放 / 窗高零常数。
		const height = '100%';
		const dt = fields.date ? fields.date.value : null;
		const s = this.state;
		const btn = (label, onClick, active) => (
			<XQButton size="small" type={active ? 'primary' : 'default'} style={{ marginLeft: 8 }} onClick={onClick}>{label}</XQButton>
		);
		// 「图层与设置」抽屉:设置面板化——每组一张 xq-panel 卡片,行式「标签左·控件右」,
		// 开关用 XQSwitch、互斥项用 XQSegmented(Radio.Group,取 e.target.value)、多开关用 XQCheckList。
		const sec = (title, hint, children) => (
			<XQPanel key={title} style={{ padding: '12px 16px 10px', marginBottom: 14 }}>
				<div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6 }}>
					<span style={{ fontWeight: 600, fontSize: 14, letterSpacing: '0.02em' }}>{title}</span>
					{hint ? <span style={{ fontSize: 12, color: 'var(--horosa-text-secondary)', fontWeight: 400 }}>{hint}</span> : null}
				</div>
				{children}
			</XQPanel>
		);
		const row = (label, control) => (
			<div key={label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 36, padding: '3px 0' }}>
				<span style={{ fontSize: 13, opacity: 0.82, flexShrink: 0 }}>{label}</span>
				<span style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>{control}</span>
			</div>
		);
		const seg = (value, opts, onPatch) => (
			<XQSegmented value={value} options={opts} onChange={(e) => onPatch(e.target.value)} />
		);

		return (
			<div className="horosa-acg-page xq-chart-renderer xq-chart-renderer-locastro" style={{ height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
				<Row align="middle" style={{ flex: '0 0 auto' }}>
					<Col span={7}>
						<DateTimeInfo value={dt} />
					</Col>
					<Col span={17} style={{ textAlign: 'right', marginBottom: 10 }}>
						{/* 顶栏只留高频项;全部图层/流派/时间/关系盘收进「图层与设置」抽屉(3栏工作台) */}
						<XQButton size="small" onClick={this.openDrawer}>行星线选择</XQButton>
						{btn('图层与设置', this.openLayers, s.layersOpen)}
						{btn('含义速查', () => this.setState({ refOpen: true }), s.refOpen)}
						{btn('本地空间盘', () => this.setState({ lsDialOpen: !s.lsDialOpen }), s.lsDialOpen)}
						{btn(s.showLabels ? '标注开' : '标注关', () => this.toggle('showLabels'), s.showLabels)}
						{btn(s.projection === 'equirect' ? '等距投影' : (s.projection === 'mercator' ? '墨卡托' : '球面正射'), this.toggleProjection, false)}
						{btn('样式·' + ((STYLES[s.mapStyle] && STYLES[s.mapStyle].name) || ''), this.cycleStyle, false)}
						<XQSelect size="small" value={s.hsys} onChange={this.changeHsys} dropdownMatchSelectWidth={false} style={{ marginLeft: 8, minWidth: 96 }}>
							{HSYS_OPTIONS.map(([v, cn]) => (<XQSelect.Option key={v} value={v}>宫制·{cn}</XQSelect.Option>))}
						</XQSelect>
					</Col>
				</Row>
				<Row style={{ flex: '1 1 0', minHeight: 0 }}>
					<Col span={24} style={{ position: 'relative', height: '100%', minHeight: 0 }}>
						{s.acgLoading ? (
							<div className="horosa-acg-loading" role="status" style={{ position: 'absolute', top: 8, right: 8, zIndex: 5, padding: '2px 10px', borderRadius: 10, fontSize: 12,
								background: 'var(--horosa-surface, rgba(0,0,0,0.6))', color: 'var(--horosa-accent, #b8860b)', border: '1px solid var(--horosa-accent, #b8860b)', pointerEvents: 'none' }}>计算中…</div>
						) : null}
						<AcgD3Map
							value={s.acgData}
							fields={fields}
							height={height}
							lines={s.linesSet}
							projection={s.projection}
							mapStyle={s.mapStyle}
							showGeo={s.showGeo}
							showLS={s.showLS}
							showAspects={s.showAspects}
							showPoints={s.showPoints}
							showMidpoints={s.showMidpoints}
							showLots={s.showLots}
							showVibration={s.showVibration}
							showRelCross={s.showRelCross}
							showZones={s.showZones}
							zoneWidth={s.zoneWidth}
							showCrossings={s.showCrossings}
							showCuspLines={s.showCuspLines}
							showStars={s.showStars}
							showStarParans={s.showStarParans}
							showTreasure={s.showTreasure}
							showGeodetic={s.showGeodetic}
							climes={s.climes}
							climesObliquity={s.climesObliquity}
							showParans={s.paranMode !== 'off'}
							paranAll={s.paranMode === 'all'}
							showLabels={s.showLabels}
							clickMarker={s.clickMarker}
							onMapClick={this.onMapClick}
						/>
						{s.lsDialOpen && s.acgData && s.acgData.planets ? (
							<AcgCompassDial
								planets={s.acgData.planets}
								lineVisible={(pk, field) => s.linesSet.has(`${pk}:${ACG_ANGLE_CONST[field]}`)}   /* 罗盘随行星线选择(与 AcgD3Map.lineVisible 同键形) */
								height={height}
								colors={acgColors(typeof document !== 'undefined' && document.documentElement.getAttribute('data-horosa-appearance') === 'dark')}
								onClose={() => this.setState({ lsDialOpen: false })}
							/>
						) : null}
					</Col>
				</Row>

				<XQDrawer
					title="行星线选择"
					width={500}
					placement="left"
					onClose={this.closeDrawer}
					maskClosable={true}
					open={s.drawerVisible}
					style={{ height: 'calc(100% - 0px)', overflow: 'auto', paddingBottom: 53, backgroundColor: 'transparent' }}
				>
					<AstroLinesSelector value={s.lines} onChange={this.changeLines} />
				</XQDrawer>

				<XQDrawer
					title="图层与设置"
					className="horosa-acg-drawer"
					width={440}
					placement="left"
					onClose={this.closeLayers}
					maskClosable={true}
					open={s.layersOpen}
					style={{ height: 'calc(100% - 0px)', overflow: 'auto', paddingBottom: 53, backgroundColor: 'transparent' }}
				>
					{sec('口径与坐标系', '影响全部线的几何,切换即重算', (
						<>
							{row('投影口径', seg(s.mode, [
								{ value: 'mundo', label: '本体' }, { value: 'zodiac', label: '黄道度' },
							], (v) => this.changeCalc({ mode: v })))}
							{row('观测中心', seg(s.coord, [
								{ value: 'geo', label: '地心' }, { value: 'helio', label: '日心' }, { value: 'topo', label: '站心' },
							], (v) => this.changeCalc({ coord: v })))}
							{row('位置类型', seg(s.posType, [
								{ value: 'apparent', label: '视位置' }, { value: 'true', label: '真位置' }, { value: 'j2000', label: 'J2000' },
							], (v) => this.changeCalc({ posType: v })))}
							{row('地平（升落）', seg(s.horizon, [
								{ value: 'geometric', label: '几何' }, { value: 'apparent', label: '折射−34′' },
							], (v) => this.changeCalc({ horizon: v })))}
							{row('恒星黄道读数', (
								<XQSelect size="small" value={s.ayanamsa} onChange={this.changeAyanamsa} dropdownMatchSelectWidth={false} style={{ width: 176 }}>
									{AYANAMSA_OPTIONS.map(([v, cn]) => (<XQSelect.Option key={v || 'trop'} value={v}>{cn}</XQSelect.Option>))}
								</XQSelect>
							))}
						</>
					))}
					{sec('天体选项', '交点/月孛算法;小行星线在「行星线选择」勾选', (
						<>
							{row('交点', seg(s.nodeType, [
								{ value: 'mean', label: '平交点' }, { value: 'true', label: '真交点' },
							], (v) => this.changeCalc({ nodeType: v })))}
							{row('月孛 / Lilith', seg(s.lilithType, [
								{ value: 'mean', label: '平' }, { value: 'true', label: '真' },
								{ value: 'intp', label: '插值' }, { value: 'body', label: '星体' },
							], (v) => this.changeCalc({ lilithType: v })))}
							{row('龙黄道 Draconic', seg(s.draconic, [
								{ value: 'off', label: '关' }, { value: 'mean', label: '平交点' }, { value: 'true', label: '真交点' },
							], (v) => this.changeCalc({ draconic: v })))}
							{row('谐波 Harmonic', (
								<XQSelect size="small" value={s.harmonic} onChange={(v) => this.changeCalc({ harmonic: v })} dropdownMatchSelectWidth={false} style={{ width: 90 }}>
									{[1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 16].map((h) => (<XQSelect.Option key={h} value={h}>{h === 1 ? '关' : 'H' + h}</XQSelect.Option>))}
								</XQSelect>
							))}
						</>
					))}
					{sec('参考与本地空间', null, (
						<>
							{row('地理参考线', <XQSwitch size="small" checked={s.showGeo} onChange={() => this.toggle('showGeo')} />)}
							{row('本地空间线', (
								<>
									{s.showLS ? seg(s.lsMode, [
										{ value: 'great', label: '大圆' }, { value: 'rhumb', label: '等角航线' },
									], (v) => this.changeCalc({ lsMode: v })) : null}
									<XQSwitch size="small" checked={s.showLS} onChange={() => this.toggle('showLS')} />
								</>
							))}
							{row('行星交映 Parans', seg(s.paranMode, [
								{ value: 'off', label: '关' }, { value: 'lum', label: '日月' }, { value: 'all', label: '全部' },
							], (v) => this.setState({ paranMode: v }, this.syncSnapshotUi)))}
							{row('影响带', <XQSwitch size="small" checked={s.showZones} onChange={() => this.toggle('showZones')} />)}
							{s.showZones ? row('带宽', (
								<span style={{ display: 'flex', alignItems: 'center', gap: 8, width: 200 }}>
									<XQSlider min={400} max={800} step={50} value={s.zoneWidth} onChange={(v) => this.setState({ zoneWidth: v })} style={{ flex: 1 }} />
									<span style={{ fontSize: 12, opacity: 0.7, minWidth: 44 }}>{s.zoneWidth}mi</span>
								</span>
							)) : null}
						</>
					))}
					{sec('衍生线型', '只对已选中主线的行星绘制', (
						<>
							<XQCheckList columns={2} style={{ marginTop: 2 }}>
								<XQCheckItem checked={s.showAspects} onClick={() => this.toggle('showAspects')}>相位线 60/90/120/45/135</XQCheckItem>
								<XQCheckItem checked={s.showPoints} onClick={() => this.toggle('showPoints')}>东西点·天顶·映点</XQCheckItem>
								<XQCheckItem checked={s.showMidpoints} onClick={() => this.toggle('showMidpoints')}>中点线</XQCheckItem>
								<XQCheckItem checked={s.showLots} onClick={() => this.toggle('showLots')}>福点 / 精神点</XQCheckItem>
								<XQCheckItem checked={s.showCrossings} onClick={() => this.toggle('showCrossings')}>线交叉点</XQCheckItem>
								<XQCheckItem checked={s.showCuspLines} onClick={this.toggleCuspLines}>十二宫尖线</XQCheckItem>
								<XQCheckItem checked={s.showVibration} onClick={this.toggleVibration}>振动线 5/7/9</XQCheckItem>
							</XQCheckList>
							{s.showMidpoints ? row('中点口径', seg(s.midpointMode, [
								{ value: 'zodiac', label: '黄经' }, { value: 'mundo', label: '赤经' },
							], (v) => this.changeCalc({ midpointMode: v }))) : null}
							{s.showLots ? row('自定义点 A+B−C', (
								<XQSelect size="small" value={s.lotsCustom || ''} onChange={(v) => this.changeCalc({ lotsCustom: v })} dropdownMatchSelectWidth={false} style={{ width: 176 }}>
									<XQSelect.Option value="">无</XQSelect.Option>
									<XQSelect.Option value="asc,venus,sun,sect">爱欲(ASC+♀−☉)</XQSelect.Option>
									<XQSelect.Option value="asc,mars,sun,sect">勇气(ASC+♂−☉)</XQSelect.Option>
									<XQSelect.Option value="asc,jupiter,saturn">信誉(ASC+♃−♄)</XQSelect.Option>
									<XQSelect.Option value="asc,mc,sun">名望(ASC+MC−☉)</XQSelect.Option>
								</XQSelect>
							)) : null}
						</>
					))}
					{sec('固定星与寻宝图', null, (
						<>
							{row('固定星线(18 亮星)', <XQSwitch size="small" checked={s.showStars} onChange={this.toggleStars} />)}
							{s.showStars ? row('星曜交映纬线', <XQSwitch size="small" checked={s.showStarParans} onChange={this.toggleStarParans} />) : null}
							{row('寻宝图评分热力', <XQSwitch size="small" checked={s.showTreasure} onChange={() => this.toggle('showTreasure')} />)}
						</>
					))}
					{sec('日食与气候带', '日食路径取出生前后最近一次;气候带按最长昼推纬度', (
						<>
							{row('日食路径', seg(s.eclipse, [
								{ value: 'off', label: '关' }, { value: 'prenatal', label: '生前' }, { value: 'postnatal', label: '生后' },
							], (v) => this.changeCalc({ eclipse: v })))}
							{s.eclipse !== 'off' ? row('食型', seg(s.eclipseFilter, [
								{ value: 'any', label: '任何日食' }, { value: 'central', label: '只找中心食' },
							], (v) => this.changeCalc({ eclipseFilter: v }))) : null}
							{row('气候带', seg(s.climes, [
								{ value: 'off', label: '关' }, { value: 'klimata', label: '七带' }, { value: 'parallels', label: '纬圈' },
							], (v) => this.setState({ climes: v }, this.syncSnapshotUi)))}
							{s.climes !== 'off' ? row('黄赤交角', seg(s.climesObliquity, [
								{ value: 'date', label: '改进' }, { value: 'ptolemy', label: '经典' },
							], (v) => this.setState({ climesObliquity: v }, this.syncSnapshotUi))) : null}
						</>
					))}
					{sec('地理等价', '黄道度↔地理经度的时间无关映射', (
						<>
							{row('地理等价线', <XQSwitch size="small" checked={s.showGeodetic} onChange={() => this.toggle('showGeodetic')} />)}
							{s.showGeodetic ? row('流派', seg(s.geodetic, [
								{ value: 'sepharial', label: '塞法里尔' }, { value: 'mcrae', label: '麦克雷' }, { value: 'johndro', label: '约翰德罗' },
							], (v) => this.changeGeodetic({ geodetic: v }))) : null}
							{s.showGeodetic ? row('取数', seg(s.geodeticVar, [
								{ value: 'longitude', label: '黄经法' }, { value: 'ra', label: '赤经法' },
							], (v) => this.changeGeodetic({ geodeticVar: v }))) : null}
							{s.showGeodetic ? row('0°♈ 子午线', (
								<Input size="small" value={s.geodeticZero} placeholder="流派缺省(东经度)" style={{ width: 140 }}
									onChange={(e) => this.setState({ geodeticZero: e.target.value })}
									onBlur={() => this.changeGeodetic({})} />
							)) : null}
						</>
					))}
					{sec('落点分析', '点击地图任意地点出落点报告;容许度=线偏差阈值', (
						row('容许度 orb', (
							<span style={{ display: 'flex', alignItems: 'center', gap: 8, width: 180 }}>
								<XQSlider min={0.5} max={6} step={0.5} value={s.orb} onChange={(v) => this.setState({ orb: v })}
									onAfterChange={() => { const m = this.state.clickMarker; if (m) this.onMapClick(m.lat, m.lon); }}   /* 改容许度即重算已选落点(与宫制/恒星读数同律) */
									style={{ flex: 1 }} />
								<span style={{ fontSize: 12, opacity: 0.7, minWidth: 28 }}>{s.orb}°</span>
							</span>
						))
					))}
					{sec('时间地图 CCG / 世运', '行运·推运行星的角化线;清除日期即关', (
						<>
							{row('目标日期', (
								<XQDatePicker size="small" value={s.ccgDate} placeholder="选择日期" allowClear
									onChange={(m) => this.changeCcg({ ccgDate: m })} style={{ width: 176 }} />
							))}
							{s.ccgDate ? row('推运口径', seg(s.ccgMix, [
								{ value: 'mixed', label: '混合' }, { value: 'transit', label: '全行运' }, { value: 'progressed', label: '全二推' },
							], (v) => this.changeCcg({ ccgMix: v }))) : null}
							{s.ccgDate ? row('时间轴', (
								<XQButton size="small" onClick={this.toggleCcgPlay}>{s.ccgPlay ? <><XQIcon name="pause" /> 暂停</> : <><XQIcon name="play" /> 播放(每月步进)</>}</XQButton>
							)) : null}
							{row('世运事件', (
								<XQSelect size="small" value="" onChange={this.pickMundane} dropdownMatchSelectWidth={false} style={{ width: 176 }}>
									<XQSelect.Option value="">选择事件…</XQSelect.Option>
									{MUNDANE_EVENTS.map(([v, cn]) => (<XQSelect.Option key={v} value={v}>{cn}</XQSelect.Option>))}
								</XQSelect>
							))}
						</>
					))}
					{sec('关系盘', 'B 盘时地缺省与 A 相同', (
						<>
							{row('模式', seg(s.relMode, [
								{ value: '', label: '关' }, { value: 'davison', label: '戴维森' }, { value: 'composite', label: '合盘' }, { value: 'synastry', label: '叠加' },
							], (v) => this.changeRel({ relMode: v })))}
							{s.relMode ? row('B 盘生日', (
								<XQDatePicker size="small" value={s.relDate} placeholder="选择日期" allowClear
									onChange={(m) => this.changeRel({ relDate: m })} style={{ width: 176 }} />
							)) : null}
							{s.relMode ? row('B 盘时刻', (
								<Input size="small" value={s.relTime} placeholder="HH:mm:ss" style={{ width: 120 }}
									onChange={(e) => this.setState({ relTime: e.target.value })}
									onBlur={() => this.requestAcg(this.genParams())} />
							)) : null}
							{s.relMode ? row('B 盘经纬', (
								<Input size="small" value={s.relPos} placeholder="如 40n43 74w00" style={{ width: 176 }}
									onChange={(e) => this.setState({ relPos: e.target.value })}
									onBlur={() => this.requestAcg(this.genParams())} />
							)) : null}
							{s.relMode ? row('B 盘时区', (
								<Input size="small" value={s.relZone} placeholder="留空=按 B 盘经纬推断" title="格式 +HH:MM(如 -05:00);留空则按 B 盘经纬与生日推断(含夏令时),无经纬时随 A 盘" style={{ width: 176 }}
									onChange={(e) => this.setState({ relZone: e.target.value })}
									onBlur={() => this.requestAcg(this.genParams())} />
							)) : null}
							{s.relMode === 'synastry' ? row('关系交叉 / 派状', (
								<XQSwitch size="small" checked={s.showRelCross} onChange={() => this.setState({ showRelCross: !s.showRelCross })} />
							)) : null}
						</>
					))}
				</XQDrawer>

				<AcgPointPanel
					open={s.pointOpen}
					loading={s.pointLoading}
					report={s.pointReport}
					onClose={this.closePoint}
				/>
				<AcgReferencePanel
					open={s.refOpen}
					activeLines={Array.from(s.linesSet)}
					planets={s.acgData && s.acgData.planets}
					onClose={() => this.setState({ refOpen: false })}
				/>
			</div>
		);
	}
}

export default AstroAcg;
