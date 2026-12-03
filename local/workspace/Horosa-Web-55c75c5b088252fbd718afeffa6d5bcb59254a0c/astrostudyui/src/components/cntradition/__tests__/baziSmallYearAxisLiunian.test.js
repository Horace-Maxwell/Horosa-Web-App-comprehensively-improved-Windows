// 小运期「流年」轴显示当年流年干支(小运干支另进细盘大运列)。曾:轴上显示的是小运,2026 年生的人写成戊寅 / 己卯
import { buildSmallYears, buildYearItems } from '../BaZiLuckFlowPanel';

it('小运期流年轴:流年干支上轴,小运另存', ()=>{
	const small = [{ year: 2026, direct: { ganzi: '戊寅' }, yearGanzi: { ganzi: '丙午' } }, { year: 2027, direct: { ganzi: '己卯' }, yearGanzi: { ganzi: '丁未' } }];
	const years = buildSmallYears({ smallDirection: small }, 2026, 2028, '甲', 'nominal');
	const items = buildYearItems({ type: 'small', years }, '甲', 'nominal');
	expect(items.map((x)=>x.pillar.ganzi)).toEqual(['丙午', '丁未']);
	expect(items.map((x)=>x.xiaoyunPillar.ganzi)).toEqual(['戊寅', '己卯']);
	expect(years[0].pillar.ganzi).toBe('戊寅');   // 数据层不变:buildSmallYears 的 pillar 仍是小运
});
