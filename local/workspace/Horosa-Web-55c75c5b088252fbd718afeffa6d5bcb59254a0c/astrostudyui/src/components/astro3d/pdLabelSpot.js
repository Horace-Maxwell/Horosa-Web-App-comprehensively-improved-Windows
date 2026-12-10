// 主限天球 · 圈名标注落点:圈上候选位置里挑离本盘各点最远的一处。
// 圈名(黄道 / 天赤道)原先钉在固定经度,本盘恰有星点 / 相位点落在那里时字叠在一起(「黄道」压「福点」读成「黄福点」)。
// 默认位置够空就照旧(零回归),不够空才换到最空的候选处;纯函数,不碰场景。
import { unitOf } from './pdSphereMath';

const DEG = Math.PI / 180;

/** 两单位向量夹角(°) */
function angleBetween(a, b){
	const d = a.x * b.x + a.y * b.y + a.z * b.z;
	return Math.acos(Math.max(-1, Math.min(1, d))) / DEG;
}

// 界 / 映点虚点恒隐(没有显示开关,只在选中涉及它的行时临时显影),不算障碍;相位点有开关且默认开,算
const HIDDEN_POINT_KINDS = new Set(['term', 'antiscia']);

/** 有限数值才算(null / 空串 / 非数一律不算 —— Number(null) 是 0,会凭空造出一个春分点处的障碍) */
function finiteNum(v){
	if(v === null || v === undefined || v === ''){ return null; }
	const n = Number(v);
	return Number.isFinite(n) ? n : null;
}

/** 本盘各点在天球上的单位向量:画点用的位置(ra/decl)与选中时黄道系标记的位置(raZ/declZ)都算 */
export function pointObstacles(points){
	const out = [];
	Object.keys(points || {}).forEach((k)=>{
		const p = points[k];
		if(!p || HIDDEN_POINT_KINDS.has(p.kind)){ return; }
		const ra = finiteNum(p.ra);
		const decl = finiteNum(p.decl);
		if(ra !== null && decl !== null){ out.push(unitOf(ra, decl)); }
		const raZ = finiteNum(p.raZ);
		const declZ = finiteNum(p.declZ);
		if(raZ !== null && declZ !== null){ out.push(unitOf(raZ, declZ)); }
	});
	return out;
}

/** 候选落点(°,沿圈的参数:黄道为黄经、天赤道为赤经):整 30° 加 10 / 20,避开 30° 刻度与刻度中点的星座字 */
export const LABEL_SPOT_CANDIDATES = (()=>{
	const out = [];
	for(let k = 0; k < 12; k += 1){ out.push(k * 30 + 10, k * 30 + 20); }
	return out;
})();

/** 至少空出这么多度才算够空(圈名两字宽约 6°,再留余量) */
export const LABEL_SPOT_CLEAR = 12;

/**
 * 挑圈名落点。toVec(参数°)→ 该处单位向量;obstacles 为要避开的单位向量。
 * 默认处(prefer)离最近障碍 ≥ clear 就用默认;否则取「离最近障碍最远」的候选(同分取先出现的)。
 */
export function pickLabelSpot(toVec, obstacles, prefer, clear = LABEL_SPOT_CLEAR, candidates = LABEL_SPOT_CANDIDATES){
	const obs = Array.isArray(obstacles) ? obstacles : [];
	if(!obs.length){ return prefer; }
	const gap = (deg)=>{
		const v = toVec(deg);
		let m = 180;
		obs.forEach((o)=>{ m = Math.min(m, angleBetween(v, o)); });
		return m;
	};
	if(gap(prefer) >= clear){ return prefer; }
	let best = prefer;
	let bestGap = gap(prefer);
	candidates.forEach((deg)=>{
		const g = gap(deg);
		if(g > bestGap + 1e-9){ best = deg; bestGap = g; }
	});
	return best;
}
