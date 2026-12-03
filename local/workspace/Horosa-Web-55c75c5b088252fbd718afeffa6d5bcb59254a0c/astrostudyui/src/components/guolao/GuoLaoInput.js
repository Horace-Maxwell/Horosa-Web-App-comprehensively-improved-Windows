import { Component } from 'react';
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { safeLocalStorageSet } from '../../utils/safeStorage';
import {convertLatToStr, convertLonToStr} from '../astro/AstroHelper';
import { dstAwareZoneAt } from '../../utils/timezone';
import { geoNameFieldPatch } from '../../utils/geoName';
import DateTime from '../comp/DateTime';
import SpaceTimePanel from '../comp/SpaceTimePanel';
import * as SZConst from '../suzhan/SZConst';
import * as AstroConst from '../../constants/AstroConst';

import { zeriLockProps } from '../../divination/zeri/zeriPageCalibre';
import { XQSelect as Select, XQToggle, XQModal, XQSideSection, XQCheckbox, XQInputNumber, XQRadio } from '../xq-ui';
import { sideSectionIcon } from '../../constants/sideSectionIcons';
import { MOIRA_PLANET_DEFS, MOIRA_ASPECT_DEFS, MOIRA_BIRTH_GOD_ORDER, MOIRA_TRANSIT_GOD_ORDER } from './GuoLaoMoiraWheel';
import { parseMagneticDms, formatMagneticDms } from './electionGeomag';
import GuoLaoStarSectDoc from './GuoLaoStarSectDoc';
import { guolaoPlanetaryHourMethod } from './main/params';
import { GUOLAO_ASC_SETTINGS, ASC_RA_MODE_OPTIONS, normalizeAscRaMode } from '../../utils/ascRaMode';

// 恒星岁差下拉:盘上空档、按本机记住的那档起盘时,如实显示「随本机（档名）」(此前直接显示那档的名字,看不出是空档跟本机)
export const GUOLAO_AYAN_FOLLOW_LOCAL = '__follow_local__';
export function guolaoAyanamsaSelectValue(fields){
	const f = fields && fields.guolaoAyanamsa;
	const own = f && f.value !== undefined && f.value !== null && `${f.value}` !== '';
	if(own){ return `${f.value}`; }
	return resolveGuolaoAyanamsa(fields) ? GUOLAO_AYAN_FOLLOW_LOCAL : '';
}
function guolaoAyanamsaLabel(v){
	const o = (AstroConst.INDIA_AYANAMSA_OPTIONS || []).find((x)=>`${x.value}` === `${v}`);
	return o ? o.label : `${v}`;
}
import XQIcon from '../xq-icons';
import { GUOLAO_ALL_ASPECTS, GUOLAO_CHART_STYLE_CLASSIC, GUOLAO_CHART_STYLE_MOIRA, GUOLAO_CHART_STYLE_PICK, GUOLAO_CHART_STYLE_QIZHENG, GUOLAO_NODE_MODE_NORTH_KETU, GUOLAO_NODE_MODE_NORTH_RAHU, getStoredGuolaoLifeMode, getStoredGuolaoNodeMode, setStoredGuolaoAyanamsa, resolveGuolaoAyanamsa, getStoredGuolaoTrueSolarTime, setStoredGuolaoTrueSolarTime, getStoredGuolaoNodeType, setStoredGuolaoNodeType, getStoredGuolaoLilithType, setStoredGuolaoLilithType, getStoredGuolaoBodyMode, setStoredGuolaoBodyMode, getStoredGuolaoTuibianMethod, setStoredGuolaoTuibianMethod, getStoredGuolaoGufaPrecess, setStoredGuolaoGufaPrecess, getStoredGuolaoEqTropicalAnchor, setStoredGuolaoEqTropicalAnchor, setStoredGuolaoLifeMode, setStoredGuolaoSu28Mode, GUOLAO_DEFAULT_SU28_MODE, GUOLAO_SCHOOL_PRESETS, matchSchoolPreset, normalizeGuolaoLifeMode, normalizeGuolaoNodeMode, } from './GuoLaoChartStyle';
import { SU28_MODE_GROUPS, TUIBIAN_METHOD_OPTIONS, GUFA_PRECESS_OPTIONS, EQ_TROPICAL_ANCHOR_OPTIONS, TRUE_SOLAR_TIME_OPTIONS, NODE_TYPE_OPTIONS, LILITH_TYPE_OPTIONS, BODY_MODE_OPTIONS, LIFE_MODE_OPTIONS, LIFE_MASTER_MODE_OPTIONS, MINOR_LIMIT_TYPE_OPTIONS, TONGXIAN_BASE_OPTIONS, SCHOOL_PRESET_OPTIONS, LIFE_CUSTOM_ZHI_OPTIONS, BODY_CUSTOM_ZHI_OPTIONS, HSYS_OPTIONS } from './guolaoData';
import IsoDateTimeField from '../comp/IsoDateTimeField';   // 日期 / 时刻走全站时间组件(不用系统原生日期框)

// 古宿岁差(用制 6)显示取值单源:字段值存在(含 0 / '0')即为权威,只有缺省才回落全局仓。
export function gufaPrecessDisplayValue(fields){
	const f = fields && fields.guolaoGufaPrecess;
	const v = f && f.value !== undefined ? f.value : undefined;
	if(v === undefined || v === null || v === ''){ return getStoredGuolaoGufaPrecess(); }
	return v;
}

const {Option, OptGroup} = Select;

// 赤仪(按赤经置宿)的宿度制取值:与宿度制下拉同源(SU28_MODE_GROUPS 的「赤仪」组)
const GUOLAO_EQUATORIAL_SU28_MODES = ((SU28_MODE_GROUPS.find((g)=>`${g.header}`.indexOf('赤仪') === 0) || {}).options || []).map((o)=>Number(o.value));

class GuoLaoInput extends Component{
	
	constructor(props) {
		super(props);

		this.state = {
			displayFilterOpen: false,
			// 赤仪上升取法:上次亲手选的,没存过 = 改进(真赤经)
			ascRaMode: normalizeAscRaMode(GUOLAO_ASC_SETTINGS.load().ascRaMode),
		};
		this.onAscRaModeChange = this.onAscRaModeChange.bind(this);

        this.tmHook = {
            getValue: null,
        }

		this.onTimeChanged = this.onTimeChanged.bind(this);
		this.changeGeo = this.changeGeo.bind(this);
		this.onGenderChange = this.onGenderChange.bind(this);
		this.onDoubingSu28Change = this.onDoubingSu28Change.bind(this);
		this.onChartShapeChange = this.onChartShapeChange.bind(this);
		this.onChartStyleChange = this.onChartStyleChange.bind(this);
		this.onLifeModeChange = this.onLifeModeChange.bind(this);
		this.onNodeModeChange = this.onNodeModeChange.bind(this);
		this.onAyanamsaChange = this.onAyanamsaChange.bind(this);
		this.onTrueSolarTimeChange = this.onTrueSolarTimeChange.bind(this);
		this.onNodeTypeChange = this.onNodeTypeChange.bind(this);
		this.onLilithTypeChange = this.onLilithTypeChange.bind(this);
		this.onBodyModeChange = this.onBodyModeChange.bind(this);
		this.onTuibianMethodChange = this.onTuibianMethodChange.bind(this);
		this.onGufaPrecessChange = this.onGufaPrecessChange.bind(this);
		this.onEqTropicalAnchorChange = this.onEqTropicalAnchorChange.bind(this);
		this.onMoiraTransitTimeChanged = this.onMoiraTransitTimeChanged.bind(this);
		this.onMoiraTransitGodsToggle = this.onMoiraTransitGodsToggle.bind(this);
		this.onEngineModeChange = this.onEngineModeChange.bind(this);
		this.onKinastroOptionChange = this.onKinastroOptionChange.bind(this);
		this.onDisplayToggle = this.onDisplayToggle.bind(this);
		this.toggleAspect = this.toggleAspect.bind(this);
	}

	// [horosa_guolao_render_slice_v1] 重输入面板 sCU(照 SanShiUnitedMain/BaZi 既有范式):
	// 全 props 机械浅比(函数型视为恒等,开关 horosa.perf.chartSCU 关=恒重渲旧行为),
	// state 引用变照常重渲(setState 恒换引用)。宿主 moiraTransitLoading 等无关抖动不再整树白跑左栏。
	shouldComponentUpdate(nextProps, nextState){
		if(nextState !== this.state){ return true; }
		return !wrapperPropsEqual(this.props, nextProps);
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

	onDoubingSu28Change(val){
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				doubingSu28: {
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

	// 写本机保存值(七政仓 / 宿盘盘形)只归七政主页:择日内嵌实例(宿主传 persistPrefs={false})的改动只进宿主覆盖层,
	// 否则择日里的工作口径会变成七政页 / 宿占页的偏好(新盘播种、空岁差字段读仓都会带上)。缺省 = 写(主页零回归)。
	persistsPrefs(){
		return this.props.persistPrefs !== false;
	}

	onAscRaModeChange(val){
		const mode = normalizeAscRaMode(val);
		// 只有七政主页显示这个下拉;防御起见择日内嵌实例也不落盘
		if(this.persistsPrefs()){ GUOLAO_ASC_SETTINGS.save({ ascRaMode: mode }); }
		this.setState({ ascRaMode: mode });
		if(this.props.onAscRaModeChange){ this.props.onAscRaModeChange(mode); }
	}

	onChartShapeChange(val){
		if(this.persistsPrefs()){
			SZConst.SZChart.shape = val;
			safeLocalStorageSet('suzhanChartShape', val);
		}
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				szshape: {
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

	onChartStyleChange(val){
		if(this.props.onChartStyleChange){
			this.props.onChartStyleChange(val);
		}
	}

	onLifeModeChange(val){
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				guolaoLifeMode: {
					value: normalizeGuolaoLifeMode(val),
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

	onNodeModeChange(val){
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				guolaoNodeMode: {
					value: normalizeGuolaoNodeMode(val),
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

	onAyanamsaChange(val){
		if(val === GUOLAO_AYAN_FOLLOW_LOCAL){ return; }   // 「随本机」是空档的如实标签,不是一档
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			if(this.persistsPrefs()){ setStoredGuolaoAyanamsa(val); }
			this.props.onFieldsChange({
				guolaoAyanamsa: { value: val || '' },
				date: { value: dt.clone() },
				time: { value: dt.clone() },
				ad: { value: dt.ad },
				zone: { value: dt.zone },
			});
		}
	}

	// G6/G10/G11 起盘类参数:变更须重排盘(带 date/time/ad/zone 触发后端重取,同 onAyanamsaChange)。
	onGuolaoParamChange(fieldKey, val, setter){
		if(this.props.onFieldsChange){
			const dt = this.tmHook.getValue().value;
			if(setter && this.persistsPrefs()){ setter(val); }
			const patch = { date: { value: dt.clone() }, time: { value: dt.clone() }, ad: { value: dt.ad }, zone: { value: dt.zone } };
			patch[fieldKey] = { value: val };
			this.props.onFieldsChange(patch);
		}
	}

	onTrueSolarTimeChange(val){
		this.onGuolaoParamChange('guolaoTrueSolarTime', val, setStoredGuolaoTrueSolarTime);
	}

	onNodeTypeChange(val){
		this.onGuolaoParamChange('guolaoNodeType', val, setStoredGuolaoNodeType);
	}

	onLilithTypeChange(val){
		this.onGuolaoParamChange('guolaoLilithType', val, setStoredGuolaoLilithType);
	}

	onBodyModeChange(val){
		this.onGuolaoParamChange('guolaoBodyMode', val, setStoredGuolaoBodyMode);
	}

	// WP-D 授时历古法(用制 6)子选项:推变法 + 古宿岁差,变更须重排盘(同 onBodyModeChange 起盘类)。
	onTuibianMethodChange(val){
		this.onGuolaoParamChange('guolaoTuibianMethod', val, setStoredGuolaoTuibianMethod);
	}

	onGufaPrecessChange(val){
		this.onGuolaoParamChange('guolaoGufaPrecess', val, setStoredGuolaoGufaPrecess);
	}

	// 额外档 赤道回归制(用制 7)锚点:牛前冬至/春分壁2.3,变更须重排盘。
	onEqTropicalAnchorChange(val){
		this.onGuolaoParamChange('guolaoEqTropicalAnchor', val, setStoredGuolaoEqTropicalAnchor);
	}

	// 类B 显示偏好的下拉(命主取法/行运法):写 guolaoDisplay,纯前端即时联动,不重取后端。
	onGuolaoDisplaySelect(key, val){
		if(this.props.onGuolaoDisplayChange){
			this.props.onGuolaoDisplayChange({[key]: val});
		}
	}

	// G34 流派预设一键:批量套 类A fields(单帧重排)+ 类B display(即时);选后回 custom 可微调。
	onSchoolPresetChange(preset){
		const p = GUOLAO_SCHOOL_PRESETS[preset];
		if(!p || !this.props.onFieldsChange){ return; }
		const f = p.fields || {};
		const setters = {
			guolaoLifeMode: setStoredGuolaoLifeMode, guolaoBodyMode: setStoredGuolaoBodyMode,
			guolaoTrueSolarTime: setStoredGuolaoTrueSolarTime, guolaoNodeType: setStoredGuolaoNodeType,
			doubingSu28: setStoredGuolaoSu28Mode,
		};
		if(this.persistsPrefs()){
			Object.keys(f).forEach((k)=>{ if(setters[k]){ setters[k](f[k]); } });
		}
		const dt = this.tmHook.getValue().value;
		const patch = { date: { value: dt.clone() }, time: { value: dt.clone() }, ad: { value: dt.ad }, zone: { value: dt.zone } };
		Object.keys(f).forEach((k)=>{ patch[k] = { value: f[k] }; });
		this.props.onFieldsChange(patch);
		if(p.display && this.props.onGuolaoDisplayChange){ this.props.onGuolaoDisplayChange(p.display); }
	}

	// G34 流派预设「当前值」纯派生:解析当前 fields(类A,缺则回退存储默认)+ display(类B),交给纯函数
	// matchSchoolPreset 匹配。选后即显所选流派(命中);任一相关开关被微调 → 不再吻合 → 诚实回落「自定」。
	// 匹配逻辑抽成 GuoLaoChartStyle.matchSchoolPreset(纯函数,单一真值源 + jest 守卫)。
	schoolPresetValue(){
		const fields = this.props.fields || {};
		const fv = (key, fallback)=>{
			const f = fields[key];
			return (f && f.value !== undefined && f.value !== null) ? f.value : fallback;
		};
		return matchSchoolPreset({
			guolaoLifeMode: fv('guolaoLifeMode', getStoredGuolaoLifeMode()),
			guolaoBodyMode: fv('guolaoBodyMode', getStoredGuolaoBodyMode()),
			guolaoTrueSolarTime: fv('guolaoTrueSolarTime', getStoredGuolaoTrueSolarTime()),
			guolaoNodeType: fv('guolaoNodeType', getStoredGuolaoNodeType()),
			doubingSu28: fv('doubingSu28', GUOLAO_DEFAULT_SU28_MODE),
		}, this.props.guolaoDisplay || {});
	}

	onMoiraTransitTimeChanged(value){
		if(this.props.onMoiraTransitTimeChange){
			this.props.onMoiraTransitTimeChange(value);
		}
	}

	onMoiraTransitGodsToggle(){
		if(this.props.onMoiraTransitGodsVisibleChange){
			this.props.onMoiraTransitGodsVisibleChange(!this.props.showMoiraTransitGods);
		}
	}

	onEngineModeChange(val){
		if(this.props.onEngineModeChange){
			this.props.onEngineModeChange(val);
		}
	}

	onKinastroOptionChange(key, value){
		if(this.props.onKinastroOptionChange){
			this.props.onKinastroOptionChange(key, value);
		}
	}

	onElectionChange(patch){
		if(this.props.onGuolaoElectionChange){
			this.props.onGuolaoElectionChange(patch);
		}
	}

	onDisplayToggle(key){
		if(this.props.onGuolaoDisplayChange){
			const cur = this.props.guolaoDisplay || {};
			this.props.onGuolaoDisplayChange({[key]: !cur[key]});
		}
	}

	// 星曜可见性(对照 Moira PlanetDialog):pill 亮=显示;存隐藏名单,空=全显(默认零变化)。
	togglePlanetHidden(label){
		if(!this.props.onGuolaoDisplayChange){
			return;
		}
		const cur = (this.props.guolaoDisplay && this.props.guolaoDisplay.hiddenPlanets) || [];
		const next = cur.indexOf(label) >= 0 ? cur.filter((x)=>x !== label) : cur.concat([label]);
		this.props.onGuolaoDisplayChange({ hiddenPlanets: next });
	}

	// 神煞筛选(对照 Moira 神煞开关):Checkbox 勾=显示;落盘存隐藏名单。
	// 本命/流年独立名单(listKey=hiddenGodsBirth|hiddenGodsTransit),互不影响。
	setGodsVisible(listKey, order, visibleList){
		if(!this.props.onGuolaoDisplayChange){
			return;
		}
		const cur = (this.props.guolaoDisplay && this.props.guolaoDisplay[listKey]) || [];
		const others = cur.filter((g)=>order.indexOf(g) < 0);
		const hiddenInOrder = order.filter((g)=>visibleList.indexOf(g) < 0);
		this.props.onGuolaoDisplayChange({ [listKey]: others.concat(hiddenInOrder) });
	}

	// 每相位容许度(对照 Moira AspectDialog):清空回内置默认。
	setAspectOrb(key, val){
		if(!this.props.onGuolaoDisplayChange){
			return;
		}
		const cur = { ...((this.props.guolaoDisplay && this.props.guolaoDisplay.aspectOrbs) || {}) };
		const num = Number(val);
		if(val === null || val === undefined || val === '' || !Number.isFinite(num)){
			delete cur[key];
		}else{
			cur[key] = Math.max(0, Math.min(30, num));
		}
		this.props.onGuolaoDisplayChange({ aspectOrbs: cur });
	}

	toggleAspect(asp){
		if(!this.props.onGuolaoDisplayChange){
			return;
		}
		const cur = (this.props.guolaoDisplay && this.props.guolaoDisplay.aspects) || [];
		const next = cur.indexOf(asp) >= 0 ? cur.filter((a)=>a !== asp) : cur.concat([asp]);
		this.props.onGuolaoDisplayChange({aspects: next});
	}

	// 神煞筛选 + 相位容许度 设置弹层(信息不进快捷栏;此处是设置项,归左栏)。
	renderDisplayFilterModal(display){
		if(!this.state.displayFilterOpen){
			return null;
		}
		const orbs = display.aspectOrbs || {};
		const godSection = (title, order, listKey)=>{
			const hiddenList = display[listKey] || [];
			const visible = order.filter((g)=>hiddenList.indexOf(g) < 0);
			return (
				<div style={{marginBottom: 14}}>
					<div style={{display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6}}>
						<strong style={{fontSize: 13}}>{title}</strong>
						<a onClick={()=>this.setGodsVisible(listKey, order, order)} style={{fontSize: 12}}>全选</a>
						<a onClick={()=>this.setGodsVisible(listKey, order, [])} style={{fontSize: 12}}>清空</a>
						<a onClick={()=>this.setGodsVisible(listKey, order, order.filter((g)=>(listKey === 'hiddenGodsBirth' ? MOIRA_BIRTH_GOD_ORDER : MOIRA_TRANSIT_GOD_ORDER).indexOf(g) >= 0))} style={{fontSize: 12}}>恢复默认</a>
						<span style={{fontSize: 12, color: 'var(--horosa-muted, #8c8c8c)'}}>{visible.length}/{order.length}</span>
					</div>
					<XQCheckbox.Group
						value={visible}
						onChange={(list)=>this.setGodsVisible(listKey, order, list)}
						style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(68px, 1fr))', gap: '2px 8px'}}
					>
						{order.map((god)=>(<XQCheckbox key={god} value={god} style={{fontSize: 12, marginLeft: 0}}>{god}</XQCheckbox>))}
					</XQCheckbox.Group>
				</div>
			);
		};
		return (
			<XQModal
				visible
				title="盘面显示筛选"
				width={720}
				footer={null}
				onCancel={()=>this.setState({ displayFilterOpen: false })}
			>
				{(()=>{
					// 清单以当前盘实收字集为准(godNamePools,数据驱动);空(盘未返回)才回退固定序表。
					const pools = this.props.godNamePools || {};
					const birthList = pools.birth && pools.birth.length ? pools.birth : MOIRA_BIRTH_GOD_ORDER;
					const transitList = pools.transit && pools.transit.length ? pools.transit : MOIRA_TRANSIT_GOD_ORDER;
					return (
						<>
							{godSection(`本命神煞`, birthList, 'hiddenGodsBirth')}
							{godSection(`流年神煞`, transitList, 'hiddenGodsTransit')}
						</>
					);
				})()}
				<div style={{marginBottom: 14}}>
					<div style={{marginBottom: 6}}><strong style={{fontSize: 13}}>十神选择</strong><span style={{fontSize: 12, color: 'var(--horosa-muted, #8c8c8c)', marginLeft: 8}}>年曜十神的称谓体系（对照 Moira）</span></div>
					<XQRadio.Group
						value={display.tenGodSeq === 'alt' ? 'alt' : 'org'}
						onChange={(e)=>this.props.onGuolaoDisplayChange && this.props.onGuolaoDisplayChange({ tenGodSeq: e.target.value })}
					>
						<XQRadio value="org" style={{display: 'block', fontSize: 12, marginBottom: 2}}>天禄, 天暗, 天福, 天耗, 天荫, 天贵, 天嗣, 天刑, 天印, 天囚, 天权</XQRadio>
						<XQRadio value="alt" style={{display: 'block', fontSize: 12}}>比肩, 劫财, 食神, 伤官, 偏财, 正财, 七杀, 正官, 偏印, 正印</XQRadio>
					</XQRadio.Group>
				</div>
				<div>
					<div style={{marginBottom: 6}}><strong style={{fontSize: 13}}>相位容许度(度)</strong><span style={{fontSize: 12, color: 'var(--horosa-muted, #8c8c8c)', marginLeft: 8}}>清空=用默认</span></div>
					<div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8}}>
						{MOIRA_ASPECT_DEFS.map((sp)=>(
							<label key={sp.key} style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 12}}>
								<span style={{minWidth: 30}}>{sp.key}</span>
								<XQInputNumber
									size="small"
									min={0}
									max={30}
									step={0.5}
									value={orbs[sp.key] !== undefined ? orbs[sp.key] : sp.orb}
									onChange={(val)=>this.setAspectOrb(sp.key, val)}
								/>
							</label>
						))}
					</div>
				</div>
			</XQModal>
		);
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

		let szshape = SZConst.SZChart.shape;
		if(fields.szshape !== undefined && fields.szshape !== null &&
			fields.szshape.value !== undefined && fields.szshape.value !== null){
			szshape = fields.szshape.value;
		}
		const engineMode = this.props.engineMode === 'kinastro' ? 'kinastro' : 'horosa';
		const chartStyle = engineMode === 'kinastro'
			? GUOLAO_CHART_STYLE_QIZHENG
			: (this.props.chartStyle === GUOLAO_CHART_STYLE_PICK
				? GUOLAO_CHART_STYLE_PICK
				: (this.props.chartStyle === GUOLAO_CHART_STYLE_MOIRA ? GUOLAO_CHART_STYLE_MOIRA : GUOLAO_CHART_STYLE_CLASSIC));
		const lifeMode = fields.guolaoLifeMode && fields.guolaoLifeMode.value !== undefined && fields.guolaoLifeMode.value !== null
			? normalizeGuolaoLifeMode(fields.guolaoLifeMode.value)
			: getStoredGuolaoLifeMode();
		const nodeMode = fields.guolaoNodeMode && fields.guolaoNodeMode.value !== undefined && fields.guolaoNodeMode.value !== null
			? normalizeGuolaoNodeMode(fields.guolaoNodeMode.value)
			: getStoredGuolaoNodeMode();
		const kinOptions = this.props.kinastroOptions || {};
		const chartDateNative = fields.date && fields.date.value && fields.date.value.format ? fields.date.value.format('YYYY-MM-DD') : '';
		const kinCurrentYear = kinOptions.currentYear || new Date().getFullYear();
		const kinTransitMode = kinOptions.transitMode || 'none';
		const kinTransitDate = kinOptions.transitDate || '';
		const kinTransitTime = kinOptions.transitTime || '';
		const kinElectionalStartDate = kinOptions.electionalStartDate || chartDateNative;
		const kinElectionalCriteria = kinOptions.electionalCriteria || 'general';
		const kinElectionalDays = kinOptions.electionalDays || 30;
		const display = this.props.guolaoDisplay || {};
		const ele = this.props.electionOptions || {};
		const chartStyleField = (
			<label className="horosa-guolao-select-field">
				<span>星盘样式</span>
				<Select value={chartStyle} onChange={this.onChartStyleChange} size='small' dropdownMatchSelectWidth={false}>
					<Option value={GUOLAO_CHART_STYLE_CLASSIC}>Horosa原盘</Option>
					<Option value={GUOLAO_CHART_STYLE_MOIRA}>Moira圆盘</Option>
					<Option value={GUOLAO_CHART_STYLE_PICK}>天星择日</Option>
					{/* 存案标记恒 null:七政择日的引擎在构造 / 切换 / 载入时都钉在锁定值,没有「由存案复原」的非锁定引擎 */}
					<Option value={GUOLAO_CHART_STYLE_QIZHENG} disabled={!!zeriLockProps(this.props.zeriLocked, 'engineMode', engineMode, null).disabled} title={zeriLockProps(this.props.zeriLocked, 'engineMode', engineMode, null).title}>坚七政</Option>
				</Select>
			</label>
		);
		// 分宫制(西占宫位格/择日西占带共用 election.hsys):Moira圆盘与天星择日两样式可选,
		// 从「天星择日」卡挪入「选项」卡(用户钦定)。
		const hsysField = (chartStyle === GUOLAO_CHART_STYLE_MOIRA || chartStyle === GUOLAO_CHART_STYLE_PICK) ? (
			<label className="horosa-guolao-select-field">
				<span>分宫制</span>
				<Select value={ele.hsys} onChange={(v)=>this.onElectionChange({ hsys: v })} size='small' dropdownMatchSelectWidth={false}>
					{HSYS_OPTIONS.map(([v, l])=>(<Option key={v} value={v}>{l}</Option>))}
				</Select>
			</label>
		) : null;

		return (
			<div className="horosa-guolao-input-stack">
				<div className="horosa-side-panel-heading">
					<div>
						<div className="horosa-side-panel-title">七政设置</div>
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
				/>
				</XQSideSection>

				<XQSideSection iconName={sideSectionIcon('switches')} title="选项" storageKey="guolao.s0" className="horosa-guolao-input-section">
					{engineMode === 'kinastro' ? (
					<div className="horosa-guolao-select-grid horosa-guolao-kinastro-options">
						{/* 本页零消费(设计如此):title 说清楚,免得以为拨了会改大限。 */}
						<label className="horosa-guolao-select-field" title="果老法不分男女:本项不参与本页任何计算(落宫/大限/限度),只登记进命例资料供存档与别的技法调用">
							<span>性别</span>
							<Select value={fields.gender.value} onChange={this.onGenderChange} size='small' dropdownMatchSelectWidth={false}>
								<Option value={0}>女</Option>
								<Option value={1}>男</Option>
								<Option value={-1}>未知</Option>
							</Select>
						</label>
						{chartStyleField}
						<label className="horosa-guolao-select-field">
							<span>流时</span>
							<Select value={kinTransitMode} onChange={(val)=>this.onKinastroOptionChange('transitMode', val)} size='small' dropdownMatchSelectWidth={false}>
								<Option value="none">关闭</Option>
								<Option value="same">同刻</Option>
								<Option value="now">此刻</Option>
								<Option value="custom">自定</Option>
							</Select>
						</label>
						{kinTransitMode === 'custom' ? (
						<>
							<div className="horosa-guolao-select-field">
								<span>流时日期时间</span>
								<IsoDateTimeField date={kinTransitDate} time={kinTransitTime} placeholder="未设"
									onChange={(v)=>this.onKinastroOptionChange({ transitDate: v.date, transitTime: v.time })} />
							</div>
						</>
						) : null}
						<label className="horosa-guolao-select-field">
							<span>推运年份</span>
							<XQInputNumber
								className="horosa-guolao-mini-input"
								size="small"
								min={1}
								max={9999}
								precision={0}
								value={kinCurrentYear === '' || kinCurrentYear === null || kinCurrentYear === undefined ? null : Number(kinCurrentYear)}
								onChange={(v)=>this.onKinastroOptionChange('currentYear', v === null || v === undefined ? '' : String(v))}
							/>
						</label>
						<div className="horosa-guolao-select-field">
							<span>择日起日</span>
							<IsoDateTimeField showTime={false} date={kinElectionalStartDate} placeholder="空 = 出生日"
								onChange={(v)=>this.onKinastroOptionChange('electionalStartDate', v.date)} />
						</div>
						<label className="horosa-guolao-select-field">
							<span>择日用途</span>
							<Select value={kinElectionalCriteria} onChange={(val)=>this.onKinastroOptionChange('electionalCriteria', val)} size='small' dropdownMatchSelectWidth={false}>
								<Option value="general">通用</Option>
								<Option value="marriage">嫁娶</Option>
								<Option value="travel">出行</Option>
								<Option value="business">开市</Option>
								<Option value="moving">搬迁</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>择日天数</span>
							<XQInputNumber
								className="horosa-guolao-mini-input"
								size="small"
								min={1}
								max={60}
								precision={0}
								value={kinElectionalDays === '' || kinElectionalDays === null || kinElectionalDays === undefined ? null : Number(kinElectionalDays)}
								onChange={(v)=>this.onKinastroOptionChange('electionalDays', v === null || v === undefined ? '' : String(v))}
							/>
						</label>
						<label className="horosa-guolao-select-field">
							<span>古籍断语</span>
							<Select value={kinOptions.showZhangguo === false ? 'off' : 'on'} onChange={(val)=>this.onKinastroOptionChange('showZhangguo', val === 'on')} size='small' dropdownMatchSelectWidth={false}>
								<Option value="on">显示</Option>
								<Option value="off">隐藏</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>神煞</span>
							<Select value={kinOptions.showShensha === false ? 'off' : 'on'} onChange={(val)=>this.onKinastroOptionChange('showShensha', val === 'on')} size='small' dropdownMatchSelectWidth={false}>
								<Option value="on">显示</Option>
								<Option value="off">隐藏</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>命宫解读</span>
							<Select value={kinOptions.showMingGong === false ? 'off' : 'on'} onChange={(val)=>this.onKinastroOptionChange('showMingGong', val === 'on')} size='small' dropdownMatchSelectWidth={false}>
								<Option value="on">显示</Option>
								<Option value="off">隐藏</Option>
							</Select>
						</label>
					</div>
					) : (
					<div className="horosa-guolao-select-grid">
						{/* 同上:七政不分男女,本项只作登记。 */}
						<label className="horosa-guolao-select-field" title="果老法不分男女:本项不参与本页任何计算(落宫/大限/限度),只登记进命例资料供存档与别的技法调用">
							<span>性别</span>
							<Select value={fields.gender.value} onChange={this.onGenderChange} size='small' dropdownMatchSelectWidth={false}>
								<Option value={-1}>未知</Option>
								<Option value={0}>女</Option>
								<Option value={1}>男</Option>
							</Select>
						</label>
						{chartStyleField}
						<label className="horosa-guolao-select-field">
							<span>宿度制</span>
							<Select value={fields.doubingSu28.value} onChange={this.onDoubingSu28Change} size='small' dropdownMatchSelectWidth={false}>
								{SU28_MODE_GROUPS.map((g)=>(
									<OptGroup key={g.header} label={g.header}>
										{g.options.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
									</OptGroup>
								))}
							</Select>
						</label>
						{/* 上升取法只在赤仪(按赤经置宿)时起作用:黄仪各环取黄经,不读上升赤经。择日内嵌的七政盘跟随七政页的设置,不显示 */}
						{GUOLAO_EQUATORIAL_SU28_MODES.indexOf(Number(fields.doubingSu28.value)) >= 0 && this.persistsPrefs() ? (
							<label className="horosa-guolao-select-field" title="上升取法:改进 = 上升点真赤经,与行星、宫头同一坐标;经典 = 旧版取的东点黄经">
								<span>上升取法</span>
								<Select value={this.state.ascRaMode} onChange={this.onAscRaModeChange} size='small' dropdownMatchSelectWidth={false}>
									{ASC_RA_MODE_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
								</Select>
							</label>
						) : null}
						<label className="horosa-guolao-select-field">
							<span>命度</span>
							<Select value={lifeMode} onChange={this.onLifeModeChange} size='small' dropdownMatchSelectWidth={false}>
								{LIFE_MODE_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
								{LIFE_CUSTOM_ZHI_OPTIONS.map((o)=>(<Option key={`lc-${o.value}`} value={o.value}>{o.label}</Option>))}
							</Select>
						</label>
						{chartStyle === GUOLAO_CHART_STYLE_CLASSIC ? (
							<label className="horosa-guolao-select-field">
								<span>盘式</span>
								<Select value={szshape} onChange={this.onChartShapeChange} size='small' dropdownMatchSelectWidth={false}>
									<Option value={SZConst.SZChart_Circle}>圆形盘</Option>
									<Option value={SZConst.SZChart_Square}>方形盘</Option>
								</Select>
							</label>
						) : null}
						<label className="horosa-guolao-select-field">
							<span>罗计</span>
							<Select value={nodeMode} onChange={this.onNodeModeChange} size='small' dropdownMatchSelectWidth={false}>
								<Option value={GUOLAO_NODE_MODE_NORTH_KETU}>北计南罗</Option>
								<Option value={GUOLAO_NODE_MODE_NORTH_RAHU}>北罗南计</Option>
							</Select>
						</label>
						{Number(fields.doubingSu28.value) === 4 ? (
							<label className="horosa-guolao-select-field">
								<span>恒星岁差</span>
								{/* 显示与起盘同一判据(resolveGuolaoAyanamsa):七政页盘上没选时按本机记住的那档算,如实标「随本机（档名）」;择日内嵌的盘空档即郑式 */}
								<Select value={guolaoAyanamsaSelectValue(fields)} onChange={this.onAyanamsaChange} size='small' dropdownMatchSelectWidth={false}>
									{guolaoAyanamsaSelectValue(fields) === GUOLAO_AYAN_FOLLOW_LOCAL ? (
										<Option value={GUOLAO_AYAN_FOLLOW_LOCAL}>{`随本机（${guolaoAyanamsaLabel(resolveGuolaoAyanamsa(fields))}）`}</Option>
									) : null}
									<Option value="">郑式(默认)</Option>
									{(AstroConst.INDIA_AYANAMSA_OPTIONS || []).map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
								</Select>
							</label>
						) : null}
						{Number(fields.doubingSu28.value) === 6 ? (
							<label className="horosa-guolao-select-field">
								<span>推变法</span>
								<Select value={(fields.guolaoTuibianMethod && fields.guolaoTuibianMethod.value) || getStoredGuolaoTuibianMethod()} onChange={this.onTuibianMethodChange} size='small' dropdownMatchSelectWidth={false}>
									{TUIBIAN_METHOD_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
								</Select>
							</label>
						) : null}
						{Number(fields.doubingSu28.value) === 6 ? (
							<label className="horosa-guolao-select-field">
								<span>古宿岁差</span>
								{/* `||` 把字段值 0(钉死元时)当假值回落全局 → 存了 0 的盘在全局为 1 时显示「随岁差」,
								    与 Q-109 修好的计算口径正相反。判据改「字段有值就用字段值」(空/未定义才回落全局)。 */}
								<Select value={Number(gufaPrecessDisplayValue(fields))} onChange={this.onGufaPrecessChange} size='small' dropdownMatchSelectWidth={false}>
									{GUFA_PRECESS_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
								</Select>
							</label>
						) : null}
						{Number(fields.doubingSu28.value) === 7 || Number(fields.doubingSu28.value) === 8 ? (
							<label className="horosa-guolao-select-field">
								<span>回归锚点</span>
								<Select value={(fields.guolaoEqTropicalAnchor && fields.guolaoEqTropicalAnchor.value) || getStoredGuolaoEqTropicalAnchor()} onChange={this.onEqTropicalAnchorChange} size='small' dropdownMatchSelectWidth={false}>
									{EQ_TROPICAL_ANCHOR_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
								</Select>
							</label>
						) : null}
						<label className="horosa-guolao-select-field" title={guolaoPlanetaryHourMethod(fields) === 'sunrise'
							? '行星时制式是「日出起算 · 等长时」:出生与日出同加太阳时偏移、差值不变,真太阳时 / 平太阳时 / 钟表时三档结果相同,故置灰;到星盘设置把「行星时制式」改成昼夜不等时或廿四时等分后,这一项才生效'
							: '按星盘设置里的「行星时制式」取行星时;太阳时校正改变出生所落的时,三档结果会不同'}>
							<span>报时星</span>
							<Select value={(fields.guolaoTrueSolarTime && fields.guolaoTrueSolarTime.value) || getStoredGuolaoTrueSolarTime()} optionLabelProp="label" onChange={this.onTrueSolarTimeChange} size='small' dropdownMatchSelectWidth={false} disabled={guolaoPlanetaryHourMethod(fields) === 'sunrise'}>
								{TRUE_SOLAR_TIME_OPTIONS.map((o)=>(<Option key={o.value} value={o.value} label={o.short || o.label}>{o.label}</Option>))}
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>罗计取法</span>
							<Select value={(fields.guolaoNodeType && fields.guolaoNodeType.value) || getStoredGuolaoNodeType()} onChange={this.onNodeTypeChange} size='small' dropdownMatchSelectWidth={false}>
								{NODE_TYPE_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>月孛取法</span>
							<Select value={(fields.guolaoLilithType && fields.guolaoLilithType.value) || getStoredGuolaoLilithType()} onChange={this.onLilithTypeChange} size='small' dropdownMatchSelectWidth={false}>
								{LILITH_TYPE_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>身宫法</span>
							<Select value={(fields.guolaoBodyMode && fields.guolaoBodyMode.value) || getStoredGuolaoBodyMode()} onChange={this.onBodyModeChange} size='small' dropdownMatchSelectWidth={false}>
								{BODY_MODE_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
								{BODY_CUSTOM_ZHI_OPTIONS.map((o)=>(<Option key={`bc-${o.value}`} value={o.value}>{o.label}</Option>))}
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>命主取法</span>
							<Select value={display.lifeMasterMode || 'gong'} onChange={(v)=>this.onGuolaoDisplaySelect('lifeMasterMode', v)} size='small' dropdownMatchSelectWidth={false}>
								{LIFE_MASTER_MODE_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>行运法</span>
							<Select value={display.minorLimitType || ''} onChange={(v)=>this.onGuolaoDisplaySelect('minorLimitType', v)} size='small' dropdownMatchSelectWidth={false}>
								<Option value="">古度限度法(默认)</Option>
								{MINOR_LIMIT_TYPE_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
							</Select>
						</label>
						{display.minorLimitType === 'tong' ? (
							<label className="horosa-guolao-select-field">
								<span>童限基数</span>
								<Select value={display.tongxianBase || 'tong10'} onChange={(v)=>this.onGuolaoDisplaySelect('tongxianBase', v)} size='small' dropdownMatchSelectWidth={false}>
									{TONGXIAN_BASE_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
								</Select>
							</label>
						) : null}
						<label className="horosa-guolao-select-field">
							<span>定童限</span>
							<Select value={Number(display.limitChildBase) === 10 ? 10 : 9} onChange={(v)=>this.onGuolaoDisplaySelect('limitChildBase', v)} size='small' dropdownMatchSelectWidth={false}>
								<Option value={9}>九年起(默认)</Option>
								<Option value={10}>十年起</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>大限年界</span>
							<Select value={display.limitYearBoundary || 'gregorian'} optionLabelProp="label" onChange={(v)=>this.onGuolaoDisplaySelect('limitYearBoundary', v)} size='small' dropdownMatchSelectWidth={false}>
								<Option value="gregorian" label="公历元旦(默认)">公历元旦(Moira默认)</Option>
								<Option value="lichun" label="立春起">立春起</Option>
								<Option value="dongzhi" label="冬至起">冬至起</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>流派预设</span>
							{/* 「自定」不是一个可套用的档,而是「当前开关组合不等于任何预设」的状态显示:
							    此前它照常出现在列表里、点了却什么都不发生(onChange 直接忽略)。改为置灰只读 + title 说明,
							    并给整个下拉一个「怎么回到自定」的提示(逐项微调即回落)。 */}
							<Select value={this.schoolPresetValue()} optionLabelProp="label" onChange={(v)=>{ if(v !== 'custom'){ this.onSchoolPresetChange(v); } }} size='small' dropdownMatchSelectWidth={false}
								title="选一派=一键套该派开关组合;「自定」是状态显示(当前组合不合任何一派),不能直接选——微调下方任一相关开关即回落自定">
								{SCHOOL_PRESET_OPTIONS.map((o)=>(
									<Option key={o.value} value={o.value} disabled={o.value === 'custom'} label={o.value === 'custom' ? '自定' : o.label}
										title={o.value === 'custom' ? '状态显示:当前开关组合不等于任何预设;微调任一相关开关即回此态' : undefined}>
										{o.value === 'custom' ? '自定（当前组合，非预设）' : o.label}
									</Option>
								))}
							</Select>
						</label>
						{hsysField}
					</div>
					)}
				</XQSideSection>

				{engineMode !== 'kinastro' && (chartStyle === GUOLAO_CHART_STYLE_MOIRA || chartStyle === GUOLAO_CHART_STYLE_PICK) ? (
					<XQSideSection iconName={sideSectionIcon('time')} title={chartStyle === GUOLAO_CHART_STYLE_PICK ? '天星择日动盘' : 'Moira流年'} storageKey="guolao.s1" className="horosa-guolao-input-section horosa-guolao-moira-transit-section">
						<SpaceTimePanel
							className="horosa-guolao-moira-transit-time"
							value={this.props.moiraTransitTime}
							timeText={this.props.moiraTransitTime ? this.props.moiraTransitTime.format('YYYY-MM-DD HH:mm:ss') : ''}
							onTimeChange={this.onMoiraTransitTimeChanged}
							showLocation={false}
							needZone={false}
						/>

					</XQSideSection>
				) : null}
				{engineMode !== 'kinastro' && chartStyle === GUOLAO_CHART_STYLE_PICK ? (
					<XQSideSection iconName={sideSectionIcon('target')} title="天星择日" storageKey="guolao.s2" className="horosa-guolao-input-section">
						<div className="horosa-guolao-election-grid">
						<label className="horosa-guolao-select-field">
							<span>动盘选择</span>
							<Select value={ele.dynMode} onChange={(v)=>this.onElectionChange({ dynMode: v })} size='small' dropdownMatchSelectWidth={false}>
								<Option value="horizon">地平动盘</Option>
								<Option value="quick">黄道动盘</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>度数显示</span>
							<Select value={ele.degreeDisplay} onChange={(v)=>this.onElectionChange({ degreeDisplay: v })} size='small' dropdownMatchSelectWidth={false}>
								<Option value="mountain">二十四山</Option>
								<Option value="zodiac">十二宫</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>子正</span>
							<Select value={ele.ziZheng} onChange={(v)=>this.onElectionChange({ ziZheng: v })} size='small' dropdownMatchSelectWidth={false}>
								<Option value="true">正北</Option>
								<Option value="magnetic">磁北</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>二十四山盘</span>
							<Select value={ele.plate} onChange={(v)=>this.onElectionChange({ plate: v })} size='small' dropdownMatchSelectWidth={false}>
								<Option value="tian">天盘</Option>
								<Option value="di">地盘</Option>
								<Option value="ren">人盘</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>山五行</span>
							<Select value={ele.wuxing} onChange={(v)=>this.onElectionChange({ wuxing: v })} size='small' dropdownMatchSelectWidth={false}>
								<Option value="main">正体五行</Option>
								<Option value="combo">化合五行</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>立命时刻</span>
							<Select value={this.props.eleLifeMode || 'sunrise'} onChange={(v)=>{ if(this.props.onEleLifeModeChange){ this.props.onEleLifeModeChange(v); } }} size='small' dropdownMatchSelectWidth={false}>
								<Option value="sunrise">日出立命</Option>
								<Option value="noon">正午立命</Option>
								<Option value="sunset">日落立命</Option>
							</Select>
						</label>
						<label className="horosa-guolao-select-field">
							<span>座山度数</span>
							<XQInputNumber size="small" min={0} max={359.99} step={0.5} value={ele.zuoShanDeg} onChange={(v)=>this.onElectionChange({ zuoShanDeg: Number(v) || 0 })} />
						</label>
						</div>
						<div className="horosa-guolao-toggle-grid">
							<XQToggle size="small" iconName="sideSwitch" active={ele.alignNorth !== false} onClick={()=>this.onElectionChange({ alignNorth: !(ele.alignNorth !== false) })}>子正在下</XQToggle>
							<XQToggle size="small" iconName="sideSwitch" active={ele.adjNorth !== false} onClick={()=>this.onElectionChange({ adjNorth: !(ele.adjNorth !== false) })}>自动磁偏</XQToggle>
						</div>
						<label className="horosa-guolao-select-field">
							<span>磁北度数</span>
							{ele.adjNorth !== false ? (
								<span style={{fontSize: 12, color: 'var(--horosa-text-soft, #c8c0b2)'}}>
									{formatMagneticDms(this.props.electionDeclination || 0)}（WMM 自动{this.props.electionDeclOutOfRange ? '·超模型年限' : ''}）
								</span>
							) : (
								<input
									style={{width: 110, fontSize: 12, padding: '2px 6px', background: 'transparent', color: 'inherit', border: '1px solid var(--horosa-border-soft, rgba(231,189,117,0.25))', borderRadius: 4}}
									defaultValue={formatMagneticDms(ele.magShiftManual || 0)}
									placeholder="0E00'00"
									onBlur={(e)=>{ const v = parseMagneticDms(e.target.value); if(v !== null){ this.onElectionChange({ magShiftManual: v }); } }}
								/>
							)}
						</label>
					</XQSideSection>
				) : null}
				{engineMode !== 'kinastro' && (chartStyle === GUOLAO_CHART_STYLE_MOIRA || chartStyle === GUOLAO_CHART_STYLE_PICK) ? (
					<XQSideSection iconName={sideSectionIcon('display')} title="显示" storageKey="guolao.s3" className="horosa-guolao-input-section">
						{/* 天星择日(PICK)盘不绘相位网 → 隐藏相位类型药丸,避免死开关观感;Moira圆盘正常显示。 */}
						{chartStyle !== GUOLAO_CHART_STYLE_PICK ? (
						<div style={{display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8}}>
							{GUOLAO_ALL_ASPECTS.map((asp)=>{
								const on = (display.aspects || []).indexOf(asp) >= 0;
								return (
									<button
										type="button"
										key={asp}
										onClick={()=>this.toggleAspect(asp)}
										aria-pressed={on}
										style={{
											padding: '2px 9px',
											borderRadius: 999,
											cursor: 'pointer',
											fontSize: 12,
											lineHeight: '18px',
											border: on ? '1px solid var(--horosa-astro-gold, #e7bd75)' : '1px solid var(--horosa-border-soft, rgba(231,189,117,0.2))',
											// 选中 = 浅金底 + 金字(全站选中态同一套;此前实心金底配深字,亮色下对比度只有 3.8:1,低于 WCAG 1.4.3 的 4.5:1)
											background: on ? 'var(--horosa-accent-soft)' : 'transparent',
											color: on ? 'var(--horosa-accent-strong)' : 'var(--horosa-text-soft, #c8c0b2)',
										}}
									>{asp}</button>
								);
							})}
						</div>
						) : null}
						<div style={{display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8}}>
							{MOIRA_PLANET_DEFS.map((def)=>{
								const hidden = ((display.hiddenPlanets || []).indexOf(def.label) >= 0);
								return (
									<button
										type="button"
										key={`pl-${def.label}`}
										onClick={()=>this.togglePlanetHidden(def.label)}
										aria-pressed={!hidden}
										title={hidden ? `显示${def.label}` : `隐藏${def.label}(连带不参与相位连线)`}
										style={{
											padding: '2px 9px',
											borderRadius: 999,
											cursor: 'pointer',
											fontSize: 12,
											lineHeight: '18px',
											border: !hidden ? '1px solid var(--horosa-astro-gold, #e7bd75)' : '1px solid var(--horosa-border-soft, rgba(231,189,117,0.2))',
											background: !hidden ? 'var(--horosa-accent-soft)' : 'transparent',
											color: !hidden ? 'var(--horosa-accent-strong)' : 'var(--horosa-text-soft, #c8c0b2)',
										}}
									>{def.label}</button>
								);
							})}
						</div>
						<div className="horosa-guolao-toggle-grid">
							{/* 天星择日双轮不画庙旺(只 Moira圆盘本命行星带标):该式置灰 + 说明,勾选值保留(切回 Moira圆盘即生效) */}
							<XQToggle size="small" iconName="sideSwitch" active={display.dignity !== false} onClick={()=>this.onDisplayToggle('dignity')}
								disabled={chartStyle === GUOLAO_CHART_STYLE_PICK}
								title={chartStyle === GUOLAO_CHART_STYLE_PICK ? '天星择日盘不标庙旺;切到 Moira圆盘 后生效' : undefined}>庙旺标注</XQToggle>
								{chartStyle !== GUOLAO_CHART_STYLE_PICK ? (
								<XQToggle size="small" iconName="sideSwitch" active={display.showAspects === true} onClick={()=>this.onDisplayToggle('showAspects')}>显示相位</XQToggle>
								) : null}
							<XQToggle size="small" iconName="sideSwitch" active={false} onClick={()=>this.setState({ displayFilterOpen: true })}>神煞筛选</XQToggle>
							{this.props.onOpenPatternDialog ? (
								<XQToggle size="small" iconName="sideSwitch" active={false} onClick={this.props.onOpenPatternDialog}>格局档位</XQToggle>
							) : null}
						</div>
						{this.renderDisplayFilterModal(display)}
						<GuoLaoStarSectDoc />
					</XQSideSection>
				) : null}
			</div>
		);
	}

}

export default GuoLaoInput;
