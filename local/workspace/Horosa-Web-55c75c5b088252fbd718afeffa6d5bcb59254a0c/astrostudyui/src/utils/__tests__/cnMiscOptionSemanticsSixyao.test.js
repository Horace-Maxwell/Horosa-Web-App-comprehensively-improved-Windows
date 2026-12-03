// 六爻挂载齿轮「占测事项(用神取用)」「用神(手选)」档位语义证。
// 走挂载真路径:存卦事盘 payload.gua + 齿轮值 → mergeOptionsIntoPayload(落 payload.liuyaoSettings)
//   → regenerateCaseTechniqueSnapshot('sixyao')(mergeLiuyaoGearSettings → buildGuaSnapshotText → analyzeLiuyao),读 [断卦结构] 的占测 / 原忌仇行。
// 独立期望:
//   占测事项 → 用神 按古籍取用通例(《增删卜易》用神章、《卜筮正宗》):以档名里的事类关键词定,与引擎表无关;
//     「出行/行人」(行人取对应六亲、与出行不同用)与「国朝/时局」两档一名多事 / 通例不一,不在已证之列;
//   手选用神 X → 原神 = 生 X 者、忌神 = 克 X 者、仇神 = 生忌神者,按六亲相生环(父母→兄弟→子孙→妻财→官鬼→父母)推,
//     世 / 应 不派原忌仇;空档 = 跟占测事项。
jest.mock('../request', ()=>({ __esModule: true, default: jest.fn(async ()=>null) }));
import { mergeOptionsIntoPayload, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateCaseTechniqueSnapshot } from '../aiAnalysisContext/regenCase';
import { buildLinesGua } from '../../components/guazhan/main/gua';
import { normalizeLiuyaoSettings } from '../../components/gua/liuyaoSchools';

const NONGLI = { birth: '2026-03-10 10:00:00', yearJieqi: '丙午', yearGanZi: '丙午', monthGanZi: '辛卯', dayGanZi: '甲子', timeGanZi: '己巳', time: '己巳' };
const RECORD = { cid: 'case-sixyao', divTime: '2026-03-10 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' };
// 天风姤(初爻阴)、初爻动:卦里五类六亲俱全与否不影响取用名
const GUA = { ...buildLinesGua([0, 1, 1, 1, 1, 1], [1], NONGLI), liuyaoSettings: normalizeLiuyaoSettings(null) };
const fieldOf = (name)=>getTechniqueSettingsSchema('sixyao').fields.find((f)=>f.name === name);
async function snap(gear){
	const payload = mergeOptionsIntoPayload({ gua: GUA }, 'sixyao', gear);
	return `${await regenerateCaseTechniqueSnapshot(RECORD, 'sixyao', payload)}`;
}
const lineOf = (txt, head)=>`${txt}`.split('\n').find((l)=>l.indexOf(head) === 0) || null;
const parseYong = (txt)=>{
	const m = /^占测：(.+?)　用神：(\S+?)\(/.exec(lineOf(txt, '占测：') || '');
	return m ? { label: m[1], yong: m[2] } : null;
};

// 古籍取用通例:档名关键词 → 用神(按名书写,先长后短)
const CLASSIC_YONG = [
	['自身', '世'], ['对方', '应'], ['求财', '妻财'], ['功名', '官鬼'], ['婚姻(男测)', '妻财'], ['婚姻(女测)', '官鬼'],
	['疾病', '官鬼'], ['父母', '父母'], ['子女', '子孙'], ['求医', '子孙'], ['兄弟', '兄弟'], ['盗贼', '官鬼'],
	['天气·雨', '父母'], ['天气·晴', '子孙'], ['失物', '妻财'], ['官司', '官鬼'], ['家宅', '父母'], ['鬼神', '官鬼'], ['学问', '父母'],
];
const NOT_PROVEN_ASK = ['travel', 'guochao'];
const classicYongOf = (label)=>{ const hit = CLASSIC_YONG.filter(([k])=>label.indexOf(k) === 0); return hit.length === 1 ? hit[0][1] : null; };

const SHENG = ['父母', '兄弟', '子孙', '妻财', '官鬼'];   // 相生环:前生后
const rolesOf = (x)=>{
	const i = SHENG.indexOf(x);
	if(i < 0){ return null; }
	const at = (k)=>SHENG[((i + k) % 5 + 5) % 5];
	return { yuan: at(-1), ji: at(-2), chou: at(-3) };   // 生我者 / 克我者(隔一位)/ 生克我者
};

describe('六爻占测事项逐档:用神 = 古籍取用通例', ()=>{
	test('六爻占测事项逐档用神取用', async ()=>{
		const opts = fieldOf('askType').options;
		const bad = [];
		let proven = 0;
		for(const o of opts){
			if(NOT_PROVEN_ASK.indexOf(o.value) >= 0){ continue; }
			const want = classicYongOf(o.label);
			if(!want){ bad.push(`${o.value}「${o.label}」:取用通例里查不到唯一一条`); continue; }
			const got = parseYong(await snap({ askType: o.value }));
			if(!got || got.label !== o.label || got.yong !== want){ bad.push(`${o.value}「${o.label}」→ ${JSON.stringify(got)},通例用神 ${want}`); }
			proven += 1;
		}
		expect(bad).toEqual([]);
		expect(proven).toBe(opts.length - NOT_PROVEN_ASK.length);
	});
	test('判别:不同事项真改用神(求财 ≠ 功名),且通例表本身分得开男女婚姻', async ()=>{
		expect(parseYong(await snap({ askType: 'wealth' })).yong).toBe('妻财');
		expect(parseYong(await snap({ askType: 'career' })).yong).toBe('官鬼');
		expect([classicYongOf('婚姻(男测)'), classicYongOf('婚姻(女测)')]).toEqual(['妻财', '官鬼']);
	});
});

describe('六爻用神手选逐档:用神 = 所选,原忌仇按相生环推', ()=>{
	test('六爻用神手选逐档', async ()=>{
		const opts = fieldOf('yongOverride').options;
		expect(opts.map((o)=>o.value)).toEqual(['', '父母', '兄弟', '子孙', '妻财', '官鬼', '世', '应']);
		const bad = [];
		for(const o of opts){
			const txt = await snap({ askType: 'wealth', yongOverride: o.value });
			const y = parseYong(txt);
			const roleLine = lineOf(txt, '原神：');
			if(o.value === ''){
				// 空档 = 跟占测事项(求财 → 妻财),不标手选
				if(!y || y.yong !== '妻财' || /手选/.test(y.label)){ bad.push(`空档 → ${JSON.stringify(y)}`); }
				continue;
			}
			if(!y || y.yong !== o.value || !/·手选$/.test(y.label)){ bad.push(`${o.value} → ${JSON.stringify(y)}`); continue; }
			const r = rolesOf(o.value);
			if(r){
				const m = /^原神：(\S+?)\(.*忌神：(\S+?)\(.*仇神：(\S+?)\(/.exec(roleLine || '');
				if(!m || m[1] !== r.yuan || m[2] !== r.ji || m[3] !== r.chou){ bad.push(`${o.value} 原忌仇 ${roleLine} ≠ ${JSON.stringify(r)}`); }
			}else if(roleLine){
				bad.push(`${o.value} 世应不该派原忌仇:${roleLine}`);
			}
		}
		expect(bad).toEqual([]);
		expect(rolesOf('妻财')).toEqual({ yuan: '子孙', ji: '兄弟', chou: '父母' });   // 判别:子孙生财、兄弟劫财、父母生兄弟
	});
});
