// 主限法请求构参(纯函数):主限表 / 主限盘 / 主限天球与外部调用方共用同一份构参,防两处漂移。
// ctx = { chartObj, fields } —— 即页面的 this.props.chartObj / this.props.fields。
// 由 AstroDirectMain 的 getDesiredPdConfig / buildPrimaryDirectionRequest 原样搬出(方法体逐行不变,
// 只把 this.props.* 换成 ctx.*);合同:components/direction/__tests__/pdRequestPure.test.js。
import { DEFAULT_PD_METHOD, DEFAULT_PD_TIME_KEY, normalizePdType, PD_EXTRA_SETTING_KEYS, pickPdExtraSettings, pdExtraRequestParams } from '../../../utils/primaryDirectionSync';
import { classicalBackendOverridesFromFields, chartOrbOverridesFromFields } from '../../../utils/classicalChartGlobals';
import { normalizePdYears, buildPrimaryDirectionFetchFields } from './fetchFields';

export function getDesiredPdConfigFor(ctx, chartObj, override = {}){
	const chart = chartObj || (ctx && ctx.chartObj) || {};
	const params = chart.params || {};
	const fields = (ctx && ctx.fields) || {};
	// 解析顺序:override(本次「计算」选择) → chart.params(已落库) → fields(表单) → 默认。
	const pick = (key)=>{
		if(override[key] !== undefined && override[key] !== null){
			return override[key];
		}
		if(params[key] !== undefined && params[key] !== null){
			return params[key];
		}
		if(fields[key] && fields[key].value !== undefined && fields[key].value !== null){
			return fields[key].value;
		}
		return undefined;
	};
	const toFlag = (v)=>(v === true || v === 1 || v === '1' || v === 'true') ? 1 : 0;
	// 顺向 / 逆向 默认都开(用户偏好「顺逆都开」):仅显式 0/false 才关。
	const offIf = (v)=>(v === 0 || v === '0' || v === false || v === 'false') ? 0 : 1;
	const pdDirect = offIf(pick('pdDirect'));
	const pdConverse = offIf(pick('pdConverse'));
	return {
		pdMethod: override.pdMethod || (params.pdMethod
			? params.pdMethod
			: (fields.pdMethod ? fields.pdMethod.value : DEFAULT_PD_METHOD)),
		pdTimeKey: override.pdTimeKey || (params.pdTimeKey
			? params.pdTimeKey
			: (fields.pdTimeKey ? fields.pdTimeKey.value : DEFAULT_PD_TIME_KEY)),
		pdYears: normalizePdYears(override.pdYears !== undefined && override.pdYears !== null ? override.pdYears
			: (params.pdYears !== undefined && params.pdYears !== null ? params.pdYears
			: (fields.pdYears ? fields.pdYears.value : 100))),
		// 方向类型是三值(0 In Zodiaco / 1 In Mundo / 4 Field Plane),不是开关:此前按 0/1 开关归一 → Field Plane 恒被压成 0
		pdtype: normalizePdType(pick('pdtype')),
		pdDirect,
		pdConverse,
		pdAntiscia: toFlag(pick('pdAntiscia')),
		pdTerms: toFlag(pick('pdTerms')),
		// P0 解耦补齐维:投影/定局/框架/平行×2/自定义率/S·P 清单/界系(默认=引擎缺省)。
		pdProjection: pick('pdProjection') || 'ptolemy',
		pdFrame: pick('pdFrame') || 'alcabitius',
		pdFramework: pick('pdFramework') || 'aspect',
		pdParallel: toFlag(pick('pdParallel')),
		pdRaptParallel: toFlag(pick('pdRaptParallel')),
		pdTimeKeyCustom: (()=>{ const v = pick('pdTimeKeyCustom'); const n = Number(v); return (v !== undefined && Number.isFinite(n) && n > 0) ? n : null; })(),
		pdSignificators: Array.isArray(pick('pdSignificators')) && pick('pdSignificators').length ? pick('pdSignificators') : null,
		pdPromissorTypes: Array.isArray(pick('pdPromissorTypes')) && pick('pdPromissorTypes').length ? pick('pdPromissorTypes') : null,
		termsVariant: (()=>{ const v = Number(pick('termsVariant')); return (v >= 1 && v <= 4) ? v : 0; })(),
		// 设置项登记表(相位侧 / 传统逆向 / 取点四项):同一解析顺序,全套归一值
		pdExtra: pickPdExtraSettings(override.pdExtra, params,
			PD_EXTRA_SETTING_KEYS.reduce((acc, key)=>{
				if(fields[key]){ acc[key] = fields[key].value; }
				return acc;
			}, {})),
	};
}

export function buildPrimaryDirectionRequestFor(ctx, chartObj, override = {}){
	const chart = chartObj || (ctx && ctx.chartObj) || {};
	const desired = getDesiredPdConfigFor(ctx, chart, override);
	const nextFields = buildPrimaryDirectionFetchFields(
		override.fields || (ctx && ctx.fields),
		chart,
		desired.pdMethod,
		desired.pdTimeKey,
		desired.pdYears,
		{
			pdtype: desired.pdtype,
			direct: desired.pdDirect === 1,
			converse: desired.pdConverse === 1,
			antiscia: desired.pdAntiscia === 1,
			terms: desired.pdTerms === 1,
			extra: desired.pdExtra,
		}
	);
	const dateValue = nextFields.date && nextFields.date.value;
	const timeValue = nextFields.time && nextFields.time.value;
	if(!dateValue || !timeValue || !dateValue.format || !timeValue.format){
		return null;
	}
	const dateStr = dateValue.format('YYYY/MM/DD');
	const timeStr = timeValue.format('HH:mm:ss');
	// 畸形日期(NaN)绝不发请求——否则后端 Datetime 抛错弹「param error」。
	if(`${dateStr}`.indexOf('NaN') >= 0 || `${timeStr}`.indexOf('NaN') >= 0){
		return null;
	}
	return {
		date: dateStr,
		time: timeStr,
		ad: nextFields.ad && nextFields.ad.value !== undefined ? nextFields.ad.value : (dateValue.ad !== undefined ? dateValue.ad : 1),
		zone: nextFields.zone ? nextFields.zone.value : undefined,
		lat: nextFields.lat ? nextFields.lat.value : undefined,
		lon: nextFields.lon ? nextFields.lon.value : undefined,
		gpsLat: nextFields.gpsLat ? nextFields.gpsLat.value : undefined,
		gpsLon: nextFields.gpsLon ? nextFields.gpsLon.value : undefined,
		hsys: nextFields.hsys ? nextFields.hsys.value : 0,
		southchart: nextFields.southchart ? nextFields.southchart.value : 0,
		zodiacal: nextFields.zodiacal ? nextFields.zodiacal.value : 0, siderealAyanamsa: nextFields.siderealAyanamsa ? nextFields.siderealAyanamsa.value : '',
		tradition: nextFields.tradition ? nextFields.tradition.value : 0,
		strongRecption: nextFields.strongRecption ? nextFields.strongRecption.value : 0,
		simpleAsp: nextFields.simpleAsp ? nextFields.simpleAsp.value : 0,
		virtualPointReceiveAsp: nextFields.virtualPointReceiveAsp ? nextFields.virtualPointReceiveAsp.value : 0,
		doubingSu28: nextFields.doubingSu28 ? nextFields.doubingSu28.value : 0,
		predictive: true,
		includePrimaryDirection: true,
		showPdBounds: nextFields.showPdBounds ? nextFields.showPdBounds.value : 1,
		pdtype: desired.pdtype,
		pdMethod: desired.pdMethod,
		pdTimeKey: desired.pdTimeKey,
		pdYears: desired.pdYears,
		pdDirect: desired.pdDirect,
		pdConverse: desired.pdConverse,
		pdAntiscia: desired.pdAntiscia,
		pdTerms: desired.pdTerms,
		pdProjection: desired.pdProjection,
		pdFrame: desired.pdFrame,
		pdFramework: desired.pdFramework,
		pdParallel: desired.pdParallel,
		pdRaptParallel: desired.pdRaptParallel,
		...(desired.pdTimeKeyCustom ? { pdTimeKeyCustom: desired.pdTimeKeyCustom } : {}),
		...(desired.pdSignificators ? { pdSignificators: desired.pdSignificators } : {}),
		...(desired.pdPromissorTypes ? { pdPromissorTypes: desired.pdPromissorTypes } : {}),
		...pdExtraRequestParams(desired.pdExtra),
		termsVariant: desired.termsVariant,
		// 古典设置单源接入(此前仅 termsVariant 手拼=其余古典档对主限族空转;
		// /predict/pd 装饰器统一 push,条件发送保默认态字节不变=golden 540 天然守护)。
		// 页面显式界系必须胜出:desired.termsVariant 的真值序=override(本次对话框
		// 选择)>params(已落库)>fields,而 spread 在其后会用 fields 值静默覆盖——全局仓非默认
		// 时主限页任何异档选择「永不可达」。剔除 spread 里的 termsVariant(delete 法保键序=
		// 不翻缓存键);非自定义界(≠4)时连剔表体伴生键,防已废 12 座表随请求。
		...(()=>{
			const cls = classicalBackendOverridesFromFields(nextFields || {});
			delete cls.termsVariant;
			if(desired.termsVariant !== 4){
				delete cls.customTermsDay; delete cls.customTermsNight;
			}else if(!cls.customTermsDay){
				// 页面显式选自定义界(4)而 fields≠4:spread 无从附表(WP-7 触发条件=
				// fields 值为 4)——裸发 4 后端静默回落埃及,而 UI/params/快照全标「自定义界表」
				// 且 needsPrimaryDirectionLoad 判 4===4 永久停错档。随盘 fields 表体优先,
				// 回落本机编辑器仓;仍无表=照 chartRequest.js WP-7 口径降级不发 4。
				const fDay = nextFields && nextFields.customTermsDay ? nextFields.customTermsDay.value : undefined;
				const fNight = nextFields && nextFields.customTermsNight ? nextFields.customTermsNight.value : undefined;
				let day = Array.isArray(fDay) && fDay.length === 12 ? fDay : null;
				let night = Array.isArray(fNight) && fNight.length === 12 ? fNight : null;
				if(!day){
					try{
						const t = require('../../../utils/customCalibreStores').loadCustomTerms();
						if(t && Array.isArray(t.day) && t.day.length === 12){ day = t.day; night = Array.isArray(t.night) && t.night.length === 12 ? t.night : night; }
					}catch(e){ /* 无编辑器仓=降级 */ }
				}
				if(day){
					cls.customTermsDay = day;
					if(night){ cls.customTermsNight = night; }
				}else{
					// 无表降级埃及:手写 termsVariant 行在本 IIFE 之前已求值(对象字面量按序),
					// 改 desired 无效——由 spread 同名键覆盖(spread 在后=后者胜)。
					cls.termsVariant = 0;
				}
			}
			return cls;
		})(),
		// 随盘容许度:主限请求回来的那份盘会写回全局当本命盘用,不带就把相位表冲回默认容许度
		...chartOrbOverridesFromFields(nextFields || {}),
		pdaspects: nextFields.pdaspects ? nextFields.pdaspects.value : [0, 60, 90, 120, 180],
		name: nextFields.name ? nextFields.name.value : null,
		pos: nextFields.pos ? nextFields.pos.value : null,
		cid: null,
	};
}

// 主限页把「已落库」的主限口径交给表格 / 天球时的取值(render 里原样搬出):chart.params 已落库 → fields → 默认。
// 方法 / 时间钥匙 / 年数 / 黄道·世俗 / 顺逆 / 映点 / 界 八项 + 解耦九键(ext = getDesiredPdConfigFor 同口径)。
// 主限天球与主限页同一出处;合同:components/direction/__tests__/pdRequestPure.test.js。
export function appliedPdConfigFor(ctx){
	const chartObj = ctx && ctx.chartObj;
	const fields = ctx && ctx.fields;
	const chartParams = chartObj && chartObj.params ? chartObj.params : {};
	const pdMethod = chartParams.pdMethod
		? chartParams.pdMethod
		: (fields && fields.pdMethod ? fields.pdMethod.value : 'core_alchabitius');
	const pdTimeKey = chartParams.pdTimeKey
		? chartParams.pdTimeKey
		: (fields && fields.pdTimeKey ? fields.pdTimeKey.value : 'Ptolemy');
	const pdYears = normalizePdYears(chartParams.pdYears !== undefined && chartParams.pdYears !== null
		? chartParams.pdYears
		: (fields && fields.pdYears ? fields.pdYears.value : 100));
	return {
		pdMethod,
		pdTimeKey,
		pdYears,
		pdType: normalizePdType(chartParams.pdtype),
		pdDirect: chartParams.pdDirect === 0 ? 0 : 1,
		pdConverse: (chartParams.pdConverse === 0 || chartParams.pdConverse === false) ? 0 : 1,
		pdAntiscia: chartParams.pdAntiscia ? 1 : 0,
		pdTerms: chartParams.pdTerms ? 1 : 0,
		ext: getDesiredPdConfigFor(ctx, chartObj),
	};
}
