// [Windows-ahead] 主限法请求的数据层预热 / 步进预取(horosa_pd_warm_module_v1)。
// 原与星运页同文件;上游 v3.15.0 起页面文件设了行数上限(超过 1500 行不许再长),这两件与渲染无关的
// 数据层函数迁到本文件。
import request from '../../utils/request';
import * as Constants from '../../utils/constants';
import { buildPrimaryDirectionRequestFor } from './main/pdRequest';

// PERF-R8 P2:数据层预热 / 步进预取与真实首点必须同一构造(url + body 逐字节一致才命中 requestDedupe)。
// horosa_pd_request_upstream_pure_v1(v3.16.1):上游把主限构参搬成了纯函数(./main/pdRequest,页面类方法只是它的
// 一行转发),预热直接调同一个函数 —— 与页面首点是字面意义上的同一份构造,上游每次扩维度自动随行。
// 此前两代做法都已退役:「纯函数复制体」两度静默劣化(v3.6.0 丢 6 个字段 / v3.13.0 把 Field Plane 方向类型压成 0
// 并整组丢掉 pdExtra 新设置,gotcha #83④ / #114);「借页面类方法本体的外观」要页面先登记类,登记前预热落空。
export function buildPrimaryDirectionRequestPure(chartObj, fields, override = {}){
	return buildPrimaryDirectionRequestFor({ chartObj, fields }, chartObj, override);
}

// PERF-R8 P2(数据层空闲预热):按当前盘+默认主限配置预热 /predict/pd —— 与星运首点
// (默认子页 primarydirect)同一构造、同一 url+body → requestDedupe L1/L2 命中(10min 内
// 首点 ≈0ms;超窗回落后端 paramhash 盘 ~百毫秒)。silent 且丢弃结果:绝不 dispatch、
// 绝不触碰全局 state(组件路径的 savePrimaryDirectionRows 副作用与预热无关)。失败静默。
export async function warmPrimaryDirection(chartObj, fields){
	try{
		const req = buildPrimaryDirectionRequestPure(chartObj, fields, {});
		if(!req){ return null; }
		return await request(`${Constants.ServerRoot}/predict/pd`, {
			body: JSON.stringify(req),
			silent: true,
			// PERF-R9 Ship 7:预热/预取一律零重试(显式声明,不吃任何调用链上的重试默认值)——
			// 后端重启窗口里 N 个深度预取绝不能变成 N×10 次退避重试风暴。
			retry: { retries: 0 },
		});
	}catch(e){
		return null; // 预热失败静默:首点回到冷即付的现状
	}
}
