// 黄道释放「解结」节点的唯一判定:同级第 13 段(下标 12)且落起始座的对座;每一级只有这一次。
// 黄道星释页期表与 AI 快照同用 zrIsLoosingNode。
import { zrIsLoosingNode, ZR_LB_INDEX } from '../zodiacalReleasingLb';
import * as AstroConst from '../../constants/AstroConst';

const S = AstroConst.LIST_SIGNS;
// 按定义另造摩羯子期序列:摩羯起转满十二座 → 第 13 段跳巨蟹 → 之后照序,再回摩羯照常进入(不再跳)
const seqFrom = (start, n)=>{
	const si = S.indexOf(start); let idx = si; let loosed = false; const out = [];
	for(let i = 0; i < n; i++){ out.push({ sign: S[idx] }); idx = (idx + 1) % 12; if(idx === si && !loosed){ idx = (idx + 6) % 12; loosed = true; } }
	return out;
};

test('第 13 段(下标 12)跳到对座 = 解结;其余各段都不是', ()=>{
	const seq = seqFrom(AstroConst.CAPRICORN, 22);
	expect(ZR_LB_INDEX).toBe(12);
	expect(seq[12].sign).toBe(AstroConst.CANCER);
	const lbs = seq.map((_, i)=>zrIsLoosingNode(seq, i)).map((v, i)=>(v ? i : -1)).filter((i)=>i >= 0);
	expect(lbs).toEqual([12]);
});

test('第 6 段顺序里落对座不是解结;再回起始座(第 18 段)照常进入,也不是', ()=>{
	const seq = seqFrom(AstroConst.CAPRICORN, 22);
	expect(seq[6].sign).toBe(AstroConst.CANCER);
	expect(zrIsLoosingNode(seq, 6)).toBe(false);
	expect(seq[18].sign).toBe(AstroConst.CAPRICORN);
	expect(zrIsLoosingNode(seq, 18)).toBe(false);
});

test('不到 13 段(末段被截断)没有解结;第 13 段不在对座(异常序列)也不认', ()=>{
	expect(zrIsLoosingNode(seqFrom(AstroConst.LEO, 12), 11)).toBe(false);
	const odd = seqFrom(AstroConst.LEO, 13); odd[12] = { sign: AstroConst.LEO };
	expect(zrIsLoosingNode(odd, 12)).toBe(false);
	expect(zrIsLoosingNode(null, 12)).toBe(false);
});
