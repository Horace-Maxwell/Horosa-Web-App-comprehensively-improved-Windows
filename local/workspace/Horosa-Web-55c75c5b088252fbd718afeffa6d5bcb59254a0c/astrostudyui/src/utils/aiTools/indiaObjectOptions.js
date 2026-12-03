// cast_technique 起印占盘(indiachart)时可在 options 里给的两项对象型设置 —— 页面上是逐张分盘的下拉与一张大运流派开关表,
// 挂载齿轮里没有它们的控件(对象型、手输 JSON 易错),所以齿轮表不认;这里单独认:
//   · indiaVargaVariant:{ d2: 'parivritti', 'D30': 'equal', 3: 'jagannatha', … } —— 分盘算法(键写 d2 / D2 / 2 都认);'standard' = 回到标准
//   · indiaDashaVariants:{ charaDirection: 'ninth_foot', … } —— 大运流派开关(21 项);写回该项的缺省 = 回到缺省
// 做法与逐星容许度同:只对这一次、不保存 —— 合并进这次用的档案副本(给的项覆盖,没给的照盘现状),档案字段本就经 record→fields 透传到请求。
// 逐项按页面同一份档位校验;不合法的如实列进没生效的项(写明可选值),合法的照用。
import * as AstroConst from '../../constants/AstroConst';
import { buildFieldObject } from '../aiAnalysisContext/recordFields';

export const INDIA_OBJECT_OPTION_KEYS = Object.freeze(['indiaVargaVariant', 'indiaDashaVariants']);
const isPlain = (v)=>!!v && typeof v === 'object' && !Array.isArray(v);
const optText = (opts)=>opts.map((o)=>`${o.value}(${o.label})`).join(' / ');

function vargaChartOf(k){
	const m = /^[dD]?(\d+)$/.exec(`${k}`.trim());
	return m ? (AstroConst.INDIA_VARGA_VARIANT_CHARTS || []).find((c)=>c.chartnum === Number(m[1])) || null : null;
}

// 给 describe_settings 用:两项的全部档位
export function indiaObjectOptionCatalog(){
	return [
		{ key: 'indiaVargaVariant', type: 'object', description: '分盘算法:键是分盘(d2 / d3 / d5 / d11 / d24 / d30),值是该分盘的算法;standard = 标准。只对这一次起盘生效',
			charts: (AstroConst.INDIA_VARGA_VARIANT_CHARTS || []).map((c)=>({ chart: `d${c.chartnum}`, label: c.label, options: c.options.map((o)=>({ value: o.value, label: o.label })) })) },
		{ key: 'indiaDashaVariants', type: 'object', description: '大运流派开关:键是开关名,值是该开关的档位;写回缺省 = 回到缺省。只对这一次起盘生效',
			switches: (AstroConst.INDIA_DASHA_VARIANT_SPECS || []).map((s)=>({ key: s.key, label: s.label, default: s.default, options: s.options.map((o)=>({ value: o.value, label: o.label })) })) },
	];
}

// 回 { rest: 去掉这两项后的 options, record: 合并后的档案副本(没有合法项时原样), ignored: [{ key, reason, message }], applied: { 键: 值 } }
export function applyIndiaObjectOptions(technique, options, record){
	const opts = isPlain(options) ? options : {};
	const rest = {};
	Object.keys(opts).forEach((k)=>{ if(INDIA_OBJECT_OPTION_KEYS.indexOf(k) < 0){ rest[k] = opts[k]; } });
	const given = INDIA_OBJECT_OPTION_KEYS.filter((k)=>opts[k] !== undefined && opts[k] !== null);
	const ignored = [];
	const applied = {};
	if(!given.length){ return { rest, record, ignored, applied }; }
	if(technique !== 'indiachart'){
		given.forEach((k)=>ignored.push({ key: k, reason: 'unknown', message: '这一项只对印占盘(indiachart)有效' }));
		return { rest, record, ignored, applied };
	}
	let fields = {};
	try{ fields = buildFieldObject(record || {}) || {}; }catch(e){ fields = {}; }
	const patch = {};
	if(opts.indiaVargaVariant !== undefined && opts.indiaVargaVariant !== null){
		const raw = opts.indiaVargaVariant;
		if(!isPlain(raw)){
			ignored.push({ key: 'indiaVargaVariant', reason: 'invalid', message: '要给对象:键是分盘(如 d2),值是该分盘的算法' });
		}else{
			const map = { ...AstroConst.normalizeIndiaVargaVariantMap(fields.indiaVargaVariant ? fields.indiaVargaVariant.value : null) };
			let ok = 0;
			Object.keys(raw).forEach((k)=>{
				const c = vargaChartOf(k);
				const v = `${raw[k]}`;
				if(!c){ ignored.push({ key: `indiaVargaVariant.${k}`, reason: 'invalid', message: `这张分盘没有可选算法(有可选算法的是 ${(AstroConst.INDIA_VARGA_VARIANT_CHARTS || []).map((x)=>`d${x.chartnum}`).join(' / ')})` }); return; }
				if(!c.options.some((o)=>o.value === v)){ ignored.push({ key: `indiaVargaVariant.${k}`, reason: 'invalid', message: `${c.label} 没有「${v}」这一档;可选:${optText(c.options)}` }); return; }
				if(v === 'standard'){ delete map[String(c.chartnum)]; }else{ map[String(c.chartnum)] = v; }
				ok += 1;
			});
			if(ok){
				const norm = AstroConst.normalizeIndiaVargaVariantMap(map);
				patch.indiaVargaVariant = JSON.stringify(norm);
				applied.indiaVargaVariant = norm;
			}
		}
	}
	if(opts.indiaDashaVariants !== undefined && opts.indiaDashaVariants !== null){
		const raw = opts.indiaDashaVariants;
		if(!isPlain(raw)){
			ignored.push({ key: 'indiaDashaVariants', reason: 'invalid', message: '要给对象:键是开关名,值是档位' });
		}else{
			const map = { ...AstroConst.normalizeIndiaDashaVariants(fields.indiaDashaVariants ? fields.indiaDashaVariants.value : null) };
			let ok = 0;
			Object.keys(raw).forEach((k)=>{
				const spec = (AstroConst.INDIA_DASHA_VARIANT_SPECS || []).find((s)=>s.key === k);
				const v = `${raw[k]}`;
				if(!spec){ ignored.push({ key: `indiaDashaVariants.${k}`, reason: 'invalid', message: '没有这个大运流派开关(开关名用 describe_settings facet=mount technique=indiachart 查)' }); return; }
				if(!spec.options.some((o)=>o.value === v)){ ignored.push({ key: `indiaDashaVariants.${k}`, reason: 'invalid', message: `${spec.label} 没有「${v}」这一档;可选:${optText(spec.options)}` }); return; }
				if(v === spec.default){ delete map[k]; }else{ map[k] = v; }
				ok += 1;
			});
			if(ok){
				const norm = AstroConst.normalizeIndiaDashaVariants(map);
				patch.indiaDashaVariants = norm;
				applied.indiaDashaVariants = norm;
			}
		}
	}
	return { rest, record: Object.keys(patch).length ? { ...(record || {}), ...patch } : record, ignored, applied };
}
