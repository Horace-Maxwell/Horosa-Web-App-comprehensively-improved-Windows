// 太乙页计算失败的提示:计算服务给了看得懂的中文原因(如太乙局日计在书中起点之前)就照说,
// 参数错 / 网络错 / 回包解析错才说「本地太乙服务不可用」(此前一律这么说,原因被吞掉)。
import { taiyiFailReason } from '../TaiYiCalc';

describe('太乙计算失败提示', ()=>{
	it('服务给的中文原因照说', ()=>{
		const msg = '太乙局的日计积日从公元 423 年 12 月 19 日(当年冬至前后)起算,这一天在它之前、书里没有积日';
		expect(taiyiFailReason(new Error(msg))).toBe(msg);
	});
	it('参数错 / 取数失败 / 网络错 / 空 → 服务不可用', ()=>{
		expect(taiyiFailReason(new Error('taiyi param error'))).toBe('本地太乙服务不可用');
		expect(taiyiFailReason(new Error('taiyi.fetch.failed'))).toBe('本地太乙服务不可用');
		expect(taiyiFailReason(new TypeError('Failed to fetch'))).toBe('本地太乙服务不可用');
		expect(taiyiFailReason(null)).toBe('本地太乙服务不可用');
	});
});
