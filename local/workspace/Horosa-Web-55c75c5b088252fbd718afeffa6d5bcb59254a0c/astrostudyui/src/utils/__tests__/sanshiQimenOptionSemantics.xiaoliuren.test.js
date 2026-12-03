// 小六壬挂载齿轮「流派 / 一↔三」的语义证据。
// 掐指起课(古法):自大安起,以月数顺数得一传,于一传上起日数得二传,于二传上起时数得三传(均以所起之宫为一)。
// 主流六宫:大安 留连 速喜 赤口 小吉 空亡;道门九宫:六宫之后续 病符 桃花 天德。
// 今传本载例「五月二十三日戌时(5,23,11)」:主流得小吉、速喜、大安;道门得小吉、天德、大安 —— 本文件按掐指法另算,并核载例。
// 一↔三:道门九宫才列「一传与三传」的五行关系(坎水 → 震木 = 生);关 = 不列。
// 链路:齿轮覆盖 → mergeOptionsIntoPayload(payload.options)→ regenerateCaseTechniqueSnapshot('xiaoliuren')(已存三数不重起)。
jest.mock('../request', () => ({ __esModule: true, default: jest.fn(async () => ({ Result: null })) }));

const TMS = require('../techniqueMountSettings');
const { regenerateCaseTechniqueSnapshot } = require('../aiAnalysisContext/regenCase');

const MAIN = ['大安', '留连', '速喜', '赤口', '小吉', '空亡'];
const DAO = [...MAIN, '病符', '桃花', '天德'];
const qiaZhi = (ring, nums)=>{ let i = 0; return nums.map((n)=>{ i = (i + n - 1) % ring.length; return ring[i]; }); };
const rec = { cid: 'g11-xlr', name: 'QA', zone: '+08:00', lat: '39n54', lon: '116e23', gpsLat: 39.9, gpsLon: 116.4, gender: 1, divTime: '2026-06-25 20:00:00' };
const chuanOf = (text)=>(`${text}`.split('[三传]')[1] || '').split('\n').map((l)=>l.match(/^第[一二三]传 (\S{2})/)).filter(Boolean).map((m)=>m[1]);

beforeEach(()=>{ window.localStorage.clear(); });

describe('小六壬挂载齿轮', ()=>{
	test('小六壬齿轮语义·流派 主流六宫 / 道门九宫:掐指三传与古法相等,并核今传本载例(5,23,11)', async ()=>{
		expect(qiaZhi(MAIN, [5, 23, 11])).toEqual(['小吉', '速喜', '大安']);   // 载例
		expect(qiaZhi(DAO, [5, 23, 11])).toEqual(['小吉', '天德', '大安']);
		const field = TMS.getTechniqueSettingsSchema('xiaoliuren').fields.find((f)=>f.name === 'school');
		expect(field.options.map((o)=>o.value)).toEqual(['main', 'dao']);
		for(const nums of [[5, 23, 11], [1, 1, 1], [12, 30, 12], [3, 17, 6]]){
			for(const v of ['main', 'dao']){
				const merged = TMS.mergeOptionsIntoPayload({ nums, options: { school: v === 'main' ? 'dao' : 'main' } }, 'xiaoliuren', { school: v });
				expect(merged.options.school).toBe(v);
				const text = await regenerateCaseTechniqueSnapshot(rec, 'xiaoliuren', merged);
				expect(`${v}:${nums}:${chuanOf(text).join('')}`).toBe(`${v}:${nums}:${qiaZhi(v === 'dao' ? DAO : MAIN, nums).join('')}`);
				expect(text).toContain(`流派:${v === 'dao' ? '道门九宫' : '主流六宫'}`);
			}
		}
	});
	test('小六壬齿轮语义·一↔三 开 / 关:道门九宫下开 = 列一传与三传的五行关系(坎水生震木),关 = 不列', async ()=>{
		for(const v of [0, 1]){
			const merged = TMS.mergeOptionsIntoPayload({ nums: [5, 23, 11], options: { school: 'dao', showOneThree: !v } }, 'xiaoliuren', { showOneThree: v });
			expect(merged.options.showOneThree).toBe(!!v);
			const text = await regenerateCaseTechniqueSnapshot(rec, 'xiaoliuren', merged);
			const line = `${text}`.split('\n').find((l)=>l.indexOf('一↔三:') === 0);
			if(v){ expect(`${line}`.indexOf('一↔三:生(')).toBe(0); }else{ expect(line).toBeUndefined(); }
		}
	});
});
