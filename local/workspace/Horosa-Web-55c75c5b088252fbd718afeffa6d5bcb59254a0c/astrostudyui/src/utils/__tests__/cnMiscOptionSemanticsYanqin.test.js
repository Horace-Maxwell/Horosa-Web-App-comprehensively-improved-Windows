// 演禽挂载齿轮「宿曜本命宿 / 宿曜对方本命宿」档位语义证(标签 ↔ 引擎合同 + 古籍三九法)。
// 走挂载真路径:齿轮值 → mergeOptionsIntoRecord(剪枝 / 落 record)→ regenerateChartTechniqueSnapshot('xianqin')
//   → buildKinAstroSnapshotForFields → yanqinOverrideFromGear → buildYanqinYanfaSnapshot,读快照 [演法·宿曜] 段。
// 期望值独立给出:二十七宿(去牛、昴起)序在本文件单写一遍;三九秘法「命宿为一,第十宿为业、第十九宿为胎」按定义另算;
//   相性距离 = 对方宿在序中自本命宿顺数之差(模 27),0 / 9 / 18 三位为命 / 業 / 胎。
const mockBodies = [];
jest.mock('../../services/kentangPost', ()=>({ postKentang: jest.fn(async (svc, op, payload)=>{ mockBodies.push(payload); return null; }) }));
import { mergeOptionsIntoRecord, getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { regenerateChartTechniqueSnapshot } from '../aiAnalysisContext/regenChart';
import { setYanqinInputs, __resetYanqinInputsForTests } from '../../components/yanqin/yanqinStore';

// 二十七宿(去牛)自昴起 —— 古籍序,独立于引擎表手写
const XIU27 = '昴毕觜参井鬼柳星张翼轸角亢氐房心尾箕斗女虚危室壁奎娄胃'.split('');
const REC = { birth: '1990-05-17 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23', gender: 1 };

const fieldOf = (name)=>getTechniqueSettingsSchema('xianqin').fields.find((f)=>f.name === name);
const seg = (txt, name)=>{ const m = `${txt}`.split('\n'); const i = m.indexOf(`[演法·${name}]`); return i >= 0 ? m[i + 1] : null; };
async function snapshotWith(gear){
	const merged = mergeOptionsIntoRecord(REC, 'xianqin', gear);
	return regenerateChartTechniqueSnapshot(merged, 'xianqin');
}

afterEach(()=>{ __resetYanqinInputsForTests(); mockBodies.length = 0; });

describe('演禽宿曜:齿轮档位 = 二十七宿全集(去牛),不多不少', ()=>{
	test('宿曜本命宿 / 对方本命宿 两档表:空档 + 二十七宿,档值 = 档名 = 古籍序', ()=>{
		['yanqinXiuyaoMing', 'yanqinXiuyaoOther'].forEach((name)=>{
			const opts = fieldOf(name).options;
			expect(opts[0].value).toBe('');
			expect(opts.slice(1).map((o)=>o.value)).toEqual(XIU27);
			opts.slice(1).forEach((o)=>expect(o.label).toBe(o.value));
			expect(opts.slice(1).map((o)=>o.value)).not.toContain('牛');   // 宿曜道去牛宿
		});
		expect(fieldOf('yanqinXiuyaoMing').options[0].label).toBe('随本页输入(没填 = 不出)');
		expect(fieldOf('yanqinXiuyaoOther').options[0].label).toBe('不比相性(默认)');
	});
});

describe('宿曜本命宿逐档:本命宿 = 所选宿,业 = 第十宿,胎 = 第十九宿(三九秘法)', ()=>{
	test('宿曜本命宿逐档三九业胎', async ()=>{
		const bad = [];
		for(let i = 0; i < XIU27.length; i += 1){
			const ming = XIU27[i];
			const txt = await snapshotWith({ yanqinXiuyaoMing: ming });
			const line = seg(txt, '宿曜');
			// 命宿计为第一宿:第十宿 = 自命宿顺数 9 位,第十九宿 = 18 位
			const want = `本命宿 ${ming}(用户指定)· 业 ${XIU27[(i + 9) % 27]} · 胎 ${XIU27[(i + 18) % 27]}`;
			if(line !== want){ bad.push(`${ming}: ${line} ≠ ${want}`); }
		}
		expect(bad).toEqual([]);
		// 起盘请求不带宿曜键(纯前端演法段)
		mockBodies.forEach((b)=>expect(Object.keys(b).filter((k)=>/^yanqin/.test(k))).toEqual([]));
	});
	test('古籍例:昴宿命 → 业翼、胎斗(三九秘宿表首行)', async ()=>{
		expect(seg(await snapshotWith({ yanqinXiuyaoMing: '昴' }), '宿曜')).toBe('本命宿 昴(用户指定)· 业 翼 · 胎 斗');
	});
});

describe('宿曜对方本命宿逐档:相性按对方宿自本命宿顺数的距离判,三九位为命 / 業 / 胎', ()=>{
	const expectRel = (ming, other)=>{
		const d = ((XIU27.indexOf(other) - XIU27.indexOf(ming)) % 27 + 27) % 27;
		if(d === 0){ return '命(难遇强缘)'; }
		if(d === 9){ return '業(难遇强缘)'; }
		if(d === 18){ return '胎(难遇强缘)'; }
		return `距 ${d} 宿(`;
	};
	test('宿曜对方本命宿逐档相性距离(本命昴 / 本命角两组)', async ()=>{
		const bad = [];
		for(const ming of ['昴', '角']){
			for(const other of XIU27){
				const line = seg(await snapshotWith({ yanqinXiuyaoMing: ming, yanqinXiuyaoOther: other }), '宿曜');
				const tail = `;对方本命宿 ${other} → 相性 ${expectRel(ming, other)}`;
				if(!line || line.indexOf(tail) < 0){ bad.push(`${ming}/${other}: ${line} 缺「${tail}」`); }
			}
		}
		expect(bad).toEqual([]);
	});
	test('宿曜对方本命宿空档:不比相性 —— 即使子页本次亲手填了对方宿,齿轮给了本命宿就按齿轮整组,不出相性', async ()=>{
		setYanqinInputs({ xiuyao: { ming: '角', other: '亢' } });
		const line = seg(await snapshotWith({ yanqinXiuyaoMing: '氐', yanqinXiuyaoOther: '' }), '宿曜');
		expect(line).toBe(`本命宿 氐(用户指定)· 业 ${XIU27[(13 + 9) % 27]} · 胎 ${XIU27[(13 + 18) % 27]}`);
		expect(line).not.toContain('对方本命宿');
		expect(line).not.toContain('相性');
	});
	test('宿曜本命宿空档:随本页输入 —— 子页本次填了就按子页整组出,子页也没填才不出宿曜段', async ()=>{
		setYanqinInputs({ xiuyao: { ming: '角', other: '亢' } });
		const line = seg(await snapshotWith({ yanqinXiuyaoMing: '' }), '宿曜');
		const j = XIU27.indexOf('角');
		expect(line.indexOf(`本命宿 角(用户指定)· 业 ${XIU27[(j + 9) % 27]} · 胎 ${XIU27[(j + 18) % 27]};对方本命宿 亢 → 相性`)).toBe(0);
		// 子页也没填:不出宿曜段(换一条记录,免得撞上一条的快照缓存)
		__resetYanqinInputsForTests();
		const none = await regenerateChartTechniqueSnapshot(mergeOptionsIntoRecord({ ...REC, birth: '1991-06-21 08:00:00' }, 'xianqin', { yanqinXiuyaoMing: '' }), 'xianqin');
		expect(seg(none, '宿曜')).toBe(null);
		expect(seg(none, '起禽')).not.toBe(null);   // 快照本身照出
	});
});
