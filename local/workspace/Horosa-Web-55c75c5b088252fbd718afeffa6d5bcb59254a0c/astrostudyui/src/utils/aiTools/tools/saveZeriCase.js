// AI 助手·把一次择日搜索的结果存成该派择日事盘(与各择日页「存为事盘」同形):
// 与 search_zeri(各流派)/ search_election(天星)同一搜索 → 取第 pick 个命中区间的安全取样时刻作起课时间;
// 各流派:payload.zeri = 工作台冻结口径(时间段 / 地点 / 参数 / 本命 / 条件树 / 命中表 / 点选时刻,与 zeriCaseRestore 还原同形),
//   payload.snapshot = 点选时刻起出的母技法正文 + 择时段(与该页同一段构造器);奇门择日另存奇门口径(payload.options)。
// 天星:payload.aiSnapshot = 征象搜索段 + [选中时刻星盘](与天星择日页同一构造器),settings = 盘面口径(与盘壳存案同形)。
// 用户在该择日页载入即还原工作台与点选时刻(天星页只还原盘面,与页面存案同);AI 分析挂载读存下的正文。
// 只增:永远新建、不改已有档案;同题同一分钟同类同所问的已存在 → 回已有 cid;撤销 = 移入回收站。没命中不建档。
import { GUIDE, RECORD_ID_PATTERN, aiOriginOf } from './_shared';
import { scanZeriRows, explainZeriAt } from './searchZeri';
import { runElectionSearch, explainElectionAt, TREE_SCHEMA, ELECTION_WHERE_SCHEMA } from './searchElection';
import { persistCaseRecord, findDuplicateCase, caseInputFingerprint, freezeCaseOptions } from './createCaseRecord';
import { caseFieldSnapshot } from '../../kentangCaseSave';
import { defaultAfter23NewDay, defaultLateZiHourUseNextDay } from '../../dayBoundary';
import { ZERI_SCHOOLS, zeriSchoolMeta } from '../zeriSchools';
import { readGlobalZeriSnapshotExplainRows } from '../../zeriSnapshotPrefs';
import { normalizeGender } from '../normalize/gender';
import { qizhengWorkbenchToRecord, indiaWorkbenchToPage, baziWorkbenchToRecord } from '../../../divination/zeri/zeriPageCalibre';

export const SAVE_ZERI_CASE_SCHOOLS = ZERI_SCHOOLS.concat(['tianxing']);
// 命盘类母技法:工作台参数 → 点选起盘那张盘的口径(单源在 zeriPageCalibre,内嵌页 buildFields 同取)
const WORKBENCH_TO_RECORD = { qizheng: qizhengWorkbenchToRecord, india: indiaWorkbenchToPage, bazi: baziWorkbenchToRecord };
// 流派 → 事盘类型(= 该择日页的存档模块)、母技法(点选时刻起盘的正文;chart = 按出生时间起的命盘类,case = 按起课时间起的事盘类)、择时段构造器
const SCHOOL_CASE = {
	huangli: { scope: 'huanglizeri', label: '黄历择日', parent: { kind: 'case', key: 'huangli' }, builder: ()=>import('../../../divination/zeri/huangliZeriSnapshot').then((m)=>m.buildHuangliZeriSnapshotExtra) },
	bazi: { scope: 'bazizeri', label: '八字择日', parent: { kind: 'chart', key: 'bazi' }, builder: ()=>import('../../../divination/zeri/baziZeriSnapshot').then((m)=>m.buildBaziZeriSnapshotExtra) },
	ziwei: { scope: 'ziweizeri', label: '紫微择日', parent: { kind: 'chart', key: 'ziwei' }, builder: ()=>import('../../../divination/zeri/ziweiZeriSnapshot').then((m)=>m.buildZiweiZeriSnapshotExtra) },
	liureng: { scope: 'liurengzeri', label: '六壬择日', parent: { kind: 'case', key: 'liureng' }, builder: ()=>import('../../../divination/zeri/liurengZeriSnapshot').then((m)=>m.buildLiurengZeriSnapshotExtra) },
	taiyi: { scope: 'taiyizeri', label: '太乙择日', parent: { kind: 'case', key: 'taiyi' }, builder: ()=>import('../../../divination/zeri/taiyiZeriSnapshot').then((m)=>m.buildTaiyiZeriSnapshotExtra) },
	qimen: { scope: 'qimenzeri', label: '奇门择日', parent: { kind: 'case', key: 'qimen' }, builder: ()=>import('../../../divination/zeri/qimenZeriSnapshot').then((m)=>m.buildQimenZeriSnapshotExtra) },
	sanshi: { scope: 'sanshizeri', label: '三式择日', parent: { kind: 'case', key: 'sanshiunited' }, builder: ()=>import('../../../divination/zeri/sanshiZeriSnapshot').then((m)=>m.buildSanshiZeriSnapshotExtra) },
	qizheng: { scope: 'qizhengzeri', label: '七政择日', parent: { kind: 'chart', key: 'guolao' }, builder: ()=>import('../../../divination/zeri/qizhengZeriSnapshot').then((m)=>m.buildQizhengZeriSnapshotExtra) },
	india: { scope: 'indiazeri', label: '印度择日', parent: { kind: 'chart', key: 'indiachart' }, builder: ()=>import('../../../divination/zeri/indiaZeriSnapshot').then((m)=>m.buildIndiaZeriSnapshotExtra) },
	tianxing: { scope: 'tianxing', label: '天星择日', parent: { kind: 'chart', key: 'astrochart' } },
};

// 区间 → 点选时刻(与各择日页 onPickInterval 同一取法:安全取样时刻 pick,缺则区间起点;只到分的补秒;按日的取正午)
export function pickTextOf(row){
	const raw = `${(row && (row.pick || row.start)) || ''}`.trim().replace(/\//g, '-');
	// 年份带符号 1–5 位(公元前 / 五位年),不按定长认
	if(/^-?\d{1,5}-\d{2}-\d{2}$/.test(raw)){ return `${raw} 12:00:00`; }
	return /^-?\d{1,5}-\d{2}-\d{2} \d{2}:\d{2}$/.test(raw) ? `${raw}:00` : raw;
}

// 标题 / 提示里的时刻只到分(带符号 1–5 位年也认;不按定长截)
export function minuteTextOf(s){
	const m = /^(-?\d{1,5}-\d{2}-\d{2} \d{2}:\d{2})(?::\d{2})?$/.exec(`${s || ''}`.trim());
	return m ? m[1] : `${s || ''}`.trim();
}
// 判重时连同这些一起比:用事人(命盘 / 出生 / 性别 / 印度月宿)、地点、工作台参数、天星择日的分宫与黄道
export const FINGERPRINT_ARG_KEYS = ['natalRecordId', 'natalBirth', 'natalGender', 'indiaNatal', 'place', 'gpsLat', 'gpsLon', 'zone', 'options', 'hsys', 'zodiacal'];

// 母技法正文:按点选时刻起(命盘类当出生时间、事盘类当起课时间),口径与该技法挂载同类默认 / 本机现值同(与 create_case_record 同一冻结)
async function parentText(parent, record){
	try{
		if(parent.kind === 'chart'){
			const { regenerateChartTechniqueSnapshot } = await import('../../aiAnalysisContext/regenChart');
			return `${(await regenerateChartTechniqueSnapshot(record, parent.key)) || ''}`.trim();
		}
		const { regenerateCaseTechniqueSnapshot } = await import('../../aiAnalysisContext/regenCase');
		const payload = freezeCaseOptions({ module: parent.key }, parent.key, {});
		return `${(await regenerateCaseTechniqueSnapshot(record, parent.key, payload)) || ''}`.trim();
	}catch(e){ return ''; }
}

// 前 N 行判读树(N = 设置里的「快照附判读的行数」,与页面同):先取齐再交给同步的段构造器
async function prefetchExplains(rows, n, explainOne){
	const cache = new Map();
	for(let i = 0; i < Math.min(n, rows.length); i++){
		try{ const r = await explainOne(rows[i]); if(r && !r.err){ cache.set(rows[i], r); } }catch(e){ /* 判读失败只少这一行的判读树 */ }
	}
	return (row)=>cache.get(row) || null;
}

const SCHOOL_SCHEMA = { type: 'string', enum: SAVE_ZERI_CASE_SCHOOLS, description: `流派:${ZERI_SCHOOLS.map((k)=>`${k}=${zeriSchoolMeta(k).label}`).join(' / ')} / tianxing=天星择日` };

export const saveZeriCaseTool = {
	name: 'save_zeri_case',
	level: 'additive',
	category: 'records',
	undoKind: 'trash-record',
	origins: ['in-app', 'mcp'],
	timeoutMs: 240000,
	outputSchema: {
		type: 'object', required: ['cid', 'created', 'duplicate'],
		properties: { cid: { type: 'string' }, created: { type: 'boolean' }, duplicate: { type: 'boolean' }, persisted: { type: 'boolean' }, record: { type: 'object' }, selected: { type: 'boolean' }, loaded: { type: 'boolean' }, pick: { type: 'string' }, total: { type: 'integer' }, calibre: { type: 'string' } },
	},
	description: `把一次择日搜索的结果存成该派择日事盘(与各择日页「存为事盘」同形):与 search_zeri(各流派)/ search_election(school=tianxing)同一搜索与口径,取第 pick 个命中区间的安全取样时刻作起课时间,存下工作台口径(时间段 / 地点 / 参数 / 条件树 / 命中表 / 点选时刻)与快照正文(点选时刻起出的母技法正文 + 择时段)。用户在该择日页载入即还原工作台与点选时刻,AI 分析可挂载。只新增;没命中不建档。${GUIDE}:用户说「把这次择日的结果存下来 / 存成事盘」时调用;参数与 search_zeri / search_election 相同,先搜看过结果再存。`,
	inputSchema: {
		type: 'object', additionalProperties: false, required: ['school', 'start', 'end', 'conditions'],
		properties: {
			school: SCHOOL_SCHEMA,
			start: { type: 'string', maxLength: 20, description: 'YYYY-MM-DD 或 YYYY-MM-DD HH:mm' },
			end: { type: 'string', maxLength: 20, description: 'YYYY-MM-DD 或 YYYY-MM-DD HH:mm' },
			conditions: TREE_SCHEMA,
			...ELECTION_WHERE_SCHEMA,
			natalRecordId: { type: 'string', pattern: RECORD_ID_PATTERN, maxLength: 80, description: '用事人命盘档案 id(八字 / 紫微 / 六壬 / 三式择日可选)' },
			natalBirth: { type: 'string', maxLength: 30, description: '或用事人出生时间 YYYY-MM-DD HH:mm' },
			natalGender: { type: 'string', enum: ['male', 'female'] },
			indiaNatal: { type: 'object', additionalProperties: false, properties: { moonNak: { type: 'integer', minimum: 1, maximum: 27 }, moonSign: { type: 'integer', minimum: 1, maximum: 12 } } },
			options: { type: 'object', additionalProperties: true, maxProperties: 24, description: '只对这一次的工作台扫描参数(同 search_zeri 的 options;天星不认)' },
			pick: { type: 'integer', minimum: 1, maximum: 200, default: 1, description: '存第几个命中区间(按时间先后;缺省第 1 个)' },
			event: { type: 'string', maxLength: 120, description: '标题;缺省「<流派>择日 <点选时刻>」' },
			question: { type: 'string', maxLength: 2000, description: '所问 / 用途原文(存为事盘备注)' },
			gender: { type: 'string', enum: ['male', 'female', 'unknown'] },
			tags: { type: 'array', maxItems: 10, items: { type: 'string', maxLength: 20 } },
			selectAsAnalysisSource: { type: 'boolean', default: true },
			loadIntoWorkspace: { type: 'boolean', default: false },
			allowDuplicate: { type: 'boolean', default: false },
		},
	},
	preview(args){
		const sc = SCHOOL_CASE[args.school] || {};
		return { title: `存成${sc.label || '择日'}事盘`, before: '', after: [`时间段: ${args.start || ''} ~ ${args.end || ''}`, `存第 ${args.pick || 1} 个命中区间`, args.event ? `标题: ${args.event}` : '', args.question ? `所问: ${`${args.question}`.slice(0, 200)}` : ''].filter(Boolean).join('\n') };
	},
	async run(args, ctx){
		const sc = SCHOOL_CASE[args.school];
		if(!sc){ return { ok: false, code: 'E_ARGS_INVALID', message: `不支持的流派:${args.school}` }; }
		const assumptions = [];
		const pickNo = args.pick || 1;
		let rows;
		let truncated;
		let geo;
		let calibre = '';
		let zeriBlock = null;
		let extraText = '';
		let qimenOptions = null;
		let settings = null;
		let explainAt = ()=>null;
		const explainN = readGlobalZeriSnapshotExplainRows();
		if(args.school === 'tianxing'){
			if(args.options && Object.keys(args.options).length){ assumptions.push('天星择日没有工作台参数,options 未用'); }
			const r = await runElectionSearch(args, ctx);
			if(r.error){ return r.error; }
			rows = Array.isArray(r.out.intervals) ? r.out.intervals : [];
			truncated = !!r.out.truncated;
			geo = { zone: r.zone, gpsLat: r.geo.gpsLat, gpsLon: r.geo.gpsLon, pos: r.geo.pos || '' };
			settings = { zodiacal: Number(args.zodiacal || 0), siderealAyanamsa: args.siderealAyanamsa ? `${args.siderealAyanamsa}` : '', hsys: Number(args.hsys || 0), tradition: 1 };
			explainAt = await prefetchExplains(rows, explainN, (row)=>explainElectionAt(r.base, r.compiled, row.pick || row.start, ctx));
			zeriBlock = { cfg: { startDate: r.start.date.replace(/\//g, '-'), startTime: r.start.time.slice(0, 5), endDate: r.end.date.replace(/\//g, '-'), endTime: r.end.time.slice(0, 5), pos: geo.pos, gpsLat: geo.gpsLat, gpsLon: geo.gpsLon, hsys: settings.hsys, zodiacal: settings.zodiacal, siderealAyanamsa: settings.siderealAyanamsa }, tree: r.ui };
		}else{
			const r = await scanZeriRows(args, ctx);
			if(r.error){ return r.error; }
			const p = r.p;
			rows = r.rows;
			truncated = !!r.engineTruncated;
			calibre = p.calibre || '';
			(p.ignoredOptions || []).forEach((x)=>assumptions.push(`options.${x.key} 未用:${x.reason || x.message || ''}`));
			const { _natal: natal, ...options } = p.options || {};
			geo = { ...p.geo };
			explainAt = await prefetchExplains(rows, explainN, (row)=>explainZeriAt(args, p, pickTextOf(row), ctx));
			zeriBlock = {
				cfg: { ...p.cfg }, tree: p.ui, results: rows, truncated,   // 与页面存档同:命中表全量存,截断旗只记引擎真截断(此前只存前 200 行却标「扫描达上限截断」)
				geo: { ...geo }, options: { ...options }, ...(natal ? { natal } : {}),
			};
			if(args.school === 'qimen'){ qimenOptions = (freezeCaseOptions({ options: {} }, 'qimen', {}).options) || {}; }
			const build = await sc.builder();
			try{
				extraText = `${build({ cfg: zeriBlock.cfg, geo: zeriBlock.geo, options: zeriBlock.options, natal: natal || null, tree: zeriBlock.tree, results: rows, truncated, explainAt }) || ''}`.trim();
			}catch(e){ extraText = ''; }
		}
		if(!rows.length){ return { ok: false, code: 'E_NO_MATCH', message: '这段时间里没有满足条件树的时刻,未建事盘(放宽条件或换时间段再搜)', data: { total: 0 } }; }
		if(pickNo > rows.length){ return { ok: false, code: 'E_ARGS_INVALID', message: `只命中 ${rows.length} 个区间,没有第 ${pickNo} 个` }; }
		const row = rows[pickNo - 1];
		const pickText = pickTextOf(row);
		const record = {
			divTime: pickText, birth: pickText, zone: geo.zone || '+08:00',
			lat: geo.lat, lon: geo.lon, gpsLat: geo.gpsLat, gpsLon: geo.gpsLon, pos: geo.pos || '',
			gender: args.gender === 'female' ? 0 : 1,
			...(settings ? { hsys: settings.hsys, zodiacal: settings.zodiacal, siderealAyanamsa: settings.siderealAyanamsa } : {}),
			// 母技法正文按工作台口径起(与该择日页点选结果行起的内嵌盘同一份单源映射;此前只带时间地点,
			// 七政宿度制 / 罗计、印度岁差 / 交点、八字时间算法等回落本机技法页设置,存下的正文与命中判定不是同一张盘)
			...(WORKBENCH_TO_RECORD[args.school] ? WORKBENCH_TO_RECORD[args.school](zeriBlock && zeriBlock.options) : {}),
		};
		if(record.lat === undefined || record.lon === undefined){
			const { geoPairToRecordFields } = await import('../normalize/geoCompass');
			if(Number.isFinite(Number(geo.gpsLat)) && Number.isFinite(Number(geo.gpsLon))){ Object.assign(record, geoPairToRecordFields(Number(geo.gpsLat), Number(geo.gpsLon))); }
		}
		const parent = await parentText(sc.parent, record);
		let snapshot;
		if(args.school === 'tianxing'){
			const [{ buildTianxingSnapshot }, { buildFieldObject }] = await Promise.all([import('../../../divination/zeri/tianxingSnapshot'), import('../../aiAnalysisContext/recordFields')]);
			let search = '';
			try{ search = `${buildTianxingSnapshot(null, buildFieldObject(record), {}, { cfg: zeriBlock.cfg, tree: zeriBlock.tree, results: rows, truncated, explainAt }) || ''}`.trim(); }catch(e){ search = ''; }
			// [选中时刻星盘]:与页面同段名;正文是点选时刻起出的星盘(起盘信息段已在上面,去掉重复的一段)
			const chartBody = parent.replace(/^\[起盘信息\][\s\S]*?(\n\n(?=\[)|$)/, '').trim();
			snapshot = [search, chartBody ? `[选中时刻星盘]\n${chartBody}` : ''].filter(Boolean).join('\n\n');
		}else{
			snapshot = [parent, extraText].filter(Boolean).join('\n\n');
		}
		if(!snapshot){ return { ok: false, code: 'E_CAST_BACKEND_FAILED', message: '结果正文没生成出来(部分流派需本机计算服务在线),事盘未建', retryable: true }; }
		const event = `${args.event || `${sc.label} ${minuteTextOf(pickText)}`}`.trim();
		// 判重:同一次搜索 = 同流派 / 区间 / 条件 / 第几个,且同一用事人、同一地点、同一组工作台参数(换了人或地点是另一盘)
		const who = {};
		FINGERPRINT_ARG_KEYS.forEach((k)=>{ if(args[k] !== undefined && args[k] !== null && args[k] !== ''){ who[k] = args[k]; } });
		const inputFingerprint = caseInputFingerprint({ caseType: sc.scope, inputs: { school: args.school, start: args.start, end: args.end, conditions: args.conditions, pick: pickNo, ...who }, question: args.question });
		const dup = args.allowDuplicate ? null : findDuplicateCase(event, pickText, sc.scope, { fingerprint: inputFingerprint, question: args.question, inputs: { pick: pickNo } });
		if(dup){
			return { ok: true, data: { cid: dup.cid, created: false, duplicate: true, pick: pickText, total: rows.length }, message: `已存在同题同时刻、所问相同的事盘「${dup.event}」,未重复新建(确要再建一条请带 allowDuplicate)`, summary: `已有事盘 ${dup.event}`, assumptions };
		}
		const fieldsLike = { after23NewDay: { value: defaultAfter23NewDay() }, lateZiHourUseNextDay: { value: defaultLateZiHourUseNextDay() } };
		const base = { module: sc.scope, version: 1, savedAt: new Date().toISOString(), fieldSnapshot: caseFieldSnapshot(fieldsLike), createdBy: 'ai-assistant' };
		const payload = args.school === 'tianxing'
			? { ...base, settings, extra: {}, aiSnapshot: snapshot, questionCategory: null, topicId: null }
			: { ...base, zeri: { ...zeriBlock, pickText }, snapshot, ...(qimenOptions ? { options: qimenOptions } : {}) };
		const values = {
			event, caseType: sc.scope, divTime: pickText, zone: record.zone,
			lat: record.lat, lon: record.lon, gpsLat: record.gpsLat, gpsLon: record.gpsLon, pos: record.pos,
			group: Array.isArray(args.tags) && args.tags.length ? args.tags : undefined,
			memo: args.question || undefined,
			payload,
			sourceModule: sc.scope,
			aiOrigin: aiOriginOf(ctx, 'save_zeri_case', { inputFingerprint }),
		};
		const gender = normalizeGender(args.gender, { forCase: true });
		if(gender !== undefined){ values.gender = gender; }
		if(!parent){ assumptions.push(`母技法正文没起出来(${sc.parent.key};部分技法需本机计算服务在线),事盘里只存了择时段`); }
		const pr = persistCaseRecord('save_zeri_case', values, args, ctx, assumptions);
		if(!pr.ok){ return pr.error; }
		const { saved, persisted, selected, selectionDeferred, loaded } = pr;
		return {
			ok: true,
			data: { cid: saved.cid, created: true, duplicate: false, persisted, pick: pickText, total: rows.length, ...(calibre ? { calibre } : {}), record: { event: saved.event, caseType: saved.caseType, divTime: saved.divTime, zone: saved.zone, pos: saved.pos, module: saved.sourceModule }, selected, loaded, ...(selectionDeferred ? { selectionDeferred: true } : {}) },
			message: `已把${sc.label}的第 ${pickNo} 个命中(${minuteTextOf(pickText)})存成事盘「${saved.event}」`,
			summary: `新建事盘 ${saved.event}`,
			assumptions,
			undo: { kind: 'trash-record', payload: { store: 'case', cid: saved.cid } },
		};
	},
};
