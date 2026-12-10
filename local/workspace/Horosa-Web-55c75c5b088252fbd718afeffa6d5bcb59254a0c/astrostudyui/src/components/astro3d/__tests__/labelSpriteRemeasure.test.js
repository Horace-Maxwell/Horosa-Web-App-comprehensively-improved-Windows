// 字体到位后重画要重新量:建 sprite 时若占星字形字体还没到,墨迹框是兜底字体量的;
// 换成真字形后画布须按新墨迹框换尺寸、原点右移,sprite 只改宽(保持高与宿主乘上去的倍数),视距补偿基准同步。
jest.mock('three', ()=>{
	class Vec{ constructor(){ this.x = 1; this.y = 1; this.z = 1; } set(x, y, z){ this.x = x; this.y = y; this.z = z; return this; } }
	class CanvasTexture{ constructor(c){ this.image = c; this.dispose = jest.fn(); } }
	class SpriteMaterial{ constructor(o){ Object.assign(this, o); } addEventListener(){} }
	class Sprite{ constructor(m){ this.material = m; this.scale = new Vec(); this.userData = {}; } }
	return { CanvasTexture, SpriteMaterial, Sprite, SRGBColorSpace: 'srgb' };
});

const metricsNow = { real: false };
class FakeCtx{
	constructor(){ this.draws = []; this.font = ''; }
	measureText(){
		// 兜底字体:advance 60、墨迹不溢出;真字形:advance≈0、墨迹向左溢出 40、向右 50
		return metricsNow.real
			? { width: 0, actualBoundingBoxLeft: 40, actualBoundingBoxRight: 50 }
			: { width: 60, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 60 };
	}
	clearRect(){}
	fillText(t, x){ this.draws.push(x); }
}

let origGetContext;
beforeAll(()=>{
	origGetContext = HTMLCanvasElement.prototype.getContext;
	const ctxs = new WeakMap();
	HTMLCanvasElement.prototype.getContext = function(){ if(!ctxs.has(this)){ ctxs.set(this, new FakeCtx()); } return ctxs.get(this); };
	// 模块加载时会去载字体;jsdom 没有 FontFace,走「无字体 API」分支即可
});
afterAll(()=>{ HTMLCanvasElement.prototype.getContext = origGetContext; });

test('字体到位后重画:按真字形墨迹框换画布尺寸、原点右移、sprite 只改宽、视距补偿基准同步', ()=>{
	const { makeTextSprite, repaintTextSprites } = require('../labelSprite');
	const sprite = makeTextSprite('e', { worldSize: 10, fontFamily: 'ywastrochart' });
	const canvas = sprite.material.map.image;
	const ctx = canvas.getContext('2d');
	expect(canvas.width).toBe(60 + 8);                // 兜底字体:墨迹 60 + 两侧各 4
	expect(ctx.draws[ctx.draws.length - 1]).toBe(4);   // 原点 = pad
	// 宿主(主限天球球心档)乘过视距补偿
	sprite.userData.__vsBase = { x: sprite.scale.x, y: sprite.scale.y };
	sprite.scale.set(sprite.scale.x * 0.4, sprite.scale.y * 0.4, 1);

	metricsNow.real = true;
	repaintTextSprites();
	expect(canvas.width).toBe(90 + 8);                // 真字形墨迹 40 + 50
	expect(ctx.draws[ctx.draws.length - 1]).toBe(4 + 40);   // 原点右移到最左墨迹之右
	expect(sprite.material.map.dispose).toHaveBeenCalledTimes(1);
	const aspect = canvas.width / canvas.height;
	expect(sprite.scale.y).toBeCloseTo(10 * 0.4, 9);   // 高与倍数不变
	expect(sprite.scale.x).toBeCloseTo(10 * 0.4 * aspect, 9);
	expect(sprite.userData.__vsBase.x).toBeCloseTo(10 * aspect, 9);

	// 尺寸不变时只重画、不换纹理
	repaintTextSprites();
	expect(sprite.material.map.dispose).toHaveBeenCalledTimes(1);
});
