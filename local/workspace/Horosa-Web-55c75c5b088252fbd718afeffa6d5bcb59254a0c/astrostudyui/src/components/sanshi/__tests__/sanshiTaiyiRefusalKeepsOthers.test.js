// 三式合一:太乙所选流派 / 计式在这一天没有积数(计算服务回 reason = accum_before_epoch,如太乙局日计在书中起点之前)
// → 只是太乙这一块不排、写明原因;奇门 / 六壬照出、快照里太乙段写「未排：原因」。
// 此前太乙一抛错整次重算被拒:屏上停在旧盘、奇门六壬也不更新、无提示。其它错误(服务不可用)仍按原样整次失败。
jest.mock('../../astro/AstroHelper', ()=>({
	splitDegree: jest.fn(),
	convertLatToStr: (value)=>`${value}`,
	convertLonToStr: (value)=>`${value}`,
}));
jest.mock('../../liureng/ChuangChart', ()=>null);
jest.mock('../../amap/GeoCoordModal', ()=>null);
jest.mock('../../astro/PlusMinusTime', ()=>null);
jest.mock('../../../utils/request', ()=>jest.fn());
jest.mock('../../../utils/moduleAiSnapshot', ()=>({
	saveModuleAISnapshot: jest.fn(),
	saveModuleAISnapshotLazy: jest.fn(),
	loadModuleAISnapshot: jest.fn(()=>null),
	clearModuleAISnapshot: jest.fn(),
}));
jest.mock('../../../utils/kentangCache', ()=>({ cachedKentangFetch: jest.fn() }));
// 快照用例只看太乙段:奇门全文段另有用例,这里桩掉以免造一整盘奇门
jest.mock('../../dunjia/DunJiaCalc', ()=>({
	...jest.requireActual('../../dunjia/DunJiaCalc'),
	buildDunJiaSnapshotText: ()=>'',
}));

import SanShiUnitedMain from '../SanShiUnitedMain';
import DateTime from '../../comp/DateTime';
import { buildSanShiUnitedSnapshotText } from '../main/snapshot';
import { cachedKentangFetch } from '../../../utils/kentangCache';
import { postKentang } from '../../../services/kentangPost';

const REASON = '太乙局的日计积日从公元 423 年 12 月 19 日(当年冬至前后)起算,这一天在它之前、书里没有积日';
const flush = async ()=>{ for(let i = 0; i < 30; i += 1){ await Promise.resolve(); } };

function buildFields(text, tag){
	const dt = new DateTime();
	dt.parse(text, 'YYYY-MM-DD HH:mm:ss');
	dt.setZone('+08:00');
	return {
		tag,
		date: { value: dt.clone() }, time: { value: dt.clone() }, ad: { value: dt.ad },
		zone: { value: '+08:00' }, lon: { value: '116e24' }, lat: { value: '39n54' },
		gpsLon: { value: '116e24' }, gpsLat: { value: '39n54' },
		zodiacal: { value: 0 }, hsys: { value: 0 }, timeAlg: { value: 0 }, gender: { value: 1 },
	};
}
const NONGLI = {
	yearJieqi: '庚子', year: '庚子', monthGanZi: '己卯', dayGanZi: '戊戌', time: '戊午', jieqi: '春分',
	jiedelta: '春分后第9天', birth: '0300-03-30 12:00:00', month: '二月', day: '十三', leap: false,
};
const chart = { chartId: 'refusal', chart: { objects: [], nongli: { dayGanZi: '戊戌', time: '戊午' }, isDiurnal: true } };
function mountLike(component){
	component.setState = (patch, callback)=>{
		const nextPatch = typeof patch === 'function' ? patch(component.state, component.props) : patch;
		component.state = { ...component.state, ...(nextPatch || {}) };
		if(callback){ callback(); }
	};
	component.scheduleSnapshotSave = (payload)=>{ component.savedPayload = payload; };
	return component;
}
const refusal = ()=>{ const e = new Error(REASON); e.reason = 'accum_before_epoch'; return e; };
const GZ = { year: '庚子', month: '己卯', day: '戊戌', time: '戊午' };

describe('计算服务的机读原因挂到错误上', ()=>{
	test('postKentang 失败回包带 reason → err.reason;不带则无', async ()=>{
		cachedKentangFetch.mockResolvedValueOnce({ text: ()=>Promise.resolve(JSON.stringify({ ResultCode: 1, Result: REASON, reason: 'accum_before_epoch' })) });
		await expect(postKentang('taiyi', 'pan', {})).rejects.toMatchObject({ message: REASON, reason: 'accum_before_epoch' });
		cachedKentangFetch.mockResolvedValueOnce({ text: ()=>Promise.resolve(JSON.stringify({ ResultCode: 1, Result: 'taiyi param error' })) });
		const err = await postKentang('taiyi', 'pan', {}).catch((e)=>e);
		expect(err.message).toBe('taiyi param error');
		expect(err.reason).toBeUndefined();
	});
});

describe('三式合一 · 太乙说明了原因不排', ()=>{
	test('奇门照出、太乙为空并带原因;不落太乙缓存', async ()=>{
		const component = mountLike(new SanShiUnitedMain({ fields: buildFields('0300-03-30 12:00:00', 'A'), chartObj: chart, hook: {} }));
		component.getKinqimenDunJia = (flds)=>Promise.resolve({ tag: flds.tag, ganzhi: GZ });
		component.getKintaiyiPan = ()=>Promise.reject(refusal());
		const ok = await component.performRecalcByNongli(buildFields('0300-03-30 12:00:00', 'A'), NONGLI, null, '');
		await flush();
		expect(ok).toBe(true);
		expect(component.state.dunjia.tag).toBe('A');
		expect(component.state.taiyi).toBeNull();
		expect(component.state.taiyiUnavailable).toBe(REASON);
		expect(component.taiyiCache.size).toBe(0);
		// 快照入参同一次落定(挂载 / 导出读它)
		expect(component.savedPayload && component.savedPayload.taiyiUnavailable).toBe(REASON);
	});

	test('之后换到能排的日子:原因清掉、太乙落屏', async ()=>{
		const component = mountLike(new SanShiUnitedMain({ fields: buildFields('0300-03-30 12:00:00', 'A'), chartObj: chart, hook: {} }));
		component.getKinqimenDunJia = (flds)=>Promise.resolve({ tag: flds.tag, ganzhi: GZ });
		component.getKintaiyiPan = ()=>Promise.reject(refusal());
		await component.performRecalcByNongli(buildFields('0300-03-30 12:00:00', 'A'), NONGLI, null, '');
		component.getKintaiyiPan = (flds)=>Promise.resolve({ tag: flds.tag });
		const ok = await component.performRecalcByNongli(buildFields('2026-03-30 12:00:00', 'B'), { ...NONGLI, birth: '2026-03-30 12:00:00', time: '庚午' }, null, '');
		expect(ok).toBe(true);
		expect(component.state.taiyi.tag).toBe('B');
		expect(component.state.taiyiUnavailable).toBe('');
	});

	test('其它错误(服务不可用)仍整次失败,不当作「不排」', async ()=>{
		const component = mountLike(new SanShiUnitedMain({ fields: buildFields('2026-03-30 12:00:00', 'A'), chartObj: chart, hook: {} }));
		component.getKinqimenDunJia = (flds)=>Promise.resolve({ tag: flds.tag, ganzhi: GZ });
		component.getKintaiyiPan = ()=>Promise.reject(new Error('taiyi.fetch.failed'));
		await expect(component.performRecalcByNongli(buildFields('2026-03-30 12:00:00', 'A'), NONGLI, null, '')).rejects.toThrow('taiyi.fetch.failed');
		expect(component.state.taiyiUnavailable).toBe('');
	});
});

describe('快照', ()=>{
	test('太乙不排 → 太乙段写「未排：原因」', ()=>{
		const text = buildSanShiUnitedSnapshotText({
			fields: buildFields('0300-03-30 12:00:00', 'A'), options: {}, nongli: NONGLI,
			dunjia: { ganzhi: GZ, options: {} },
			taiyi: null, taiyiUnavailable: REASON,
			keData: { raw: [] }, sanChuan: { cuang: [] }, lrLayout: { downZi: [], upZi: [] },
		});
		expect(text).toContain('【太乙】');
		expect(text).toContain(`未排：${REASON}`);
	});
});
