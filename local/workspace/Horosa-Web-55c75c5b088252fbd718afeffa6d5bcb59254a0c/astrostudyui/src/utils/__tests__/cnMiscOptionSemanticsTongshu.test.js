// 通书择日挂载齿轮档位语义证:用事 / 主事仙命年 / 流派 / 列宿用事类。
// 走挂载真路径:齿轮值 → mergeOptionsIntoPayload(落 payload.tongshu)→ regenerateCaseTechniqueSnapshot('tongshu')
//   → buildTongshuSnapshotText,读快照行。
// 用事:档位全集 = 引擎用事术语库(按类分组、跨类同名并档),档名「类·名」与引擎所列类别一致;
//   每档的判定独立重算 —— 直接读日历库当日原始宜 / 忌词表,按「本名 + 本文件按该词释义写的真同义词」判宜 / 忌 / 无,
//   两年逐日与引擎判定逐日相等;再在挂载真路径上各取一个宜日 / 忌日 / 无宜忌日核快照行。
//   引擎拿「相关而非同义」的代理词判的档(开山 / 平整 / 立向 / 开池)不在已证之列,本文件另以断言钉住现状(修好即红,届时改证)。
//   酬神:2025–2028 恰好无日,另取 2019–2020 两年逐日证;酝酿:日历库逐日宜忌从不出现(1950–2050 逐日核),不进用事下拉。
// 主事仙命年:六十档 = 六十甲子(本文件独立生成);引擎按该干支取玄空配卦 —— 与同一干支作年柱时所取的卦、五行数逐档相同,
//   另核古籍四例(甲子坤、甲午乾、庚寅离、庚申坎)。
import { Solar } from 'lunar-javascript';
import { mergeOptionsIntoPayload, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { HUANGLI_TERM_OPTIONS } from '../../divination/zeri/huangliZeriConditionTypes';
import { regenerateCaseTechniqueSnapshot } from '../aiAnalysisContext/regenCase';
import { TONGSHU_TERMS, TONGSHU_TERM_CATEGORIES, yongshiVerdict } from '../../components/calendar/tongshuData';
import { buildHuangliDay } from '../../components/calendar/huangliDay';
import { TONGSHU_SCHOOLS, LIEXIU_USE_OPTIONS } from '../../components/calendar/tongshuSchools';
import { sanyuanLiexiuDay } from '../../components/calendar/tongshu/sanyuanLiexiu';

const GAN = '甲乙丙丁戊己庚辛壬癸'.split('');
const ZHI = '子丑寅卯辰巳午未申酉戌亥'.split('');
const GZ60 = Array.from({ length: 60 }, (_, i)=>`${GAN[i % 10]}${ZHI[i % 12]}`);
const fieldOf = (name)=>getTechniqueSettingsSchema('tongshu').fields.find((f)=>f.name === name);
const caseRecord = (ymd)=>({ cid: 'case-tongshu', divTime: `${ymd} 10:00:00`, zone: '+08:00', lat: '39n54', lon: '116e23' });
async function snap(ymd, gear){
	const payload = mergeOptionsIntoPayload({}, 'tongshu', gear);
	return `${await regenerateCaseTechniqueSnapshot(caseRecord(ymd), 'tongshu', payload)}`;
}
const lineOf = (txt, head)=>`${txt}`.split('\n').find((l)=>l.indexOf(head) === 0) || null;
const ymdOf = (y, m, d)=>`${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const daysOf = (years)=>{ const out = []; years.forEach((y)=>{ for(let m = 1; m <= 12; m += 1){ for(let d = 1; d <= new Date(y, m, 0).getDate(); d += 1){ out.push([y, m, d]); } } }); return out; };
const DAYS = daysOf([2025, 2026]);

// 真同义词(按术语库对该词的释义:剃头 = 理发、迁徙 = 移徙、立契 = 立券、造舟船 = 造船、设醮 = 斋醮(齐醮同字异写)、
// 破屋「破土坏垣拆卸」= 坏垣、补垣「塞穴填坑」= 塞穴 / 修饰垣墙)—— 不收「相关但不同」之事
const TRUE_ALIAS = { 剃头: ['理发'], 迁徙: ['移徙'], 立契: ['立券'], 造舟船: ['造船'], 设醮: ['斋醮', '齐醮'], 破屋: ['破屋', '坏垣'], 补垣: ['补垣', '塞穴', '修饰垣墙'] };
const keysOf = (ev)=>TRUE_ALIAS[ev] || [ev];
// 代理词档(引擎拿相关事项的宜忌代判)与日历库词表里没有的档:不证,现状钉住
const PROXY = ['开山', '平整', '立向', '开池'];
// 稀有档:测试两年恰好无日,换有日的两年证(同一套判定 + 挂载真路径)
const SPARSE = { 酬神: [2019, 2020] };
function rawLevel(y, m, d, ev){
	const L = Solar.fromYmd(y, m, d).getLunar();
	const yi = L.getDayYi(); const ji = L.getDayJi();
	const k = keysOf(ev);
	const yh = k.filter((w)=>yi.indexOf(w) >= 0); const jh = k.filter((w)=>ji.indexOf(w) >= 0);
	if(yh.length && jh.length){ return { level: 'conflict', hits: yh.concat(jh) }; }
	if(yh.length){ return { level: 'yi', hits: yh }; }
	if(jh.length){ return { level: 'ji', hits: jh }; }
	return { level: 'neutral', hits: [] };
}
// 日历库逐日宜忌从不出现、也无真同义词的用事(下方另测逐日核过):不进用事下拉
const NEVER_IN_TABLE = ['酝酿'];
const eventNames = ()=>{ const out = []; TONGSHU_TERM_CATEGORIES.forEach((c)=>TONGSHU_TERMS[c].forEach((t)=>{ if(out.indexOf(t.name) < 0 && NEVER_IN_TABLE.indexOf(t.name) < 0){ out.push(t.name); } })); return out; };

describe('通书用事:档位 = 引擎用事术语库,档名类别 = 引擎所列类别', ()=>{
	test('用事档值全集与引擎术语库逐一相等(跨类同名并档),档名 = 所在各类 / 连写 + 「·名」', ()=>{
		const opts = fieldOf('event').options;
		expect(opts.map((o)=>o.value)).toEqual(eventNames());
		opts.forEach((o)=>{
			const cats = TONGSHU_TERM_CATEGORIES.filter((c)=>TONGSHU_TERMS[c].some((t)=>t.name === o.value));
			expect(o.label).toBe(`${cats.join('/')}·${o.value}`);
		});
		expect(opts.find((o)=>o.value === '启钻').label).toBe('营建/丧葬·启钻');
	});
});

describe('通书用事逐档:引擎判定 = 按日历库原始宜忌独立重算(两年逐日)', ()=>{
	const proven = ()=>eventNames().filter((n)=>PROXY.indexOf(n) < 0 && !SPARSE[n]);
	test('通书用事逐档两年逐日判定与独立重算相等', ()=>{
		const bad = [];
		const days = DAYS.map(([y, m, d])=>({ y, m, d, day: buildHuangliDay(y, m, d) }));
		proven().forEach((ev)=>{
			let judged = 0;
			days.forEach(({ y, m, d, day })=>{
				const a = yongshiVerdict(day, ev); const b = rawLevel(y, m, d, ev);
				if(a.level !== b.level || a.hits.join() !== b.hits.join()){ bad.push(`${ev} ${y}-${m}-${d}: 引擎 ${a.level}/${a.hits} ≠ 重算 ${b.level}/${b.hits}`); }
				if(b.level !== 'neutral'){ judged += 1; }
			});
			if(!judged){ bad.push(`${ev}: 两年无一日有宜忌(档名声称的判定从不发生)`); }
		});
		expect(bad.slice(0, 20)).toEqual([]);
	});
	test('通书用事逐档挂载真路径:宜日 / 忌日 / 无宜忌日三类快照行', async ()=>{
		const bad = [];
		for(const ev of proven()){
			const want = { yi: null, ji: null, neutral: null };
			for(const [y, m, d] of DAYS){
				const r = rawLevel(y, m, d, ev);
				if(r.level !== 'conflict' && !want[r.level]){ want[r.level] = { ymd: ymdOf(y, m, d), hits: r.hits }; }
				if(want.yi && want.ji && want.neutral){ break; }
			}
			const sides = ['yi', 'ji', 'neutral'].filter((k)=>want[k]);
			if(sides.indexOf('yi') < 0 && sides.indexOf('ji') < 0){ bad.push(`${ev}: 无宜无忌日`); continue; }
			for(const k of sides){
				const txt = await snap(want[k].ymd, { school: 'donggong', event: ev });
				if(lineOf(txt, '用事：') !== `用事：${ev}`){ bad.push(`${ev} 抬头行 ${lineOf(txt, '用事：')}`); }
				const ln = lineOf(txt, `用事「${ev}」：`);
				const exp = k === 'yi' ? `用事「${ev}」：通书宜（宜 ${want[k].hits.join('、')}）`
					: (k === 'ji' ? `用事「${ev}」：通书忌（忌 ${want[k].hits.join('、')}）` : `用事「${ev}」：通书无明确宜忌，参酌董公断语与建除`);
				if(ln !== exp){ bad.push(`${ev} ${want[k].ymd}: ${ln} ≠ ${exp}`); }
			}
		}
		expect(bad).toEqual([]);
	});
	test('现状钉住:代理词档按相关事项代判(与本名判定不等)', ()=>{
		const days = DAYS.map(([y, m, d])=>({ y, m, d, day: buildHuangliDay(y, m, d) }));
		PROXY.forEach((ev)=>{
			const differs = days.some(({ y, m, d, day })=>yongshiVerdict(day, ev).level !== rawLevel(y, m, d, ev).level);
			expect({ ev, differs }).toEqual({ ev, differs: true });
		});
	});
	test('稀有档(酬神):有日的两年逐日判定与独立重算相等,挂载真路径宜 / 忌 / 无宜忌三类快照行', async ()=>{
		const bad = [];
		for(const ev of Object.keys(SPARSE)){
			const days = daysOf(SPARSE[ev]);
			const want = { yi: null, ji: null, neutral: null };
			days.forEach(([y, m, d])=>{
				const a = yongshiVerdict(buildHuangliDay(y, m, d), ev); const b = rawLevel(y, m, d, ev);
				if(a.level !== b.level || a.hits.join() !== b.hits.join()){ bad.push(`${ev} ${y}-${m}-${d}: 引擎 ${a.level} ≠ 重算 ${b.level}`); }
				if(b.level !== 'conflict' && !want[b.level]){ want[b.level] = { ymd: ymdOf(y, m, d), hits: b.hits }; }
			});
			if(!want.yi && !want.ji){ bad.push(`${ev}: 两年无宜无忌日`); continue; }
			for(const k of ['yi', 'ji', 'neutral'].filter((x)=>want[x])){
				const ln = lineOf(await snap(want[k].ymd, { school: 'donggong', event: ev }), `用事「${ev}」：`);
				const exp = k === 'yi' ? `用事「${ev}」：通书宜（宜 ${want[k].hits.join('、')}）`
					: (k === 'ji' ? `用事「${ev}」：通书忌（忌 ${want[k].hits.join('、')}）` : `用事「${ev}」：通书无明确宜忌，参酌董公断语与建除`);
				if(ln !== exp){ bad.push(`${ev} ${want[k].ymd}: ${ln} ≠ ${exp}`); }
			}
		}
		expect(bad).toEqual([]);
	});
	test('日历库从不出现的用事(酝酿):百年逐日宜忌都没有它,通书齿轮与黄历择日「事项」都不列', ()=>{
		const seen = new Set();
		let d = Solar.fromYmd(1950, 1, 1);
		while(d.getYear() <= 2050){
			const L = d.getLunar();
			NEVER_IN_TABLE.forEach((w)=>{ if(L.getDayYi().indexOf(w) >= 0 || L.getDayJi().indexOf(w) >= 0){ seen.add(w); } });
			d = d.next(1);
		}
		expect([...seen]).toEqual([]);
		NEVER_IN_TABLE.forEach((w)=>{
			expect(TONGSHU_TERM_CATEGORIES.some((c)=>TONGSHU_TERMS[c].some((t)=>t.name === w))).toBe(true);   // 词表释义照留
			expect(fieldOf('event').options.some((o)=>o.value === w)).toBe(false);
			expect(HUANGLI_TERM_OPTIONS.some((o)=>o.value === w)).toBe(false);
		});
	});
});

describe('通书主事仙命年逐档:仙命按该干支取玄空配卦,与同干支作年柱时所取一致', ()=>{
	const parseGua = (txt)=>{
		const y = /日课四柱：年(\S\S)\(([^·()]+)·(\d)·(\d)运\)/.exec(lineOf(txt, '日课四柱：') || '');
		const m = /主事仙命：(\S\S)（([^·（）]+)·(\d)）/.exec(lineOf(txt, '主事仙命：') || '');
		return { year: y && { gz: y[1], gua: y[2], wx: y[3] }, ming: m && { gz: m[1], gua: m[2], wx: m[3] } };
	};
	test('主事仙命年档位 = 六十甲子(甲子起、顺序)', ()=>{
		expect(fieldOf('mingYear').options.map((o)=>o.value)).toEqual(GZ60);
		fieldOf('mingYear').options.forEach((o)=>expect(o.label).toBe(o.value));
	});
	test('主事仙命年逐档:仙命干支 = 所选,配卦 / 五行数 = 该干支年柱之卦', async ()=>{
		const bad = [];
		for(let i = 0; i < 60; i += 1){
			const gz = GZ60[i];
			const year = 1984 + i;   // 1984 甲子年;六月中已过立春,年柱即该干支
			const g = parseGua(await snap(`${year}-06-15`, { school: 'sanyuan', mingYear: gz }));
			if(!g.year || !g.ming || g.year.gz !== gz || g.ming.gz !== gz || g.ming.gua !== g.year.gua || g.ming.wx !== g.year.wx){
				bad.push(`${gz}: 年柱 ${JSON.stringify(g.year)} / 仙命 ${JSON.stringify(g.ming)}`);
			}
		}
		expect(bad).toEqual([]);
	});
	test('古籍例:甲子用坤、甲午用乾、庚寅用离、庚申用坎', async ()=>{
		const got = {};
		for(const gz of ['甲子', '甲午', '庚寅', '庚申']){ got[gz] = parseGua(await snap('2026-06-15', { school: 'sanyuan', mingYear: gz })).ming.gua; }
		expect(got).toEqual({ 甲子: '坤为地', 甲午: '乾为天', 庚寅: '离为火', 庚申: '坎为水' });
	});
});

describe('通书流派 / 列宿用事类逐档', ()=>{
	// 各派段落的标志行(引擎各法 section 的固定句式)
	const SIGN = { donggong: '董公断语：', qimen: '日干支：', sanyuanliexiu: '用事类：', wutu: '乌兔值星：', sanyuan: '日课四柱：' };
	test('通书流派逐档:档名 = 引擎流派表名,快照按该派出段', async ()=>{
		const opts = fieldOf('school').options;
		expect(opts.map((o)=>o.value)).toEqual(TONGSHU_SCHOOLS.map((s)=>s.key));
		const bad = [];
		for(const o of opts){
			const eng = TONGSHU_SCHOOLS.find((s)=>s.key === o.value);
			if(o.label !== eng.label){ bad.push(`${o.value} 档名 ${o.label} ≠ 引擎 ${eng.label}`); }
			const txt = await snap('2026-06-15', { school: o.value });
			if(lineOf(txt, '流派：') !== `流派：${eng.label}`){ bad.push(`${o.value} 流派行 ${lineOf(txt, '流派：')}`); }
			if(!lineOf(txt, SIGN[o.value])){ bad.push(`${o.value} 缺本派段落标志「${SIGN[o.value]}」`); }
			Object.keys(SIGN).filter((k)=>k !== o.value && k !== 'qimen').forEach((k)=>{ if(lineOf(txt, SIGN[k])){ bad.push(`${o.value} 混入 ${k} 段`); } });
			if(!!lineOf(txt, '用事：') !== !!(eng.needs && eng.needs.event)){ bad.push(`${o.value} 用事抬头行与该派是否用「用事」不符`); }
		}
		expect(lineOf(await snap('2026-06-15', { school: 'qimen' }), '日干支：')).toContain('裴晋公叠数法');
		expect(bad).toEqual([]);
	});
	test('通书列宿用事类逐档:取十六吉曜该用事一栏断语', async ()=>{
		const opts = fieldOf('liexiuUse').options;
		expect(opts).toEqual(LIEXIU_USE_OPTIONS.map((o)=>({ value: o.value, label: o.label })));
		const stars = sanyuanLiexiuDay({ y: 2026, m: 6, d: 15 }).stars;
		const bad = [];
		for(const o of opts){
			expect(o.label.split('·')[0]).toBe(o.value);   // 档名首段 = 引擎曜条字段名
			const lines = (await snap('2026-06-15', { school: 'sanyuanliexiu', liexiuUse: o.value })).split('\n');
			const i = lines.findIndex((l)=>l.indexOf(`用事类：${o.value} —— `) === 0);
			if(i < 0){ bad.push(`${o.value}: 缺用事类行`); continue; }
			const want = stars.filter((s)=>s[o.value]).map((s)=>`　${s.name}：${s[o.value]}`);
			const got = lines.slice(i + 1, i + 1 + want.length);
			if(!want.length || got.join('\n') !== want.join('\n')){ bad.push(`${o.value}: 断语栏不符`); }
		}
		expect(bad).toEqual([]);
	});
});
