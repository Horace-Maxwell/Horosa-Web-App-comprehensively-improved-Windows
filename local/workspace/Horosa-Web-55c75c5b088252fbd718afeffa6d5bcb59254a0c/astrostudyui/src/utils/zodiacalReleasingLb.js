// 黄道释放「解结」(Loosing of the Bond)节点的唯一判定:子级从本期星座起逐座释放,转满十二座(第 0–11 段)之后
// 本该回到起始座的那一段改跳对座 —— 即同级第 13 段(下标 12)、且落在起始座的对座。每一级只有这一次
// (之后再回起始座照常进入,见后端 zreleasing.computeLevel;依据黄道释放通行讲法)。
// 黄道星释页期表与黄道星释 AI 快照同用这一个函数(此前各写一套:数对座第 2 次出现 / 看与前一段是否相邻)。
import * as AstroConst from '../constants/AstroConst';

export const ZR_LB_INDEX = 12;

const signIdxOf = (sign)=>AstroConst.LIST_SIGNS.indexOf(sign);

// siblings = 同一上级期下的子期列表(按时间序,第 0 段即上级期的星座);idx = 要判的那一段
export function zrIsLoosingNode(siblings, idx){
	if(!Array.isArray(siblings) || idx !== ZR_LB_INDEX || !siblings[0] || !siblings[idx]){ return false; }
	const start = signIdxOf(siblings[0].sign);
	const here = signIdxOf(siblings[idx].sign);
	return start >= 0 && here >= 0 && (start + 6) % 12 === here;
}
