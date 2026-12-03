import { Component } from 'react';

import { XQSelect as Select, XQSideSection, XQCheckbox } from '../xq-ui';
import { sideSectionIcon } from '../../constants/sideSectionIcons';
import SpaceTimePanel from '../comp/SpaceTimePanel';
import {convertLatToStr, convertLonToStr} from '../astro/AstroHelper';
import { dstAwareZoneAt } from '../../utils/timezone';
import { geoNameFieldPatch } from '../../utils/geoName';
import DateTime from '../comp/DateTime';
import { resolveLateZiHourUseNextDay } from '../../utils/dayBoundaryResolve';
import { isLunarJsYearReliable } from '../../utils/lunarDomainGuard';
import { parseYearFromDateStr } from '../../utils/dateStrSafe';

// 公元前与万年以后改由计算服务排盘,下列几项只在本地引擎里起作用:置灰并说明(不让人以为改了有用)
const OUT_OF_DOMAIN_TITLE = '公元前与万年以后的年份由计算服务排盘，这一项暂不生效';

const {Option} = Select

class CnTraditionInput extends Component{
	
	constructor(props) {
		super(props);

        this.tmHook = {
            getValue: null,
        }

		this.onTimeChanged = this.onTimeChanged.bind(this);
		this.changeGeo = this.changeGeo.bind(this);

		this.onTimeAlgChange = this.onTimeAlgChange.bind(this);
		this.onPhaseTypeChange = this.onPhaseTypeChange.bind(this);
		this.onGodKeyPosChange = this.onGodKeyPosChange.bind(this);
		this.onGenderChange = this.onGenderChange.bind(this);
		this.onAfter23NewDayChange = this.onAfter23NewDayChange.bind(this);
		this.onZiHourModeChange = this.onZiHourModeChange.bind(this);
		this.onChangeAdjustJieqi = this.onChangeAdjustJieqi.bind(this);

		this.onOnlyZiganChange = this.onOnlyZiganChange.bind(this);
		this.onShenshaGroupToggle = this.onShenshaGroupToggle.bind(this);
		this.onUiModeChange = this.onUiModeChange.bind(this);
		this.onShowRelationsChange = this.onShowRelationsChange.bind(this);
		this.onShowSchoolMarksChange = this.onShowSchoolMarksChange.bind(this);
		this.onMingGongMethodChange = this.onMingGongMethodChange.bind(this);
		this.onTianyiSchoolChange = this.onTianyiSchoolChange.bind(this);
		this.onShowShenShaChange = this.onShowShenShaChange.bind(this);
		this.onFenyeVersionChange = this.onFenyeVersionChange.bind(this);
		this.onSouthMonthChange = this.onSouthMonthChange.bind(this);
		this.onDayunPrecisionChange = this.onDayunPrecisionChange.bind(this);
		this.onShowXiaoyunChange = this.onShowXiaoyunChange.bind(this);
		this.onCangVersionChange = this.onCangVersionChange.bind(this);
		this.onZodiacBoundaryChange = this.onZodiacBoundaryChange.bind(this);
		this.onAgeStyleChange = this.onAgeStyleChange.bind(this);
		this.onSchoolChange = this.onSchoolChange.bind(this);

	}

	onOnlyZiganChange(e){
		let val = e.target.checked;
		let opt = {
			...this.props.baziOpt,
		};
		opt.onlyZiGanShen = val;
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onUiModeChange(val){
		let opt = {
			...this.props.baziOpt,
			uiMode: val,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onShowRelationsChange(val){
		let opt = {
			...this.props.baziOpt,
			showRelations: val === 1,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onShowSchoolMarksChange(val){
		let opt = {
			...this.props.baziOpt,
			showSchoolMarks: val === 1,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	// 神煞分组勾选(G8):四组标签过滤(吉神/凶煞/月令系/日柱系),默认全开=零回归。
	onShenshaGroupToggle(key, checked){
		const cur = (this.props.baziOpt && this.props.baziOpt.shenshaGroups) || {};
		let opt = {
			...this.props.baziOpt,
			shenshaGroups: { ...cur, [key]: checked },
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onTianyiSchoolChange(val){
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange({ ...this.props.baziOpt, tianyiSchool: val });
		}
	}

	onMingGongMethodChange(val){
		let opt = {
			...this.props.baziOpt,
			minggongMethod: val,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onShowShenShaChange(val){
		let opt = {
			...this.props.baziOpt,
			showShenSha: val === 1,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onFenyeVersionChange(val){
		let opt = {
			...this.props.baziOpt,
			fenyeVersion: val,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onSouthMonthChange(val){
		let opt = {
			...this.props.baziOpt,
			southMonth: val,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onDayunPrecisionChange(val){
		let opt = {
			...this.props.baziOpt,
			dayunPrecision: val,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onShowXiaoyunChange(val){
		let opt = {
			...this.props.baziOpt,
			showXiaoyun: val === 1,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onCangVersionChange(val){
		let opt = {
			...this.props.baziOpt,
			cangVersion: val,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onZodiacBoundaryChange(val){
		let opt = {
			...this.props.baziOpt,
			zodiacBoundary: val,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onAgeStyleChange(val){
		let opt = {
			...this.props.baziOpt,
			ageStyle: val,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
		}
	}

	onSchoolChange(val){
		let opt = {
			...this.props.baziOpt,
			school: val,
		};
		if(this.props.onBaziOptChange){
			this.props.onBaziOptChange(opt);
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

	onPhaseTypeChange(val){
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				phaseType: {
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

	onGodKeyPosChange(val){
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				godKeyPos: {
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
				},
			});
		}
	}

	onAfter23NewDayChange(val){
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				after23NewDay: {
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

	// 子时四态(语义单选,一次写两开关):子初换日=1/1、子初换日·时干今日=1/0、夜子时=0/1、子正换日=0/0。
	// 1/0 不再「归并子初换日」:两开关独立(口径 B,用户拍板),1/0 = 日柱进位次日而时干按钟面当天干起
	//   (壬寅日 戊子时),与 1/1(壬寅日 庚子时)不同果;全局设置两开关能拨出 1/0,左栏必须能如实显示与选择。
	onZiHourModeChange(mode){
		if(this.props.onFieldsChange){
			const MAP = { zichu: [1, 1], zichuToday: [1, 0], yezi: [0, 1], zizheng: [0, 0] };
			const pair = MAP[mode] || MAP.zichu;
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				after23NewDay: {
					value: pair[0],
				},
				lateZiHourUseNextDay: {
					value: pair[1],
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

	onChangeAdjustJieqi(val){
		if(this.props.onFieldsChange){
			let dt = this.tmHook.getValue().value;
			this.props.onFieldsChange({
				adjustJieqi: {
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

		// 出生年份在本地历法引擎可靠域外(公元前 / 万年以后)→ 改由计算服务排盘
		outOfLocalDomain(){
			const f = this.props.fields;
			const d = f && f.date && f.date.value;
			if(!d || typeof d.format !== 'function'){ return false; }
			const y = parseYearFromDateStr(d.format('YYYY-MM-DD'));
			const ad = f.ad && f.ad.value !== undefined ? Number(f.ad.value) : Number(d.ad || 1);
			const year = ad < 0 && y > 0 ? -y : y;
			return Number.isFinite(year) && !isLunarJsYearReliable(year);
		}

		render(){
			const outOfDomain = this.outOfLocalDomain();
			let fields = this.props.fields ? this.props.fields : {};
			// 显示区里有几项只被「新星阙 UI」的中栏部件读取:旧星阙 UI 与古法盘不画它们,
			// 拨了盘面逐字节不动。按真消费面置灰 + title(手法同本区既有的「流派标记」)。
			const legacyUi = !!(this.props.baziOpt && this.props.baziOpt.uiMode === 'legacy');
			const ancientChart = `${this.props.chartStyle || ''}` === 'ancient';
			const relationsDead = legacyUi || ancientChart;
			const deadHint = (what)=>(legacyUi
				? `旧星阙 UI 不画${what};切回「新星阙UI」后生效`
				: `古法盘不画${what};切回细盘 / 简盘后生效`);
			let datetm = new DateTime();
			if(fields.date && fields.time){
				let str = fields.date.value.format('YYYY-MM-DD') + ' ' + 
							fields.time.value.format('HH:mm:ss');
				datetm.parse(str, 'YYYY-MM-DD HH:mm:ss');
				if(fields.zone){
					datetm.setZone(fields.zone.value);
				}
			}

			return (
				<div className="horosa-bazi-input-stack">
					<div className="horosa-side-panel-heading">
						<div>
							<div className="horosa-side-panel-title">八字设置</div>
							<div className="horosa-side-panel-subtitle">时间、地点与排盘选项</div>
						</div>
					</div>
					<XQSideSection iconName={sideSectionIcon('time')} title="时间与地点" collapsible={false}>
					<SpaceTimePanel
						className="horosa-bazi-time-control"
						fields={fields}
						value={datetm}
						onTimeChange={this.onTimeChanged}
						timeHook={this.tmHook}
						onGeoChange={this.changeGeo}
					/>
					</XQSideSection>
					<XQSideSection iconName={sideSectionIcon('switches')} title="起盘选项" storageKey="bazi.options" className="horosa-side-input-section">
					<div className="horosa-field-grid">
						<div className="horosa-field-block" title="「未知」按男命排(大运顺逆/小运需性别择一,通行默认男)——与选「男」输出相同">
							<div className="horosa-field-label">性别</div>
							<Select value={fields.gender.value} onChange={this.onGenderChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value={-1}>未知(按男排)</Option>
								<Option value={0}>女</Option>
								<Option value={1}>男</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label" title="只作用于八字页(紫微 / 七政 / 六壬 / 金口诀不跟随);新命盘或载入命盘时复位;载入命盘自带的口径优先于全局设置">时间算法</div>
							<Select value={fields.timeAlg.value} onChange={this.onTimeAlgChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value={0}>真太阳时</Option>
								<Option value={3}>平太阳时</Option>
								<Option value={1}>直接时间</Option>
								<Option value={2} disabled title="此档尚无独立换算(等同直接时间),暂不可选">春分定卯时(暂按直接时间)</Option>
							</Select>
						</div>
					</div>
					<div className="horosa-field-grid">
						<div className="horosa-field-block">
							<div className="horosa-field-label">长生</div>
							<Select value={fields.phaseType.value} onChange={this.onPhaseTypeChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								{/* 前两档的真语义是「不分阴阳(阴干随其阳干搭档同起同顺)」+ 土的寄宫不同,
								    只写「火土同/水土同」会让人以为它们与第三档只差土 —— 标签里点明阴阳同序。 */}
								<Option value={0}>长生火土同（阴阳同序）</Option>
								<Option value={1}>长生水土同（阴阳同序）</Option>
								<Option value={2}>长生阳顺阴逆</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label">神煞查法</div>
							<Select value={fields.godKeyPos.value} onChange={this.onGodKeyPosChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value='年'>按年柱查</Option>
								<Option value='日'>按日柱查</Option>
								<Option value='年日'>年柱日柱都查</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label" title="天医两家起法只取其一:协纪辨方书正月起戌顺行、地医为其对冲;子平月支退一位(正月见丑)、无地医">天医口径</div>
							<Select value={(this.props.baziOpt && this.props.baziOpt.tianyiSchool) || 'xieji'} onChange={this.onTianyiSchoolChange} disabled={outOfDomain} title={outOfDomain ? OUT_OF_DOMAIN_TITLE : undefined} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value="xieji">协纪辨方书(兼地医)</Option>
								<Option value="ziping">子平(月支退一位)</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label" title="只作用于八字页(紫微 / 七政 / 六壬 / 金口诀不跟随);新命盘或载入命盘时复位;载入命盘自带的口径优先于全局设置">晚子时</div>
							{/* 四态语义单选(dayBoundary 权威口径,23:30 自检锚):
							    子初换日        =after23NewDay 1+lateZi 1(23点即换日柱,时干次日起;壬寅庚子)
							    子初换日·时干今日=1+0(日柱进位、时干按钟面当天干起;壬寅戊子)
							    夜子时          =0+1(日柱守今,时干次日起;辛丑庚子)
							    子正换日        =0+0(24点换日,时干今日起;辛丑戊子)
							    不动控件=两键都不写=零回归。 */}
							<Select
								value={(() => {
									const a23 = (fields.after23NewDay.value === 1 || fields.after23NewDay.value === '1');
									const lz = resolveLateZiHourUseNextDay(fields.lateZiHourUseNextDay && fields.lateZiHourUseNextDay.value);
									const lzToday = (lz === 0 || lz === '0' || lz === false);
									if(a23){ return lzToday ? 'zichuToday' : 'zichu'; }
									return lzToday ? 'zizheng' : 'yezi';
								})()}
								onChange={this.onZiHourModeChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value='zichu'>子初换日（23点即换日）</Option>
								<Option value='zichuToday'>子初换日·时干今日（23点换日·时干按当天）</Option>
								<Option value='yezi'>夜子时（日守今·时干次日）</Option>
								<Option value='zizheng'>子正换日（24点换日·时干今日）</Option>
							</Select>
						</div>
						{/* 节气微调（adjustJieqi）：本地引擎尚未实现该算法（Java 后端是把节气 JDN 平移 (|lat|−35)×2 天），
						    选了不生效 → 暂隐藏该控件，避免误导（字段保留 model 默认 0，不删；待本地实现节气纬度平移后再恢复）。
						<div className="horosa-field-block">
							<div className="horosa-field-label">节气</div>
							<Select size='small' style={{width: '100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown" value={fields.adjustJieqi.value} onChange={this.onChangeAdjustJieqi}>
								<Option value={0}>不调整节气</Option>
								<Option value={1}>按纬度调整</Option>
							</Select>
						</div>
						*/}
						<div className="horosa-field-block">
							<div className="horosa-field-label">命宫起法</div>
							<Select value={(this.props.baziOpt && this.props.baziOpt.minggongMethod) || 'tongxing'} onChange={this.onMingGongMethodChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value="tongxing">通行版</Option>
								<Option value="shufa">子平数法</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label">月律分野</div>
							<Select value={(this.props.baziOpt && this.props.baziOpt.fenyeVersion) || 'common'} onChange={this.onFenyeVersionChange} disabled={outOfDomain} title={outOfDomain ? OUT_OF_DOMAIN_TITLE : undefined} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value="common">通行版</Option>
								<Option value="fajue" title="据《三命通会》〈论人元司事〉分日表；午、酉、子三月个别日数与原文不同（使各月合三十日），详见帮助">法诀版</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label">南半球月令</div>
							<Select value={(this.props.baziOpt && this.props.baziOpt.southMonth) || 'none'} onChange={this.onSouthMonthChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value="none">不对冲</Option>
								<Option value="chong">对冲</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label">起运精度</div>
							<Select value={(this.props.baziOpt && this.props.baziOpt.dayunPrecision) || 'precise'} onChange={this.onDayunPrecisionChange} disabled={outOfDomain} title={outOfDomain ? OUT_OF_DOMAIN_TITLE : undefined} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value="precise">精确(年月日)</Option>
								<Option value="integer">整数(取整岁)</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label">藏干版本</div>
							<Select value={(this.props.baziOpt && this.props.baziOpt.cangVersion) || 'common'} onChange={this.onCangVersionChange} disabled={outOfDomain} title={outOfDomain ? OUT_OF_DOMAIN_TITLE : undefined} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value="common">通行版</Option>
								<Option value="fenye">分野加权</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label">生肖归属</div>
							<Select value={(this.props.baziOpt && this.props.baziOpt.zodiacBoundary) || 'lichun'} onChange={this.onZodiacBoundaryChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value="lichun">立春</Option>
								<Option value="lunar">正月初一</Option>
							</Select>
						</div>
					</div>
					</XQSideSection>
					<XQSideSection iconName={sideSectionIcon('school')} title="断命流派" storageKey="bazi.school" className="horosa-side-input-section">
					<div className="horosa-bazi-school-field">
						<div className="horosa-field-label">主用流派</div>
						<Select value={(this.props.baziOpt && this.props.baziOpt.school) || 'zonghe'} onChange={this.onSchoolChange} disabled={outOfDomain} title={outOfDomain ? OUT_OF_DOMAIN_TITLE : undefined} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
							<Option value="zonghe">传统综合</Option>
							<Option value="fuyi">扶抑派</Option>
							<Option value="geju">格局派</Option>
							<Option value="tiaohou">调候派</Option>
							<Option value="bingyao">病药派</Option>
							{/* 通关派:引擎(computeTongGuan)与对照表、右栏高亮映射一直都有,唯独下拉漏了这一档 → 选不中、恒不高亮。 */}
							<Option value="tongguan">通关派</Option>
							<Option value="mangpai">盲派</Option>
							<Option value="nayin">纳音古法</Option>
						</Select>
					</div>
					</XQSideSection>
					<XQSideSection iconName={sideSectionIcon('display')} title="显示" storageKey="bazi.display" className="horosa-side-input-section">
					<div className="horosa-field-grid">
						{/* 刑冲破害关系层只画在新星阙 UI 的细盘/简盘(BaZiFineChart);
						    旧星阙 UI 与古法盘都不读这一项 —— 置灰 + title,别让人对着没反应的开关较劲。 */}
						<div className="horosa-field-block" title={relationsDead ? deadHint('刑冲破害关系层') : undefined}>
							<div className="horosa-field-label">刑冲破害</div>
							<Select disabled={relationsDead} value={this.props.baziOpt.showRelations === false ? 0 : 1} onChange={this.onShowRelationsChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value={1}>显示</Option>
								<Option value={0}>隐藏</Option>
							</Select>
						</div>
						{/* 旧星阙 UI 的中栏/右栏都不读这一项(神煞页恒列),置灰说明。 */}
						<div className="horosa-field-block" title={legacyUi ? deadHint('神煞显示开关') : undefined}>
							<div className="horosa-field-label">神煞</div>
							<Select disabled={legacyUi} value={this.props.baziOpt.showShenSha === false ? 0 : 1} onChange={this.onShowShenShaChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value={1}>显示</Option>
								<Option value={0}>隐藏</Option>
							</Select>
						</div>
						{/* 综合派/纳音古法本身不出单派喜忌徽标(见 BaZiAncientChart 的 school 判据),
						    此档下开关点了盘面零变化 —— 置灰并说明,别让人以为开关坏了。 */}
						{(() => {
							const sch = (this.props.baziOpt && this.props.baziOpt.school) || 'zonghe';
							// 旧星阙 UI 同样不出徽标(只有新 UI 的细盘/古法盘读这一项)。
							const noMarks = (sch === 'zonghe' || sch === 'nayin') || legacyUi;
							return (
								<div className="horosa-field-block">
									<div className="horosa-field-label">流派标记</div>
									<Select value={this.props.baziOpt.showSchoolMarks === false ? 0 : 1} onChange={this.onShowSchoolMarksChange}
										disabled={noMarks} title={legacyUi ? deadHint('流派喜忌徽标') : (noMarks ? '当前流派(传统综合 / 纳音古法)本身不出单派喜忌徽标;换扶抑/格局/调候等单派后此项生效' : undefined)}
										size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
										<Option value={1}>显示</Option>
										<Option value={0}>隐藏</Option>
									</Select>
								</div>
							);
						})()}
						{/* 小运行只在新星阙 UI 的行运轴(BaZiLuckFlowPanel)上;旧 UI 的小运页恒列。 */}
						<div className="horosa-field-block" title={legacyUi ? deadHint('行运轴的小运行') : undefined}>
							<div className="horosa-field-label">小运</div>
							<Select disabled={legacyUi} value={this.props.baziOpt.showXiaoyun === false ? 0 : 1} onChange={this.onShowXiaoyunChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value={1}>显示</Option>
								<Option value={0}>隐藏</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label">年龄</div>
							<Select value={(this.props.baziOpt && this.props.baziOpt.ageStyle) || 'nominal'} onChange={this.onAgeStyleChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value="nominal">虚岁</Option>
								<Option value="real">周岁</Option>
							</Select>
						</div>
						<div className="horosa-field-block">
							<div className="horosa-field-label">界面样式</div>
							<Select value={this.props.baziOpt.uiMode || 'modern'} onChange={this.onUiModeChange} size='small' style={{width:'100%'}} dropdownMatchSelectWidth={false} dropdownClassName="horosa-bazi-field-dropdown">
								<Option value="modern">新星阙UI</Option>
								<Option value="legacy">旧星阙UI</Option>
							</Select>
						</div>
					</div>
					<div className="horosa-bazi-option-card">
						<XQCheckbox checked={this.props.baziOpt.onlyZiGanShen} onChange={this.onOnlyZiganChange}>只显示地支藏干十神</XQCheckbox>
					</div>
					{this.props.baziOpt.showShenSha === false ? null : (
						<div className="horosa-bazi-shensha-groups">
							<div className="horosa-field-label">神煞分组（关组即隐藏该组）</div>
							{/* 紫微左栏同款卡片式勾选(共享 ziwei-option-card 描金小卡规则族),每组独立开关。 */}
							{[['ji', '吉神'], ['xiong', '凶煞'], ['yue', '月令系'], ['ri', '日柱系']].map(([k, label]) => (
								<XQCheckbox key={k}
									checked={!((this.props.baziOpt.shenshaGroups || {})[k] === false)}
									onChange={(e)=>this.onShenshaGroupToggle(k, e.target.checked)}>{label}</XQCheckbox>
							))}
						</div>
					)}
					</XQSideSection>
				</div>

			);
		}

}

export default CnTraditionInput;
