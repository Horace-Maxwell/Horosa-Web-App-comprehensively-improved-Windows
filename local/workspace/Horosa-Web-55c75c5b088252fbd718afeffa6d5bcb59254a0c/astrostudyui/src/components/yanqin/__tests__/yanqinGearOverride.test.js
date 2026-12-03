// 演禽演法:流派 / 六开关 / 宿曜 / 拆字可按一张盘临时指定(挂载齿轮 / 无头覆盖),先套流派预设再逐项盖开关、不写回页面设置;
// 宿曜 / 拆字两段给了输入才出,子页亲手填的也进页面快照;演法键不进起盘请求。
const mockBodies = [];
jest.mock('../../../services/kentangPost', ()=>({ postKentang: jest.fn(async (svc, op, payload)=>{ mockBodies.push(payload); return null; }) }));
import { resolveYanqinSettings, yanqinSchoolLabel, yanqinOverrideFromGear, YANQIN_GEAR_KEYS, applyPreset } from '../yanqinSchools';
import { buildYanqinYanfaSnapshot } from '../yanqinSnapshot';
import { getYanqinSettings, setYanqinInputs, __resetYanqinInputsForTests } from '../yanqinStore';
import { buildKinAstroSnapshotForFields } from '../../kinastro/main/snapshot';
import { getTechniqueSettingsSchema } from '../../../utils/techniqueMountSettings';
import { castInputKeysOf } from '../../../utils/aiTools/castInputKeys';

const payload = { year: 1990, month: 5, day: 17, hour: 10, minute: 0 };
const seg = (txt, name)=>{ const m = `${txt}`.split('\n'); const i = m.indexOf(`[演法·${name}]`); return i >= 0 ? m[i + 1] : null; };
afterEach(()=>{ __resetYanqinInputsForTests(); mockBodies.length = 0; });

test('覆盖:先套流派再盖开关(偏离即自定义并写明由哪派改动);留空跟页面;不写回页面设置', ()=>{
	const before = JSON.stringify(getYanqinSettings());
	expect(resolveYanqinSettings(getYanqinSettings(), { school: 'guangdong' })).toEqual(applyPreset('guangdong'));
	const c = resolveYanqinSettings(getYanqinSettings(), { school: 'guangdong', woBi: 'shi' });
	expect([c.school, c.schoolBase, c.woBi, c.sansuo]).toEqual(['custom', 'guangdong', 'shi', 'suobo']);
	expect(yanqinSchoolLabel(c)).toContain('由广东派');
	expect(resolveYanqinSettings(getYanqinSettings(), { woBi: 'bogus' }).woBi).toBe(getYanqinSettings().woBi);   // 非法值忽略
	expect(JSON.stringify(getYanqinSettings())).toBe(before);
});

test('快照:流派 / 我彼随覆盖变;断法重心进占卜段;宿曜 / 拆字给了才出,子页亲手填的同样进', ()=>{
	const base = buildYanqinYanfaSnapshot(payload);
	expect(seg(base, '宿曜')).toBeNull();
	expect(seg(base, '拆字')).toBeNull();
	const fh = buildYanqinYanfaSnapshot(payload, { school: 'fenghuang' });
	expect(seg(fh, '流派')).toContain('凤凰');
	expect(seg(fh, '流派')).toContain('时禽=我');
	expect(seg(buildYanqinYanfaSnapshot(payload, { school: 'guangdong' }), '占卜')).toContain('广东派');
	const ov = buildYanqinYanfaSnapshot(payload, { xiuyao: { ming: '昴', other: '角' }, chaizi: { num: 8, strokes: '横,竖,撇,捺' } });
	expect(seg(ov, '宿曜')).toMatch(/^本命宿 昴\(用户指定\)· 业 \S+ · 胎 \S+;对方本命宿 角 → 相性/);
	expect(seg(ov, '拆字')).toMatch(/^报数 8、笔顺 横竖撇捺 → 遇星\(彼\)\S+、主星\(我\)\S+;流星 /);
	setYanqinInputs({ xiuyao: { ming: '角', other: '' } });
	expect(seg(buildYanqinYanfaSnapshot(payload), '宿曜')).toContain('本命宿 角');
});

test('齿轮:xianqin 挂载表含演法项;齿轮值换成覆盖(1/0 → 布尔);拆字两键是起卦输入', ()=>{
	const names = getTechniqueSettingsSchema('xianqin').fields.map((f)=>f.name);
	YANQIN_GEAR_KEYS.forEach((k)=>expect(names).toContain(k));
	expect(yanqinOverrideFromGear({ yanqinSchool: 'jiangxi', yanqinXunOffset: 0, yanqinXiuyaoMing: '昴', yanqinChaiziNum: 3 })).toEqual({ school: 'jiangxi', xunOffset: false, xiuyao: { ming: '昴', other: '' }, chaizi: { num: 3, strokes: '' } });
	expect(yanqinOverrideFromGear({ yanqinSchool: '', yanqinWoBi: '' })).toEqual({});
	expect(castInputKeysOf('xianqin')).toEqual(['yanqinChaiziNum', 'yanqinChaiziStrokes']);
});

test('无头:演法键不进起盘请求(后端不可达时演法段照出,按齿轮口径)', async ()=>{
	const fields = { date: { value: { format: ()=>'1990-05-17' } }, time: { value: { format: ()=>'10:00:00' } }, zone: { value: '+08:00' }, lat: { value: '39n54' }, lon: { value: '116e23' } };
	const txt = await buildKinAstroSnapshotForFields(fields, 'xianqin', { yanqinSchool: 'fenghuang', yanqinXiuyaoMing: '昴', calendarMode: 'autoLunar' });
	expect(mockBodies.length).toBe(1);
	expect(Object.keys(mockBodies[0]).filter((k)=>/^yanqin/.test(k))).toEqual([]);
	expect(mockBodies[0].calendarMode).toBe('autoLunar');
	expect(`${txt}`).toContain('凤凰');
	expect(`${txt}`).toContain('[演法·宿曜]');
});
