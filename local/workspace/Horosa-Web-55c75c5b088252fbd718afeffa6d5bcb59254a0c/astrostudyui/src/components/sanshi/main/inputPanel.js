// 三式合一页 · 左栏起盘设置面板
// 从 SanShiUnitedMain.js 按职责拆出的 SanShiUnitedMain 方法:this 仍是 SanShiUnitedMain 实例,门面里 mixinMethods(SanShiUnitedMain, …) 原样挂回原型(与写在类里等价)。
// 读源码的检查读「子模块 + 门面」全集(scripts/source-sets.json)。
import { XQButton as Button, XQSelect as Select, XQSideSection } from '../../xq-ui';
import * as AstroConst from '../../../constants/AstroConst';
import { PAIPAN_OPTIONS, ZHISHI_OPTIONS, YUEJIA_QIJU_OPTIONS, qijuMethodOptionsFor, qijuMethodSelectValue, KONG_MODE_OPTIONS, MA_MODE_OPTIONS, YIXING_OPTIONS, SCHOOL_OPTIONS, ZHIRUN_LEAP_OPTIONS, CHART_CATEGORY_OPTIONS, GODS_PRESET_OPTIONS, ANGAN_MODE_OPTIONS, JIGONG_MODE_OPTIONS, SHIFT_ZHIFU_OPTIONS, DAYJIA_JU_OPTIONS, KEJIA_FENDUN_OPTIONS, JINHAN_MENPAI_OPTIONS, YEARJIA_JU_OPTIONS, qijuMethodUsesJieqiFa, FEI_MEN_ZHONG_CAN_LABELS, MIX_LAYER_LABELS, mixLayerDefaultLabel, godsPresetApplies } from '../../dunjia/DunJiaCalc';
import DateTime from '../../comp/DateTime';
import SpaceTimePanel from '../../comp/SpaceTimePanel';
import { getHousesOption } from '../../comp/CompHelper';
import { TAIYI_STYLE_OPTIONS, TAIYI_ACCUM_OPTIONS } from '../core/TaiYiCore';
import { TIME_BASIS_OPTIONS as TAIYI_TIME_BASIS_OPTIONS } from '../../taiyi/TaiYiCalc';
import { TAIYI_SCHOOL_OPTIONS, normalizeTaiyiSchool } from '../../taiyi/core/taiyiSchool';
import { QimenOverlayFields, JianChuField } from '../../dunjia/QimenOverlayControls';
import { zeriLockProps } from '../../../divination/zeri/zeriPageCalibre';
import { ASC_RA_MODE_OPTIONS } from '../../../utils/ascRaMode';
import { GAME_TYPE_OPTIONS, TIME_ALG_OPTIONS, SEX_OPTIONS, GUIRENG_OPTIONS, LR_YUEJIANG_OPTIONS, LR_FENZHOUYE_OPTIONS, LR_SEHAI_METHOD_OPTIONS, LR_SEHAI_BOUNDARY_OPTIONS, LR_SHIRUKE_OPTIONS, LR_YEAR_SHENSHA_OPTIONS, LR_YINYANG_SYSTEM_OPTIONS, LR_TUWANG_OPTIONS, QIMEN_FENGJU_OPTIONS, SANSHI_PAGE_SETTINGS, DAY_SWITCH_OPTIONS } from './options';
import { normalizeTimeAlg } from './format';
import { Component } from 'react';
import { wrapperPropsEqual } from '../../../utils/chartUpdateGuard';
const { Option, OptGroup } = Select;

// ===== horosa_sanshi_render_slice_v1:渲染切片子组件三件套(S1 左栏设置 / S2 右栏隐藏表单头 / S4 盘面层)=====
// 范式与宿主 sCU([A7·性能])同款:wrapperPropsEqual 机械浅比全部自有 props —— 任一数据 prop 引用变
// 即重渲、函数型 props 视为恒等(重渲时自然带下最新闭包),免手抄 keys 的漏渲风险;
// kill-switch = horosa.perf.chartSCU(关闭时 wrapperPropsEqual 恒 false = 恒重渲,逐字回旧行为)。
// 🔴 红线:三个子组件的子树都始终完整挂载(零虚拟化/零延迟卸载 —— AI 导出与 Ctrl+F 依赖全量 DOM),
//    只跳「输入引用未变」的冗余重渲;state 切片由宿主按引用下传,setState 恒换新引用故必不漏渲。

// horosa_sanshi_render_slice_v1(S1):左栏「三式设置」(SpaceTimePanel + 四节 31 个 antd Select)。
// 宿主与之无关的 setState(盘面数据落地/右栏页签/容器量高)原先都让整栏 Select 白跑一遍。
class SanShiInputPanel extends Component{
	shouldComponentUpdate(nextProps, nextState){
		if(nextState !== this.state){ return true; }
		return !wrapperPropsEqual(this.props, nextProps);
	}

	// 改值入口同名转发到宿主:共用的附加层控件收的是「页面自己的改值入口」,这里与主类同一写法(onOptionChange={this.onOptionChange})。
	onOptionChange = (key, value, opts)=>this.props.onOptionChange(key, value, opts);

	render(){
		const fields = this.props.fields || {};
		const opt = this.props.options || {};
		let datetm = new DateTime();
		if(fields.date && fields.time){
			const str = `${fields.date.value.format('YYYY-MM-DD')} ${fields.time.value.format('HH:mm:ss')}`;
			datetm = datetm.parse(str, 'YYYY-MM-DD HH:mm:ss');
			if(fields.zone){
				datetm.setZone(fields.zone.value);
			}
		}
		return (
			<div className="horosa-sanshi-input-stack">
				<div className="horosa-side-panel-heading">
					<div>
						<div className="horosa-side-panel-title">三式设置</div>
						<div className="horosa-side-panel-subtitle">时间、地点与起盘选项</div>
					</div>
				</div>
				{/* [择日宿主] 左栏插槽(主三式页不传=零渲染) */}
				{typeof this.props.renderLeftExtra === 'function' ? this.props.renderLeftExtra() : null}
				<SpaceTimePanel
					fields={fields}
					value={datetm}
					onTimeChange={this.props.onTimeChanged}
					timeHook={this.props.timeHook}
					onGeoChange={this.props.onGeoChange}
				/>
				{/* 观象左栏 P2:四 field-title 节各自收编 XQSideSection(原语义图标保留),每节一卡与 P1 母版同构。 */}
				<XQSideSection iconName="sliders" title="选项" storageKey="sanshi.options" className="horosa-sanshi-input-section">
					<div className="horosa-sanshi-select-grid">
						<label className="horosa-sanshi-select-field">
							<span>模式</span>
							<Select size="small" value={opt.mode} onChange={(v)=>this.props.onOptionChange('mode', v)}>
								{GAME_TYPE_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>时间算法</span>
							<Select size="small" value={normalizeTimeAlg(opt.timeAlg)} onChange={this.props.onTimeAlgChange}>
								{TIME_ALG_OPTIONS.map((item)=><Option key={`time_alg_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>性别</span>
							<Select size="small" value={opt.sex} onChange={this.props.onGenderChange}>
								{SEX_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>贵人体系</span>
							<Select size="small" value={opt.guireng} onChange={(v)=>this.props.onOptionChange('guireng', v)}>
								{GUIRENG_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>排盘</span>
							<Select size="small" value={opt.paiPanType} onChange={(v)=>this.props.onOptionChange('paiPanType', v)}>
								{PAIPAN_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>日界</span>
							<Select size="small" value={opt.after23NewDay} onChange={(v)=>this.props.onOptionChange('after23NewDay', v)}>
								{DAY_SWITCH_OPTIONS.map((item)=><Option key={`day_switch_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>值使</span>
							<Select disabled={['飞盘', '混合'].indexOf(opt.school || '转盘') >= 0} size="small" value={opt.zhiShiType} onChange={(v)=>this.props.onOptionChange('zhiShiType', v)}>
								{ZHISHI_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>黄道</span>
							<Select size="small" value={AstroConst.zodiacSelectValue(opt.zodiacal, opt.siderealAyanamsa)} onChange={(v)=>this.props.onAstroZodiacalChange(v)} dropdownMatchSelectWidth={false}>
								{AstroConst.groupOptions(AstroConst.buildZodiacOptions()).map((grp)=>(
									<OptGroup label={grp.group} key={grp.group}>
										{grp.items.map((item)=>(<Option value={item.value} key={item.value}>{item.label}</Option>))}
									</OptGroup>
								))}
							</Select>
						</label>
						{/* 宫制:原只活在右栏 display:none 块里(不可达),而它进 fields.hsys、
						    进重算指纹、也进存档 —— 只是用户无从修改。移到黄道旁可见,缺省(0)不变。 */}
						<label className="horosa-sanshi-select-field">
							<span>宫制</span>
							<Select size="small" value={opt.hsys} onChange={(v)=>this.props.onAstroFieldOptionChange('hsys', v)} dropdownMatchSelectWidth={false}>
								{getHousesOption(false, opt.hsys)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>外圈</span>
							<Select size="small" value={this.props.outerCoord} onChange={(v)=>this.props.onOuterCoordChange(v)}>
								<Option value="ecliptic">黄道</Option>
								<Option value="equatorial">赤道</Option>
							</Select>
						</label>
						{/* 上升取法只在外圈赤道分宫时起作用(黄道分宫按黄经,不读上升赤经) */}
						{this.props.outerCoord === 'equatorial' ? (
							<label className="horosa-sanshi-select-field">
								<span>上升取法</span>
								<Select size="small" value={this.props.ascRaMode} onChange={(v)=>this.props.onAscRaModeChange(v)} dropdownMatchSelectWidth={false}>
									{ASC_RA_MODE_OPTIONS.map((o)=>(<Option key={o.value} value={o.value}>{o.label}</Option>))}
								</Select>
							</label>
						) : null}
						<label className="horosa-sanshi-select-field">
							<span>虚实</span>
							<Select size="small" value={this.props.showWeakSolid ? 1 : 0} onChange={(v)=>this.props.onShowWeakSolidChange(v === 1)}>
								<Option value={1}>显示</Option>
								<Option value={0}>隐藏</Option>
							</Select>
						</label>
					</div>

				</XQSideSection>

				{/* 奇门遁甲流派/起局补充(对齐独立·默认零回归):盘式 + 阴盘报数 + 封局 + 置闰天数 */}
				<XQSideSection iconName="qimen" title="奇门流派" storageKey="sanshi.qimen" className="horosa-sanshi-input-section">
					<div className="horosa-sanshi-select-grid">
						<label className="horosa-sanshi-select-field">
							<span>盘式</span>
							<Select size="small" value={opt.school || '转盘'} onChange={(v)=>this.props.onOptionChange('school', v)}>
								{SCHOOL_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						{/* 起局与独立奇门页同源(qijuMethodOptionsFor/SelectValue):
						    此前这里恒列 5 档且非时家整个禁用 → 年/月/日/刻家选不到「阴盘」(独立页可选),
						    且在时家选了阴盘再切年家会锁死在阴盘、报数定局继续生效却退不出去。 */}
						<label className="horosa-sanshi-select-field">
							<span>起局</span>
							<Select size="small" value={qijuMethodSelectValue(opt.paiPanType, opt.qijuMethod)} onChange={(v)=>this.props.onOptionChange('qijuMethod', v)} onSelect={(v)=>{ if(v === qijuMethodSelectValue(opt.paiPanType, opt.qijuMethod) && v !== opt.qijuMethod){ this.props.onOptionChange('qijuMethod', v); } }} dropdownMatchSelectWidth={false}>
								{qijuMethodOptionsFor(opt.paiPanType).map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						{opt.qijuMethod === 'shuzi' ? (
							<label className="horosa-sanshi-select-field" style={{ gridColumn: '1 / -1' }}>
								<span>报数</span>
								<input
									type="text"
									inputMode="numeric"
									value={opt.shuziReportNumber || ''}
									onChange={(e)=>this.props.onOptionChange('shuziReportNumber', e.target.value)}
									placeholder="阴盘起局:输入报数(各位求和÷9定局,余0作9)"
									style={{ width: '100%', padding: '4px 8px', borderRadius: 6, border: '1px solid var(--horosa-border, rgba(255,255,255,0.18))', background: 'transparent', color: 'var(--horosa-text, inherit)' }}
								/>
							</label>
						) : null}
						<label className="horosa-sanshi-select-field">
							<span>空亡</span>
							<Select size="small" value={opt.kongMode} onChange={(v)=>this.props.onOptionChange('kongMode', v)}>
								{KONG_MODE_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>驿马</span>
							<Select size="small" value={opt.yimaMode} onChange={(v)=>this.props.onOptionChange('yimaMode', v)}>
								{MA_MODE_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>移星</span>
							<Select size="small" value={opt.shiftPalace} onChange={(v)=>this.props.onOptionChange('shiftPalace', v)}>
								{YIXING_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>封局</span>
							<Select size="small" value={opt.fengJu ? 1 : 0} onChange={(v)=>this.props.onOptionChange('fengJu', v === 1)}>
								{QIMEN_FENGJU_OPTIONS.map((item)=><Option key={`fengju_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						{/* 置闰天数只作用于「置闰」起局法下的时家 / 刻家(刻家初局沿时家定局链);年 / 月 / 日家与金函系不走此链 → 不显示 */}
						{opt.qijuMethod === 'zhirun' && qijuMethodUsesJieqiFa(opt.paiPanType === undefined || opt.paiPanType === null || opt.paiPanType === '' ? 3 : opt.paiPanType) ? (
							<label className="horosa-sanshi-select-field">
								<span>置闰天数</span>
								<Select size="small" value={opt.zhirunLeapDays || 9} optionLabelProp="label" onChange={(v)=>this.props.onOptionChange('zhirunLeapDays', v)} dropdownMatchSelectWidth={false}>
									{ZHIRUN_LEAP_OPTIONS.map((item)=><Option key={`zhirun_${item.value}`} value={item.value} label={item.short || item.label}>{item.label}</Option>)}
								</Select>
							</label>
						) : null}
						{/* horosa_sanshi_render_slice_v1 · 归位(2026-08-13,issue #65/#68):以下 24 个控件
						    (年家/日家/刻家定局、八神取神、中宫寄宫、暗干暗支、飞法三层、中门飞宫、盘类…)
						    是 v3.8.0 上游「奇门 +42 档」新增项。S1 切片已把左栏整栏收编进本组件,而那轮同步
						    把这批新 JSX 落进了主类 render() —— 那里 `opt` 不在作用域 ⇒ 打开三式必抛
						    ReferenceError、这 24 档从未可用。现搬回本宿主(顺序照上游 renderInputPanel:
						    紧随「置闰天数」),处理器按本组件约定改 this.props.onOptionChange。
						    常设拦截 = check-no-undef.cjs(作用域分析门,gotcha #98)。 */}
						{opt.paiPanType === 0 ? (
							<label className="horosa-sanshi-select-field">
								<span>年家定局</span>
								<Select size="small" value={opt.yearJiaJu || 'sanyuan'} onChange={(v)=>this.props.onOptionChange('yearJiaJu', v)} dropdownMatchSelectWidth={false}>
									{YEARJIA_JU_OPTIONS.map((item)=><Option key={`yjj_${item.value}`} value={item.value}>{item.label}</Option>)}
								</Select>
							</label>
						) : null}
						{opt.paiPanType === 2 ? (
							<label className="horosa-sanshi-select-field">
								<span>日家定局</span>
								<Select size="small" value={opt.dayJiaJu || 'yiyuan'} onChange={(v)=>this.props.onOptionChange('dayJiaJu', v)} dropdownMatchSelectWidth={false}>
									{DAYJIA_JU_OPTIONS.map((item)=><Option key={`djj_${item.value}`} value={item.value}>{item.label}</Option>)}
								</Select>
							</label>
						) : null}
						{opt.paiPanType === 4 ? (
							<>
								<label className="horosa-sanshi-select-field">
									<span>刻家分遁</span>
									<Select size="small" value={opt.keJiaFenDun || 'zihou'} onChange={(v)=>this.props.onOptionChange('keJiaFenDun', v)} dropdownMatchSelectWidth={false}>
										{KEJIA_FENDUN_OPTIONS.map((item)=><Option key={`kjfd_${item.value}`} value={item.value}>{item.label}</Option>)}
									</Select>
								</label>
								<label className="horosa-sanshi-select-field">
									<span>子正换时</span>
									<Select size="small" value={opt.keZiZhengHuanShi ? 1 : 0} onChange={(v)=>this.props.onOptionChange('keZiZhengHuanShi', v === 1)}>
										<Option value={0}>子时23点起(默认)</Option>
										<Option value={1}>子正0点换时</Option>
									</Select>
								</label>
							</>
						) : null}
						{opt.paiPanType === 6 ? (
							<label className="horosa-sanshi-select-field">
								<span>八门排法</span>
								<Select size="small" value={opt.jinhanMenPai || 'book'} onChange={(v)=>this.props.onOptionChange('jinhanMenPai', v)} dropdownMatchSelectWidth={false}>
									{JINHAN_MENPAI_OPTIONS.map((item)=><Option key={`jhmp_${item.value}`} value={item.value}>{item.label}</Option>)}
								</Select>
							</label>
						) : null}
						{/* 三式缺口补齐:月家起局(此前只活在死面板)/盘类/相关人员——与独立页同语义 */}
						{opt.paiPanType === 1 ? (
							<label className="horosa-sanshi-select-field">
								<span>月家起局</span>
								<Select size="small" value={opt.yueJiaQiJuType} optionLabelProp="label" onChange={(v)=>this.props.onOptionChange('yueJiaQiJuType', v)} dropdownMatchSelectWidth={false}>
									{YUEJIA_QIJU_OPTIONS.map((item)=><Option key={`yjqj_${item.value}`} value={item.value} label={item.short || item.label}>{item.label}</Option>)}
								</Select>
							</label>
						) : null}
						<label className="horosa-sanshi-select-field">
							<span>八神取神</span>
							<Select size="small" value={opt.godsPreset || 'baihu_xuanwu'} disabled={!godsPresetApplies(opt)} title={godsPresetApplies(opt) ? undefined : '飞盘 / 神层取飞的九神按飞布本身取神,八神取神不起作用'} onChange={(v)=>this.props.onOptionChange('godsPreset', v)} dropdownMatchSelectWidth={false}>
								{GODS_PRESET_OPTIONS.map((item)=><Option key={`gp_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>中宫寄宫</span>
							<Select size="small" value={opt.jiGongMode || 'kun'} onChange={(v)=>this.props.onOptionChange('jiGongMode', v)} dropdownMatchSelectWidth={false}>
								{JIGONG_MODE_OPTIONS.map((item)=><Option key={`jg_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>暗干</span>
							<Select size="small" value={opt.anGanMode || 'off'} onChange={(v)=>this.props.onOptionChange('anGanMode', v)} dropdownMatchSelectWidth={false} optionLabelProp="label">
								{ANGAN_MODE_OPTIONS.map((item)=><Option key={`ag_${item.value}`} value={item.value} label={item.short || item.label}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>暗支(随暗干)</span>
							<Select size="small" value={opt.showAnZhi ? 1 : 0} onChange={(v)=>this.props.onOptionChange('showAnZhi', v === 1)}>
								<Option value={0}>不显示</Option>
								<Option value={1}>显示</Option>
							</Select>
						</label>
						{/* 寄干 / 天禽 / 推演显示 / 推演用神宫:与奇门页同一组控件;十二建星只在三式 */}
						<QimenOverlayFields opt={opt} onOptionChange={this.onOptionChange} fieldClass="horosa-sanshi-select-field" />
						<JianChuField opt={opt} onOptionChange={this.onOptionChange} fieldClass="horosa-sanshi-select-field" />
						<label className="horosa-sanshi-select-field">
							<span>空亡标注</span>
							<Select size="small" value={opt.kongMarkBoth ? 1 : 0} onChange={(v)=>this.props.onOptionChange('kongMarkBoth', v === 1)}>
								<Option value={0}>单一模式(默认)</Option>
								<Option value={1}>日空时空并标</Option>
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>四柱空亡</span>
							<Select size="small" value={opt.showAllKong ? 1 : 0} onChange={(v)=>this.props.onOptionChange('showAllKong', v === 1)}>
								<Option value={0}>不显示(默认)</Option>
								<Option value={1}>显示年月日时空</Option>
							</Select>
						</label>
						{/* 照独立页门控:移星=原宫时两档恒同,只在移星开启时显示 */}
						{opt.shiftPalace ? (
						<label className="horosa-sanshi-select-field">
							<span>移星值符</span>
							<Select size="small" value={opt.shiftZhiFuMode || 'follow'} onChange={(v)=>this.props.onOptionChange('shiftZhiFuMode', v)} dropdownMatchSelectWidth={false}>
								{SHIFT_ZHIFU_OPTIONS.map((item)=><Option key={`sz_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						) : null}
						{/* 飞盘细项(仅飞盘/混合盘式生效)——与独立页同语义 */}
						{(opt.school === '飞盘' || opt.school === '混合') ? (
							<>
							<label className="horosa-sanshi-select-field">
								<span>九星飞法</span>
								<Select size="small" value={opt.feiXingShun ? 1 : 0} onChange={(v)=>this.props.onOptionChange('feiXingShun', v === 1)}>
									<Option value={0}>阳顺阴逆(默认)</Option>
									<Option value={1}>两遁皆顺飞</Option>
								</Select>
							</label>
							<label className="horosa-sanshi-select-field">
								<span>九门飞法</span>
								<Select size="small" value={opt.feiMenShun ? 1 : 0} onChange={(v)=>this.props.onOptionChange('feiMenShun', v === 1)}>
									<Option value={0}>阳顺阴逆(默认)</Option>
									<Option value={1}>两遁皆顺飞</Option>
								</Select>
							</label>
							<label className="horosa-sanshi-select-field">
								<span>九神飞法</span>
								<Select size="small" value={opt.feiShenShun ? 1 : 0} onChange={(v)=>this.props.onOptionChange('feiShenShun', v === 1)}>
									<Option value={0}>阳顺阴逆(默认)</Option>
									<Option value={1}>两遁皆顺飞</Option>
								</Select>
							</label>
							<label className="horosa-sanshi-select-field">
								<span>中门飞宫</span>
								<Select size="small" value={opt.feiMenZhongCan === false ? 1 : 0} onChange={(v)=>this.props.onOptionChange('feiMenZhongCan', v === 0)}>
									<Option value={0}>{FEI_MEN_ZHONG_CAN_LABELS.on}</Option>
									<Option value={1}>{FEI_MEN_ZHONG_CAN_LABELS.off}</Option>
								</Select>
							</label>
							{/* 中门参与飞宫时此项无效 → 照独立页只在「不参与」时显示 */}
							{opt.feiMenZhongCan === false ? (
							<label className="horosa-sanshi-select-field">
								<span>中宫门位显示</span>
								<Select size="small" value={opt.feiMenZhongShow ? 1 : 0} onChange={(v)=>this.props.onOptionChange('feiMenZhongShow', v === 1)}>
									<Option value={0}>留空(默认)</Option>
									<Option value={1}>标「中」字样</Option>
								</Select>
							</label>
							) : null}
							</>
						) : null}
						{opt.school === '混合' ? (
							<>
								<label className="horosa-sanshi-select-field">
									<span>天盘层</span>
									<Select size="small" value={opt.mixTian || ''} onChange={(v)=>this.props.onOptionChange('mixTian', v)} dropdownMatchSelectWidth={false}>
										<Option value="">{mixLayerDefaultLabel('zhuan')}</Option>
										<Option value="zhuan">{MIX_LAYER_LABELS.zhuan}</Option>
										<Option value="fei">{MIX_LAYER_LABELS.fei}</Option>
									</Select>
								</label>
								<label className="horosa-sanshi-select-field">
									<span>九星层</span>
									<Select size="small" value={opt.mixXing || ''} onChange={(v)=>this.props.onOptionChange('mixXing', v)} dropdownMatchSelectWidth={false}>
										<Option value="">{mixLayerDefaultLabel('zhuan')}</Option>
										<Option value="zhuan">{MIX_LAYER_LABELS.zhuan}</Option>
										<Option value="fei">{MIX_LAYER_LABELS.fei}</Option>
									</Select>
								</label>
								<label className="horosa-sanshi-select-field">
									<span>八门层</span>
									<Select size="small" value={opt.mixMen || ''} onChange={(v)=>this.props.onOptionChange('mixMen', v)} dropdownMatchSelectWidth={false}>
										<Option value="">{mixLayerDefaultLabel('fei')}</Option>
										<Option value="zhuan">{MIX_LAYER_LABELS.zhuan}</Option>
										<Option value="fei">{MIX_LAYER_LABELS.fei}</Option>
									</Select>
								</label>
								<label className="horosa-sanshi-select-field">
									<span>九神层</span>
									<Select size="small" value={opt.mixShen || ''} onChange={(v)=>this.props.onOptionChange('mixShen', v)} dropdownMatchSelectWidth={false}>
										<Option value="">{mixLayerDefaultLabel('fei')}</Option>
										<Option value="zhuan">{MIX_LAYER_LABELS.zhuan}</Option>
										<Option value="fei">{MIX_LAYER_LABELS.fei}</Option>
									</Select>
								</label>
							</>
						) : null}
						<label className="horosa-sanshi-select-field">
							<span>盘类</span>
							<Select size="small" value={opt.chartCategory || 'shi'} onChange={(v)=>this.props.onOptionChange('chartCategory', v)}>
								{CHART_CATEGORY_OPTIONS.map((item)=><Option key={`cc_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field" style={{ gridColumn: '1 / -1' }}>
							<span>相关人员</span>
							<input
								type="text"
								value={opt.faRelatedPeople || ''}
								onChange={(e)=>this.props.onOptionChange('faRelatedPeople', e.target.value)}
								placeholder="生年天干(如 甲,丙):必护天干用"
								style={{ width: '100%', padding: '4px 8px', borderRadius: 6, border: '1px solid var(--horosa-border, rgba(255,255,255,0.18))', background: 'transparent', color: 'var(--horosa-text, inherit)' }}
							/>
						</label>
					</div>

				</XQSideSection>

				{/* 太乙流派(对齐独立·默认全 default=从盘字节不变):博弈 + 计神/文昌/客算间辰/三基/游神五开关 */}
				<XQSideSection iconName="taiyi" title="太乙流派" storageKey="sanshi.taiyi" className="horosa-sanshi-input-section">
					<div className="horosa-sanshi-select-grid">
						{/* 盘式 / 古法公式:原只活在右栏 display:none 块里(不可达),现移到此处可见。
						    与独立太乙页同一常量源(TAIYI_STYLE_OPTIONS / TAIYI_ACCUM_OPTIONS),缺省 3 / 0 不变。
						    命法(style=5)不列:合一盘式不承载命法盘,独立页另有。 */}
						<label className="horosa-sanshi-select-field" title={zeriLockProps(this.props.zeriLocked, 'taiyiStyle', opt.taiyiStyle, this.props.zeriRestoredLocks).title}>
							<span>盘式</span>
							<Select size="small" dropdownMatchSelectWidth={false} value={opt.taiyiStyle} onChange={(v)=>this.props.onOptionChange('taiyiStyle', v)} disabled={!!zeriLockProps(this.props.zeriLocked, 'taiyiStyle', opt.taiyiStyle, this.props.zeriRestoredLocks).disabled}>
								{TAIYI_STYLE_OPTIONS.map((item)=><Option key={`ty_style_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>古法公式</span>
							<Select size="small" dropdownMatchSelectWidth={false} value={opt.taiyiAccum} onChange={(v)=>this.props.onOptionChange('taiyiAccum', v)}>
								{TAIYI_ACCUM_OPTIONS.map((item)=><Option key={`ty_acc_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field" title={zeriLockProps(this.props.zeriLocked, 'taiyiTimeBasis', opt.taiyiTimeBasis || 'direct', this.props.zeriRestoredLocks).title}>{/* 与独立太乙页同源的「时间基准」控件 */}
							<span>时间基准</span>
							<Select size="small" dropdownMatchSelectWidth={false} value={opt.taiyiTimeBasis || 'direct'} onChange={(v)=>this.props.onOptionChange('taiyiTimeBasis', v)} disabled={!!zeriLockProps(this.props.zeriLocked, 'taiyiTimeBasis', opt.taiyiTimeBasis || 'direct', this.props.zeriRestoredLocks).disabled}>
								{TAIYI_TIME_BASIS_OPTIONS.map((item)=><Option key={`ty_tb_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field" title={zeriLockProps(this.props.zeriLocked, 'gameTheory', opt.gameTheory === 1 ? 1 : 0, this.props.zeriRestoredLocks).title}>
							<span>博弈</span>
							<Select size="small" value={opt.gameTheory === 1 ? 1 : 0} onChange={(v)=>this.props.onOptionChange('gameTheory', v)} disabled={!!zeriLockProps(this.props.zeriLocked, 'gameTheory', opt.gameTheory === 1 ? 1 : 0, this.props.zeriRestoredLocks).disabled}>
								<Option value={0}>关闭</Option>
								<Option value={1}>开启</Option>
							</Select>
						</label>
						{/* 流派六轴与独立太乙页同(三式同步):始击坐标同样标「存疑·待源」 */}
						{[['jishen', '计神方向'], ['wenchang', '文昌重留'], ['keJianChen', '客算间辰'], ['sanji', '三基起宫'], ['youshen', '游神方向'], ['shijiCoord', '始击坐标']].map(([k, label])=>(
							<label className="horosa-sanshi-select-field" key={`ty-school-${k}`}>
								<span>{label}{k === 'shijiCoord' ? <span style={{ marginLeft: 4, fontSize: 10, padding: '0 4px', borderRadius: 6, border: '1px solid var(--horosa-danger, #c0563a)', color: 'var(--horosa-danger, #c0563a)' }} title="始击坐标系二式未核实,实验开关;默认仍从盘,勿据以论断">存疑·待源</span> : null}</span>
								<Select size="small" dropdownMatchSelectWidth={false} value={(opt.taiyiSchool || {})[k] || 'default'} onChange={(v)=>this.props.onOptionChange('taiyiSchool', { ...normalizeTaiyiSchool(opt.taiyiSchool), [k]: v }, { subKey: k })}>
									{TAIYI_SCHOOL_OPTIONS[k].map((it)=><Option key={it.value} value={it.value}>{it.label}</Option>)}
								</Select>
							</label>
						))}
					</div>

				</XQSideSection>

				{/* 大六壬流派(对齐独立·默认零回归):换将/分昼夜/涉害取舍·起讫·始入/年神排序/昼夜阳阴/土旺衰 */}
				<XQSideSection iconName="liureng" title="六壬流派" storageKey="sanshi.liureng" className="horosa-sanshi-input-section">
					<div className="horosa-sanshi-select-grid">
						<label className="horosa-sanshi-select-field">
							<span>换将</span>
							<Select size="small" dropdownMatchSelectWidth={false} value={opt.yueJiangMethod || 'zhongqi'} optionLabelProp="label" onChange={(v)=>this.props.onOptionChange('yueJiangMethod', v)}>
								{LR_YUEJIANG_OPTIONS.map((item)=><Option key={item.value} value={item.value} label={item.short || item.label}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>分昼夜</span>
							<Select size="small" dropdownMatchSelectWidth={false} value={opt.fenZhouYe || 'chenhun'} onChange={(v)=>this.props.onOptionChange('fenZhouYe', v)}>
								{LR_FENZHOUYE_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>涉害取舍</span>
							<Select size="small" dropdownMatchSelectWidth={false} value={opt.seHaiMethod || 'app'} onChange={(v)=>this.props.onOptionChange('seHaiMethod', v)}>
								{LR_SEHAI_METHOD_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>涉害起讫</span>
							<Select size="small" dropdownMatchSelectWidth={false} value={opt.seHaiBoundary || 'app'} onChange={(v)=>this.props.onOptionChange('seHaiBoundary', v)}>
								{LR_SEHAI_BOUNDARY_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>始入课</span>
							<Select size="small" dropdownMatchSelectWidth={false} value={opt.shiRuKe ? 1 : 0} onChange={(v)=>this.props.onOptionChange('shiRuKe', v === 1)}>
								{LR_SHIRUKE_OPTIONS.map((item)=><Option key={`shiruke_${item.value}`} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>年神排序</span>
							<Select size="small" dropdownMatchSelectWidth={false} value={opt.yearShenShaSort || 'sanyuan'} onChange={(v)=>this.props.onOptionChange('yearShenShaSort', v)}>
								{LR_YEAR_SHENSHA_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field" title={Number(opt.guireng) !== 0 ? '星历阳阴系只在贵人体系=六壬法贵人时生效;当前贵人体系下两档恒同' : undefined}>
							<span>昼夜阳阴归属</span>
							{/* 与独立六壬页同律置灰 */}
							<Select size="small" dropdownMatchSelectWidth={false} disabled={Number(opt.guireng) !== 0} value={opt.yinyangSystem || 'danmu'} onChange={(v)=>this.props.onOptionChange('yinyangSystem', v)}>
								{LR_YINYANG_SYSTEM_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
						<label className="horosa-sanshi-select-field">
							<span>土旺衰</span>
							<Select size="small" dropdownMatchSelectWidth={false} value={opt.tuWangShuai || 'siji'} onChange={(v)=>this.props.onOptionChange('tuWangShuai', v)}>
								{LR_TUWANG_OPTIONS.map((item)=><Option key={item.value} value={item.value}>{item.label}</Option>)}
							</Select>
						</label>
					</div>
				</XQSideSection>

				<div className="horosa-sanshi-action-row">
					<Button type="primary" onClick={this.props.clickPlot} loading={this.props.loading} disabled={this.props.loading}>起盘</Button>
					<Button onClick={this.props.clickSave}>保存</Button>
				</div>
			</div>
		);
	}
}

export const inputPanelMethods = {
	renderInputPanel(){
		// horosa_sanshi_render_slice_v1(S1):左栏「三式设置」整栏收编进 SanShiInputPanel(31 个 antd
		// Select)。state 切片按引用下传:options/localFields 每次变更均换新引用 ⇒ 相关重渲一次不少;
		// 处理器全部函数型 ⇒ wrapperPropsEqual 视为恒等,子组件重渲时自然拿到最新闭包。
		// 择日宿主三项随宿主 props 进来:renderLeftExtra 左栏插槽(此前漏传 = 三式择日左栏入口不显示)、
		// zeriLocked 锁定表与 _zeriRestoredLocks 存案标记(实例字段;改动处都伴随 options 换新引用,子组件必重渲)。
		return (
			<SanShiInputPanel
				fields={this.getActiveFields()}
				options={this.state.options}
				outerCoord={this.state.outerCoord}
				ascRaMode={this.state.ascRaMode}
				showWeakSolid={this.state.showWeakSolid}
				loading={this.state.loading}
				hasPlotted={this.state.hasPlotted}
				renderLeftExtra={this.props.renderLeftExtra}
				zeriLocked={this.props.zeriLocked}
				zeriRestoredLocks={this._zeriRestoredLocks}
				onTimeChanged={this.onTimeChanged}
				timeHook={this.timeHook}
				onGeoChange={this.changeGeo}
				onOptionChange={this.onOptionChange}
				onTimeAlgChange={this.onTimeAlgChange}
				onGenderChange={this.onGenderChange}
				onAstroZodiacalChange={(v)=>this.onAstroZodiacalChange(v)}
				onAstroFieldOptionChange={this.onAstroFieldOptionChange}
				onOuterCoordChange={this.onOuterCoordChange}
				onAscRaModeChange={(mode)=>this.onAscRaModeChange(mode)}
				onShowWeakSolidChange={(flag)=>{ if(this.usesSavedSettings()){ SANSHI_PAGE_SETTINGS.save({ showWeakSolid: flag }); } this.setState({ showWeakSolid: flag }); }}
				clickPlot={this.clickPlot}
				clickSave={this.clickSave}
			/>
		);
	},
};
