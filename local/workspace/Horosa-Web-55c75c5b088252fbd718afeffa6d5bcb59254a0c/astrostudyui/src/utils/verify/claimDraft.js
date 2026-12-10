// 命题草稿:从典籍里选的一句话起一份可直接交给验证内核 / 命令行的命题;以及拼装界面用到的选项与改写。
// 写法与 ./horosa verify --explain 同一套(define 判据 + statements 命题 + cases 命例 + clock 此刻),两边通用。
import * as ClaimFile from '../../../headless/verifyClaimFile';

// 裁决的说法与色调(验证页与典籍段旁的小标共用)
// 「成立」不用:凡…则 没有反例只说明「未见反例」(零反例的上界约 3/n,「三定律」);
// 相关 / 比例 的「成立」只等于统计上显著,不说明效应有多大(统计学界关于 p 值的通行共识)
// 说法照实验平台结果页的口径:一个主信号、不显著就说「看不出关系」(不说「错」,也不说「成立」)
export const VERDICT_TEXT = Object.freeze({ holds: '支持', refuted: '有反例', not_supported: '看不出关系', insufficient: '还判不了' });
export function verdictLabel(kind, verdict){
	if(verdict === 'holds'){ return kind === 'implication' ? '未见反例' : '显著支持'; }
	if(verdict === 'refuted'){ return '有反例'; }
	if(verdict === 'not_supported'){ return '看不出关系'; }
	if(verdict === 'insufficient'){ return '还判不了'; }
	return verdict || '还没跑';
}
// 看不出关系 = 中性(灰);还判不了 = 提醒(样本不够 / 判据有缺,黄);没跑完 = 中性(不是结论)
export const VERDICT_TONE = Object.freeze({ holds: 'ok', refuted: 'bad', not_supported: 'muted', insufficient: 'warn', partial: 'muted' });

// ── 一次运行能不能下结论 ──
// 起盘统计里「某个技法一例都没起出来」= 盘没起出,判据全是「不知道」—— 这时的「还判不了」不是断语的事,不能当结论、也不存。
// 失败码 → 白话原因(找不到 / 停用了起盘工具 = 起盘工具没载入;计算服务失败 = 本机计算服务没起出盘;别的照写代码)
const CAST_REASON = { E_TOOL_NOT_FOUND: '起盘工具没载入', E_TOOL_DISABLED: '起盘工具没载入', E_CAST_BACKEND_FAILED: '本机计算服务没起出盘' };
export function castFailureReason(codes){
	const ks = Object.keys(codes || {}).sort((x, y)=>(codes[y] - codes[x]) || (x < y ? -1 : 1));
	if(!ks.length){ return '原因不明'; }
	return CAST_REASON[ks[0]] || `代码 ${ks[0]}`;
}
// 每个技法的起盘失败(有失败才列):{ technique, ok, failed, codes, reason }
export function castFailures(run){
	const cs = (run && run.cellStats) || {};
	return Object.keys(cs).map((t)=>{ const x = cs[t] || {}; const codes = x.codes && typeof x.codes === 'object' ? x.codes : {}; return { technique: t, ok: Number(x.ok) || 0, failed: Number(x.failed) || 0, codes, reason: castFailureReason(codes) }; }).filter((x)=>x.failed > 0);
}
// 有技法一例都没起出盘:这次运行整个不作数
export function castBlocked(run){ return castFailures(run).some((x)=>x.ok === 0); }
// 只跑了样本的一部分(先试 60 人 / 中途停下 / 软件里跑不下命题要的全部人):只看判据写得对不对,不下结论
//   (看了一部分结果就下结论 = 「可选的停止」,研究者自由度之一)
export function runIsPartial(run){ return !!(run && (run.trial === true || run.aborted === true || (run.capped && typeof run.capped === 'object'))); }
export function runConclusive(run){ return !!(run && run.statements && run.statements.length) && !runIsPartial(run) && !castBlocked(run); }
// 没跑完的是哪一种(结果页与断语库共用一句)
export function partialReason(run){
	if(!run){ return ''; }
	if(run.trial){ return `试跑:只看了样本的前 ${run.cases || 0} 人`; }
	if(run.aborted){ return `中途停下:只判了停下前算完的 ${run.cases || 0} 人`; }
	if(run.capped){ return `命题要的样本是${run.capped.want === 'all' ? '全部符合条件的人' : ` ${run.capped.want} 人`},软件里一次最多跑 ${run.capped.ran} 人`; }
	return '';
}

// 一条断语的状态 = 它第一条命题最近一次的裁决;没跑过 = none;没跑完(试跑 / 中途停下 / 没跑全)= partial(不是结论,断语库与典籍段旁都不当结论显示)
export function claimVerdict(entry){
	const run = entry && entry.lastRun;
	const st = run && run.statements && run.statements[0];
	if(!st || !st.verdict){ return 'none'; }
	return runConclusive(run) ? st.verdict : 'partial';
}
// 一条断语的结论说法:按问法给(「是否全都」的支持只能说「未见反例」);断语库、筛选、典籍段旁都用它,与结果页同一口径
export function claimVerdictText(entry){
	const run = entry && entry.lastRun;
	const st = run && run.statements && run.statements[0];
	if(!st || !st.verdict){ return '还没跑'; }
	// 试跑 / 中途停下 / 没跑全一律叫「未跑完」(与筛选里的名字一致;是哪一种在结果页写明)
	if(!runConclusive(run)){ return '未跑完 · 不作结论'; }
	return verdictLabel(st.kind, st.verdict);
}
// 断语库的筛选档:「显著支持」与「未见反例」分开(两种问法的支持不是一回事)
export function claimFilterKey(entry){
	const v = claimVerdict(entry);
	if(v !== 'holds'){ return v; }
	const st = entry.lastRun.statements[0];
	return st.kind === 'implication' ? 'unrefuted' : 'holds';
}

// 样本预设(「先试 60 人」是运行时的一个按钮,不是样本:不做成预设,免得把试跑的人数写进命题)
export const SAMPLE_PRESETS = Object.freeze([
	{ key: 'aa', label: '名人库 · AA 级 · 有出生时刻', cases: { celebrities: { rodden: ['AA'], withTime: true }, limit: 300 } },
	{ key: 'aaa', label: '名人库 · AA / A 级 · 有出生时刻', cases: { celebrities: { rodden: ['AA', 'A'], withTime: true }, limit: 500 } },
]);

// 名人库自带的资料字段(判据 field 可用)
// options = 这个字段只有这几种值(界面给下拉,不让手打英文原值);op = 句子里连接字段与值的那个字
export const CASE_FIELDS = Object.freeze([
	{ value: 'gender', label: '性别', op: '是', options: [{ value: 'male', label: '男' }, { value: 'female', label: '女' }, { value: 'unknown', label: '不详' }] },
	{ value: 'rodden', label: '资料等级', op: '是', options: ['AA', 'A', 'B', 'C', 'DD', 'X', 'XX'].map((v)=>({ value: v, label: v })) },
	{ value: 'birthYear', label: '出生年', op: '是', hint: '如 1900(要比大小请在命题文件里写 gte / lte)' },
	{ value: 'hasTime', label: '有出生时刻', op: '是', options: [{ value: 'true', label: '有' }, { value: 'false', label: '没有' }] },
	{ value: 'summary', label: '简介', op: '里含', hint: '按字面找、不分大小写(英文简介);几个词之间用空格 = 含其中任一个' },
]);

// 名人库生平事件的全部类型(AA 级库里实际出现的 142 种,按出现次数排)与中文名。界面上不出现英文原名:
//   下拉里先列常见的,再列全部;判据里写的是正则,显示时按它能匹配上的类型反查中文名(见 eventTypeLabel)
const ALL_EVENT_TYPE_ROWS = [
	['Death, Cause unspecified', '去世(死因不详)'],
	['Relationship : Marriage', '结婚'],
	['Work : Published/ Exhibited/ Released', '出版 / 展出 / 发行'],
	['Work : Prize', '获奖'],
	['Death by Disease', '因病去世'],
	['Work : New Job', '新工作'],
	['Family : Change in family responsibilities', '家庭责任变化'],
	['Work : Gain social status', '社会地位上升'],
	['Work : New Career', '新事业'],
	['Relationship : Divorce dates', '离婚'],
	['Work : Begin Major Project', '开始重大项目'],
	['Death of Mate', '配偶去世'],
	['Death by Heart Attack', '死于心脏病发作'],
	['Social : Joined group', '加入团体'],
	['Death by Accident', '意外身亡'],
	['Death of Father', '父亲去世'],
	['Family : Change residence', '搬家'],
	['Work : Retired', '退休'],
	['Crime : Trial dates', '受审'],
	['Work : Great Achievement', '重大成就'],
	['Death by Homicide', '被杀身亡'],
	['Crime : Homicide Perpetration', '杀人(作案)'],
	['Social : End a program of study', '结束学业'],
	['Death of Mother', '母亲去世'],
	['Health : Medical diagnosis', '确诊疾病'],
	['Crime : Arrest', '被捕'],
	['Death by Suicide', '自杀'],
	['Health : Medical procedure', '手术 / 医疗处置'],
	['Relationship : Begin significant relationship', '开始一段重要感情'],
	['Health : Accident (Non-fatal)', '意外受伤(未致命)'],
	['Social : Great Publicity', '广受关注'],
	['Death by War or Terrorism', '死于战争或恐怖袭击'],
	['Social : Institutionalized - prison, hospital', '入狱或住院收容'],
	['Relationship : End significant relationship', '结束一段重要感情'],
	['Other Death', '其他死亡'],
	['Work : Contracts, agreements', '签约 / 协议'],
	['Death of Sibling', '兄弟姐妹去世'],
	['Work : Lose social status', '社会地位下降'],
	['Social : Begin a program of study', '开始学业'],
	['Work : Fired/Laid off/Quit', '被解雇 / 裁员 / 辞职'],
	['Relationship : Meet a significant person', '遇到重要的人'],
	['Death of Child', '子女去世'],
	['Work : Start Business', '创业'],
	['Social : Secrets revealed', '秘密被揭露'],
	['Death of Significant person', '重要的人去世'],
	['Work : End Major Project', '结束重大项目'],
	['Death by Execution', '被处决'],
	['Social : Deinstitutionalized - prison, hospital', '出狱或出院'],
	['Health : Acute illness', '急病'],
	['Family : Adopted a child', '收养子女'],
	['Social : Begin Travel', '开始远行'],
	['Other Family', '其他家庭事件'],
	['Financial : Gain significant money', '得到大笔钱财'],
	['Family trauma', '家庭创伤'],
	['Social : Left group', '退出团体'],
	['Crime : Assault/ Battery Perpetration', '伤人(作案)'],
	['Crime : Law suit', '诉讼'],
	['Social Crime Victimization', '社会犯罪受害'],
	['Other Social', '其他社会事件'],
	['Social : Change of Lifestyle', '生活方式改变'],
	['Other Crime', '其他犯罪事件'],
	['Family : Parents divorced', '父母离婚'],
	['Health : Violent trauma', '暴力创伤'],
	['Death, Mysterious', '离奇死亡'],
	['Crime : Assault/ Battery Victimization', '被人伤害'],
	['Financial : Buy/Sell Property', '买卖房产'],
	['Financial Crime Perpetration', '经济犯罪(作案)'],
	['Financial : Lose significant money', '损失大笔钱财'],
	['Misc. : Mystical Experience', '神秘体验'],
	['Health : Job related injury', '工伤'],
	['Social : Acquired Citizenship', '取得国籍'],
	['Crime : Missing Person', '失踪'],
	['Other Work', '其他工作事件'],
	['Social Crime Perpetration', '社会犯罪(作案)'],
	['Mental Health : Depressive episode', '抑郁发作'],
	['Social : Return Home', '回到故乡'],
	['Misc. : Retain professional help', '求助专业人士'],
	['Crime : Kidnap Victimization', '被绑架'],
	['Crime : Sex Perpetration/Rape', '性侵(作案)'],
	['Relationship : Difficult period', '感情困难期'],
	['Misc. : Great Insight', '重大领悟'],
	['Financial : Best Period', '财务最好的时期'],
	['Other Relationship', '其他感情事件'],
	['Health : Change in Appearance', '外貌改变'],
	['Health : Chronic illness', '慢性病'],
	['Crime : Kidnap Perpetration', '绑架(作案)'],
	['Relationship : First Sex', '初次性经历'],
	['Financial : Worst Period', '财务最差的时期'],
	['Misc. : Trauma from Nature', '自然灾害创伤'],
	['Misc. : Changed Name', '改名'],
	['Relationship : Extramarital Affair', '婚外情'],
	['Other Health', '其他健康事件'],
	['Death : Suicide Attempt', '自杀未遂'],
	['Financial : Bankruptcy', '破产'],
	['Other Misc.', '其他杂项'],
	['Misc. : Released from waiting', '等待结束'],
	['Crime : Sex Victimization/Rape', '遭受性侵'],
	['Mental Health : Psychotic episode', '精神病发作'],
	['Mental Health : Begin Addiction', '开始成瘾'],
	['Family : Abortion/ Miscarriage', '堕胎 / 流产'],
	['Other Financial', '其他财务事件'],
	['Financial Crime Victimization', '经济犯罪受害'],
	['Mental Health : Anxiety attack', '焦虑发作'],
	['Misc. : Find something', '寻获某物'],
	['Mental Health : End Addiction', '戒除成瘾'],
	['Crime : Child Sexual Abuse Perpetration', '性侵儿童(作案)'],
	['Other Mental Health', '其他心理健康事件'],
	['Family : Adopted by Parent', '被收养'],
	['Health : Decumbiture', '卧病(起病)'],
	['Financial : Inherited money', '继承遗产'],
	['Social : Secret activity', '秘密活动'],
	['Health : Begin remission', '病情开始缓解'],
	['Mundane : Terrorist attack', '恐怖袭击'],
	['Misc. : Waiting/ On Hold', '等待 / 搁置'],
	['Misc. : Lose something', '失去某物'],
	['Financial : Investments', '投资'],
	['Health : Finally healed', '痊愈'],
	['Family : Conception sex', '受孕'],
	['Mundane : Fire, major', '重大火灾'],
	['Misc. : UFO experience', '不明飞行物经历'],
	['Health : Miraculous healing', '奇迹般痊愈'],
	['Health : End remission', '缓解期结束(复发)'],
	['Mundane : Stampede', '踩踏'],
	['Mundane : Explosion', '爆炸'],
	['Crime : Child Sexual Abuse Victimization', '童年遭受性侵'],
	['Health : Body changes (menopause, etc.)', '身体变化(更年期等)'],
	['Mundane : Riot', '暴乱'],
	['Relationship : Least Sex', '性生活最少的时期'],
	['Family : Physically abused', '遭受身体虐待'],
	['Death and Came back', '濒死复生'],
	['Mental Health : Manic episode', '躁狂发作'],
	['Misc. : Important dream', '重要的梦'],
	['Relationship : Peak Sex', '性生活最多的时期'],
	['Mundane : Accident', '公共事故'],
	['Crime : Incest Victimization', '遭受乱伦侵害'],
	['Mundane : Winter storm', '暴风雪'],
	['Mundane : Sports disaster', '体育赛事灾难'],
	['Crime : Incest Perpetration', '乱伦(作案)'],
	['Health : Epileptic seizure', '癫痫发作'],
	['Mundane : Epidemic outbreak', '疫情暴发'],
	['Mental Health : Mental health returned', '心理健康恢复'],
	['Mundane : Flood (peak)', '洪水(高峰)'],
];
const reEscape = (x)=>`${x}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const ALL_EVENT_TYPES = Object.freeze(ALL_EVENT_TYPE_ROWS.map(([en, zh])=>Object.freeze({ value: `^${reEscape(en)}$`, label: zh, en })));

// 名人库生平事件里常见的类型(AA / A 级且有出生时刻的约 5.9 万人里出现最多的几十种)。
//   判据 event.type 是正则:每一项都写成「整个类型名」(^…$),只数这一种 —— 不写锚点时「Divorce」会把「父母离婚」一起数进去、
//   「Institutionalized」会把「出狱或出院」(Deinstitutionalized)一起数进去,判出来的「离婚」「入狱」都偏多
const COMMON_EVENT_EN = ['Relationship : Marriage', 'Relationship : Divorce dates', 'Relationship : Begin significant relationship', 'Relationship : End significant relationship',
	'Death of Mate', 'Death of Father', 'Death of Mother', 'Death of Sibling',
	'Work : Prize', 'Work : New Job', 'Work : New Career', 'Work : Great Achievement', 'Work : Published/ Exhibited/ Released',
	'Work : Gain social status', 'Work : Lose social status', 'Work : Fired/Laid off/Quit', 'Work : Retired',
	'Health : Medical diagnosis', 'Health : Medical procedure', 'Health : Accident (Non-fatal)',
	'Crime : Arrest', 'Social : Institutionalized - prison, hospital', 'Family : Change residence',
	'Death by Disease', 'Death by Accident', 'Death by Suicide'];
export const COMMON_EVENT_TYPES = Object.freeze(COMMON_EVENT_EN.map((en)=>ALL_EVENT_TYPES.find((x)=>x.en === en)).filter(Boolean));
// 事件下拉:先常见的几十种,再「其余类型」(常见表已列的不重复列);验证页与典籍笔记卡上起断语共用
export const EVENT_SELECT_OPTIONS = Object.freeze((()=>{
	const common = new Set(COMMON_EVENT_TYPES.map((t)=>t.value));
	return [{ label: '常见', options: COMMON_EVENT_TYPES.map((t)=>({ value: t.value, label: t.label })) }, { label: '其余类型', options: ALL_EVENT_TYPES.filter((x)=>!common.has(x.value)).map((t)=>({ value: t.value, label: t.label })) }];
})());
// 判据里的事件正则在名人库全部类型里配上了哪几种(编辑框据此提示「会一起数进哪些」)
export function eventTypeHits(type){
	const t = `${type || ''}`;
	if(!t){ return []; }
	let re = null;
	try{ re = new RegExp(t, 'i'); }catch(e){ re = null; }
	return re ? ALL_EVENT_TYPES.filter((x)=>re.test(x.en)) : [];
}
// 判据里的事件正则 → 中文名:先查常见表,再看它在全部类型里匹配上几种(一种 = 那种的中文名;几种 = 「…等 n 种」;一种都不配 = 照写并注明)
export function eventTypeLabel(type){
	const t = `${type || ''}`;
	if(!t){ return ''; }
	const exact = ALL_EVENT_TYPES.find((x)=>x.value === t);
	if(exact){ return exact.label; }
	const hits = eventTypeHits(t);
	if(hits.length === 1){ return hits[0].label; }
	if(hits.length > 1){ return `${hits[0].label}等 ${hits.length} 种`; }
	return `${t}(名人库里没有这种事件)`;
}

function todayNoon(){
	const d = new Date();
	const p = (n)=>`${n}`.padStart(2, '0');
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} 12:00`;
}

// 新建断语的缺省名(断语名还是它、又没有原句时,第一次写全判据后按句子自动起名)
export const DEFAULT_CLAIM_TITLE = '新的断语';
// 句子里两个判据的缺省名:条件(书上说的条件)与结果(书上说会怎样);命题文件 / 命令行写的可以叫别的
export const COND_NAME = '条件';
export const RESULT_NAME = '结果';
export const EXCLUDED_NAME = '排除的例';

// 从书上的一句起草:相关性命题,条件看某技法正文、结果看生平事件;都留空给人填(机器不替人把古文翻成判据)
export function draftFromQuote({ quote, source } = {}){
	const q = `${quote || ''}`.trim();
	return {
		title: q ? `「${q.slice(0, 40)}」` : DEFAULT_CLAIM_TITLE,   // 出处单独显示在标题上方(面包屑),标题不再重复书名
		cases: JSON.parse(JSON.stringify(SAMPLE_PRESETS[0].cases)),
		clock: { now: todayNoon(), tz: 'Asia/Shanghai' },
		define: {
			[COND_NAME]: { technique: 'bazi', contains: '' },
			[RESULT_NAME]: { event: { type: '' } },
		},
		statements: [{ id: 's1', kind: 'association', title: q.slice(0, 60), feature: COND_NAME, label: RESULT_NAME, alternative: 'greater', alpha: '0.01' }],
	};
}

// 典籍笔记卡上起断语时就地填的判据(都可空;空着的照草稿留给验证页填):
//   technique + contains = 条件看哪个技法、正文里含哪些词(几个词 = 都要含,与验证页「含有」同一写法);
//   eventType = 结果看哪种生平事件(EVENT_SELECT_OPTIONS 里的值);sample = SAMPLE_PRESETS 的 key
export function withQuoteCriteria(claim, { technique, contains, eventType, sample } = {}){
	const out = JSON.parse(JSON.stringify(claim || {}));
	out.define = out.define || {};
	const words = (Array.isArray(contains) ? contains : `${contains || ''}`.split(/[\s,，、]+/)).map((w)=>`${w}`.trim()).filter(Boolean);
	if(technique || words.length){
		const cur = out.define[COND_NAME] && out.define[COND_NAME].technique ? out.define[COND_NAME] : { technique: 'bazi', contains: '' };
		out.define[COND_NAME] = techniqueSpec({ ...cur, ...(technique ? { technique } : {}), contains: words.length > 1 ? words : (words[0] || '') });
	}
	if(eventType){ out.define[RESULT_NAME] = { event: { type: `${eventType}`, flags: 'i' } }; }
	const p = SAMPLE_PRESETS.find((x)=>x.key === sample);
	if(p){ out.cases = JSON.parse(JSON.stringify(p.cases)); }
	return out;
}

// ── 句子里的两个判据 ──
// 「占几成」(rate)在内核里只有一个 feature(要数的那一项)与 where(在哪群人里数):
//   书上「有条件的人,结果多半如何」= where 写条件、feature 写结果 —— 问的是「有条件的人里结果占几成」;
//   where 里还会有「排除的例」(资料有误排掉的人),条件取 where 里第一个不是它的判据名。
// 早先的「占几成」只写了 feature、没有条件:数的是整个样本里有它的人占几成(见 rateNeedsReview)
export function rateCondition(st){
	if(!st || st.kind !== 'rate'){ return null; }
	const w = st.where;
	if(typeof w === 'string'){ return w === EXCLUDED_NAME ? null : w; }
	if(w && Array.isArray(w.all)){ const hit = w.all.find((x)=>typeof x === 'string' && x !== EXCLUDED_NAME); return hit || null; }
	return null;
}
// 把条件并进 where / 从 where 里拿掉(其余人群条件原样留着)
export function whereWith(cond, where){
	if(!cond){ return where; }
	if(where === undefined || where === null){ return cond; }
	if(where === cond || (where.all && where.all.indexOf(cond) >= 0)){ return where; }
	return where.all ? { all: [cond].concat(where.all) } : { all: [cond, where] };
}
export function whereWithout(cond, where){
	if(!cond || where === undefined || where === null){ return where; }
	if(where === cond){ return undefined; }
	if(where && Array.isArray(where.all)){
		const rest = where.all.filter((x)=>x !== cond);
		if(rest.length === where.all.length){ return where; }
		return !rest.length ? undefined : (rest.length === 1 ? rest[0] : { all: rest });
	}
	return where;
}
// 句子里的条件 / 结果各是哪个判据(值可能不是名字 —— 命题文件里直接写的判据对象,界面上只能在命题文件里改)
export function sentenceNames(st){
	if(!st){ return { cond: null, result: null }; }
	if(st.kind === 'implication'){ return { cond: st.if, result: st.then }; }
	if(st.kind === 'association'){ return { cond: st.feature, result: st.label }; }
	if(st.kind === 'rate'){ return { cond: rateCondition(st), result: st.feature }; }
	return { cond: null, result: null };
}
// 早先界面写的「占几成」:数的是全样本里有「条件」的人(没有写「在有条件的人里数结果」)—— 读结论前要复核问法
export function rateNeedsReview(st){ return !!(st && st.kind === 'rate' && !rateCondition(st) && (st.feature === '前件' || st.feature === COND_NAME)); }

// 换问法:保留判据名、人群条件(where,含「排除的例」)、标题;α 与最少人数只在两种问法都认时带过去(内核按问法只认各自的键)。
//   「占几成」= 有条件的人里结果占几成(条件进 where,结果当 feature),缺省问「是否过半」(p0 = 1/2、单侧更多 —— 古籍断语多是「大多如此」)
// 命题的三种问法(验证页的「问法」与典籍笔记卡上起断语同一份)
export const CLAIM_KINDS = Object.freeze([
	Object.freeze({ value: 'association', label: '比较两组', hint: '有条件的人,结果是不是比没有条件的人更常见(或更少 / 不同)' }),
	Object.freeze({ value: 'implication', label: '是否全都', hint: '凡是有条件的人,是不是都有结果(一个反例就算有反例)' }),
	Object.freeze({ value: 'rate', label: '占几成', hint: '有条件的人里,有结果的占几成;比给定的比例高(或低 / 不同)吗' }),
]);
export function statementForKind(st0, kind){
	if(!st0 || st0.kind === kind){ return st0; }
	const keep = (keys)=>keys.reduce((o, k)=>(st0[k] !== undefined ? { ...o, [k]: st0[k] } : o), {});
	const { cond, result } = sentenceNames(st0);
	const a = typeof cond === 'string' && cond ? cond : COND_NAME;
	const b = typeof result === 'string' && result ? result : RESULT_NAME;
	// 原来是「占几成」:条件从 where 里拿出来(换回别的问法时它回到句子里)
	const where0 = st0.kind === 'rate' ? whereWithout(rateCondition(st0), st0.where) : st0.where;
	const base = { id: st0.id || 's1', ...keep(['title']), ...(where0 !== undefined ? { where: where0 } : {}) };
	if(kind === 'implication'){ return { ...base, kind, if: a, then: b, minSupport: 30 }; }
	if(kind === 'rate'){ return { ...base, kind, where: whereWith(a, where0), feature: b, p0: '1/2', alternative: 'greater', alpha: st0.alpha || '0.01', ...(st0.kind === 'association' ? keep(['minCases']) : {}) }; }
	return { ...base, kind, feature: a, label: b, alternative: 'greater', alpha: st0.alpha || '0.01', ...(st0.kind === 'rate' ? keep(['minCases']) : {}) };
}

// ── 命题文件的形状:与命令行 ./horosa verify 读命题时同一套检查(软件里写得出、命令行却不收的,在这里先拦下)──
// 命题里的各条命题(存储里形状不对时只取写成对象的那几条,不让坏数据把界面弄崩)
export function claimStatements(claim){ return claim && Array.isArray(claim.statements) ? claim.statements.filter((s)=>s && typeof s === 'object' && !Array.isArray(s)) : []; }

// 命题文件收不收:与命令行 ./horosa verify 同一份检查(headless/verifyClaimFile.js),两边对同一份文件说同一句话;
// 软件里样本还可以是「我的命盘」(导出给命令行时换成命例文件)。回 '' = 收,否则是哪里不对
export const CLAIM_TOP_KEYS = Object.freeze(ClaimFile.TOP_KEYS.slice());
export function claimShapeError(claim){ return ClaimFile.claimFileError(claim, { app: true }); }

// 看技法正文的判据:段名空着 = 不限段(内核不收空段名,存之前去掉这个键)
export function techniqueSpec(spec){
	const out = { ...spec };
	if(!`${out.section || ''}`.trim()){ delete out.section; }
	return out;
}

// 命题里实际用到的判据名:各条命题(含 where 人群条件)里出现的字符串,凡是 define 里有的键都算。
// 只查用到的 —— 换了问法后不再出现在句子里的判据(如「占几成」不用「结果」)空着也不拦试算
export function referencedPredicates(claim){
	const defs = (claim && claim.define) || {};
	const used = new Set();
	const walk = (v)=>{ if(typeof v === 'string'){ if(Object.prototype.hasOwnProperty.call(defs, v)){ used.add(v); } return; } if(Array.isArray(v)){ v.forEach(walk); return; } if(v && typeof v === 'object'){ Object.keys(v).forEach((k)=>walk(v[k])); } };
	walk((claim && claim.statements) || []);
	// 判据之间互相引用(且 / 或 / 非里写别的判据名)也算
	let grew = true;
	while(grew){ const before = used.size; Array.from(used).forEach((k)=>walk(defs[k])); grew = used.size > before; }
	return used;
}

// 判据里空着的项(段名空可以,含的词 / 事件类型 / 字段值空不行):运行前提示补齐。只查命题用到的
export function emptyPredicates(claim){
	const out = [];
	const used = referencedPredicates(claim);
	Object.keys((claim && claim.define) || {}).filter((k)=>used.has(k)).forEach((k)=>{
		const d = claim.define[k] || {};
		if(d.technique !== undefined && !(d.contains && `${d.contains}`.length) && !d.regex && !d.number){ out.push(k); }
		if(d.event && !`${d.event.type || ''}`.trim()){ out.push(k); }
		const blank = (v)=>v === undefined || `${v}`.trim() === '';
		if(d.field !== undefined && blank(d.field)){ out.push(k); return; }   // 还没选是哪一项资料 / 哪类事件
		if(d.field !== undefined && blank(d.eq) && d.in === undefined && blank(d.regex) && d.gte === undefined && d.lte === undefined && d.exists === undefined){ out.push(k); }
	});
	return out;
}

// 不适用于当前样本的判据(换了样本没重选的):名人库没有命主实况 / 人生事件 / 标签 / 备注;「我的命盘」没有名人库生平、资料等级、英文简介。
// 照样跑会让所有人判成「否」或「不知道」、结果看着正常却是错的 —— 运行前拦住,句子里标出来要重选
const MINE_ONLY_FIELDS = ['标签', '备注', '事件记录'];
const CELEBRITY_ONLY_FIELDS = ['rodden', 'summary'];
export function misfitPredicates(claim){
	const cases = (claim && claim.cases) || {};
	const defs = (claim && claim.define) || {};
	const used = referencedPredicates(claim);
	const mine = !!cases.mine; const cel = !!cases.celebrities;
	if(!mine && !cel){ return []; }
	return Object.keys(defs).filter((k)=>used.has(k)).filter((k)=>{
		const d = defs[k] || {};
		const f = `${d.field === undefined ? '' : d.field}`;
		const mineField = f.indexOf('实况·') === 0 || f.indexOf('事件·') === 0 || MINE_ONLY_FIELDS.indexOf(f) >= 0;
		if(mine){ return !!d.event || CELEBRITY_ONLY_FIELDS.indexOf(f) >= 0; }
		return mineField;
	});
}

// 排除记录里「排除了谁」的写法(单源:命题说明与留档理由同一种):「编号(名字)」,名字与编号相同或没有名字时只写编号
export function excludedWhoText(keys, whoOf){
	return (keys || []).map((k)=>{ const n = typeof whoOf === 'function' ? whoOf(k) : ''; return n && n !== k ? `${k}(${n})` : k; }).join('、');
}
export const excludeLine = (who, reason)=>`排除 ${who}:${`${reason || '资料有误'}`.trim().slice(0, 200)}`;
// 去掉人名(整条导出选「去掉人名与出生时间」时):排除记录里的「编号(名字)」只留编号;早先只写了名字的(「排除 张三、李四:…」)
// 按这条断语各次运行里记下的人名换回编号(nameToKey),认不出是谁的写「某例」;「排除 」之后切不开的(名字太长被截在括号中间、
// 没有分隔的冒号)整段换成「(已去名)」—— 不让名字从说明 / 理由里漏出去。理由与说明里其余的文字由 anonymizeText 再按同一份人名表换成编号
const OPEN_PAREN = ['(', '\uff08'];
const CLOSE_PAREN = [')', '\uff09'];
const isOpenParen = (ch)=>OPEN_PAREN.indexOf(ch) >= 0;
const isCloseParen = (ch)=>CLOSE_PAREN.indexOf(ch) >= 0;
const skipSpaces = (s, at)=>{ let p = at; while(p < s.length && /\s/.test(s[p])){ p += 1; } return p; };
// at 处(跳过空白)是一项的分界吗:「、」接下一项,「:」= 「排除了谁」到此为止
const atItemEnd = (s, at)=>{ const p = skipSpaces(s, at); return p < s.length && (s[p] === '、' || s[p] === ':'); };
// 从 at(一个开括号)起走完这一段括号(可嵌套)的位置;没闭合回 -1
function skipParen(s, at){
	let depth = 0;
	for(let i = at; i < s.length; i += 1){
		if(isOpenParen(s[i])){ depth += 1; }
		else if(isCloseParen(s[i])){ depth -= 1; if(depth === 0){ return i + 1; } }
	}
	return -1;
}
// 从 at 起到括号外下一个「、」或「:」(不含);没有回 -1
function scanItem(s, at){
	let depth = 0;
	for(let i = at; i < s.length; i += 1){
		const ch = s[i];
		if(isOpenParen(ch)){ depth += 1; continue; }
		if(isCloseParen(ch)){ if(depth > 0){ depth -= 1; } continue; }
		if(depth === 0 && (ch === '、' || ch === ':')){ return i; }
	}
	return -1;
}
// 去掉括号段之后的那几个字(「c1(张三)」→「c1」)
function outsideParens(t){
	let out = ''; let depth = 0;
	for(let i = 0; i < t.length; i += 1){
		const ch = t[i];
		if(isOpenParen(ch)){ depth += 1; continue; }
		if(isCloseParen(ch)){ if(depth > 0){ depth -= 1; } continue; }
		if(depth === 0){ out += ch; }
	}
	return out.trim();
}
// 「排除 」之后到「排除了谁」结束的那个「:」为止,一项一项切开(回 { items: 原词[], tail: 从「:」起 },切不开回 null)。
// 认得的名字(含「:」「、」括号的也整段认)与认得的编号(后面可跟一段「(名字)」)先按原样整段认,其余按括号外的「、」「:」切 ——
// 名字里带冒号的,不会把后半截当成理由漏出去
function splitWhoItems(rest, names, keys){
	const items = [];
	let pos = 0;
	for(let guard = 0; guard <= rest.length; guard += 1){
		pos = skipSpaces(rest, pos);
		let end = -1;
		const nm = names.find((n)=>rest.startsWith(n, pos) && atItemEnd(rest, pos + n.length));
		if(nm){ end = pos + nm.length; }
		if(end < 0){
			for(const k of keys){
				if(!rest.startsWith(k, pos)){ continue; }
				let e = pos + k.length;
				if(isOpenParen(rest[e])){
					const inner = names.find((n)=>rest.startsWith(n, e + 1) && isCloseParen(rest[e + 1 + n.length]) && atItemEnd(rest, e + 2 + n.length));
					e = inner ? e + 2 + inner.length : skipParen(rest, e);
				}
				if(e > 0 && atItemEnd(rest, e)){ end = e; break; }
			}
		}
		if(end < 0){ end = scanItem(rest, pos); }
		if(end < 0){ return null; }
		const raw = rest.slice(pos, end).trim();
		if(raw){ items.push(raw); }
		const p = skipSpaces(rest, end);
		if(rest[p] === ':'){ return { items, tail: rest.slice(p) }; }
		pos = p + 1;   // 「、」之后是下一项
	}
	return null;
}
// 一项「排除了谁」换成能公开的写法:去掉括号后是认得的编号 → 编号;否则整个原词(带括号)按记下的人名换回编号;都对不上 →「某例」
function anonymousWho(raw, byName, keys){
	const base = outsideParens(raw);
	if(base && keys.has(base)){ return base; }
	if(byName.has(raw)){ return byName.get(raw); }
	return '某例';
}
export function stripExcludedNames(text, nameToKey, knownKeys){
	if(typeof text !== 'string' || text.indexOf('排除 ') < 0){ return text; }
	const keys = knownKeys instanceof Set ? knownKeys : new Set(knownKeys || []);
	const byName = nameToKey instanceof Map ? nameToKey : new Map();
	// 长的先认(「张三丰」不被「张三」截走);空名不认
	const names = Array.from(byName.keys()).filter((n)=>typeof n === 'string' && n.trim()).sort((a, b)=>b.length - a.length);
	const keyList = Array.from(keys).filter((k)=>typeof k === 'string' && k).sort((a, b)=>b.length - a.length);
	return text.split('\n').map((line)=>{
		const i = line.indexOf('排除 ');
		if(i < 0 || line.slice(0, i).trim()){ return line; }
		const sp = splitWhoItems(line.slice(i + 3), names, keyList);
		// 切不开:分不清哪几个字是名字、理由从哪里起 —— 整段换成占位(再去一遍名结果不变)
		if(!sp){ return `${line.slice(0, i + 3)}${UNPARSED_WHO}`; }
		return `${line.slice(0, i + 3)}${sp.items.map((t)=>anonymousWho(t, byName, keys)).join('、')}${sp.tail}`;
	}).join('\n');
}
export const UNPARSED_WHO = '(已去名)';
// 文字里出现的记下的人名换成编号(与「排除了谁」同一份人名表、同一个去向)。长的先换;两个字以上的名字才换(单字认不出是谁、
// 还会把正文里同样的字一并换掉);拉丁字母打头 / 收尾的名字只认整词(「Li」不换「Lightning」里的那两个字母)
const isWordCh = (ch)=>!!ch && /[A-Za-z0-9]/.test(ch);
function replaceWholeName(text, name, key){
	const wl = isWordCh(name[0]); const wr = isWordCh(name[name.length - 1]);
	let out = ''; let pos = 0; let i = text.indexOf(name);
	while(i >= 0){
		if((!wl || !isWordCh(text[i - 1])) && (!wr || !isWordCh(text[i + name.length]))){ out += `${text.slice(pos, i)}${key}`; pos = i + name.length; i = text.indexOf(name, pos); }
		else{ i = text.indexOf(name, i + 1); }
	}
	return pos ? `${out}${text.slice(pos)}` : text;
}
function scrubKnownNames(text, byName){
	if(typeof text !== 'string' || !text || !(byName instanceof Map) || !byName.size){ return text; }
	const names = Array.from(byName.keys()).filter((n)=>typeof n === 'string' && Array.from(n.trim()).length >= 2).sort((a, b)=>b.length - a.length);
	return names.reduce((t, n)=>(t.indexOf(n) >= 0 ? replaceWholeName(t, n, `${byName.get(n)}`) : t), text);
}
// 一段文字去名(命题说明、留档理由):先按「排除 …:」逐项去名,再把其余文字里的人名换成编号。index = entryNameIndex(同一条断语的同一份)
export function anonymizeText(text, index){
	if(typeof text !== 'string'){ return text; }
	const ix = index || { nameToKey: new Map(), known: new Set() };
	return scrubKnownNames(stripExcludedNames(text, ix.nameToKey, ix.known), ix.nameToKey);
}

// 排除资料有误的例:写进每条命题的 where(「不是这几例」),命令行与软件里判出来一样,排除了谁、为什么都留在命题里。
//   一次可排除几例(同一个理由);已排除过的不重复记
export function withExcludedMany(claim, keys, reason, whoOf){
	const c = JSON.parse(JSON.stringify(claim));
	c.define = c.define || {};
	const prev = c.define[EXCLUDED_NAME] && Array.isArray(c.define[EXCLUDED_NAME].in) ? c.define[EXCLUDED_NAME].in : [];
	const add = (keys || []).filter((k, i, all)=>k && prev.indexOf(k) < 0 && all.indexOf(k) === i);
	if(!add.length){ return c; }
	c.define[EXCLUDED_NAME] = { field: 'id', in: prev.concat(add) };
	// 理由写进 description(命令行认的顶层键之一),命题文件里一并带走
	c.description = `${c.description ? `${c.description}\n` : ''}${excludeLine(excludedWhoText(add, whoOf), reason)}`;
	c.statements = claimStatements(c).map((s)=>{
		const keep = { not: EXCLUDED_NAME };
		if(!s.where){ return { ...s, where: keep }; }
		if(s.where.not === EXCLUDED_NAME || (s.where.all && s.where.all.some((x)=>x && x.not === EXCLUDED_NAME))){ return s; }
		return { ...s, where: s.where.all ? { all: s.where.all.concat([keep]) } : { all: [s.where, keep] } };
	});
	return c;
}
export function withExcluded(claim, key, reason){ return withExcludedMany(claim, [key], reason); }
// 命题里已排除的例(编号)
export function excludedKeys(claim){ const d = claim && claim.define && claim.define[EXCLUDED_NAME]; return d && Array.isArray(d.in) ? d.in.slice() : []; }

// 一条断语里记下的「人名 → 编号」与认得的编号(各次运行的人名表、「看几例」的例子、各版命题里已排除的例)。
// 去人名导出(verifyStore.stripPersonal)与带回本机并入时认同一版(claimMerge)用同一份 —— 两边去名的结果才对得上
const plainObj = (v)=>!!v && typeof v === 'object' && !Array.isArray(v);
export function entryNameIndex(entry){
	const nameToKey = new Map();
	const known = new Set();
	const e = plainObj(entry) ? entry : {};
	const versions = Array.isArray(e.versions) ? e.versions : [];
	[e.lastRun].concat(versions.map((v)=>v && v.lastRun)).filter(plainObj).forEach((r)=>{
		if(plainObj(r.names)){ Object.keys(r.names).forEach((k)=>{ known.add(k); const n = r.names[k] && r.names[k].name; if(n && !nameToKey.has(n)){ nameToKey.set(n, k); } }); }
		(Array.isArray(r.defExamples) ? r.defExamples : []).forEach((d)=>{ ['yes', 'no', 'unknown'].forEach((g)=>{ (plainObj(d) && Array.isArray(d[g]) ? d[g] : []).forEach((p)=>{ if(plainObj(p) && p.key){ known.add(p.key); if(p.name && !nameToKey.has(p.name)){ nameToKey.set(p.name, p.key); } } }); }); });
	});
	[e.claim].concat(versions.map((v)=>v && v.claim)).forEach((c)=>{ excludedKeys(c).forEach((k)=>known.add(k)); });
	return { nameToKey, known };
}
// 命题去掉人名:动命题标题(title)与说明(description)—— 排除记录逐项去名,理由与其余文字里的人名换成编号(anonymizeText);
// 判据、个案范围不动。没有可去的回原对象(调用方据此判断「去名改没改命题」)
export function anonymizedClaim(claim, index){
	if(!plainObj(claim)){ return claim; }
	const patch = {};
	['title', 'description'].forEach((k)=>{
		if(typeof claim[k] !== 'string'){ return; }
		const v = anonymizeText(claim[k], index);
		if(v !== claim[k]){ patch[k] = v; }
	});
	return Object.keys(patch).length ? { ...claim, ...patch } : claim;
}
