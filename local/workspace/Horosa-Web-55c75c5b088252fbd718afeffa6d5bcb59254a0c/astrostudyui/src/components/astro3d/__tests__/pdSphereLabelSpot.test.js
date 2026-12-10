// 主限天球圈名落点:默认处够空照旧;本盘有点落在默认处就挪到圈上最空的候选处;两分点 / 东西点也避开
import fs from 'fs';
import path from 'path';
import { pickLabelSpot, pointObstacles, LABEL_SPOT_CANDIDATES, LABEL_SPOT_CLEAR } from '../pdLabelSpot';
import { unitOf } from '../pdSphereMath';

const onEquator = (deg)=>unitOf(deg, 0);
const minGap = (deg, obs)=>Math.min(...obs.map((o)=>{
	const v = onEquator(deg);
	return Math.acos(Math.max(-1, Math.min(1, v.x * o.x + v.y * o.y + v.z * o.z))) * 180 / Math.PI;
}));

test('没有障碍 / 默认处够空:照旧用默认处(零回归)', ()=>{
	expect(pickLabelSpot(onEquator, [], 100)).toBe(100);
	expect(pickLabelSpot(onEquator, [unitOf(100 + LABEL_SPOT_CLEAR + 1, 0)], 100)).toBe(100);
});

test('默认处有点:挪到离最近点最远的候选处,且比默认处空', ()=>{
	const obs = [unitOf(101, 0), unitOf(250, 2), unitOf(10, -1)];
	const got = pickLabelSpot(onEquator, obs, 100);
	expect(got).not.toBe(100);
	expect(LABEL_SPOT_CANDIDATES).toContain(got);
	expect(minGap(got, obs)).toBeGreaterThan(minGap(100, obs));
	// 是所有候选里最空的
	LABEL_SPOT_CANDIDATES.forEach((c)=>{ expect(minGap(got, obs)).toBeGreaterThanOrEqual(minGap(c, obs) - 1e-9); });
});

test('候选不落在 30° 刻度与刻度中点的星座字上', ()=>{
	LABEL_SPOT_CANDIDATES.forEach((c)=>{
		const m = ((c % 30) + 30) % 30;
		expect(m === 10 || m === 20).toBe(true);
	});
});

test('本盘各点:黄道系与世俗系位置都算,缺值的跳过', ()=>{
	const obs = pointObstacles({
		Sun: { ra: 10, decl: 5, raZ: 12, declZ: 4 },
		Pars: { ra: 200, decl: -3 },
		Bad: { ra: 'x' },
		Nil: null,
		NullRa: { ra: null, decl: null },          // Number(null) 是 0:不能当成春分点处的一个点
		EmptyRa: { ra: '', decl: '' },
		Term: { kind: 'term', ra: 50, decl: 1 },   // 界 / 映点恒隐,不算
		Anti: { kind: 'antiscia', ra: 60, decl: 1 },
		Asp: { kind: 'aspect', ra: 70, decl: 1 },  // 相位点有开关、默认开,算
	});
	expect(obs).toHaveLength(4);
	expect(pointObstacles(null)).toEqual([]);
});

test('黄道 / 天赤道圈名都按本盘挑落点(黄道另避两分点;天赤道另避两分点与东西点)', ()=>{
	const src = fs.readFileSync(path.join(__dirname, '../pdSphere/frames.js'), 'utf8');
	expect(src).toMatch(/const eclLam = pickLabelSpot\(eclUnit, \[\s*\.\.\.pointObstacles\(this\.res && this\.res\.points\),\s*eclUnit\(0\), eclUnit\(180\),\s*\], 100\);/);
	expect(src).toMatch(/const nlp = eclPoint\(eclLam, R \* 1\.05\);/);
	expect(src).toMatch(/eqObstacles\.push\(unitOf\(armc \+ 90, 0\), unitOf\(armc - 90, 0\)\)/);
	expect(src).toMatch(/const eqp = sph\(eqRa, 0, this\.radius \* 1\.05\);/);
	expect(src).not.toMatch(/eclPoint\(100, R \* 1\.05\)/);
});
