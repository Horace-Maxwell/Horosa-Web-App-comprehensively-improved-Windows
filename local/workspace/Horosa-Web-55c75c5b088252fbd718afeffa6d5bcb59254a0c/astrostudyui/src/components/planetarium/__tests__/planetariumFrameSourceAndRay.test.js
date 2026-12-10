// 天文馆两条宿主可接的口子:
// ① 播放的逐帧来源可换(浏览器逐帧回调不走、画面改由别的循环驱动时,播放照样走);换来源时取消排在旧来源上的那一帧、从最后一帧接着播
// ② 点选自带世界射线的指针(手柄类)时直接用那条射线,不按屏幕坐标过相机反投影;鼠标 / 触摸照旧反投影
// ③ 不带动画直接切视角:作废还在跑的过渡动画、按新模式重画天空(与带动画的切换同律)
// 场景常量在载入时就要 BABYLON:给一个什么都能 new 的占位,测完撤掉
let playbackControlMethods;
let rendererInteractionMethods;
let rendererViewMethods;
beforeAll(()=>{
	jest.resetModules();
	window.BABYLON = new Proxy({}, {
		get(target, key){
			if(!(key in target)){ target[key] = function Stub(){}; }
			return target[key];
		},
	});
	// eslint-disable-next-line global-require
	playbackControlMethods = require('../babylon/playbackControl').playbackControlMethods;
	// eslint-disable-next-line global-require
	rendererInteractionMethods = require('../babylon/rendererInteraction').rendererInteractionMethods;
	// eslint-disable-next-line global-require
	rendererViewMethods = require('../babylon/rendererView').rendererViewMethods;
});
afterAll(()=>{
	delete window.BABYLON;
	jest.resetModules();
});

describe('播放逐帧来源', ()=>{
	const host = ()=>{
		const h = Object.create(playbackControlMethods);
		h.state = { speed: 0 };
		h.setupPlayback = jest.fn();
		return h;
	};

	test('缺省走浏览器逐帧;换成宿主来源后经它排、经它取消', ()=>{
		const raf = jest.spyOn(window, 'requestAnimationFrame').mockImplementation(()=>7);
		const caf = jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(()=>{});
		const h = host();
		const cb = ()=>{};
		const t1 = h.requestPlaybackFrame(cb);
		expect(raf).toHaveBeenCalledWith(cb);
		h.cancelPlaybackFrame(t1);
		expect(caf).toHaveBeenCalledWith(7);
		const src = { request: jest.fn(()=>'x'), cancel: jest.fn() };
		h.setPlaybackFrameSource(src);
		const t2 = h.requestPlaybackFrame(cb);
		expect(src.request).toHaveBeenCalledWith(cb);
		// 换回浏览器逐帧后,取消仍找排它的那个来源(不会去浏览器那边取消一个它不认识的号)
		h.setPlaybackFrameSource(null);
		h.cancelPlaybackFrame(t2);
		expect(src.cancel).toHaveBeenCalledWith('x');
		expect(caf).toHaveBeenCalledTimes(1);
		raf.mockRestore();
		caf.mockRestore();
	});

	test('只有正在播时换来源才重排(从最后一帧接着播);停着时不动', ()=>{
		const h = host();
		h.setPlaybackFrameSource({ request: ()=>1, cancel: ()=>{} });
		expect(h.setupPlayback).not.toHaveBeenCalled();
		h.playTimer = { src: null, id: 3 };
		h.setPlaybackFrameSource(null);
		expect(h.setupPlayback).toHaveBeenCalledTimes(1);
	});
});

describe('点选射线', ()=>{
	test('给了射线就用它;没给才按屏幕坐标反投影', ()=>{
		window.BABYLON.Matrix.Identity = ()=>({});
		const r = Object.create(rendererInteractionMethods);
		const projected = { origin: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 1 } };
		r.camera = {};
		r.scene = { pointerX: 10, pointerY: 20, createPickingRay: jest.fn(()=>projected) };
		r._pointerDomainPatched = true;
		const own = { origin: { x: 0, y: 1.6, z: 0 }, direction: { x: 1, y: 0, z: 0 } };
		expect(r.pointerRay(own)).toBe(own);
		expect(r.scene.createPickingRay).not.toHaveBeenCalled();
		expect(r.pointerRay(null)).toBe(projected);
		expect(r.scene.createPickingRay).toHaveBeenCalledTimes(1);
	});
});

describe('点选接线', ()=>{
	// eslint-disable-next-line global-require
	const path = require('path');
	// eslint-disable-next-line global-require
	const { readSource } = require('../../../utils/__tests__/helpers/sourceSet');
	const SRC = readSource(path.resolve(__dirname, '..', 'PlanetariumBabylon.js'));
	test('只有手柄类指针(pointerType xr)才取它自带的射线;测距、选最近的星、读天区坐标三处都接上', ()=>{
		expect(SRC).toMatch(/const ownRay = xrPointerRay\(ev, pickInfo\);/);
		expect(SRC).toMatch(/this\.handleMeasureTap\(hit, hitBody, ownRay\);/);
		expect(SRC).toMatch(/const star = this\.pickNearestStar\(ownRay\);/);
		expect(SRC).toMatch(/this\.emitSkyReadout\(ownRay\);/);
	});
	test('手柄类指针的轻点没带射线(换手时补发给上一只手的抬起):直接丢掉,不退回按屏幕坐标反投影', ()=>{
		expect(SRC).toMatch(/if\(ptype === BABYLON\.PointerEventTypes\.POINTERTAP && ev && ev\.pointerType === 'xr' && !ownRay\)\{\s*\n\s*return;/);
	});
});

describe('不带动画切视角', ()=>{
	const renderer = ()=>{
		const r = Object.create(rendererViewMethods);
		const cam = (name)=>({ name, attachControl: jest.fn(), detachControl: jest.fn(), setTarget: jest.fn() });
		r.orbitCamera = cam('orbit');
		r.groundCamera = cam('ground');
		r.transitionCamera = cam('transition');
		r.scene = { activeCamera: null };
		r.setGroundElementsEnabled = jest.fn();
		r.applyLabelVisibility = jest.fn();
		r.applyModeBoundVisibility = jest.fn();
		r.updateSky = jest.fn();
		return r;
	};
	test('作废在跑的过渡、换到目标相机、按新模式重画天空', ()=>{
		const r = renderer();
		const transition = { cancel: jest.fn() };
		r.viewTransition = transition;
		r.viewMode = 'ground';
		r.camera = r.transitionCamera;
		r.lastData = { observer: {} };
		r.setViewMode('orbit', false);
		expect(transition.cancel).toHaveBeenCalled();
		expect(r.viewTransition).toBeNull();
		expect(r.scene.activeCamera).toBe(r.orbitCamera);
		expect(r.updateSky).toHaveBeenCalledWith(r.lastData);
	});
	test('开场还没有数据:不画天空(由首帧数据画,开场行为不变)', ()=>{
		const r = renderer();
		r.setViewMode('orbit', false);
		expect(r.updateSky).not.toHaveBeenCalled();
	});
});

describe('手柄射线认定', ()=>{
	let xrPointerRay;
	beforeAll(()=>{
		// eslint-disable-next-line global-require
		xrPointerRay = require('../babylon/rendererScene').xrPointerRay;
	});
	const ray = { origin: {}, direction: {} };
	test('手柄真拾取(带 aimTransform 或 originMesh):用它的射线', ()=>{
		expect(xrPointerRay({ pointerType: 'xr' }, { ray, aimTransform: {} })).toBe(ray);
		expect(xrPointerRay({ pointerType: 'xr' }, { ray, originMesh: {} })).toBe(ray);
	});
	test('换手补发的空拾取:派发前被按 (0,0) 屏幕坐标补了射线,也不认', ()=>{
		expect(xrPointerRay({ pointerType: 'xr' }, { ray, aimTransform: null, originMesh: null })).toBeNull();
		expect(xrPointerRay({ pointerType: 'xr' }, { ray: null, aimTransform: {} })).toBeNull();
	});
	test('鼠标 / 触摸:一律不给(仍按屏幕坐标反投影)', ()=>{
		expect(xrPointerRay({ pointerType: 'mouse' }, { ray, aimTransform: {} })).toBeNull();
		expect(xrPointerRay(null, { ray, aimTransform: {} })).toBeNull();
	});
});
