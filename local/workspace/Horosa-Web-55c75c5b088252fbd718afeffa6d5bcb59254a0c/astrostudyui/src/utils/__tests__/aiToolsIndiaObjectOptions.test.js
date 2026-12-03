// cast_technique 起印占盘时可给的两项对象型设置(分盘算法 / 大运流派开关):逐项按页面同一份档位校验,
// 合法的合并进这一次用的档案副本(给的覆盖、没给的照盘现状),不合法的逐项写明可选值;别的技法给了如实说不适用。
import { applyIndiaObjectOptions, indiaObjectOptionCatalog, INDIA_OBJECT_OPTION_KEYS } from '../aiTools/indiaObjectOptions';
import { registerBuiltinTools } from '../aiTools';
import { runTool, __resetToolsForTests } from '../aiTools/registry';

const REC = { birth: '1990-06-15 14:30:00', zone: '+08:00', lon: '116e24', lat: '39n54', indiaVargaVariant: JSON.stringify({ 3: 'jagannatha' }), indiaDashaVariants: { haddaScheme: 'equal6' } };

test('🔴 合法的项合并进档案副本:给的覆盖、没给的照盘现状;standard / 缺省 = 去掉这一项;其余 options 原样留给齿轮表', ()=>{
	const r = applyIndiaObjectOptions('indiachart', { indiaVargaVariant: { d30: 'equal', D3: 'standard' }, indiaDashaVariants: { charaDirection: 'ninth_foot', haddaScheme: 'egyptian' }, indiaChartnum: 30 }, REC);
	expect(r.rest).toEqual({ indiaChartnum: 30 });
	expect(r.ignored).toEqual([]);
	expect(JSON.parse(r.record.indiaVargaVariant)).toEqual({ 30: 'equal' });            // D3 回到标准 → 去掉
	expect(r.record.indiaDashaVariants).toEqual({ charaDirection: 'ninth_foot' });       // 写回缺省 → 去掉
	expect(r.applied).toEqual({ indiaVargaVariant: { 30: 'equal' }, indiaDashaVariants: { charaDirection: 'ninth_foot' } });
	expect(REC.indiaDashaVariants).toEqual({ haddaScheme: 'equal6' });                    // 原档案不动
});

test('不合法的逐项说清楚(没有可选算法的分盘 / 不在档内的值 / 没有的开关 / 不是对象);一项都不合法时档案原样', ()=>{
	const r = applyIndiaObjectOptions('indiachart', { indiaVargaVariant: { d7: 'x', d2: 'bogus' }, indiaDashaVariants: { nope: '1' } }, REC);
	expect(r.record).toBe(REC);
	expect(r.ignored.map((x)=>x.key)).toEqual(['indiaVargaVariant.d7', 'indiaVargaVariant.d2', 'indiaDashaVariants.nope']);
	expect(r.ignored[0].message).toContain('d2 / d3 / d5 / d11 / d24 / d30');
	expect(r.ignored[1].message).toContain('parivritti');
	expect(applyIndiaObjectOptions('indiachart', { indiaVargaVariant: 'd30=equal' }, REC).ignored[0]).toMatchObject({ key: 'indiaVargaVariant', reason: 'invalid' });
});

test('别的技法给了:列为不适用,档案不动;没给这两项:什么都不做', ()=>{
	const r = applyIndiaObjectOptions('astrochart', { indiaDashaVariants: { charaDirection: 'ninth_foot' }, hsys: 1 }, REC);
	expect(r.rest).toEqual({ hsys: 1 });
	expect(r.ignored).toEqual([{ key: 'indiaDashaVariants', reason: 'unknown', message: '这一项只对印占盘(indiachart)有效' }]);
	expect(r.record).toBe(REC);
	const none = applyIndiaObjectOptions('indiachart', { indiaChartnum: 9 }, REC);
	expect([none.record, none.ignored, none.applied]).toEqual([REC, [], {}]);
});

test('档位目录:六张分盘、全部大运开关各带档位;describe_settings 的印占挂载面带出来', async ()=>{
	const cat = indiaObjectOptionCatalog();
	expect(cat.map((x)=>x.key)).toEqual(INDIA_OBJECT_OPTION_KEYS.slice());
	expect(cat[0].charts.map((c)=>c.chart)).toEqual(['d2', 'd3', 'd5', 'd11', 'd24', 'd30']);
	expect(cat[1].switches.length).toBeGreaterThanOrEqual(21);
	expect(cat[1].switches.every((s)=>s.options.some((o)=>o.value === s.default))).toBe(true);
	__resetToolsForTests(); registerBuiltinTools();
	const r = await runTool('describe_settings', { facet: 'mount', technique: 'indiachart' }, { origin: 'in-app', requestId: 'r1' });
	expect(r.ok).toBe(true);
	expect(r.data.castObjectOptions.map((x)=>x.key)).toEqual(['indiaVargaVariant', 'indiaDashaVariants']);
	const other = await runTool('describe_settings', { facet: 'mount', technique: 'astrochart' }, { origin: 'in-app', requestId: 'r2' });
	expect(other.data.castObjectOptions).toBeUndefined();
});
