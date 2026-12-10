// 天文馆地表视角的「脚下」:地面全景只铺到地平下 72°,低头看正下方曾露出一圈天空。
// 补地碟(真 Babylon NullEngine 实跑):挂在全景下面随它显隐 / 平移 / 释放,从地平下 62° 起渐显、
// 盖过全景下沿直到天底;贴全景照片里近处地面的一块、同一套染色;放在名牌组最先画(全景的绘制先后不动);
// 天体沉到地面以下时名牌跟着藏。
import fs from 'fs';
import path from 'path';

let B;
let sceneMethods;
let starMethods;
let sky;
beforeAll(()=>{
	// eslint-disable-next-line global-require
	B = require(path.resolve(__dirname, '../../../../node_modules/babylonjs/babylon.max.js'));
	window.BABYLON = B;
	jest.resetModules();
	// eslint-disable-next-line global-require
	sceneMethods = require('../babylon/rendererScene').rendererSceneMethods;
	// eslint-disable-next-line global-require
	starMethods = require('../babylon/rendererStars').rendererStarMethods;
	// eslint-disable-next-line global-require
	sky = require('../babylon/skyMath');
});

const altOf = (x, y, z)=>Math.asin(y / Math.sqrt(x * x + y * y + z * z)) * 180 / Math.PI;

function buildCap(){
	const scene = new B.Scene(new B.NullEngine());
	const parent = new B.Mesh('pano', scene);
	const pm = new B.StandardMaterial('pm', scene);
	pm.diffuseColor = new B.Color3(0.3, 0.31, 0.32);
	pm.emissiveColor = new B.Color3(0.3, 0.31, 0.32);
	pm.diffuseTexture = new B.Texture('data:x', scene);
	parent.material = pm;
	const ctx = { scene };
	ctx.shareNadirTexture = sceneMethods.shareNadirTexture;
	const cap = sceneMethods.createNadirCap.call(ctx, parent, 742);
	return { scene, parent, cap, pm };
}

test('补地碟挂在全景下面、放在名牌组且组内最先画、全景的绘制先后不动、不挡点选', ()=>{
	const { parent, cap } = buildCap();
	expect(cap.parent).toBe(parent);
	expect(cap.renderingGroupId).toBe(2);
	expect(cap.alphaIndex).toBe(0);
	// 全景保持默认先后(按距离与同组其它透明件排:远处的光晕先画、被地面盖住)
	const src = fs.readFileSync(path.join(__dirname, '../babylon/rendererScene.js'), 'utf8');
	expect(src).not.toMatch(/mesh\.alphaIndex = HORIZON_ALPHA_INDEX/);
	expect(cap.isPickable).toBe(false);
	expect(cap.hasVertexAlpha).toBe(true);
	expect(cap.material.disableDepthTest).toBe(true);
	expect(cap.material.disableDepthWrite).toBe(true);
	expect(cap.material.backFaceCulling).toBe(false);
});

test('从地平下 62° 起渐显、到 74° 已不透明(盖过全景下沿 -72°)、一直铺到天底', ()=>{
	const { cap } = buildCap();
	const pos = cap.getVerticesData(B.VertexBuffer.PositionKind);
	const col = cap.getVerticesData(B.VertexBuffer.ColorKind);
	let minAlt = 0;
	let maxAlt = -90;
	for(let i = 0; i < pos.length / 3; i += 1){
		const alt = altOf(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
		const a = col[i * 4 + 3];
		minAlt = Math.min(minAlt, alt);
		maxAlt = Math.max(maxAlt, alt);
		if(alt <= sky.NADIR_SOLID_FROM - 1e-6){
			expect(a).toBeCloseTo(1, 6);
		}
		if(alt >= sky.NADIR_FADE_TOP - 1e-6){
			expect(a).toBeCloseTo(0, 6);   // 上沿透明:与全景之间没有硬边
		}
	}
	expect(minAlt).toBeLessThan(-89.9);
	expect(maxAlt).toBeCloseTo(sky.NADIR_FADE_TOP, 4);
	// 全景下沿 -72° 处已基本不透明(全景到此为止,补地要接得住)
	expect(sky.NADIR_SOLID_FROM).toBeLessThan(-72);
	expect(sky.NADIR_FADE_TOP).toBeGreaterThan(-72);
});

test('全景释放时补地碟一并释放;显隐跟着全景', ()=>{
	const { parent, cap } = buildCap();
	parent.setEnabled(false);
	expect(cap.isEnabled()).toBe(false);
	parent.setEnabled(true);
	expect(cap.isEnabled()).toBe(true);
	parent.dispose(false, true);
	expect(cap.isDisposed()).toBe(true);
});

test('补地与全景共用一张照片、同一套染色;贴图坐标取照片近处地面的一块、不越出照片', ()=>{
	const { cap, pm } = buildCap();
	expect(cap.material.diffuseTexture).toBe(pm.diffuseTexture);
	expect(cap.material.emissiveTexture).toBe(pm.diffuseTexture);
	expect(cap.material.diffuseColor.equals(pm.diffuseColor)).toBe(true);
	expect(cap.material.emissiveColor.equals(pm.emissiveColor)).toBe(true);
	const uv = cap.getVerticesData(B.VertexBuffer.UVKind);
	for(let i = 0; i < uv.length; i += 2){
		expect(uv[i]).toBeGreaterThanOrEqual(sky.NADIR_PATCH.u - sky.NADIR_PATCH.du - 1e-6);
		expect(uv[i]).toBeLessThanOrEqual(sky.NADIR_PATCH.u + sky.NADIR_PATCH.du + 1e-6);
		expect(uv[i + 1]).toBeGreaterThan(0.5);   // 照片下半截 = 地面(地平线约在 0.37)
		expect(uv[i + 1]).toBeLessThan(1);
	}
	// 全景换贴图、配色切换时补地同步
	const scene = fs.readFileSync(path.join(__dirname, '../babylon/rendererScene.js'), 'utf8');
	expect(scene).toMatch(/if\(this\.nadirCap\)\{ this\.shareNadirTexture\(this\.nadirCap\.material, tex\); \}/);
	const proj = fs.readFileSync(path.join(__dirname, '../babylon/rendererProjection.js'), 'utf8');
	expect(proj).toMatch(/this\.nadirCap\.material\.emissiveColor = new BABYLON\.Color3\(p\.panorama\[0\], p\.panorama\[1\], p\.panorama\[2\]\)/);
});

describe('天体沉到地面以下:名牌跟着藏(只在地表视角且开着地面时)', ()=>{
	const label = (y)=>{
		const m = { metadata: { labelKind: 'body', bodyMesh: { getAbsolutePosition: ()=>({ y }) } }, setEnabled: jest.fn() };
		return m;
	};
	const run = (ctx, meshes)=>starMethods.applyLabelVisibility.call({ camera: { radius: 500 }, scene: { meshes }, ...ctx });
	test('地面开:地平以下的藏、以上的照常显示', ()=>{
		const below = label(-40);
		const above = label(40);
		run({ viewMode: 'ground', layers: { ground: true } }, [below, above]);
		expect(below.setEnabled).toHaveBeenLastCalledWith(false);
		expect(above.setEnabled).toHaveBeenLastCalledWith(true);
	});
	test('地面关(看得见地平以下的天):照常显示', ()=>{
		const below = label(-40);
		run({ viewMode: 'ground', layers: { ground: false } }, [below]);
		expect(below.setEnabled).toHaveBeenLastCalledWith(true);
	});
	test('天外视角:仍按距离判(原逻辑不变)', ()=>{
		const below = label(-40);
		starMethods.applyLabelVisibility.call({ viewMode: 'orbit', layers: { ground: true }, camera: { radius: 2000 }, scene: { meshes: [below] } });
		expect(below.setEnabled).toHaveBeenLastCalledWith(false);
		starMethods.applyLabelVisibility.call({ viewMode: 'orbit', layers: { ground: true }, camera: { radius: 600 }, scene: { meshes: [below] } });
		expect(below.setEnabled).toHaveBeenLastCalledWith(true);
	});
	test('没挂天体网格的名牌(如脚下的地球标)不受影响', ()=>{
		const bare = { metadata: { labelKind: 'body' }, setEnabled: jest.fn() };
		run({ viewMode: 'ground', layers: { ground: true } }, [bare]);
		expect(bare.setEnabled).toHaveBeenLastCalledWith(true);
	});
	test('星座 / 宿 / 星官 / 宫位 / 星名 / 三垣 / 天极名牌在地平以下且开着地面时藏(只动 isVisible,不碰图层开关管的 enabled);网格度数不藏', ()=>{
		const mk = (kind, y)=>({ metadata: { labelKind: kind }, isVisible: true, getAbsolutePosition: ()=>({ y }), setEnabled: jest.fn() });
		const kinds = ['zodiacSector', 'su28Sector', 'su28GridName', 'xingguan', 'houseSector', 'starName', 'enclosure', 'pole'];
		const below = kinds.map((k)=>mk(k, -30));
		const above = kinds.map((k)=>mk(k, 30));
		const grid = mk('gridCoord', -30);
		run({ viewMode: 'ground', layers: { ground: true } }, [...below, ...above, grid]);
		below.forEach((m)=>{ expect(m.isVisible).toBe(false); expect(m.setEnabled).not.toHaveBeenCalled(); });
		above.forEach((m)=>{ expect(m.isVisible).toBe(true); });
		expect(grid.isVisible).toBe(true);
		// 关掉地面:放回来
		run({ viewMode: 'ground', layers: { ground: false } }, below);
		below.forEach((m)=>{ expect(m.isVisible).toBe(true); });
		// 天外视角:不藏
		const b2 = mk('zodiacSector', -30);
		starMethods.applyLabelVisibility.call({ viewMode: 'orbit', layers: { ground: true }, camera: { radius: 500 }, scene: { meshes: [b2] } });
		expect(b2.isVisible).toBe(true);
	});
	test('天极的圆点 / 光晕 / 十字线 / 名牌按圆点的位置一起藏(十字线网格自身位置在原点,不能拿它判)', ()=>{
		const marker = { getAbsolutePosition: ()=>({ y: -500 }) };
		const part = (kind)=>({ metadata: { poleId: 'scp', groundAnchor: marker, ...(kind ? { labelKind: kind } : {}) }, isVisible: true, getAbsolutePosition: ()=>({ y: 0 }), setEnabled: jest.fn() });
		const parts = [part(), part(), part(), part('pole')];
		run({ viewMode: 'ground', layers: { ground: true } }, parts);
		parts.forEach((m)=>{ expect(m.isVisible).toBe(false); expect(m.setEnabled).not.toHaveBeenCalled(); });
		run({ viewMode: 'ground', layers: { ground: false } }, parts);
		parts.forEach((m)=>{ expect(m.isVisible).toBe(true); });
		// 源码:天极各部件都挂上圆点做判据
		const src = fs.readFileSync(path.join(__dirname, '../babylon/rendererGrids.js'), 'utf8');
		expect(src.match(/groundAnchor: marker/g).length).toBe(6);
		// 岁差圈上的北天极小点同样挂上(南半球观测时它在地平以下)
		expect(src).toMatch(/CreateSphere\('precession-ncp-mark'[\s\S]{0,400}marker\.metadata = \{ groundAnchor: marker \}/);
	});
	test('天体名牌都带上了所标天体的网格', ()=>{
		const src = fs.readFileSync(path.join(__dirname, '../babylon/rendererStars.js'), 'utf8');
		expect(src).toMatch(/label\.metadata = \{ labelKind: 'body', bodyMesh: mesh \}/);
	});
});
