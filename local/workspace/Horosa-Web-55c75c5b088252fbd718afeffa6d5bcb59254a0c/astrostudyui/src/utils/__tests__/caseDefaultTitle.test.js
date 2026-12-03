// 事盘缺省标题与各技法页「存为事盘」同式:盘壳四页(卜卦 / 择日 / 天星择日 / 世俗盘)「<名称> <起课时间>」、六壬择日不带「占断」、
// 其余「<名称>占断 <起课时间>」;起课时间到秒。认早先 AI 建档的到分写法(补整形改起课时间时据此换标题)。
import { caseDefaultEvent, isCaseDefaultEvent } from '../caseDefaultTitle';

test('各类缺省标题', ()=>{
	expect(caseDefaultEvent('mundane', '2026-04-17 11:51:00')).toBe('世俗盘 2026-04-17 11:51:00');
	expect(caseDefaultEvent('horary', '2026-04-17 11:51')).toBe('卜卦 2026-04-17 11:51:00');
	expect(caseDefaultEvent('liureng', '2026/04/17 11:51:00')).toBe('六壬占断 2026-04-17 11:51:00');
	expect(caseDefaultEvent('liurengzeri', '2026-04-17 11:51:00')).toBe('六壬择日 2026-04-17 11:51:00');
	expect(caseDefaultEvent('taiyi', '2026-04-17 11:51:00')).toBe('太乙占断 2026-04-17 11:51:00');
	expect(caseDefaultEvent('不存在的类型', '2026-04-17 11:51:00')).toBe('');
});

test('认现行写法与早先 AI 到分写法;别的标题不认', ()=>{
	expect(isCaseDefaultEvent('世俗盘 2026-04-17 11:51:00', 'mundane', '2026-04-17 11:51:00')).toBe(true);
	expect(isCaseDefaultEvent('世俗盘占断 2026-04-17 11:51', 'mundane', '2026-04-17 11:51:00')).toBe(true);
	expect(isCaseDefaultEvent('春分国运', 'mundane', '2026-04-17 11:51:00')).toBe(false);
	expect(isCaseDefaultEvent('世俗盘 2026-04-18 11:51:00', 'mundane', '2026-04-17 11:51:00')).toBe(false);
});
