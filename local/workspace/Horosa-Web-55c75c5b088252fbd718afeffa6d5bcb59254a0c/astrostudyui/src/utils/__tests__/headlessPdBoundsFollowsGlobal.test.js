// 主限法「显示界」:页面取全局设置(记录不存);无头同读全局现值(记录 / 挂载显式给了的优先)。此前无头写死 1。
// 无头(没有界面)时这一项可经 set_settings(facet=app)直写全局设置 —— 它真改无头输出(主限表出不出界行)。
import { buildFieldObject } from '../aiAnalysisContext/recordFields';
import { mergeGlobalSetupWrite } from '../globalSetupStore';
import { APP_DIRECT_KEYS } from '../aiTools/settingsFacets';

const rec = { birth: '1990-05-17 10:00:00', zone: '+08:00', lat: '39n54', lon: '116e23' };
afterEach(()=>{ window.localStorage.clear(); });

test('全局关了界 → 无头字段也是 0;记录显式给的优先;全局缺省 = 1', ()=>{
	expect(buildFieldObject(rec).showPdBounds.value).toBe(1);
	mergeGlobalSetupWrite({ showPdBounds: 0 });
	expect(buildFieldObject(rec).showPdBounds.value).toBe(0);
	expect(buildFieldObject({ ...rec, showPdBounds: 1 }).showPdBounds.value).toBe(1);
	mergeGlobalSetupWrite({ showPdBounds: 1 });
	expect(buildFieldObject(rec).showPdBounds.value).toBe(1);
});

test('无头可直写的 app 键含主限界(影响输出);三分体系镜像 / 显示星体 / 希腊点不含(只管页面显示)', ()=>{
	expect(APP_DIRECT_KEYS).toContain('showPdBounds');
	['tripSystem', 'planetDisplay', 'lotsDisplay'].forEach((k)=>expect(APP_DIRECT_KEYS).not.toContain(k));
});
