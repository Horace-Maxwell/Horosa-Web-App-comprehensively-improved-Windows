// AI 建事盘 · 冻结的起盘口径按技法页「存为事盘」的形状落档。
// 挂载齿轮落在 payload 顶层(optionsPath '')的技法,页面存档并不都写在顶层:卜卦 / 择日 / 世俗盘存 payload.extra.* 与 payload.settings、
// 皇极经世 / 太玄 / 荆诀 / 五兆 / 神易数存 payload.options.*、金口诀的「自动」档另有是否手选的标记、六壬 / 金口诀的问测人存出生档与行年。
// 建档若照齿轮写在顶层:载回技法页读不到(按缺省流派 / 参数开),挂载重算却把顶层当齿轮层按建档口径算 —— 两边口径不一。
// 这里按技法登记转换:冻结的齿轮值 → 页面存档形状;顶层只留给之后挂载齿轮的改动(与「顶层 = 齿轮层」的约定一致)。
// 解码以挂载侧为准(flattenHoraryStored / flattenElectionStored / flattenMundaneStored / flattenOptionsStored / 各技法 regenerate):
//   '' = 随流派 / 随存档,不写;HORARY_JUDGE_EMPTY = 判读参数的空串档;开关型转布尔;本命合参「不合参」= 存成空串。
// 只登记「页面存档形状与齿轮落点不同」的技法;其余照 freezeCaseOptions 的落点(页面本来就读那一层)。
// 幂等:整形两次 = 整形一次。顶层没有某个齿轮键(已整形过 / 页面存的)时以存档层(extra / options / settings)现有的值为准,
// 不回退出厂缺省 —— 开机补整形据此判「早先的档」(整形会改东西的才算),已是页面形状、只缺记号的再整形也不改一个字。
import { mundaneCastTimeOf } from '../mundaneCastTime';
import { getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { HORARY_JUDGE_EMPTY, isElectionNatalNone, horarySchoolOrDefault, mundaneStoredYearKey } from '../techniqueMountSettings/divinationFields';
import { HORARY_PARAM_SPEC, horaryBackendFields } from '../../divination/horary/horarySchools';
import { ELECTION_PARAM_SPEC } from '../../divination/election/electionParams';
import { schoolOf as westernSchoolOf } from '../../divination/election/westernSchools';
import { parseDateParts, datePartOf, formatSignedDate } from '../dateStrSafe';

const blank = (v)=>v === undefined || v === null || v === '';
const own = (o, k)=>!!o && Object.prototype.hasOwnProperty.call(o, k);

// 取出该技法的冻结齿轮值(按挂载字段名;字段自带 normalize 的先归一,与挂载侧读齿轮同口径)与去掉这些键后的 payload
function splitFrozen(technique, payload){
	const schema = getTechniqueSettingsSchema(technique);
	const fields = schema && Array.isArray(schema.fields) ? schema.fields : [];
	const rest = { ...(payload || {}) };
	const frozen = {};
	fields.forEach((f)=>{
		if(!own(rest, f.name)){ return; }
		let v = rest[f.name];
		delete rest[f.name];
		if(typeof f.normalize === 'function' && !blank(v)){
			try{ v = f.normalize(v); }catch(_e){ v = undefined; }
		}
		if(v !== undefined){ frozen[f.name] = v; }
	});
	return { frozen, rest };
}

const bool = (v)=>v === true || v === 1 || v === '1' || v === 'true';
const asObj = (v)=>(v && typeof v === 'object' && !Array.isArray(v) ? v : {});

// 卜卦:页面存档 = settings(黄道 / 宫制 / 守护 + 流派后端字段)+ extra.horarySchool / horaryOverrides / questionCategory + 顶层 questionCategory
async function horaryShape(payload, frozen){
	const { explicitDivinationChartParams } = await import('../aiAnalysisContext/regenHoraryElection');
	const sx = asObj(payload.extra);
	const school = horarySchoolOrDefault(own(frozen, 'horarySchool') ? frozen.horarySchool : sx.horarySchool);
	const hpGiven = HORARY_PARAM_SPEC.some((sp)=>sp.scope === 'horary' && own(frozen, `hp_${sp.key}`));
	const overrides = hpGiven ? {} : { ...asObj(sx.horaryOverrides) };
	if(hpGiven){
		HORARY_PARAM_SPEC.forEach((sp)=>{
			if(sp.scope !== 'horary'){ return; }
			const v = frozen[`hp_${sp.key}`];
			if(blank(v)){ return; }   // 随流派
			if(v === HORARY_JUDGE_EMPTY){ overrides[sp.key] = ''; return; }   // 判读参数自带的空串档
			overrides[sp.key] = sp.type === 'switch' ? bool(v) : v;
		});
	}
	const topic = !blank(frozen.topicId) ? `${frozen.topicId}` : (!blank(sx.questionCategory) ? `${sx.questionCategory}` : (!blank(payload.questionCategory) ? `${payload.questionCategory}` : 'general'));
	// 页面换流派即把该流派的后端字段(宫制 / 界 / 三分集 / 福点反转…)写进盘面,存为事盘时随 settings 落档;盘面参数显式给了的最后覆盖。
	// 顶层没有流派 / 判读参数 / 盘面参数(已整形过)= 盘面按存档原样(再套一遍流派字段会盖掉建档时显式给的宫制)
	const chartExplicit = explicitDivinationChartParams(frozen);
	const touchSettings = own(frozen, 'horarySchool') || hpGiven || Object.keys(chartExplicit).length > 0;
	const settings = touchSettings
		? { ...asObj(payload.settings), ...horaryBackendFields(school, Object.keys(overrides).length ? overrides : null), ...chartExplicit }
		: { ...asObj(payload.settings) };
	const extra = { ...sx, horarySchool: school, horaryOverrides: overrides, questionCategory: topic };
	return { ok: true, payload: { ...payload, settings, extra, questionCategory: topic, topicId: null } };
}

// 择日:页面存档 = settings + extra.topicId / westSchool / electionParams / 事类专项 / crisisBase / natalRecordId + 顶层 topicId
async function electionShape(payload, frozen, record, deps){
	const { explicitDivinationChartParams, electionChartRecord, electionCrisisBaseAt } = await import('../aiAnalysisContext/regenHoraryElection');
	const sx = asObj(payload.extra);
	const topic = !blank(frozen.topicId) ? `${frozen.topicId}` : (!blank(sx.topicId) ? `${sx.topicId}` : 'marriage');
	const westSchool = own(frozen, 'westSchool') ? (blank(frozen.westSchool) ? 'modern_main' : `${frozen.westSchool}`) : (!blank(sx.westSchool) ? `${sx.westSchool}` : 'modern_main');
	const epGiven = ELECTION_PARAM_SPEC.some((sp)=>own(frozen, `ep_${sp.key}`));
	const electionParams = epGiven ? {} : { ...asObj(sx.electionParams) };
	if(epGiven){ ELECTION_PARAM_SPEC.forEach((sp)=>{ const v = frozen[`ep_${sp.key}`]; if(!blank(v)){ electionParams[sp.key] = v; } }); }
	// 页面选西方流派时该档带宫制就把盘面宫制换成它(现代主流不带 = 保持出厂整宫);盘面参数显式给了的最后覆盖。顶层没有流派 / 盘面参数 = 盘面按存档原样
	const sc = westernSchoolOf(westSchool);
	const chartExplicit = explicitDivinationChartParams(frozen);
	const settings = own(frozen, 'westSchool') || Object.keys(chartExplicit).length > 0
		? { ...asObj(payload.settings), ...(sc && sc.hsys !== null && sc.hsys !== undefined ? { hsys: sc.hsys } : {}), ...chartExplicit }
		: { ...asObj(payload.settings) };
	// 事类专项写页面自己的「没选」值(空串 / null / 关),载回时不沿用页面上一张盘留下的选择;顶层没这一项 = 存档里有的照留
	const special = (k, fromFrozen, none)=>(own(frozen, k) ? fromFrozen(frozen[k]) : (own(sx, k) ? sx[k] : none));
	const natalOf = (v)=>(blank(v) || isElectionNatalNone(v) ? '' : `${v}`);
	const extra = {
		...sx,
		topicId: topic,
		westSchool,
		electionParams,
		tradeSide: special('tradeSide', (v)=>(blank(v) ? '' : `${v}`), ''),
		talismanStar: special('talismanStar', (v)=>(blank(v) ? null : `${v}`), null),
		surgeryPart: special('surgeryPart', (v)=>(blank(v) ? null : `${v}`), null),
		surgeryPartOpposite: special('surgeryPartOpposite', (v)=>bool(v), false),
		crisisBase: own(sx, 'crisisBase') && !own(frozen, 'crisisDate') ? sx.crisisBase : null,
		natalRecordId: special('natalRecordId', natalOf, ''),
	};
	const next = { ...payload, settings, extra, topicId: topic, questionCategory: null };
	// 病始日期 → 危象日参照(页面「病始日期」同一取法:当日正午同地点起盘取月黄经,存 { date, moonLon });要本机计算服务
	if(!blank(frozen.crisisDate)){
		const base = await electionCrisisBaseAt(electionChartRecord({ ...record, payload: next }, next), `${frozen.crisisDate}`, deps && deps.fetchChartResult);
		if(base === null){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '择日「病始日期」要按那天正午起盘取月亮位置(需本机计算服务在线),这次没取到,事盘未建', retryable: true }; }
		if(base){ extra.crisisBase = base; }
	}
	return { ok: true, payload: next };
}

// 问测人出生(六壬 / 金口诀):页面存出生档 + 由它推出的行年(本命支 / 行年支);挂载有存档行年时按存档行年,与页面同一份。
// 行年与挂载「没有存档行年时」现推的是同一个函数(querentRunYearOf),建档时推一次落档
async function querentStored(frozen, record){
	if(blank(frozen.querentBirth)){ return null; }
	const bp = parseDateParts(`${frozen.querentBirth}`);
	if(!bp || bp.year < 1){ return null; }
	const { querentRunYearOf } = await import('../aiAnalysisContext/regenCase');
	const qr = querentRunYearOf(record, { querentBirth: frozen.querentBirth, querentGender: frozen.querentGender });
	if(!qr){ return null; }
	const gender = frozen.querentGender === 'female' || `${frozen.querentGender}` === '0' ? 0 : 1;
	return { qr, birth: { date: formatSignedDate(bp.year, bp.month, bp.day), time: '12:00:00', zone: (record && record.zone) || undefined, gender } };
}

// 六壬:页面存档的口径键本就在顶层(与齿轮同名同层),原样留在顶层;问测人出生另存出生档 birthDraft + 行年
async function liurengShape(payload, frozen, record){
	const next = { ...payload, ...frozen };
	const q = await querentStored(frozen, record);
	if(q){ Object.assign(next, { runyear: q.qr.runyear, benmingZhi: q.qr.benmingZhi, xingnianZhi: q.qr.xingnianZhi, birthDraft: q.birth }); }
	return { ok: true, payload: next };
}

// 金口诀:口径键在顶层(同名同层);地分 / 十二长生另带「是否自动」标记(页面按它决定随占时 / 日干还是钉住手选值);问测人出生存 birthSaved + 行年
async function jinkouShape(payload, frozen, record){
	const next = { ...payload, ...frozen };
	// 早先报数起卦存的原话键 diFenInput 页面不读(页面键 diFenSourceInput):换成页面键,「地分来源」一栏才显示得出
	if(own(next, 'diFenInput') && !own(next, 'diFenSourceInput')){
		if(!blank(next.diFenInput)){ next.diFenSourceInput = `${next.diFenInput}`; }
		delete next.diFenInput;
	}
	next.diFenAuto = blank(frozen.diFen) || frozen.diFen === 'auto';
	// 十二长生「自动·十干」('auto_gan')= 页面 wuxingAuto 记作 'gan'(随日干本身取十干长生),其余自动档记 true
	next.wuxingAuto = frozen.wuxing === 'auto_gan' ? 'gan' : (blank(frozen.wuxing) || frozen.wuxing === 'auto');
	const q = await querentStored(frozen, record);
	if(q){ Object.assign(next, { runyear: q.qr.runyear, birthSaved: q.birth }); }
	return { ok: true, payload: next };
}

// 起课时间那一年(皇极经世「所推之年」留空 = 按盘面年;页面没有「留空」这一档,存的是具体年份)
function caseYearOf(record){
	const dp = parseDateParts(datePartOf(`${(record && (record.divTime || record.birth)) || ''}`).replace(/\//g, '-'));
	return dp ? dp.year : null;
}

// 皇极经世:页面存档 = options.{ historyYear, classicKey, classicSectionIndex, xinyiOptions:{ method, 上下卦数 / 笔画 / 物象 / 方位 } }
const HUANGJI_XINYI_KEYS = [['xinyiMethod', 'method'], ['upperNum', 'upperNum'], ['lowerNum', 'lowerNum'], ['upperStrokes', 'upperStrokes'], ['lowerStrokes', 'lowerStrokes'], ['objectGua', 'objectGua'], ['direction', 'direction']];
async function huangjiShape(payload, frozen, record){
	const so = asObj(payload.options);
	const finiteYear = (v)=>!blank(v) && Number.isFinite(Number(v));
	// 所推之年:顶层给了用它;顶层留空 = 起课那年;顶层没有(已整形)= 存档里的
	const hy = finiteYear(frozen.historyYear) ? Number(frozen.historyYear)
		: (own(frozen, 'historyYear') || !finiteYear(so.historyYear) ? caseYearOf(record) : Number(so.historyYear));
	// 心易起法(报数 / 笔画 / 物象 / 方位):顶层给了任一项 = 按顶层整组重写(页面的「没选」= 空对象);顶层没有 = 存档里报的数照留
	const xGiven = HUANGJI_XINYI_KEYS.some(([g])=>own(frozen, g));
	const xinyiOptions = xGiven ? {} : { ...asObj(so.xinyiOptions) };
	if(xGiven){ HUANGJI_XINYI_KEYS.forEach(([g, k])=>{ if(!blank(frozen[g])){ xinyiOptions[k] = frozen[g]; } }); }
	const options = { ...so, classicSectionIndex: own(frozen, 'classicKey') || so.classicSectionIndex === undefined ? 0 : so.classicSectionIndex, xinyiOptions };
	if(hy !== null){ options.historyYear = hy; }
	if(!blank(frozen.classicKey)){ options.classicKey = frozen.classicKey; }
	return { ok: true, payload: { ...payload, options } };
}

// 太玄 / 荆诀:页面存档 = options.seed。种子留空 = 按起课时间派生 —— 页面没有这一档(每次起都带种子),按挂载同一个派生式算好写进去
function seedShape(seedOf){
	return async (payload, frozen, record)=>{
		const so = asObj(payload.options);
		// 顶层给了种子用它;顶层留空 = 按起课时间派生;顶层没有(已整形 / 报数起卦存的)= 存档里的种子照留
		let seed = own(frozen, 'seed') ? frozen.seed : so.seed;
		if(blank(seed)){
			const { buildFieldObject } = await import('../aiAnalysisContext/recordFields');
			seed = await seedOf(buildFieldObject(record));
		}
		const options = { ...asObj(payload.options) };
		if(!blank(seed)){ options.seed = seed; }
		return { ok: true, payload: { ...payload, options } };
	};
}

// 五兆 / 神易数:页面存档 = options.<同名键>
function optionsShape(payload, frozen){
	return { ok: true, payload: { ...payload, options: { ...asObj(payload.options), ...frozen } } };
}

// 世俗盘:页面存档 = 盘壳 extra(盘种 / 入宫节气 / 年份按盘种各一个键 / 地区 / 入境盘种 / 世运卜卦问题类型 / 规则集,
// 以及页面那几项判读口径)+ settings(黄道 / 宫制)。判读口径与盘面字段取世俗盘页现值冻结(页面存为事盘存的就是页面当时的值);
// 已整形过(存档层已有盘种)的照存档,不再拿此刻的页面值盖。
// 地区候选、推运目标年、吠陀入境盘三项页面不随事盘存(页面上是当次选择),照旧留在顶层由挂载读。
const MUNDANE_PAGE_ONLY_KEYS = ['regionCandidate', 'regionTargetYear', 'vedicEvent'];
const MUNDANE_PAGE_CALIBRE_KEYS = ['mundaneOrbScheme', 'mundaneIngressRule', 'solunarWeights', 'solunarOrb', 'vedicDashaYearLen'];
const MUNDANE_EVENT_TYPES = ['newmoon', 'fullmoon', 'solecl', 'lunecl'];
// 起课时刻 'YYYY-MM-DD HH:mm:ss'(只到分的补秒,只有日期的按正午;与挂载重算的截止时刻同一写法)
function castMomentOf(divTime){
	const t = `${divTime || ''}`.replace(/\//g, '-').trim();
	if(!t){ return ''; }
	const parts = t.split(/\s+/);
	if(parts.length < 2){ return `${parts[0]} 12:00:00`; }
	return parts[1].length === 5 ? `${parts[0]} ${parts[1]}:00` : `${parts[0]} ${parts[1]}`;
}
// 这一张世俗盘按什么事件定的起盘时刻(给建档说明用):盘种名 + 节气 / 地区 / 食的类型
function mundaneEventLabel(type, ex){
	let label = type;
	try{
		const f = ((getTechniqueSettingsSchema('mundane') || {}).fields || []).find((x)=>x.name === 'mundaneType');
		const o = f && (f.options || []).find((x)=>x.value === type);
		if(o && o.label){ label = o.label; }
	}catch(_e){ /* 用盘种键 */ }
	const e = ex || {};
	if(type === 'ingress' && e.ingressTerm){ return `${label} · ${e.ingressTerm}`; }
	if(type === 'region' && e.regionCn){ return `${label} · ${e.regionCn}`; }
	if((type === 'solecl' || type === 'lunecl') && e.eclipseTypeText){ return `${label} · ${e.eclipseTypeText}`; }
	return label;
}
async function mundaneShape(payload, frozen, record){
	const { MUNDANE_PAGE_SETTINGS } = await import('../../components/mundane/MundaneMain');
	const page = MUNDANE_PAGE_SETTINGS.load();
	const sx = asObj(payload.extra);
	const storedBefore = !blank(sx.mundaneType);   // 存档层已在(整形过 / 页面存的)
	const eff = (k)=>(own(frozen, k) ? frozen[k] : sx[k]);
	const type = blank(eff('mundaneType')) ? 'ingress' : `${eff('mundaneType')}`;
	const regionKey = blank(eff('regionKey')) ? null : eff('regionKey');
	// 自定义地区删掉了 / 地区键不认:照实说,不当成计算服务没取到(重试也取不到)
	if(type === 'region' && regionKey){
		const { allRegions } = await import('../../divination/data/regionCharts');
		let known = false;
		try{ known = !!(allRegions() || {})[regionKey]; }catch(_e){ known = false; }
		if(!known){ return { ok: false, code: 'E_ARGS_INVALID', message: `世俗盘地区「${regionKey}」不在预置 / 自定义地区里,事盘未建`, retryable: false }; }
	}
	const extra = { ...sx, mundaneType: type, regionKey };
	['ingressTerm', 'solunarType', 'mhKind', 'mundaneRuleset'].forEach((k)=>{ if(!blank(frozen[k])){ extra[k] = frozen[k]; } });
	if(!storedBefore){ MUNDANE_PAGE_CALIBRE_KEYS.forEach((k)=>{ if(!blank(page[k])){ extra[k] = page[k]; } }); }
	// 年份留空 = 起课时间那一年(挂载同口径);页面没有「留空」档,存具体年份。新满月 / 日月食的「扫描年」下面按事件那年定
	const yk = mundaneStoredYearKey(type) || 'scanYear';
	if(!blank(frozen.ingressYear) && Number.isFinite(Number(frozen.ingressYear))){
		extra[yk] = Math.trunc(Number(frozen.ingressYear));
	}else if(blank(extra[yk]) || own(frozen, 'ingressYear')){
		const recDiv = (record && record.divTime) || (record && record.birth);
		const year = caseYearOf({ divTime: mundaneCastTimeOf(sx, recDiv) || recDiv });
		if(year !== null){ extra[yk] = year; }
	}
	const settings = { ...asObj(payload.settings) };
	if(!storedBefore){ ['zodiacal', 'siderealAyanamsa', 'hsys'].forEach((k)=>{ if(page[k] !== undefined && page[k] !== null){ settings[k] = page[k]; } }); }
	const top = {};
	MUNDANE_PAGE_ONLY_KEYS.forEach((k)=>{ if(own(frozen, k)){ top[k] = frozen[k]; } });
	const shaped = { ...payload, ...top, settings, extra };
	// 起课时间按页面同一取法换成事件时刻(入宫盘 = 该年该节气入宫时刻;新满月 / 日月食 = 起课时间之前最近的一次;
	// 恒星派入境 / 吠陀 = 该年入境时刻;地区盘 = 建置时刻与地点),页面「存为事盘」存的就是这一刻 —— 页面打开即同一张盘,
	// 挂载重算按这一刻往回找仍是同一事件。页面用的入宫时刻 / 所选时刻 / 地区名等随之写进 extra。行星周期 / 世运卜卦起课时间就是起盘时刻,不动。
	// 换掉之前把原起课时刻另存 extra.castTime:齿轮里「空 = 起课那年 / 起课时间之前最近一次」的缺省之后仍按问事那一刻算(挂载重算读它)
	const { resolveMundaneMoment } = await import('../aiAnalysisContext/regenMundane');
	let rm = null;
	try{ rm = await resolveMundaneMoment(record, shaped); }catch(e){ rm = null; }
	if(!rm){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '世俗盘的起盘时刻没取到(入宫 / 新满月 / 日月食 / 入境时刻要本机计算服务在线),事盘未建(可重试)', retryable: true }; }
	const recordPatch = {};
	const cur = castMomentOf(record && record.divTime);
	if(rm.moment && rm.moment !== cur && rm.moment.slice(0, 16) !== cur.slice(0, 16)){ recordPatch.divTime = rm.moment; }
	if(rm.chartGeo && rm.chartGeo !== rm.geo){
		Object.assign(recordPatch, { zone: rm.chartGeo.zone, lat: rm.chartGeo.lat, lon: rm.chartGeo.lon, gpsLat: rm.chartGeo.gpsLat, gpsLon: rm.chartGeo.gpsLon });
		if(rm.chartGeo.pos){ recordPatch.pos = rm.chartGeo.pos; }
	}
	const outExtra = { ...extra, ...rm.extra };
	// 问事时刻与它替换掉的事件时刻成对存(castTime / castTimeFor):之后起课时间改了、对不上就不再作数(见 utils/mundaneCastTime)。
	// 存档里已有、且仍对得上记录起课时间的那一对 = 早先整形过的,问事时刻沿用;对不上的(改过起课时间 / 只有 castTime 的)丢掉
	const priorCast = mundaneCastTimeOf(sx, record && record.divTime);
	if(recordPatch.divTime){
		const ask = priorCast || cur;
		if(ask){ outExtra.castTime = ask; outExtra.castTimeFor = rm.moment; }
	}else if(!priorCast){
		delete outExtra.castTime; delete outExtra.castTimeFor;
	}
	// 新满月 / 日月食:页面左栏按「扫描年」列事件 —— 取事件那一年(起课在年初时最近一次可能在上一年,按起课年列就找不到选中的那一行)
	if(MUNDANE_EVENT_TYPES.indexOf(type) >= 0){ const ey = caseYearOf({ divTime: rm.moment }); if(ey !== null){ outExtra.scanYear = ey; } }
	const event = { type, label: mundaneEventLabel(type, outExtra), moment: rm.moment };
	return { ok: true, payload: { ...shaped, extra: outExtra }, event, ...(Object.keys(recordPatch).length ? { record: recordPatch } : {}) };
}

// 太乙 / 三式合一:选项本就落在 options(与页面同层),但流派六轴页面存的是 options 里的一个对象(独立太乙 options.school、
// 三式合一 options.taiyiSchool;三式的 options.school 是奇门盘式,不动),齿轮的扁平键(school_* / taiyiSchool_*)页面不读 ——
// 挂载重算把扁平键折进对象(regenDivination 流派六轴组装),建档时就照同一办法折好、扁平键去掉,页面载回读到的就是建档的流派
function schoolFoldShape(objKey, prefix){
	return async (payload)=>{
		const options = { ...asObj(payload.options) };
		const flat = {};
		Object.keys(options).forEach((k)=>{
			if(k.indexOf(prefix) !== 0){ return; }
			if(!blank(options[k])){ flat[k.slice(prefix.length)] = options[k]; }
			delete options[k];
		});
		if(!Object.keys(flat).length){ return { ok: true, payload }; }
		const { DEFAULT_TAIYI_SCHOOL } = await import('../../components/taiyi/core/taiyiSchool');
		options[objKey] = { ...DEFAULT_TAIYI_SCHOOL, ...asObj(options[objKey]), ...flat };
		return { ok: true, payload: { ...payload, options } };
	};
}

const CASE_PAGE_SHAPES = {
	horary: horaryShape,
	election: electionShape,
	liureng: liurengShape,
	jinkou: jinkouShape,
	huangji: huangjiShape,
	taixuan: seedShape(async (fields)=>(await import('../../components/taixuan/TaiXuanMain')).taixuanTimeSeed(fields)),
	jingjue: seedShape(async (fields)=>(await import('../../components/jingjue/JingJueMain')).jingjueTimeSeed(fields)),
	wuzhao: optionsShape,
	shenyishu: optionsShape,
	mundane: mundaneShape,
	taiyi: schoolFoldShape('school', 'school_'),
	sanshiunited: schoolFoldShape('taiyiSchool', 'taiyiSchool_'),
};

export const CASE_PAGE_SHAPED_TECHNIQUES = Object.freeze(Object.keys(CASE_PAGE_SHAPES));
// 已按页面存档形状落档的记号(payload 顶层,页面与挂载都不读):早先 AI 建的事盘没有它 → 开机时由 aiCaseShapeMigration 补整形一次;
// 有它的不再碰(之后挂载齿轮写在顶层的改动是齿轮层,不许被当成建档口径再折进存档层)
export const CASE_PAGE_SHAPE_MARK = 'pageShape';

// 冻结后的 payload(freezeCaseOptions 的产物:齿轮值在该技法的齿轮落点)→ 页面存档形状。
// record = 这条事盘的记录字段(起课时间 / 时区 / 地点;起课时间派生的种子、行年、危象日参照要用);deps.fetchChartResult 测试缝。
// 回 { ok:true, payload, record? } | { ok:false, code, message, retryable }(要计算服务的那一步没取到)。record = 要一并改的记录字段
// (世俗盘:起课时间换成事件时刻,地区盘连同地点)。没登记的技法原样返回。
export async function shapeCasePayloadLikePage(technique, payload, record, deps){
	const fn = CASE_PAGE_SHAPES[technique];
	if(!fn || !payload || typeof payload !== 'object'){ return { ok: true, payload }; }
	const { frozen, rest } = splitFrozen(technique, payload);
	const r = await fn(rest, frozen, record || {}, deps || {});
	return r && r.ok && r.payload && typeof r.payload === 'object' ? { ...r, payload: { ...r.payload, [CASE_PAGE_SHAPE_MARK]: 1 } } : r;
}
