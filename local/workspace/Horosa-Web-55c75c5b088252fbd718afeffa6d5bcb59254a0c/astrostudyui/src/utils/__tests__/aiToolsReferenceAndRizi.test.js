// 参考与小换算(纳音表 / 八字反查 / 黄赤换算 / 塔罗生命牌)与年度吉日榜(不给当事人)。
jest.mock('../request', ()=>({ __esModule: true, default: jest.fn() }));
import request from '../request';
import * as Constants from '../constants';
import { getReferenceTool, REFERENCE_TABLES } from '../aiTools/tools/getReference';
import { searchRiziTool } from '../aiTools/tools/searchRizi';

const reply = (v)=>({ [Constants.ResultKey]: v });
beforeEach(()=>{ request.mockReset(); });

describe('参考与小换算', ()=>{
	test('六张表都在目录里', ()=>{
		expect(REFERENCE_TABLES).toEqual(expect.arrayContaining(['naying', 'inversebazi', 'cotrans', 'tarot_birth_cards']));
		expect(getReferenceTool.inputSchema.properties.table.enum).toEqual(REFERENCE_TABLES);
	});
	test('八字反查:四柱按后端的字段名下发,方向与起始年照给;没有候选时如实说', async ()=>{
		request.mockResolvedValueOnce(reply({ Dates: ['1930-11-10 08:00  农历：庚午年九月二十'] }));
		const r = await getReferenceTool.run({ table: 'inversebazi', pillars: { year: '庚午', month: '丁亥', day: '甲子', time: '戊辰' }, direction: 'future', fromYear: 1900, count: 2 });
		expect(r.ok).toBe(true);
		const [url, init] = request.mock.calls[0];
		expect(url).toMatch(/\/common\/inversebazi$/);
		expect(JSON.parse(init.body)).toEqual({ Year: '庚午', Month: '丁亥', Date: '甲子', Time: '戊辰', Count: 2, Desc: 0, FromYear: 1900 });
		expect(JSON.parse(r.data.content).候选时刻).toEqual(['1930-11-10 08:00  农历：庚午年九月二十']);
		request.mockResolvedValueOnce(reply({ Dates: [] }));
		const none = await getReferenceTool.run({ table: 'inversebazi', pillars: { year: '庚午', month: '丁亥', day: '甲子', time: '戊辰' } });
		expect(JSON.parse(none.data.content).说明).toContain('没找到');
		expect(JSON.parse(request.mock.calls[1][1].body).Desc).toBe(1);   // 缺省往以前找
		expect((await getReferenceTool.run({ table: 'inversebazi' })).code).toBe('E_ARGS_INVALID');
	});
	test('黄赤换算:方向写明;缺参数拒;服务没回 → 可重试的失败', async ()=>{
		request.mockResolvedValueOnce(reply({ lon: 90, lat: 23.4393 }));
		const r = await getReferenceTool.run({ table: 'cotrans', from: 'ecliptic', lon: 90, lat: 0 });
		expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ lon: 90, lat: 0, type: -1 });
		expect(JSON.parse(r.data.content)).toEqual({ 输入: { 黄经: 90, 黄纬: 0 }, 赤道坐标: { 赤经: 90, 赤纬: 23.439 } });
		request.mockResolvedValueOnce(reply({ lon: 90, lat: 0 }));
		await getReferenceTool.run({ table: 'cotrans', from: 'equatorial', lon: 90, lat: 23.44 });
		expect(JSON.parse(request.mock.calls[1][1].body).type).toBe(1);
		expect((await getReferenceTool.run({ table: 'cotrans', from: 'ecliptic' })).code).toBe('E_ARGS_INVALID');
		request.mockResolvedValueOnce(undefined);
		const down = await getReferenceTool.run({ table: 'cotrans', from: 'ecliptic', lon: 1, lat: 1 });
		expect([down.ok, down.code, down.retryable]).toEqual([false, 'E_CAST_BACKEND_FAILED', true]);
	});
	test('塔罗生命牌:本地算,不发请求', async ()=>{
		const r = await getReferenceTool.run({ table: 'tarot_birth_cards', birthDate: '1990-05-17', year: 2027 });
		const d = JSON.parse(r.data.content);
		expect([d.人格牌.编号, d.灵魂牌.编号, d['2027 年流年牌'].编号]).toEqual([5, 5, 15]);   // 1990+5+17=2012→5;5+17+2027=2049→15
		expect(d.人格牌.牌名).toBeTruthy();
		expect(request).not.toHaveBeenCalled();
		const fool = JSON.parse((await getReferenceTool.run({ table: 'tarot_birth_cards', birthDate: '1975-12-02' })).data.content);   // 1975+12+2=1989→27→9
		expect(fool.人格牌.编号).toBe(9);
	});
});

describe('紫微资料参考', ()=>{
	test('全表:十干四化四派并列(甲干通行口径 廉破武阳)、主星 / 辅星 / 四化 / 十二宫的含义;只要一派 / 只查一项', async ()=>{
		const all = JSON.parse((await getReferenceTool.run({ table: 'ziwei', maxChars: 60000 })).data.content);
		expect(Object.keys(all.十干四化).sort()).toEqual(['beipai', 'beixiang', 'quanshu', 'zhongzhou']);
		expect(all.十干四化.beipai.甲).toEqual(['廉贞', '破军', '武曲', '太阳']);
		expect(all.四化次序).toContain('化禄');
		expect(all.主星.紫微).toBeTruthy(); expect(all.十二宫.命宫).toBeTruthy();
		const one = JSON.parse((await getReferenceTool.run({ table: 'ziwei', school: 'zhongzhou' })).data.content);
		expect(Object.keys(one.十干四化)).toEqual(['zhongzhou']);
		const star = JSON.parse((await getReferenceTool.run({ table: 'ziwei', name: '紫微' })).data.content);
		expect([star.名称, typeof star.含义]).toEqual(['紫微', 'object']);
		expect((await getReferenceTool.run({ table: 'ziwei', name: '没有这颗星' })).code).toBe('E_ARGS_INVALID');
		expect(request).not.toHaveBeenCalled();
	});
});

describe('年度吉日榜(不给当事人)', ()=>{
	test('只按通书逐日评分出榜,依据写成文字;给了当事人仍走个性化', async ()=>{
		const r = await searchRiziTool.run({ event: 'marriage', year: 2027, topN: 3 });
		expect(r.ok).toBe(true);
		expect(r.data.count).toBe(3);
		expect(r.data.content).toContain('年度黄道吉日榜');
		expect(r.data.content).not.toContain('[object Object]');
		expect(r.data.dates[0]).toEqual(expect.objectContaining({ ymd: expect.stringMatching(/^2027-/) }));
		expect(JSON.stringify(r.assumptions)).toContain('没有结合当事人八字');
		expect(searchRiziTool.inputSchema.required).toEqual(['event', 'year']);
		const p = await searchRiziTool.run({ event: 'marriage', year: 2027, topN: 3, persons: [{ birth: '1990-01-01 08:00', gender: 'male' }] });
		expect(p.ok).toBe(true);
		expect(p.data.content).not.toContain('年度黄道吉日榜');
	});
});
