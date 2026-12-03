// 起盘工具两项单次覆盖:逐星容许度(只西洋星盘一族读)、太阳返照法 / 返照落宫投影(只太阳返照读)。
import { DEFAULT_ORBS } from '../../components/astro/AstroOrbSetting';
import { CAST_ORB_BODIES, classifyCastOptions } from '../aiTools/tools/castTechnique';
import castTechniqueDefault from '../aiTools/tools/castTechnique';
import { getTechniqueSettingsSchema } from '../techniqueMountSettings';
import { buildPredictiveSnapshotText } from '../predictiveAiSnapshot';

const fieldNames = (tech)=>((getTechniqueSettingsSchema(tech) || {}).fields || []).map((f)=>f.name);

describe('逐星容许度', ()=>{
	test('🔴 可给的星体与缺省度数 = 星盘页「容许度」面板那张表', ()=>{
		const page = {};
		DEFAULT_ORBS.forEach((d)=>{ page[d.id] = d.orb; });
		expect(CAST_ORB_BODIES).toEqual(page);
	});
	test('入参:只收表里的星体、0–30 度;不认识的键被结构拒掉', ()=>{
		const tool = castTechniqueDefault.castTechniqueTool || castTechniqueDefault;
		const spec = tool.inputSchema.properties.orbs;
		expect(spec.additionalProperties).toBe(false);
		expect(Object.keys(spec.properties).sort()).toEqual(Object.keys(CAST_ORB_BODIES).sort());
		Object.values(spec.properties).forEach((s)=>{ expect([s.type, s.minimum, s.maximum]).toEqual(['number', 0, 30]); });
	});
	test('读它的技法 = 设置里有「沿用本盘自定义容许度」的;八字等不读', ()=>{
		expect(fieldNames('astrochart')).toContain('useStoredOrbs');
		expect(fieldNames('bazi')).not.toContain('useStoredOrbs');
	});
});

describe('太阳返照法 / 返照落宫投影', ()=>{
	test('🔴 只进太阳返照的设置;月亮返照、流年不加(计算服务不读,不放无效选项)', ()=>{
		expect(fieldNames('solarreturn')).toEqual(expect.arrayContaining(['solarReturnVariant', 'returnLatitudeMode']));
		['lunarreturn', 'givenyear', 'profection', 'solararc'].forEach((t)=>{
			expect(fieldNames(t)).not.toContain('solarReturnVariant');
			expect(fieldNames(t)).not.toContain('returnLatitudeMode');
		});
	});
	test('取值按档收:认识的留下,不在档内的列为没生效', ()=>{
		const ok = classifyCastOptions('solarreturn', { solarReturnVariant: 'hellenistic', returnLatitudeMode: 'withLatitude' }, {});
		expect(ok.options).toEqual({ solarReturnVariant: 'hellenistic', returnLatitudeMode: 'withLatitude' });
		expect(ok.ignored).toEqual([]);
		const bad = classifyCastOptions('solarreturn', { solarReturnVariant: 'babylonian' }, {});
		expect(bad.options).toEqual({});
		expect(bad.ignored.map((x)=>`${x.key}:${x.reason}`)).toEqual(['solarReturnVariant:invalid']);
		expect(classifyCastOptions('lunarreturn', { solarReturnVariant: 'hellenistic' }, {}).ignored.map((x)=>x.reason)).toEqual(['unknown']);
	});
	test('正文:非缺省时写明口径与实际起盘时刻;缺省不加行;别的推运不写', ()=>{
		const natal = { params: { birth: '1990-01-01 08:00:00', zone: '+08:00', lat: '39n54', lon: '116e24' }, chart: { objects: [] } };
		const result = { date: '2025-12-25 02:40:50', chart: { objects: [], aspects: [] } };
		const base = { datetime: '2026-01-01 08:00', asporb: 1 };
		const plain = buildPredictiveSnapshotText(natal, base, result, 'solarreturn');
		expect(plain).not.toContain('太阳返照法');
		expect(plain).not.toContain('返照落宫投影');
		const hel = buildPredictiveSnapshotText(natal, { ...base, solarReturnVariant: 'hellenistic', returnLatitudeMode: 'withLatitude' }, result, 'solarreturn');
		expect(hel).toContain('太阳返照法：希腊式(月定上升);实际起盘时刻 2025-12-25 02:40:50');
		expect(hel).toContain('返照落宫投影：计入黄纬');
		const lunar = buildPredictiveSnapshotText(natal, { ...base, solarReturnVariant: 'hellenistic' }, result, 'lunarreturn');
		expect(lunar).not.toContain('太阳返照法');
	});
});
