// 八字页渲染期稳定化件(Windows 侧,PERF-R9 Ship 6·八字族)。单列成文件:上游给页面文件设了 1500 行上限(uiEngineeringRatchet),
// BaZi.js 只留 import 与调用点(gotcha #119)。
import { memo } from 'react';
import CnTraditionInput from './CnTraditionInput';
import BaZiLuckFlowPanel from './BaZiLuckFlowPanel';
import { chartDayBoundary } from '../../utils/dayBoundaryResolve';

// horosa_bazi_child_memo_v1:左栏输入面板与行运面板【不消费】flowSelection,却是本页最重的两块 DOM(行运面板 = 大运×流年×流月×流日
// 四轴网格)。点一次大运格 → 顶层 setState({flowSelection}) → 整树重渲 → 这两块白跑。memo 默认浅比:props 引用全同才跳过,
// 任一 props 变(fields/baziOpt/directResult/loading/error/jieqiParams…)照常重渲 → 零陈旧、零降级。
// 前提(已满足):传给它们的回调都是构造函数里 bind 的稳定引用;jieqiParams 由 memoBaziParams 稳定化。
export const MemoCnTraditionInput = memo(CnTraditionInput);
export const MemoBaZiLuckFlowPanel = memo(BaZiLuckFlowPanel);
// render 期的稳定空对象:原先每次 render 写字面量 {} 会让下游 memo / sCU 的引用比恒不等。
export const EMPTY_BAZI = {};
export const EMPTY_PARAMS = {};

// horosa_bazi_param_memo_v1:render 期的 genParams 结果稳定化(host = BaZi 页实例,借它自己的 genParams,上游扩字段自动随行)。
// genParams 的全部输入 = fields(引用)+ host.state.baziOpt(引用);两者同引用 ⇒ 输出逐字段相同,直接复用旧对象。旧码每次 render
// 新建对象 → 作为 jieqiParams 传下去会让行运面板的 memo 恒失效。日界 / 晚子时经 chartDayBoundary 取(本盘缺键时读全局现值)
// → 两键解析值一并进键,全局改了而 fields 引用未变时不复用旧对象。
export function memoBaziParams(host, fields){
	const opt = host.state.baziOpt;
	const db = chartDayBoundary(fields);
	const cache = host._paramsCache;
	if(cache && cache.fields === fields && cache.opt === opt
		&& cache.a23 === db.after23NewDay && cache.lz === db.lateZiHourUseNextDay){
		return cache.out;
	}
	const out = host.genParams(fields);
	host._paramsCache = { fields, opt, a23: db.after23NewDay, lz: db.lateZiHourUseNextDay, out };
	return out;
}

// horosa_bazi_chartbazi_memo_v1:resolveChartBazi 在「core 无 direction」分支返回新对象字面量,每次 render 都换引用 → 下游任何以
// value 引用比的 sCU / memo 恒失效。输入两引用不变即复用旧输出。resolve = BaZi.js 的 resolveChartBazi(由页面传入,免循环 import)。
export function memoChartBazi(host, coreBazi, directBazi, resolve){
	const cache = host._chartBaziCache;
	if(cache && cache.core === coreBazi && cache.direct === directBazi){
		return cache.out;
	}
	const out = resolve(coreBazi, directBazi);
	host._chartBaziCache = { core: coreBazi, direct: directBazi, out };
	return out;
}
