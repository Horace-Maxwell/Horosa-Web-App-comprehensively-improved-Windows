import { Component } from 'react';
import { wrapperPropsEqual } from '../../utils/chartUpdateGuard';
import { shortOptionLabel } from '../../utils/shortOptionLabel';
import { Modal } from 'antd';
import { XQSelect, XQButton, XQSideSection, XQCheckbox } from '../xq-ui';
import DivinationChartShell from '../divination/DivinationChartShell';
import ElectionJudgment from './ElectionJudgment';
import ElectionReference from './ElectionReference';
import { fetchChart } from '../../services/astro';
import { buildChartParams } from '../../divination/engine/chartRequest';
import { buildFacts } from '../../divination/engine/chartFacts';
import { runElection } from '../../divination/election/electionEngine';
import { buildElectionSnapshot } from '../../divination/election/electionSnapshot';
import { judgeLayerOverrides } from '../../utils/judgeLayerOverrides';
import { generateCandidates, rankResults, buildScanRecommendation } from '../../divination/election/workflow';
import { vetoedByTopic } from '../../divination/election/scoring';
import ChartSearchModal from '../astro/ChartSearchModal';
import { fetchMundaneEvents, chartAtMoment } from '../../divination/mundane/momentPipeline';
import { fetchPreciseJieqiSeed } from '../../utils/preciseCalcBridge';
import { WEST_SCHOOLS, WEST_SCHOOL_ORDER, schoolOf } from '../../divination/election/westernSchools';
import { ELECTION_PARAM_SPEC, calibreOverrideCount, electionCalibreDefaults, resolveElectionParams } from '../../divination/election/electionParams';
import { fetchReturnSet, fetchPdHitsNearElection } from '../../divination/election/returnCharts';
import { SIGNS, SIGN_ORDER } from '../../divination/data/signs';
import { definePageSettings } from '../../utils/pageSettingsStore';
import { shellFieldSchema, seedShellFromSaved } from '../../utils/divinationShellSettings';
import { toSlashDate, civilDateStrOfJdn, civilJdnOfDateStr } from '../../utils/dateStrSafe';
import { markPanelReady } from '../../utils/perfMark';
import { getLocalChart } from '../../utils/localcharts';
import IsoDateTimeField from '../comp/IsoDateTimeField';   // 日期 / 时刻走全站时间组件(不用系统原生日期框)

const Option = XQSelect.Option;

export const ELECTION_TOPICS = [
	{ value: 'marriage', label: '结婚 / 订婚' },
	{ value: 'business', label: '创业 / 开业 / 开市' },
	{ value: 'organization', label: '团体组织成立' },
	{ value: 'move_in', label: '入宅 / 迁居' },
	{ value: 'buy_property', label: '购屋 / 租屋' },
	{ value: 'buy_land', label: '购地' },
	{ value: 'renovation', label: '整修 / 动土 / 破土' },
	{ value: 'trade', label: '买卖交易' },
	// 原先六个「A / B」合并档只跑 A 的规则(后半是另一个用事);拆开后各跑各的规则包。旧存档的值就是 A,含义不变
	{ value: 'buy_car', label: '购车（签约付订）' },
	{ value: 'deliver_car', label: '交车（驶离）' },
	{ value: 'contract', label: '签约 / 承诺' },
	{ value: 'registration', label: '登记' },
	{ value: 'application', label: '申请' },
	{ value: 'diet', label: '节食 / 减肥' },
	{ value: 'quit_habit', label: '戒烟 / 戒毒' },
	{ value: 'pursue_love', label: '追求爱情' },
	{ value: 'job_hunt', label: '求职' },
	{ value: 'team_departure', label: '队伍出发 / 比赛' },
	{ value: 'surgery', label: '手术' },
	{ value: 'medication', label: '用药 / 服药' },   // 引擎早有用药判据(月落主病星座+吉相),此前页面不可达
	{ value: 'banquet', label: '宴会 / 盛会' },
	{ value: 'inauguration', label: '就职典礼' },
	{ value: 'travel', label: '出行' },
	{ value: 'blessing', label: '祈福' },
	{ value: 'altar', label: '安香 / 安神位' },
	{ value: 'ritual', label: '法会 / 建醮' },
	{ value: 'general_day', label: '大众吉日' },
	// R2 六新分科
	{ value: 'planting', label: '播种 / 种植 / 农耕' },
	{ value: 'sailing', label: '海行 / 航海' },
	{ value: 'litigation', label: '诉讼 / 战阵 / 竞争' },
	{ value: 'release', label: '释囚 / 解约脱身' },
	{ value: 'haircut', label: '理发 / 剪甲' },
	{ value: 'talisman', label: '制作护符' },
];

// 用事分组(全部用事都要分组;OptGroup 渲染顺序=本表顺序,值引用 ELECTION_TOPICS)。
export const ELECTION_TOPIC_GROUPS = [
	{ label: '人生礼俗', values: ['marriage', 'pursue_love', 'banquet', 'inauguration', 'general_day'] },
	{ label: '营建居所', values: ['move_in', 'buy_property', 'buy_land', 'renovation', 'planting'] },
	{ label: '商贸契约', values: ['business', 'organization', 'trade', 'buy_car', 'deliver_car', 'contract', 'registration', 'application', 'job_hunt', 'litigation', 'release'] },
	{ label: '出行', values: ['travel', 'team_departure', 'sailing'] },
	{ label: '医疗身体', values: ['surgery', 'medication', 'diet', 'quit_habit', 'haircut'] },
	{ label: '术法护符', values: ['blessing', 'altar', 'ritual', 'talisman'] },
];

const GRADE_DOT = { 极佳: 'var(--horosa-grade-excellent, #2f9e6f)', 不错: 'var(--horosa-grade-good, #1aa3b8)', 中等: 'var(--horosa-grade-fair, #3b82f6)', 欠佳: 'var(--horosa-grade-poor, #e07a3b)', '不宜（含红线）': 'var(--horosa-grade-bad, #cf3b3b)' };

// 排盘设置跨会话保留(用户实报:排盘设置改了之后每次重开软件都要重设)。只收口径:
// 西方流派 / 逐项口径覆盖层(稀疏:只存显式改过的项,缺席 = 随流派)/ 黄道 / 宫制。
// 不收每一次择日的输入:用事类型、买卖方、护符星、手术部位、危机盘基准日、本命盘与世运盘的选取。
// 宫制随流派联动:换流派若带动了宫制,连同那个宫制一起落盘(库里的宫制恒与库里的流派自洽);之后再手改才是覆盖。
export const ELECTION_PAGE_SETTINGS = definePageSettings('horosa.election.settings.v1', {
	westSchool: { def: 'modern_main', oneOf: WEST_SCHOOL_ORDER },
	electionParams: { type: 'map', sparse: true, keys: ELECTION_PARAM_SPEC.reduce((acc, spec)=>{
		if(spec.key === 'querentGender'){ return acc; }   // 婚点视角随当事人,是每一次择日的输入:不在 schema 里 → 落盘时自动被丢弃
		const vals = (spec.options || []).map((o)=>o.value);
		acc[spec.key] = { def: vals[0], oneOf: vals };
		return acc;
	}, {}) },
	...shellFieldSchema(0),
});

class ElectionMain extends Component{
	// 渲染守卫:宿主无关 dispatch 不再全树重渲(nextState 引用变照常放行;
	// 开关 horosa.perf.chartSCU,语义详 chartUpdateGuard.wrapperPropsEqual)。
	shouldComponentUpdate(nextProps, nextState){
		if(nextState !== this.state){
			return true;
		}
		return !wrapperPropsEqual(this.props, nextProps);
	}

	constructor(props){
		super(props);
		// 壳只在构造时读 defaults / initialExtra:这里用保存值播种一次(引用恒定)。没存过 = 原来的出厂值逐字相同。
		// 保存过流派而没单独存过宫制(老数据 / 该档不带宫制)时,宫制保持出厂值。
		const seed = seedShellFromSaved(ELECTION_PAGE_SETTINGS, { tradition: 1, zodiacal: 0, hsys: 0 }, { topicId: 'marriage' }, ['westSchool', 'electionParams']);
		// 合参的本命盘是每一次择日的输入(不进本页设置库),但载入事盘时同样要回基线:事盘没存本命盘 = 不合参。
		// 否则壳把事盘 extra 并到当前 extra 上,上一张本命盘的 id 留着,再存档还会写回这份事盘
		this._seed = { ...seed, restoreBaseline: { ...seed.restoreBaseline, extra: { ...seed.restoreBaseline.extra, natalRecordId: '' } } };
		this.state = { scanning: false, scanResults: null, scanOpen: false, scanMode: 'hours', natalRec: null, natalFacts: null, natalFor: '', natalLoading: false, mundaneSet: null, mundaneFor: null, mundaneLoading: false, crisisLoading: false, returnSet: null, returnLoading: false, pdHits: null, pdLoading: false };
		this._fields = null; this._setTime = null; this._topicId = 'marriage';
		this.runScan = this.runScan.bind(this);
		this.useCandidate = this.useCandidate.bind(this);
		this.selectNatal = this.selectNatal.bind(this);
		this.clearNatal = this.clearNatal.bind(this);
		this.fetchMundaneSet = this.fetchMundaneSet.bind(this);
		this.clearMundane = this.clearMundane.bind(this);
		this.fetchReturns = this.fetchReturns.bind(this);
		this.fetchPdHits = this.fetchPdHits.bind(this);
	}

	geoFromFields(){
		const f = this._fields || {};
		return {
			zone: f.zone ? f.zone.value : '+08:00',
			lon: f.lon ? f.lon.value : '116e23',
			lat: f.lat ? f.lat.value : '39n54',
			gpsLat: f.gpsLat ? f.gpsLat.value : 39.9,
			gpsLon: f.gpsLon ? f.gpsLon.value : 116.38,
			hsys: f.hsys ? f.hsys.value : 0,
			zodiacal: f.zodiacal ? f.zodiacal.value : 0, siderealAyanamsa: f.siderealAyanamsa ? f.siderealAyanamsa.value : '',
			tradition: f.tradition ? f.tradition.value : 1,
		};
	}

	// 时势盘(入宫 / 新满月 / 食)按择日日期与地点 / 口径起:键在发请求前取,之后换了事盘或改了日期 / 地点 / 口径就当没拉过
	// (判读、存档快照、左栏按钮都不再用旧那份)
	mundaneSetKey(){
		const d = this._fields && this._fields.date && this._fields.date.value;
		const g = this.geoFromFields();
		return [d && d.format ? d.format('YYYY-MM-DD') : '', g.zone, g.lat, g.lon, g.gpsLat, g.gpsLon, g.hsys, g.zodiacal, g.siderealAyanamsa, g.tradition].join('|');
	}
	liveMundaneSet(){
		return this.state.mundaneSet && this.state.mundaneFor === this.mundaneSetKey() ? this.state.mundaneSet : null;
	}

	async fetchMundaneSet(){
		const baseDt = this._fields && this._fields.date && this._fields.date.value;
		if(!baseDt || !baseDt.format){ return; }
		const baseStr = baseDt.format('YYYY-MM-DD');
		const geo = this.geoFromFields();
		const key = this.mundaneSetKey();
		const minus = (d) => civilDateStrOfJdn(civilJdnOfDateStr(baseStr) - d);   // 民用历日序数往前数 d 天(公元前 / 1582 以前都对)
		const fieldsLike = { zone: geo.zone, lon: geo.lon, lat: geo.lat, gpsLat: geo.gpsLat, gpsLon: geo.gpsLon, hsys: geo.hsys, zodiacal: geo.zodiacal, siderealAyanamsa: geo.siderealAyanamsa, tradition: geo.tradition };
		const mk = async (m) => { if(!m){ return null; } const R = await chartAtMoment(m, fieldsLike); return R ? buildFacts(R) : null; };
		this.setState({ mundaneLoading: true });
		try{
			const lun = await fetchMundaneEvents({ startDate: minus(45), endDate: baseStr, zone: geo.zone, lon: geo.lon, lat: geo.lat, gpsLat: geo.gpsLat, gpsLon: geo.gpsLon, kinds: ['lunations'] });
			const newMoons = (lun.lunations || []).filter((l) => l.phase === 'New Moon');
			const fullMoons = (lun.lunations || []).filter((l) => l.phase === 'Full Moon');
			const lastNew = newMoons[newMoons.length - 1];
			const lastFull = fullMoons[fullMoons.length - 1];
			const ecl = await fetchMundaneEvents({ startDate: minus(220), endDate: baseStr, zone: geo.zone, lon: geo.lon, lat: geo.lat, gpsLat: geo.gpsLat, gpsLon: geo.gpsLon, kinds: ['eclipses'] });
			const eclList = ecl.eclipses || [];
			const lastEcl = eclList[eclList.length - 1];
			const [newMoonF, fullMoonF, eclipseF] = await Promise.all([mk(lastNew && lastNew.localTime), mk(lastFull && lastFull.localTime), mk(lastEcl && lastEcl.localTime)]);
			let ingressF = null;
			try{
				const seed = await fetchPreciseJieqiSeed({ year: String(baseDt.format('YYYY')), ad: baseDt.ad != null ? baseDt.ad : 1, zone: geo.zone, lon: geo.lon, lat: geo.lat, gpsLat: geo.gpsLat, gpsLon: geo.gpsLon, timeAlg: 0, jieqis: ['春分'] });
				const hit = seed && seed['春分'];
				if(hit && hit.time){ const R = await chartAtMoment(hit.time, fieldsLike); ingressF = R ? buildFacts(R) : null; }
			}catch(e){ /* noop */ }
			this.setState({ mundaneSet: { ingress: ingressF, newMoon: newMoonF, fullMoon: fullMoonF, eclipse: eclipseF }, mundaneFor: key, mundaneLoading: false });
		}catch(e){ this.setState({ mundaneLoading: false }); }
	}

	clearMundane(){ this.setState({ mundaneSet: null, mundaneFor: null }); }

	// WP-8 危象日:病始日期(正午)排盘取月黄经,存 extra.crisisBase(引擎纯陈述不扣分)。
	async fetchCrisisBase(dateStr, setExtra){
		if(!dateStr || !/^-?\d{4,5}-\d{2}-\d{2}$/.test(dateStr)){ setExtra({ crisisBase: null }); return; }
		const geo = this.geoFromFields();
		const fieldsLike = { zone: geo.zone, lon: geo.lon, lat: geo.lat, gpsLat: geo.gpsLat, gpsLon: geo.gpsLon, hsys: geo.hsys, zodiacal: geo.zodiacal, siderealAyanamsa: geo.siderealAyanamsa, tradition: geo.tradition };
		this.setState({ crisisLoading: true });
		try{
			const R = await chartAtMoment(`${dateStr} 12:00:00`, fieldsLike);
			const F = R ? buildFacts(R) : null;
			const moonLon = F && F.planets.moon ? F.planets.moon.lon : null;
			setExtra({ crisisBase: moonLon != null ? { date: dateStr, moonLon } : null });
		}catch(e){ setExtra({ crisisBase: null }); }
		this.setState({ crisisLoading: false });
	}

	// 本命盘起盘用到的口径(宫制 / 黄道 / 岁差):本命盘按「档案 id + 这套口径」记,口径改了就按新口径重起,
	// 不拿回归黄道下起的本命去和恒星黄道的择日盘 / 回归盘比
	natalCalibreKey(){
		const f = this._fields || {};
		const val = (k, def)=>(f[k] && f[k].value !== undefined && f[k].value !== null ? f[k].value : def);
		return [val('hsys', 0), val('zodiacal', 0), val('siderealAyanamsa', '')].join('|');
	}
	// 本页挂着的本命盘只在起盘口径与当前一致时才拿来合参(口径刚改、新口径的那张还在起时不混用旧的)
	liveNatalFacts(){
		return this.state.natalFacts && this.state.natalFor === this.natalCalibreKey() ? this.state.natalFacts : null;
	}

	// 选 / 换本命盘。每次请求带序号:取回时已经换了事盘、又选了别的、或点了清除,这次结果作废(不写 extra、不挂到页面)。
	// opts.fromSync:由载入的事盘带出(extra 是那份事盘自己存的值,不改它);否则是手动选,先把 extra 写成这张(加载中重渲时
	// 同步函数认得「正在取的就是这张」),取不到再写回空。换了另一张时先清掉上一张及它拉的日 / 月返、主限 —— 加载期间也不混用。
	async selectNatal(rec, opts){
		if(!rec || !rec.birth){ return; }
		const fromSync = !!(opts && opts.fromSync);
		const cid = rec.cid != null ? `${rec.cid}` : '';
		const cal = this.natalCalibreKey();
		const seq = (this._natalSeq || 0) + 1;
		this._natalSeq = seq;
		this._natalTarget = `${cid}#${cal}`;
		this._natalSyncTried = this._natalTarget;
		const same = !!this.state.natalRec && `${this.state.natalRec.cid}` === cid;
		this.setState({ natalLoading: true, ...(same ? {} : { natalRec: null, natalFacts: null, natalFor: '', returnSet: null, pdHits: null }) });
		if(!fromSync && this._setExtra){ this._setExtra({ natalRecordId: cid }); }
		const parts = `${rec.birth}`.split(' ');
		const f = this._fields || {};
		const params = {
			ad: rec.ad != null ? rec.ad : 1,
			date: parts[0], time: parts[1] || '12:00:00',
			zone: rec.zone, lat: rec.lat, lon: rec.lon,
			gpsLat: rec.gpsLat, gpsLon: rec.gpsLon,
			hsys: (f.hsys ? f.hsys.value : 0),
			zodiacal: (f.zodiacal ? f.zodiacal.value : 0), siderealAyanamsa: (f.siderealAyanamsa ? f.siderealAyanamsa.value : ''), tradition: 1, predictive: 0, pdaspects: [0, 60, 90, 120, 180],
		};
		let natalFacts = null;
		try{
			const rsp = await fetchChart(params, { cache: true });
			const R = rsp && rsp.Result;
			natalFacts = R ? buildFacts(R) : null;
		}catch(e){ natalFacts = null; }
		if(seq !== this._natalSeq){ return; }   // 途中换了事盘 / 又选了别的 / 清除了:这次结果作废
		if(!natalFacts){
			// 取不到:不留任何一张本命盘(手动选的把 extra 写回空;事盘带出的保留事盘自己存的 id)
			if(!fromSync && this._setExtra){ this._setExtra({ natalRecordId: '' }); }
			this.setState({ natalRec: null, natalFacts: null, natalFor: '', natalLoading: false, returnSet: null, pdHits: null });
			return;
		}
		this.setState({ natalRec: rec, natalFacts, natalFor: cal, natalLoading: false });
	}

	clearNatal(){
		this._natalSeq = (this._natalSeq || 0) + 1;   // 加载中点清除:取回的那张作废
		this._natalTarget = '';
		if(this._setExtra){ this._setExtra({ natalRecordId: '' }); }
		this.setState({ natalRec: null, natalFacts: null, natalFor: '', natalLoading: false, returnSet: null, pdHits: null });
	}

	// 载入的事盘存过本命盘(extra.natalRecordId)而本页当前不是那一张(或口径变了)→ 按档案 id 从本机命盘库取回、
	// 照「选本命盘」同一路径起盘;同一张、同一套口径只试一次(档案已删 / 归档 / 取盘失败就保持不合参,不反复查)。
	// 正在取的若不是这一张(手动选到一半载入了别的事盘)→ 改取这一张,先前那次作废。
	// 事盘没存本命盘(载入时回基线成空)而本页还挂着 / 正在取上一张 → 清掉(连同它拉的日 / 月返与主限命中),
	// 不让上一个人的本命盘混进这份事盘的判读与再存档
	syncNatalFromExtra(extra){
		const want = extra && extra.natalRecordId ? `${extra.natalRecordId}` : '';
		if(!want){
			this._natalSyncTried = '';   // 之后再载入存了本命盘的事盘时照常去取
			if(this.state.natalRec || this.state.natalFacts || this.state.natalLoading || this.state.returnSet || this.state.pdHits){
				Promise.resolve().then(()=>this.dropNatalState());
			}
			return;
		}
		const target = `${want}#${this.natalCalibreKey()}`;
		if(this.state.natalLoading && this._natalTarget === target){ return; }
		const have = this.state.natalRec && this.state.natalRec.cid != null ? `${this.state.natalRec.cid}` : '';
		if(!this.state.natalLoading && have === want && this.state.natalFor === this.natalCalibreKey()){ return; }
		if(this._natalSyncTried === target){ return; }
		this._natalSyncTried = target;
		const current = have === want ? this.state.natalRec : null;
		Promise.resolve().then(()=>{
			const rec = current || getLocalChart(want);
			if(rec && rec.archived !== true && rec.birth){ this.selectNatal(rec, { fromSync: true }); }
			else{ this.dropNatalState(); }
		});
	}

	// 只清本页的本命合参状态(不改 extra:extra 里是这份事盘自己存的值);正在取的那次一并作废
	dropNatalState(){
		this._natalSeq = (this._natalSeq || 0) + 1;
		this._natalTarget = '';
		if(!this.state.natalRec && !this.state.natalFacts && !this.state.natalLoading && !this.state.returnSet && !this.state.pdHits){ return; }
		this.setState({ natalRec: null, natalFacts: null, natalFor: '', natalLoading: false, returnSet: null, pdHits: null });
	}

	// 电盘时刻串(YYYY-MM-DD HH:mm:ss);缺则 null。
	electionMomentStr(){
		const f = this._fields || {};
		const d = f.date && f.date.value; const t = f.time && f.time.value;
		if(!d || !d.format) return null;
		return `${d.format('YYYY-MM-DD')} ${t && t.format ? t.format('HH:mm:ss') : '12:00:00'}`;
	}

	// 拉过的回归 / 主限只在拉取时用到的输入都没变时有效;变了就当没拉过(页面、快照、存档都不用旧输入的那份)。
	// 主限:本命盘 × 择日日期 × 时间钥匙 × 补拉命盘用到的宫制 / 黄道 / 岁差;
	// 回归:本命盘 × 择日时刻 × 起回归盘用到的地点 / 时区 / 宫制 / 黄道 / 岁差 / 传统
	natalKeyPart(){
		return this.state.natalRec && this.state.natalRec.cid != null ? `${this.state.natalRec.cid}` : '';
	}
	pdHitsKey(){
		const f = this._fields || {};
		const d = f.date && f.date.value;
		const eff = resolveElectionParams(this._westSchool, {}, (this._elecOpts && this._elecOpts.electionParams) || null);
		const val = (k, def)=>(f[k] && f[k].value !== undefined && f[k].value !== null ? f[k].value : def);
		return [this.natalKeyPart(), d && d.format ? d.format('YYYY-MM-DD') : '', eff.pdTimeKey || '', val('hsys', 0), val('zodiacal', 0), val('siderealAyanamsa', '')].join('|');
	}
	returnSetKey(){
		const g = this.geoFromFields();
		return [this.natalKeyPart(), this.electionMomentStr() || '', g.zone, g.lat, g.lon, g.gpsLat, g.gpsLon, g.hsys, g.zodiacal, g.siderealAyanamsa, g.tradition].join('|');
	}
	liveReturnSet(){
		return this.state.returnSet && this.state.returnFor === this.returnSetKey() ? this.state.returnSet : null;
	}
	livePdHits(){
		return this.state.pdHits && this.state.pdFor === this.pdHitsKey() ? this.state.pdHits : null;
	}

	// 回归盘(日返/月返):自电盘时刻回推最近精确回归,按需触发。
	async fetchReturns(){
		const natalFacts = this.liveNatalFacts();   // 本命盘须是按当前口径起的那张(口径刚改、新那张还在起时不拉)
		const m = this.electionMomentStr();
		if(!natalFacts || !m){ return; }
		const geo = this.geoFromFields();
		const fieldsLike = { zone: geo.zone, lon: geo.lon, lat: geo.lat, gpsLat: geo.gpsLat, gpsLon: geo.gpsLon, hsys: geo.hsys, zodiacal: geo.zodiacal, siderealAyanamsa: geo.siderealAyanamsa, tradition: geo.tradition };
		const key = this.returnSetKey();   // 发请求前记下这次用的输入:拉取途中改了时刻 / 地点,回来的旧结果不会被当成新的
		this.setState({ returnLoading: true });
		try{
			const rs = await fetchReturnSet(natalFacts, m, fieldsLike);
			this.setState({ returnSet: rs, returnFor: key, returnLoading: false });
		}catch(e){ this.setState({ returnLoading: false }); }
	}

	// 主限命中:按本命参数补拉带主限法之命盘(只读消费 predictives),过滤电盘日期 ±240 日。
	async fetchPdHits(){
		const rec = this.state.natalRec;
		const f = this._fields || {};
		const d = f.date && f.date.value;
		if(!rec || !rec.birth || !d || !d.format){ return; }
		const parts = `${rec.birth}`.split(' ');
		const natalParams = {
			ad: rec.ad != null ? rec.ad : 1,
			date: toSlashDate(parts[0] || ''), time: parts[1] || '12:00:00',
			zone: rec.zone, lat: rec.lat, lon: rec.lon,
			gpsLat: rec.gpsLat, gpsLon: rec.gpsLon,
			hsys: (f.hsys ? f.hsys.value : 0),
			zodiacal: (f.zodiacal ? f.zodiacal.value : 0),
			siderealAyanamsa: (f.siderealAyanamsa ? f.siderealAyanamsa.value : ''),
			tradition: 1,
		};
		const eff = resolveElectionParams(this._westSchool, {}, (this._elecOpts && this._elecOpts.electionParams) || null);
		const key = this.pdHitsKey();   // 发请求前记下这次用的输入(拉取途中改了日期 / 钥匙,回来的旧结果不会被记成新键)
		this.setState({ pdLoading: true });
		try{
			const hits = await fetchPdHitsNearElection(natalParams, d.format('YYYY-MM-DD'), { pdTimeKey: eff.pdTimeKey });
			this.setState({ pdHits: hits, pdFor: key, pdLoading: false });
		}catch(e){ this.setState({ pdHits: [], pdFor: key, pdLoading: false }); }
	}

	runScan(mode){
		const baseDt = this._fields && this._fields.date && this._fields.date.value;
		if(!baseDt){ return; }
		const cands = generateCandidates(baseDt, mode, mode === 'hours' ? { startHour: 6, endHour: 22 } : { days: 14 });
		this.setState({ scanning: true, scanOpen: true, scanResults: null, scanMode: mode });
		// 只认最后一次扫描:连点「按时 / 按日」时先发的晚回不许盖掉后发的结果
		const scanSeq = (this._scanReqSeq || 0) + 1;
		this._scanReqSeq = scanSeq;
		const topicId = this._topicId;
		Promise.all(cands.map((c) => {
			const f = {
				...this._fields,
				date: { value: c.dt, name: ['date'] },
				time: { value: c.dt.clone ? c.dt.clone() : c.dt, name: ['time'] },
				ad: { value: c.dt.ad, name: ['ad'] },
				zone: { value: c.dt.zone, name: ['zone'] },
			};
			return fetchChart(buildChartParams(f), { cache: true }).then((rsp) => {
				const R = rsp && rsp.Result;
				if(!R) return null;
				const rep = runElection(R, topicId, null, null, this._elecOpts || { westSchool: this._westSchool });
				return {
					label: c.label, dt: c.dt, idx: c.idx,
					score: rep.overall.score, grade: rep.overall.gradeCn,
					crit: rep.hard_flags.filter((x) => x.severity === 'critical').length,
					high: rep.hard_flags.filter((x) => x.severity === 'high').length,
					vetoed: vetoedByTopic(rep.hard_flags, rep.topic),   // 被本用事一票否决的排在可用时刻之后(rankResults)
				};
			}).catch(() => null);
		})).then((rows) => {
			if(scanSeq !== this._scanReqSeq){ return; }
			this.setState({ scanning: false, scanResults: rankResults(rows) });
		});
	}

	useCandidate(dt){
		if(this._setTime){ this._setTime(dt); }
		this.setState({ scanOpen: false });
	}

	// 左栏「流派口径」折叠区:控件由 ELECTION_PARAM_SPEC 单一真值渲染;
	// 每项前置「随流派」(存 '' = 不覆盖);改动即入 extra.electionParams(Shell extra 整包自动存还原)。
	renderCalibreSection(extra, setExtra){
		const ov = extra.electionParams || {};
		const n = calibreOverrideCount(ov);
		const school = schoolOf(extra.westSchool || 'modern_main');
		const defaults = electionCalibreDefaults();
		const effPreview = { ...defaults, ...(school.calibre || {}) };
		return (
			<XQSideSection iconName="sliders" title={n ? `流派口径 ·（已自定义 ${n} 项）` : '流派口径'}
				storageKey="election.calibre" collapsible defaultCollapsed className="horosa-side-input-section horosa-election-calibre">
				{/* 一行两个:两列栅格(下拉面板按内容自适应宽,不受半宽格子限制) */}
				<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 8, rowGap: 8, marginTop: 4 }}>
					{ELECTION_PARAM_SPEC.map((spec) => {
						const cur = (ov[spec.key] === undefined || ov[spec.key] === null) ? '' : ov[spec.key];
						const followVal = effPreview[spec.key];
						const followLabel = (spec.options.find((o) => o.value === followVal) || {}).label || String(followVal);
						return (
							<div key={spec.key} style={{ minWidth: 0 }}>
								<div className="horosa-field-label" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={spec.hint || spec.label}>{spec.label}</div>
								{/* 收起态只显示剥括号短名(「随流派（Dorotheus 三主（含共主））」在半宽格里要溢出 149px),
								    展开面板与 hover title 仍给完整口径 —— 括号里正是「当前流派绑定的实际值」,不能丢,只是不该占着窄栏。 */}
								<XQSelect style={{ width: '100%' }} size="small" value={cur} optionLabelProp="label"
									dropdownMatchSelectWidth={false}
									title={[spec.hint || '', cur === '' ? `随流派 → ${followLabel}` : ''].filter(Boolean).join(' · ')}
									onChange={(val) => {
										const next = { ...(extra.electionParams || {}) };
										if(val === '' || val === undefined || val === null){ delete next[spec.key]; }
										else { next[spec.key] = val; }
										// 只落这一个键,以库里已保存的覆盖层为底(界面上这张覆盖层可能刚被一份事盘回灌过,整张存 = 把事盘的其它覆盖项也存成缺省)
										ELECTION_PAGE_SETTINGS.saveMapEntry('electionParams', spec.key, (val === '' || val === undefined || val === null) ? undefined : val);
										setExtra({ electionParams: next });
									}}>
									{/* title = 完整标签:收起态只露短名,悬停要看得到全名 */}
									<Option value="" label="随流派" title={`随流派（${followLabel}）`}>随流派（{followLabel}）</Option>
									{spec.options.map((o) => (<Option key={String(o.value)} value={o.value} label={shortOptionLabel(o.label)} title={o.label}>{o.label}</Option>))}
								</XQSelect>
								{/* 主限时间钥匙只管「合参」页的主限命中,要有本命盘才用得上:没选本命盘时就地说一句(半宽格一行放得下的短句,原句会折出孤字;全句放悬停) */}
								{spec.key === 'pdTimeKey' && !this.state.natalRec ? <div className="horosa-divi-muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title="主限时间钥匙要先选本命盘才用得上">需先选本命盘</div> : null}
							</div>
						);
					})}
				</div>
				{n ? (
					<XQButton size="small" style={{ marginTop: 10, width: '100%' }}
						onClick={() => { ELECTION_PAGE_SETTINGS.save({ electionParams: {} }); setExtra({ electionParams: {} }); }}>全部恢复「随流派」</XQButton>
				) : null}
			</XQSideSection>
		);
	}

	renderLeftExtra({ extra, setExtra, fields, chart, setTime, patchFields }){
		this._fields = fields; this._setTime = setTime; this._topicId = extra.topicId || 'marriage';
		this._setExtra = setExtra;
		this.syncNatalFromExtra(extra);
		this._westSchool = extra.westSchool || 'modern_main';
		this._elecOpts = {
			westSchool: this._westSchool, surgeryPart: extra.surgeryPart || null, crisisBase: extra.crisisBase || null,
			...judgeLayerOverrides(),   // 判读全局层:扫描候选评分与主判读卡(ElectionJudgment:278)同口径,否则改三态/空亡后两处分叉
			electionParams: extra.electionParams || null,
			tradeSide: extra.tradeSide || '', talismanStar: extra.talismanStar || null,
			surgeryPartOpposite: !!extra.surgeryPartOpposite,
		};
		const curSchool = schoolOf(this._westSchool);
		// 护符主星实时提示:当前行星时/日是否匹配(chart 为壳层已排之盘)。
		const timerKey = chart && chart.chart && chart.chart.timerStar ? String(chart.chart.timerStar).toLowerCase() : null;
		const dayerKey = chart && chart.chart && chart.chart.dayerStar ? String(chart.chart.dayerStar).toLowerCase() : null;
		return (
			<XQSideSection iconName="target" title="择日设置" storageKey="election.opts" className="horosa-side-input-section horosa-election-opts">
				<div className="horosa-field-label">西方流派</div>
				<XQSelect style={{ width: '100%' }} size="small"
					value={this._westSchool}
					dropdownMatchSelectWidth={false}
					onChange={(val) => {
						setExtra({ westSchool: val });
						// 宫制联动:该档定义了宫制且与当前不同 → 换宫制重排(patchFields 自动 refetch);
						// 现代主流档 hsys=null 不联动(保持用户当前宫制=零回归)。
						const sch = schoolOf(val);
						// 落盘:流派 + (该档带宫制时)那个宫制一起存
						ELECTION_PAGE_SETTINGS.save(sch.hsys !== null ? { westSchool: val, hsys: sch.hsys } : { westSchool: val });
						if(sch.hsys !== null && fields.hsys && fields.hsys.value !== sch.hsys){
							patchFields({ hsys: sch.hsys });
						}
					}}>
					{WEST_SCHOOL_ORDER.map((id) => (
						<Option key={id} value={id}>{WEST_SCHOOLS[id].cn}</Option>
					))}
				</XQSelect>
				{/* 流派说明文字已移帮助手册「择日盘」节(左栏不放大段解释);curSchool 仍供口径预览用 */}
				{this.renderCalibreSection(extra, setExtra)}
				<div className="horosa-field-label" style={{ marginTop: 12 }}>用事类型</div>
				{/* 33 项 + 6 组:可键入筛选(按 label 比对,组名命中整组出;简繁兼容走 XQSelect 缺省的单源比对),面板加高免来回滚 */}
				<XQSelect style={{ width: '100%' }} size="small"
					value={extra.topicId || 'marriage'}
					aria-label="用事类型"   /* 读屏念得出是哪一项(上方标签是普通文字,没挂到控件上) */
					notFoundContent="没有这个用事"   /* 键入筛选无结果时的空态(不用控件缺省的「暂无数据」) */
					dropdownMatchSelectWidth={false}
					showSearch optionFilterProp="label" listHeight={400}
					onChange={(val) => setExtra({ topicId: val })}>
					{ELECTION_TOPIC_GROUPS.map((g) => (
						<XQSelect.OptGroup key={g.label} label={g.label}>
							{g.values.map((v) => {
								const t = ELECTION_TOPICS.find((x) => x.value === v);
								return t ? <Option key={t.value} value={t.value} label={t.label}>{t.label}</Option> : null;
							})}
						</XQSelect.OptGroup>
					))}
				</XQSelect>
				{this._topicId === 'trade' ? (
					<div style={{ marginTop: 8 }}>
						<div className="horosa-field-label">买卖方向（1宫=行事者）</div>
						<XQSelect style={{ width: '100%' }} size="small" value={extra.tradeSide || ''}
							dropdownMatchSelectWidth={false}
							onChange={(val) => setExtra({ tradeSide: val || '' })}>
							<Option value="">不指定（通用判据）</Option>
							<Option value="sell">售出——强己方（1宫主），令买家来你</Option>
							<Option value="buy">购入——强货主方（7宫主），所购有实</Option>
						</XQSelect>
					</div>
				) : null}
				{this._topicId === 'talisman' ? (
					<div style={{ marginTop: 8 }}>
						<div className="horosa-field-label">护符主星</div>
						<XQSelect style={{ width: '100%' }} size="small" allowClear
							placeholder="选主星后判庙旺角宫/行星日时"
							value={extra.talismanStar || undefined}
							dropdownMatchSelectWidth={false}
							onChange={(val) => setExtra({ talismanStar: val || null })}>
							{['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'].map((k) => (
								<Option key={k} value={k}>{({ sun: '太阳', moon: '月亮', mercury: '水星', venus: '金星', mars: '火星', jupiter: '木星', saturn: '土星' })[k]}</Option>
							))}
						</XQSelect>
						{extra.talismanStar && timerKey ? (
							<div className="horosa-divi-note" style={{ marginTop: 4 }}>
								当前{timerKey === extra.talismanStar ? '✓ 正值其行星时' : '✗ 非其行星时'}
								{dayerKey ? (dayerKey === extra.talismanStar ? '，且是其行星日（日时合一尤强）' : `，值日星为${({ sun: '太阳', moon: '月亮', mercury: '水星', venus: '金星', mars: '火星', jupiter: '木星', saturn: '土星' })[dayerKey] || dayerKey}`) : ''}
							</div>
						) : null}
					</div>
				) : null}
				{this._topicId === 'surgery' ? (
					<div style={{ marginTop: 8 }}>
						<div className="horosa-field-label">手术部位（星座主管）</div>
						<XQSelect style={{ width: '100%' }} size="small" allowClear
							placeholder="选部位后判「月不落部位星座」"
							value={extra.surgeryPart || undefined}
							dropdownMatchSelectWidth={false}
							onChange={(val) => setExtra({ surgeryPart: val || null })}>
							{SIGN_ORDER.map((sg) => (
								<Option key={sg} value={sg}>{SIGNS[sg].cn} · {(SIGNS[sg].body_parts || []).join('/')}</Option>
							))}
						</XQSelect>
						<XQCheckbox className="horosa-divi-note" style={{ marginTop: 6 }} checked={!!extra.surgeryPartOpposite}
							onChange={(e) => setExtra({ surgeryPartOpposite: e.target.checked })}>
							部位禁忌延及对宫（诸家多延及，默认不延）
						</XQCheckbox>
						<div className="horosa-field-label" style={{ marginTop: 8 }}>病始日期（危象日参照，可选）</div>
						<IsoDateTimeField showTime={false} placeholder="未设(可选)"
							date={(extra.crisisBase && extra.crisisBase.date) || ''}
							onChange={(v) => this.fetchCrisisBase(v.date, setExtra)} />
						{this.state.crisisLoading ? <div className="horosa-divi-note" style={{ marginTop: 4 }}>取病始时刻月位…</div> : null}
					</div>
				) : null}
				{this._topicId === 'medication' ? (
					<div style={{ marginTop: 8 }}>
						<div className="horosa-field-label">病始日期（危象日参照，可选）</div>
						<IsoDateTimeField showTime={false} placeholder="未设(可选)"
							date={(extra.crisisBase && extra.crisisBase.date) || ''}
							onChange={(v) => this.fetchCrisisBase(v.date, setExtra)} />
						{this.state.crisisLoading ? <div className="horosa-divi-note" style={{ marginTop: 4 }}>取病始时刻月位…</div> : null}
					</div>
				) : null}
				<div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
					<XQButton size="small" iconName="search" onClick={() => this.runScan('hours')}>本日逐时择优</XQButton>
					<XQButton size="small" onClick={() => this.runScan('days')}>未来14日</XQButton>
				</div>
				{/* 本命合参 + 时势合参:并排两列(已选态为紧凑 chip,姓名省略号 + × 清除) */}
				<div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
					<div style={{ flex: 1, minWidth: 0 }}>
						<div className="horosa-field-label" style={{ marginBottom: 6 }}>本命合参（可选）</div>
						{this.state.natalRec ? (
							<div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, padding: '4px 6px 4px 9px', borderRadius: 8, background: 'var(--horosa-accent-soft, rgba(184,134,11,0.08))', border: '1px solid var(--horosa-border-soft, rgba(184,134,11,0.18))' }}
								title={`${this.state.natalRec.name || '本命'} · ${this.state.natalRec.birth}`}>
								<span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{this.state.natalRec.name || '本命'}</span>
								<XQButton size="small" iconName="delete" title="清除" onClick={this.clearNatal} />
							</div>
						) : (
							<ChartSearchModal onOk={this.selectNatal}>
								<XQButton size="small" style={{ width: '100%' }} loading={this.state.natalLoading}>选本命盘</XQButton>
							</ChartSearchModal>
						)}
					</div>
					<div style={{ flex: 1, minWidth: 0 }}>
						<div className="horosa-field-label" style={{ marginBottom: 6 }}>时势合参（可选）</div>
						{this.liveMundaneSet() ? (
							<div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, padding: '4px 6px 4px 9px', borderRadius: 8, background: 'var(--horosa-accent-soft, rgba(184,134,11,0.08))', border: '1px solid var(--horosa-border-soft, rgba(184,134,11,0.18))' }}
								title="已拉时势盘（入宫 / 新满月 / 食）">
								<span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>已拉时势盘</span>
								<XQButton size="small" iconName="delete" title="清除" onClick={this.clearMundane} />
							</div>
						) : (
							<XQButton size="small" style={{ width: '100%' }} loading={this.state.mundaneLoading} onClick={this.fetchMundaneSet}>拉时势盘</XQButton>
						)}
					</div>
				</div>
				{/* 回归盘/主限命中:须先选本命盘;按需触发(不默认拉盘) */}
				{this.state.natalRec ? (
					<div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
						<XQButton size="small" style={{ flex: 1 }} loading={this.state.returnLoading} onClick={this.fetchReturns}>
							{this.liveReturnSet() ? '重拉日/月返' : '拉日/月返盘'}
						</XQButton>
						<XQButton size="small" style={{ flex: 1 }} loading={this.state.pdLoading} onClick={this.fetchPdHits}>
							{this.livePdHits() ? `重拉主限(${this.livePdHits().length})` : '拉主限命中'}
						</XQButton>
					</div>
				) : null}
				<ElectionReference />
			</XQSideSection>
		);
	}

	// 事盘存档快照(payload.aiSnapshot):与右栏判读完全同 opts 面——四层口径/买卖方向/护符主星/部位对宫
	// 全数入档,挂载 extractCaseSnapshotText 'ready' 直用(修复:此前未传 → 档内无快照,挂载退回 JSON 裸转)。
	buildAiSnapshot(chart, fields, extra){
		if(!chart){ return undefined; }
		const ex = extra || {};
		const j = runElection(chart, ex.topicId || 'marriage', this.liveNatalFacts(), this.liveMundaneSet(), {
			westSchool: ex.westSchool || 'modern_main', surgeryPart: ex.surgeryPart || null, crisisBase: ex.crisisBase || null,
			...judgeLayerOverrides(),
			electionParams: ex.electionParams || null, tradeSide: ex.tradeSide || '',
			talismanStar: ex.talismanStar || null, surgeryPartOpposite: !!ex.surgeryPartOpposite,
		});
		// 合参「回归与主限」是页面按需拉的:拉过就随存档快照一起存(与右栏同一份 returnSet / pdHits)
		return j ? buildElectionSnapshot(j, { returnSet: this.liveReturnSet(), pdHits: this.livePdHits() }) : undefined;
	}

	renderRight({ chart, extra }){
		// horosa_panel_ready_v1:择日盘中栏(壳画的盘)+右栏(判读)同源于 chart，本组件不发主盘请求。
		// 注意:逐时/14 日「择优扫描」(runScan)是用户另点按钮触发的后台批量排盘,**不是**
		// 「点击→画完」路径,故不在其 setState 上打点(否则会把秒级扫描配到上一次交互的起点上,污染 p95)。
		if(chart && chart !== this._readyChart){
			this._readyChart = chart;
			markPanelReady('auxchart');
		}
		return <ElectionJudgment chart={chart} topicId={extra.topicId || 'marriage'} westSchool={extra.westSchool || 'modern_main'} surgeryPart={extra.surgeryPart || null} crisisBase={extra.crisisBase || null} electionParams={extra.electionParams || null} tradeSide={extra.tradeSide || ''} talismanStar={extra.talismanStar || null} surgeryPartOpposite={!!extra.surgeryPartOpposite} natalFacts={this.liveNatalFacts()} mundaneSet={this.liveMundaneSet()} returnSet={this.liveReturnSet()} pdHits={this.livePdHits()} />;
	}

	renderScanModal(){
		const r = this.state.scanResults;
		return (
			<Modal
				title={this.state.scanMode === 'hours' ? '本日逐时择优（6:00–22:00）' : '未来 14 日同时刻择优'}
				open={this.state.scanOpen}
				onCancel={() => this.setState({ scanOpen: false })}
				footer={null}
				width={460}
			>
				{this.state.scanning ? <div style={{ padding: 20, textAlign: 'center', opacity: 0.7 }}>逐一排盘评分中…</div> : null}
				{r && r.length ? (
					<div>
						<div className="horosa-divi-note" style={{ marginBottom: 10 }}>{buildScanRecommendation(r)}「没有完美的择日盘」——以下为窗口内消去法排名，分高者先；被本用事红线一票否决的排在最后。</div>
						{r.map((row, i) => (
							<div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 4px', borderBottom: '1px dashed var(--horosa-border)' }}>
								<span style={{ width: 18, textAlign: 'right', color: 'var(--horosa-text-secondary)', fontSize: 12 }}>{i + 1}</span>
								<span style={{ width: 78, fontWeight: 600 }}>{row.label}</span>
								<span style={{ width: 8, height: 8, borderRadius: 4, background: GRADE_DOT[row.grade] || '#888', flexShrink: 0 }} />
								<span style={{ width: 40 }}>{row.score}</span>
								<span style={{ flex: 1, fontSize: 12, opacity: 0.8 }}>{row.grade}{row.vetoed ? ' · 一票否决' : ''}{row.crit ? ` · 严重${row.crit}` : (row.high ? ` · 较重${row.high}` : '')}</span>
								<XQButton size="small" onClick={() => this.useCandidate(row.dt)}>用此刻</XQButton>
							</div>
						))}
					</div>
				) : (this.state.scanning ? null : <div style={{ padding: 16, color: 'var(--horosa-text-secondary)' }}>无候选结果。</div>)}
			</Modal>
		);
	}

	render(){
		return (
			<div style={{ height: '100%', flex: '1 1 auto', minWidth: 0, width: '100%' }}>
				<DivinationChartShell
					hostState={this.state}   /* 右栏读本页 state;壳的渲染守卫把函数类属性都当没变,要靠这一项知道本页状态变了 */
					title="择日盘"
					wheelArt={this.props.wheelArt}   /* 盘面美术 / 外环样式随「设置→星盘设置」全局变更(壳内订阅同步) */
					chartStyle={this.props.chartStyle}
					kicker="择日设置"
					pageClass="horosa-election-page"
					defaults={this._seed.defaults}
					initialExtra={this._seed.initialExtra}
					restoreBaseline={this._seed.restoreBaseline}   /* 载入事盘:事盘里没有的设置键回出厂值,不沿用本机保存的偏好 */
					onUserFieldChange={(patch)=>ELECTION_PAGE_SETTINGS.save(patch)}   /* 壳左栏亲手改黄道 / 宫制 → 落盘 */
					fields={this.props.fields}
					height={this.props.height}
					chartDisplay={this.props.chartDisplay}
					planetDisplay={this.props.planetDisplay}
					lotsDisplay={this.props.lotsDisplay}
					showAstroMeaning={this.props.showAstroMeaning}
					dispatch={this.props.dispatch}
					saveModule="election"
					buildAiSnapshot={(chart, fields, extra) => this.buildAiSnapshot(chart, fields, extra)}
					renderLeftExtra={(args) => this.renderLeftExtra(args)}
					renderRight={(args) => this.renderRight(args)}
				/>
				{this.renderScanModal()}
			</div>
		);
	}
}

export default ElectionMain;
