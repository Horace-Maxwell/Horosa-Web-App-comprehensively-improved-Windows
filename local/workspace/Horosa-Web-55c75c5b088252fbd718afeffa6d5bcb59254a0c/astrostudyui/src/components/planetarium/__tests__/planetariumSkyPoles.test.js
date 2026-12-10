// 天球壳两极:天空贴图最上 / 最下一行在球面上收成天顶 / 天底一点,辉光与暗角随方位变 → 抬头看天顶有一道亮暗分界线。
// 画完天空后每极取几行的平均色、从极点纯色渐变回原样(极点四周各方位同色)。
import path from 'path';

let paintSkySurface;
let SKY_POLE_SEAL;
beforeAll(()=>{
	// eslint-disable-next-line global-require
	window.BABYLON = require(path.resolve(__dirname, '../../../../node_modules/babylonjs/babylon.max.js'));
	// eslint-disable-next-line global-require
	({ paintSkySurface, SKY_POLE_SEAL } = require('../babylon/textures'));
});

function fakeCtx(width, height){
	const fills = [];
	const reads = [];
	let current = null;
	const ctx = {
		clearRect(){},
		createLinearGradient(x0, y0, x1, y1){ const g = { x0, y0, x1, y1, stops: [], addColorStop(o, c){ this.stops.push([o, c]); } }; return g; },
		createRadialGradient(){ return { addColorStop(){} }; },
		set fillStyle(v){ current = v; },
		get fillStyle(){ return current; },
		fillRect(x, y, w, h){ fills.push({ style: current, x, y, w, h }); },
		// 左半边红、右半边蓝:平均色应是两者之中
		getImageData(x, y, w, h){
			reads.push({ x, y, w, h });
			const data = new Uint8ClampedArray(w * h * 4);
			for(let r = 0; r < h; r += 1){
				for(let c = 0; c < w; c += 1){
					const i = (r * w + c) * 4;
					const left = c < w / 2;
					data[i] = left ? 200 : 0; data[i + 1] = 10; data[i + 2] = left ? 0 : 100; data[i + 3] = 255;
				}
			}
			return { data };
		},
	};
	return { ctx, fills, reads };
}

test('两极各盖一道从极点纯色(那几行的平均色)渐变到透明的带,带高 = 贴图高 × SKY_POLE_SEAL', ()=>{
	const W = 1024;
	const H = 512;
	const { ctx, fills, reads } = fakeCtx(W, H);
	paintSkySurface(ctx, W, H, {});
	const band = Math.round(H * SKY_POLE_SEAL);
	const last2 = fills.slice(-2);
	// 最后两笔:顶极、底极,整宽
	expect(last2[0]).toMatchObject({ x: 0, y: 0, w: W, h: band });
	expect(last2[1]).toMatchObject({ x: 0, y: H - band, w: W, h: band });
	const top = last2[0].style;
	expect(top.y0).toBe(0);
	expect(top.y1).toBe(band);
	expect(top.stops[0]).toEqual([0, 'rgba(100, 10, 50, 1)']);   // 红蓝各半的平均
	expect(top.stops[1]).toEqual([1, 'rgba(100, 10, 50, 0)']);
	const bottom = last2[1].style;
	expect(bottom.y0).toBe(H);
	expect(bottom.y1).toBe(H - band);
	// 取样只读两极那几行(整宽)
	expect(reads.every((r)=>r.x === 0 && r.w === W && (r.y === 0 || r.y + r.h === H))).toBe(true);
});

test('画布读不出像素(受限环境)时照常画完、不抛', ()=>{
	const { ctx, fills } = fakeCtx(64, 32);
	ctx.getImageData = ()=>{ throw new Error('tainted'); };
	expect(()=>paintSkySurface(ctx, 64, 32, {})).not.toThrow();
	expect(fills.length).toBeGreaterThan(0);
});

test('地平辉光环平躺在地平上(不立起来横穿天顶)', ()=>{
	// 真 Babylon 的圆环:不转时绕竖轴平躺,所有顶点高度都在环粗细以内
	const B = window.BABYLON;
	const scene = new B.Scene(new B.NullEngine());
	const ring = B.MeshBuilder.CreateTorus('t', { diameter: 1520, thickness: 10, tessellation: 48 }, scene);
	const pos = ring.getVerticesData(B.VertexBuffer.PositionKind);
	let maxY = 0;
	for(let i = 1; i < pos.length; i += 3){ maxY = Math.max(maxY, Math.abs(pos[i])); }
	expect(maxY).toBeLessThanOrEqual(5 + 1e-6);
	scene.dispose();
	// eslint-disable-next-line global-require
	const src = require('fs').readFileSync(path.join(__dirname, '../babylon/rendererScene.js'), 'utf8');
	const block = src.slice(src.indexOf("CreateTorus('horizon-glow'"), src.indexOf('this.horizonGlow = horizonGlow;'));
	expect(block).toMatch(/CreateTorus\('horizon-glow'/);
	expect(block).not.toMatch(/horizonGlow\.rotation/);
});
