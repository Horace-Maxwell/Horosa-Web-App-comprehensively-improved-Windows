// 天文馆三条状态合同(真机可复现):
// ① 只补轨迹 / 只换星表的快路径,缓存存这次请求的原始回包,不存拼接结果(拼接结果里日月行星已被播放推到别的时刻,observer.jd 却是旧的,
//    切页再回来按 observer.jd 判命中、不再校准 → 天体停在播放时的位置,时钟却是命盘时刻)。
// ② 暂停后把 state.time 对齐到暂停帧即清掉「最后一帧时刻」;单步 / 改时间 / 回到命盘 / 换盘先清它
//    (否则「空格暂停 → 单步 → 空格继续」从旧暂停瞬间开播;播放中点「回到命盘」被暂停分支盖回最后一帧)。
// ④ 离散大跳时刻(改时间 / 回到命盘时间 / 跳到给定时刻 / 换盘)先重置行星外推基线、再全量重取(不走按旧数据外推的快速换景)
// ③ 在途期间排着的整场重取,不被后来的「只补行星轨迹」顶掉(和「只补星表」同律)。
import path from 'path';

const { readSource, fnBody } = require('../../../utils/__tests__/helpers/sourceSet');
const SRC = readSource(path.resolve(__dirname, '..', 'PlanetariumBabylon.js'));

describe('天文馆:缓存 / 暂停 / 排队', ()=>{
	test('① 快路径缓存原始回包', ()=>{
		const body = fnBody(SRC, 'finishStateData(payload)');
		expect(body).toBeTruthy();
		expect(body).toMatch(/cachePlanetariumState\(trailsOnly \|\| starsOnly \? payload\.data : data\);/);
		expect((body.match(/cachePlanetariumState\(/g) || []).length).toBe(1);
	});

	test('② 暂停分支对齐 state.time 后清掉最后一帧时刻;改时刻的四处先清', ()=>{
		const setup = fnBody(SRC, 'setupPlayback()');
		expect(setup).toBeTruthy();
		const pause = setup.slice(0, setup.indexOf('this.playbackAnchorMs = nowMs();'));
		const align = pause.indexOf('this.setState({ time: pauseTime');
		const clear = pause.indexOf('this.playbackLastFrameTime = null;');
		expect(align).toBeGreaterThan(-1);
		expect(clear).toBeGreaterThan(align);
		expect(fnBody(SRC, 'jumpNow()')).toMatch(/this\.jumpToTime\(buildObservationTime\(this\.props\.fields\)\);/);
		['jumpToTime(time)', 'stepTime(amount, unit)', 'changeObserverTime(res)'].forEach((sig)=>{
			const b = fnBody(SRC, sig);
			expect([sig, !!b]).toEqual([sig, true]);
			const c = b.indexOf('this.playbackLastFrameTime = null;');
			const st = b.indexOf('this.setState(');
			expect([sig, c > -1 && c < st]).toEqual([sig, true]);
		});
		const upd = fnBody(SRC, 'componentDidUpdate(prevProps, prevState)') || fnBody(SRC, 'componentDidUpdate(prevProps)');
		expect(upd).toBeTruthy();
		expect(upd).toMatch(/if\(prevProps\.fields !== this\.props\.fields\)\{\s*\n\s*const time = buildObservationTime\(this\.props\.fields\);\s*\n\s*this\.playbackLastFrameTime = null;/);
	});

	test('③ 排着的整场重取不被只补星表 / 只补轨迹顶掉', ()=>{
		const body = fnBody(SRC, 'async requestState(options = {})');
		expect(body).toBeTruthy();
		expect(body).toMatch(/const narrow = \(r\)=>isStarOnlyReason\(r\) \|\| r === 'planet-trails';/);
		expect(body).toMatch(/if\(queued && !narrow\(queued\.reason\) && narrow\(opts\.reason\)\)\{\s*\n\s*return;/);
	});
});

describe('天文馆:离散大跳时刻', ()=>{
	test('④ 改时间 / 跳到给定时刻 / 换盘:先重置外推基线,再全量重取', ()=>{
		['jumpToTime(time)', 'changeObserverTime(res)'].forEach((sig)=>{
			const b = fnBody(SRC, sig);
			const r = b.indexOf('this.beginDiscreteJump();');
			const st = b.indexOf('this.setState(');
			expect([sig, r > -1 && r < st]).toEqual([sig, true]);
			expect([sig, /this\.requestState\(\{ requestKind: 'full'/.test(b)]).toEqual([sig, true]);
			expect([sig, /this\.applyFastSceneChange\(/.test(b)]).toEqual([sig, false]);
		});
		const upd = fnBody(SRC, 'componentDidUpdate(prevProps, prevState)') || fnBody(SRC, 'componentDidUpdate(prevProps)');
		expect(upd).toMatch(/this\.playbackLastFrameTime = null;[^\n]*\n\s*this\.beginDiscreteJump\(\);/);
		expect(upd).toMatch(/\(\)=>this\.requestState\(\{ requestKind: 'full', reason: 'fields'/);
		// 播放中跳:停播触发的暂停分支不按旧数据重投影、不另发暂停帧校准;在途的旧时刻校准晚回来丢掉
		const setup = fnBody(SRC, 'setupPlayback()');
		expect(setup).toMatch(/const byJump = !speed && !!this\._pauseByJump;\s*\n\s*this\._pauseByJump = false;/);
		expect(setup).toMatch(/if\(this\.renderer && this\.state\.data && !byJump\)\{\s*\n\s*this\.renderer\.updateProjectedTime\(pauseTime/);
		expect(setup).toMatch(/if\(this\.renderer && this\.state\.data && !byJump\)\{\s*\n\s*this\.requestPlaybackCalibration\(pauseTime/);
		const calib = fnBody(SRC, 'async requestPlaybackCalibration(syncTimeArg, opts)');
		const e0 = calib.indexOf('const epoch = this._jumpEpoch || 0;');
		const aw = calib.indexOf('await fetchPlanetariumState(');
		expect(e0 > -1 && e0 < aw).toBe(true);
		expect(calib).toMatch(/if\(epoch !== \(this\._jumpEpoch \|\| 0\)\)\{\s*\n\s*return;/);
		const scn = fnBody(SRC, 'async requestSceneCalibration(syncTimeArg, reason)');
		expect(scn.indexOf('const epoch = this._jumpEpoch || 0;') > -1 && scn.indexOf('const epoch = this._jumpEpoch || 0;') < scn.indexOf('await fetchPlanetariumState(')).toBe(true);
		expect(scn).toMatch(/if\(epoch !== \(this\._jumpEpoch \|\| 0\) \|\| landSeq !== \(this\._sceneLandSeq \|\| 0\)\)\{\s*\n\s*return;/);
		// 播放中换地点 / 回命盘地点:从最后一帧起、清掉它(否则暂停分支把新时区的时刻盖回旧帧)
		const geo = fnBody(SRC, 'changeObserverGeo(rec)');
		expect(geo).toMatch(/const base = this\.playbackLastFrameTime \|\| this\.state\.time;\s*\n\s*this\.playbackLastFrameTime = null;/);
		const clr = fnBody(SRC, 'clearObserverOverride()');
		expect(clr).toMatch(/let time = this\.playbackLastFrameTime \|\| this\.state\.time;[^\n]*\n\s*this\.playbackLastFrameTime = null;/);
		const reset = fnBody(SRC, 'resetExtrapolationBaseline()');
		expect(reset).toMatch(/this\.renderer\._calibJd = null;/);
		expect(reset).toMatch(/item\.source\._baseLon = undefined; item\.source\._baseLat = undefined;/);
	});
});

describe('天文馆:离散大跳的准备(行为)', ()=>{
	let methods;
	beforeAll(()=>{
		window.BABYLON = new Proxy({}, { get: (t, k)=>(k in t ? t[k] : function Stub(){}) });
		jest.resetModules();
		// eslint-disable-next-line global-require
		methods = require('../babylon/observerControls').observerControlMethods;
	});
	afterAll(()=>{ delete window.BABYLON; });
	test('重置外推基线、作废旧时刻校准与排着的后台全量;只在播放中跳才标「因跳停播」', ()=>{
		jest.useFakeTimers();
		const fired = jest.fn();
		const src = { _baseLon: 10, _baseLat: 1 };
		const me = Object.assign(Object.create(methods), {
			renderer: { _calibJd: 2450000, projectableMeshes: [{ source: src }] },
			state: { speed: 3600 },
			_jumpEpoch: 4,
			reqSeq: 9,
			_pendingForceCalib: { time: 1 },
			_pendingCalib: { bodies: [] },
			backgroundFullTimer: setTimeout(fired, 10),
			pendingFullRequest: { reason: 'background-full' },
			pendingFullRender: { data: {} },
			pendingFlushTimer: setTimeout(fired, 10),
			pendingRequestOptions: { reason: 'observer' },
			_sceneDataSig: { scene: 'F', base: 'F', time: '1' },
		});
		me.beginDiscreteJump();
		jest.advanceTimersByTime(50);
		expect(fired).not.toHaveBeenCalled();
		expect(me.backgroundFullTimer).toBeNull();
		expect(me.pendingFullRequest).toBeNull();
		expect(me.pendingFullRender).toBeNull();
		expect(me.pendingFlushTimer).toBeNull();   // 正要放行的跳前请求作废
		expect(me.pendingRequestOptions).toBeNull();
		expect(me._sceneDataSig.stale).toBe(true);   // 跳的整场落地前,别的回包不许只补 / 只换拼上去
		expect(me._jumpFullPending).toBe(true);   // 跳的整场还没落地(期间换地点不走防抖)
		expect(me.renderer._calibJd).toBeNull();
		expect(src._baseLon).toBeUndefined();
		expect(me._jumpEpoch).toBe(5);
		expect(me.reqSeq).toBe(10);   // 在途的整场请求作废(回包到了只放行排着的下一笔)
		expect(me._pendingForceCalib).toBeNull();
		expect(me._pendingCalib).toBeNull();
		expect(me._pauseByJump).toBe(true);
		me.state.speed = 0;
		me.beginDiscreteJump();
		expect(me._pauseByJump).toBe(false);   // 本来就停着:不会再走暂停分支,不留标记
		jest.useRealTimers();
	});
	test('用户点的跳时刻 / 换盘 / 改时间:全量回包不因刚拖转过而缓上屏', ()=>{
		const flow = require('fs').readFileSync(require('path').resolve(__dirname, '..', 'babylon', 'stateFlow.js'), 'utf8');
		expect(flow).toMatch(/const USER_JUMP_REASONS = new Set\(\['jump', 'fields', 'time-edit'\]\);/);
		expect(flow).toMatch(/if\(requestKind === 'full' && nowMs\(\) - this\.lastInteractionAt < 700 && !USER_JUMP_REASONS\.has\(opts\.reason\) && !this\.pendingRequestOptions\)\{/);
	});
});

describe('缓着的整场回包 / 排队请求 / 播放中单步(行为)', ()=>{
	let flow;
	let play;
	beforeAll(()=>{
		window.BABYLON = new Proxy({}, { get: (t, k)=>(k in t ? t[k] : function Stub(){}) });
		jest.resetModules();
		// eslint-disable-next-line global-require
		flow = require('../babylon/stateFlow').stateFlowMethods;
		// eslint-disable-next-line global-require
		play = require('../babylon/playbackControl').playbackControlMethods;
	});
	afterEach(()=>{ jest.useRealTimers(); });
	afterAll(()=>{ delete window.BABYLON; });

	const sceneMe = (extra)=>Object.assign(Object.create(flow), {
		renderer: { applyPlanetTrails: jest.fn(()=>1), applyStarCatalog: jest.fn(()=>1), updateData: jest.fn(()=>1), updateProjectedTime: jest.fn(()=>0) },
		state: { data: { stage: 1 }, layers: {}, metrics: {}, speed: 0 },
		setState(u, cb){ this.state = { ...this.state, ...(typeof u === 'function' ? u(this.state) : u) }; if(cb){ cb(); } },
		sceneTime(){ return null; }, getEffectiveFields(){ return {}; }, refractionActiveState(){ return null; },
		pushPerfLog(){}, flushPendingRequest(){}, scheduleBackgroundFull(){},
		recalibratePlaybackNow: play.recalibratePlaybackNow, requestPlaybackCalibration(){},
		mountedAt: 0, firstReadyLogged: true,
	}, extra);

	test('取代了没上屏的更早整场回包:不走「只补轨迹」快路径(会拼到旧数据上),整场落这份', ()=>{
		const me = sceneMe();
		me.finishStateData({ data: { stage: 3, trails: [1] }, reason: 'planet-trails', requestKind: 'full', started: 0, supersedes: true });
		expect(me.renderer.applyPlanetTrails).not.toHaveBeenCalled();
		expect(me.renderer.updateData).toHaveBeenCalledTimes(1);
		expect(me.state.data.stage).toBe(3);
		const me2 = sceneMe();
		me2.finishStateData({ data: { stage: 3, trails: [1] }, reason: 'planet-trails', requestKind: 'full', started: 0 });
		expect(me2.renderer.applyPlanetTrails).toHaveBeenCalledTimes(1);
		expect(me2.renderer.updateData).not.toHaveBeenCalled();
	});

	test('整场回包取代缓着的那份;轻量回包不取代', ()=>{
		const body = fnBody(SRC, 'async requestState(options = {})');
		expect(body).toMatch(/payload\.supersedes = !!this\.pendingFullRender && requestKind === 'full';/);
		expect(body).toMatch(/if\(payload\.supersedes\)\{\s*\n\s*this\.pendingFullRender = null;\s*\n\s*if\(this\.pendingRenderTimer\)\{\s*\n\s*clearTimeout\(this\.pendingRenderTimer\);\s*\n\s*this\.pendingRenderTimer = null;\s*\n\s*\}\s*\n\s*\}\s*\n\s*this\.finishStateData\(payload\);/);
	});

	test('放行排着的请求的那一拍空隙里已有别的请求在途并排上:交给排队规则裁决(整场不被窄请求顶掉、整场取代窄请求)', async ()=>{
		jest.useFakeTimers();
		const me = Object.assign(Object.create(flow), { pendingRequestOptions: { reason: 'jump', requestKind: 'full' } });
		me.flushPendingRequest();
		me.requestInFlight = true;   // 空隙里先发出了一笔补轨迹
		me.pendingRequestOptions = { reason: 'star-complete', requestKind: 'full' };   // 又排上一笔补星表
		jest.runAllTimers();
		expect(me.pendingRequestOptions.reason).toBe('jump');   // 跳的整场没丢
		await me.requestState({ reason: 'planet-trails' });
		expect(me.pendingRequestOptions.reason).toBe('jump');   // 窄请求不顶掉整场
	});

	test('排着一种窄请求又来另一种:并成一次整场(留哪个都丢另一个)', async ()=>{
		const me = Object.assign(Object.create(flow), { requestInFlight: true, pendingRequestOptions: null });
		await me.requestState({ reason: 'star-complete' });
		await me.requestState({ reason: 'planet-trails' });
		expect(me.pendingRequestOptions).toEqual(expect.objectContaining({ reason: 'pending-merged', requestKind: 'full' }));
		await me.requestState({ reason: 'planet-trails' });
		expect(me.pendingRequestOptions.reason).toBe('pending-merged');
	});

	test('等着上屏的旧整场回包与排着的后台全量各用各的定时器:排着的那笔照常发出', ()=>{
		jest.useFakeTimers();
		const me = Object.assign(Object.create(flow), { lastInteractionAt: -1e9, requestState: jest.fn(), finishStateData: jest.fn() });
		me.scheduleBackgroundFull({ reason: 'observer' });
		me.pendingFullRender = { data: {} };
		me.schedulePendingFullRender();
		jest.advanceTimersByTime(5000);
		expect(me.finishStateData).toHaveBeenCalledTimes(1);
		expect(me.requestState).toHaveBeenCalledWith(expect.objectContaining({ reason: 'observer' }));
	});

	test('只补轨迹也要同一片天、同一时刻:首载轻量场景 / 跳过时刻还没落地时整场落这份', ()=>{
		const other = sceneMe({ _sceneDataSig: { scene: 'L', base: 'L', time: '1' } });
		other.finishStateData({ data: { stage: 2, trails: [1] }, reason: 'planet-trails', requestKind: 'full', started: 0, sig: { scene: 'F+t', base: 'F', time: '1' } });
		expect(other.renderer.applyPlanetTrails).not.toHaveBeenCalled();
		expect(other.renderer.updateData).toHaveBeenCalledTimes(1);
		const moved = sceneMe({ _sceneDataSig: { scene: 'F', base: 'F', time: '1' } });
		moved.finishStateData({ data: { stage: 2, trails: [1] }, reason: 'planet-trails', requestKind: 'full', started: 0, sig: { scene: 'F+t', base: 'F', time: '2' } });
		expect(moved.renderer.updateData).toHaveBeenCalledTimes(1);
		const same = sceneMe({ _sceneDataSig: { scene: 'F', base: 'F', time: '1' } });
		same.finishStateData({ data: { stage: 2, trails: [1] }, reason: 'planet-trails', requestKind: 'full', started: 0, sig: { scene: 'F+t', base: 'F', time: '1' } });
		expect(same.renderer.applyPlanetTrails).toHaveBeenCalledTimes(1);
		expect(same.renderer.updateData).not.toHaveBeenCalled();
		expect(same._sceneDataSig.scene).toBe('F+t');   // 场景现在带轨迹:之后补星表的回包照样对得上
		const stale = sceneMe({ _sceneDataSig: { stale: true } });
		stale.finishStateData({ data: { stage: 2, trails: [1] }, reason: 'planet-trails', requestKind: 'full', started: 0, sig: { scene: 'F+t', base: 'F', time: '1' } });
		expect(stale.renderer.updateData).toHaveBeenCalledTimes(1);   // 已知过时的场景:整场落
		const cached = sceneMe({ _sceneDataSig: null });
		cached.finishStateData({ data: { stage: 2, trails: [1] }, reason: 'planet-trails', requestKind: 'full', started: 0, sig: { scene: 'F+t', base: 'F', time: '1' } });
		expect(cached.renderer.applyPlanetTrails).toHaveBeenCalledTimes(1);   // 缓存刚上屏(来源不明但一致):照旧只补
	});

	test('等着上屏的旧整场回包:已有更新请求在途时让位(不提前放开在途锁),在途结束后再落', ()=>{
		jest.useFakeTimers();
		const me = Object.assign(Object.create(flow), { lastInteractionAt: -1e9, requestInFlight: true, finishStateData: jest.fn() });
		me.pendingFullRender = { data: {} };
		me.schedulePendingFullRender();
		jest.advanceTimersByTime(5000);
		expect(me.finishStateData).not.toHaveBeenCalled();
		me.requestInFlight = false;
		jest.advanceTimersByTime(5000);
		expect(me.finishStateData).toHaveBeenCalledTimes(1);
	});

	test('排着用户的跳时,后来的别种整场不改掉它的理由(否则跳被拖转延后上屏);已卸掉不发请求', async ()=>{
		const me = Object.assign(Object.create(flow), { requestInFlight: true, pendingRequestOptions: { reason: 'time-edit', requestKind: 'full' } });
		await me.requestState({ reason: 'observer' });
		expect(me.pendingRequestOptions.reason).toBe('time-edit');
		await me.requestState({ reason: 'jump' });
		expect(me.pendingRequestOptions.reason).toBe('jump');
		const gone = Object.assign(Object.create(flow), { _isUnmounted: true, setState: jest.fn() });
		await gone.requestState({ reason: 'pending' });
		expect(gone.setState).not.toHaveBeenCalled();
	});

	test('换观测地点 / 回命盘地点:setState 之前作废在途与缓着的旧地点数据(之后暂停帧按新地点发的校准不受影响)', ()=>{
		for(const sig of ['changeObserverGeo(rec)', 'clearObserverOverride()']){
			const b = fnBody(SRC, sig);
			const at = b.indexOf('this.discardInFlightSceneData();');
			expect(at).toBeGreaterThan(-1);
			expect(at).toBeLessThan(b.indexOf('this.setState('));
		}
		jest.useFakeTimers();
		// eslint-disable-next-line global-require
		const oc = require('../babylon/observerControls').observerControlMethods;
		const fired = jest.fn();
		const me = Object.assign(Object.create(oc), {
			_jumpEpoch: 2, reqSeq: 7, _pendingCalib: { bodies: [] }, _pendingForceCalib: { time: 1 },
			pendingFullRender: { data: {} }, pendingRenderTimer: setTimeout(fired, 10),
			pendingRequestOptions: { reason: 'planet-trails' },
		});
		me.discardInFlightSceneData();
		jest.advanceTimersByTime(50);
		expect(fired).not.toHaveBeenCalled();
		expect(me.pendingFullRender).toBeNull();
		expect(me._jumpEpoch).toBe(3);   // 在途校准作废
		expect(me.reqSeq).toBe(8);   // 在途整场作废
		expect(me._pendingCalib).toBeNull();
		expect(me._pendingForceCalib).toBeNull();   // 排着的强制校准带的是旧时刻 / 旧时区
		expect(me.pendingRequestOptions.reason).toBe('planet-trails');   // 还没发出的不清:发出时才按新地点组参
	});

	test('本地快速换景 / 只校准天象之后,场景标为已知过时', ()=>{
		expect(fnBody(SRC, 'applyFastSceneChange(reason)')).toMatch(/this\._sceneDataSig = STALE_SCENE_SIG;/);
		const scn = fnBody(SRC, 'async requestSceneCalibration(syncTimeArg, reason)');
		expect(scn.indexOf('this._sceneDataSig = STALE_SCENE_SIG;')).toBeGreaterThan(scn.indexOf('this.renderer.updateData(data'));
	});

	test('播放中单步:从画面最后一帧起步,停播的暂停分支不另投影 / 另发校准(只单步自己校准一次)', ()=>{
		const t = (h)=>({ h, clone(){ return t(this.h); }, add(n){ this.h += n; } });
		const me = Object.assign(Object.create(play), {
			playbackLastFrameTime: t(10),
			state: { speed: 3600, time: t(9), data: {} },
			renderer: {},
			discardInFlightSceneData: jest.fn(),
			requestState: jest.fn(),
			setState(u, cb){ this.state = { ...this.state, ...(typeof u === 'function' ? u(this.state) : u) }; if(cb){ cb(); } },
			applyLocalPlaybackFrame: jest.fn(),
			requestPlaybackCalibration: jest.fn(),
		});
		me.stepTime(1, 'hour');
		expect(me.state.time.h).toBe(11);
		expect(me._pauseByJump).toBe(true);
		expect(me.playbackLastFrameTime).toBeNull();
		expect(me.requestPlaybackCalibration).toHaveBeenCalledTimes(1);
		const paused = Object.assign(Object.create(play), {
			playbackLastFrameTime: null,
			state: { speed: 0, time: t(9), data: {} },
			renderer: {},
			discardInFlightSceneData: jest.fn(),
			requestState: jest.fn(),
			requestInFlight: true,
			setState: me.setState,
			applyLocalPlaybackFrame: jest.fn(),
			requestPlaybackCalibration: jest.fn(),
		});
		paused.stepTime(-1, 'hour');
		expect(paused.state.time.h).toBe(8);
		expect(paused._pauseByJump).toBe(false);
		// 单步作废在途 / 缓着的单步前数据;作废掉的是整场就按新时刻补一次
		expect(paused.discardInFlightSceneData).toHaveBeenCalledTimes(1);
		expect(paused.requestState).toHaveBeenCalledWith(expect.objectContaining({ reason: 'step-full', requestKind: 'full' }));
		expect(me.requestState).not.toHaveBeenCalled();   // 没有在途整场:不补
			// 在途的「只校准天象」/ 没落地的跳(失败了也一样)作废后同样要补整场
		for(const flag of ['sceneSyncInFlight', '_jumpFullPending']){
			const x = Object.assign(Object.create(play), {
				playbackLastFrameTime: null, state: { speed: 0, time: t(9), data: {} }, renderer: {},
				discardInFlightSceneData: jest.fn(), requestState: jest.fn(), setState: me.setState,
				applyLocalPlaybackFrame: jest.fn(), requestPlaybackCalibration: jest.fn(), [flag]: true,
			});
			x.stepTime(1, 'day');
			expect(x.requestState).toHaveBeenCalledWith(expect.objectContaining({ reason: 'step-full' }));
		}
	});

	test('缓存上屏与当前不符:等缓存数据提交进 state 再发天象校准(挂载时 setState 是批处理的),期间场景标为已知过时', ()=>{
		const boot = fnBody(SRC, 'bootstrapState()');
		expect(boot).toMatch(/this\.renderCachedState\(cached, stale \? \(\)=>\{[\s\S]*?this\.requestSceneCalibration\(this\.state\.time, 'cache-stale'\);[\s\S]*?\} : undefined\);/);
		expect(boot).toMatch(/if\(stale\)\{\s*\n\s*this\._sceneDataSig = STALE_SCENE_SIG;/);
		const order = [];
		const me = sceneMe({ setState(u, cb){ order.push('commit'); this.state = { ...this.state, ...(typeof u === 'function' ? u(this.state) : u) }; if(cb){ cb(); } } });
		me.renderCachedState({ meta: { renderedCatalogCount: 8404 } }, ()=>order.push('calib:' + !!me.state.data.meta));
		expect(order).toEqual(['commit', 'calib:true']);
	});

	test('放行排队请求:上一笔已弹出、正等下一拍发出时不清掉它,后排上的留到它之后', ()=>{
		jest.useFakeTimers();
		const me = Object.assign(Object.create(flow), { pendingRequestOptions: { reason: 'jump' }, requestState: jest.fn() });
		me.flushPendingRequest();
		me.pendingRequestOptions = { reason: 'star-complete' };
		me.flushPendingRequest();
		jest.runAllTimers();
		expect(me.requestState).toHaveBeenCalledTimes(1);
		expect(me.requestState).toHaveBeenCalledWith(expect.objectContaining({ reason: 'jump' }));
		expect(me.pendingRequestOptions.reason).toBe('star-complete');
	});

	test('播放中整场落地:提交之后按当前帧补校准(首载提交前 data 还是空);有校准在途就等它回来再补;暂停中不另发', ()=>{
		const seen = [];
		const playing = sceneMe({ requestPlaybackCalibration: jest.fn(function(){ seen.push(!!this.state.data); }) });
		playing.state = { ...playing.state, speed: 3600, data: null };
		playing.finishStateData({ data: { stage: 2 }, reason: 'background-full', requestKind: 'full', started: 0 });
		expect(seen).toEqual([true]);   // 发校准时 data 已提交
		expect(playing._jumpFullPending).toBe(false);
		expect(playing._sceneLandSeq).toBe(1);   // 之前发出的「只校准天象」作废
		const busy = sceneMe({ requestPlaybackCalibration: jest.fn(), playbackSyncInFlight: true });
		busy.state.speed = 3600;
		busy.finishStateData({ data: { stage: 2 }, reason: 'background-full', requestKind: 'full', started: 0 });
		expect(busy.requestPlaybackCalibration).not.toHaveBeenCalled();
		expect(busy._recalibAfterFlight).toBe(true);
		const paused = sceneMe({ requestPlaybackCalibration: jest.fn() });
		paused.finishStateData({ data: { stage: 2 }, reason: 'background-full', requestKind: 'full', started: 0 });
		expect(paused.requestPlaybackCalibration).not.toHaveBeenCalled();
	});

	test('暂停中整场落地:数据那一刻与画面时刻对不上(在途期间先播后停)就强制校准到画面时刻;对得上不另发', ()=>{
		const T = (s)=>({ format: (f)=>(f === 'HH:mm:ss' ? s : '2026/12/09'), ad: 1 });
		const now = T('20:00:00');
		const moved = sceneMe({ requestPlaybackCalibration: jest.fn(), sceneTime(){ return now; } });
		moved.finishStateData({ data: { stage: 2 }, reason: 'background-full', requestKind: 'full', started: 0, sig: { scene: 's', base: 'b', time: '2026/12/09|08:00:00|1' } });
		expect(moved.requestPlaybackCalibration).toHaveBeenCalledWith(now, { force: true, displayTime: now });
		const same = sceneMe({ requestPlaybackCalibration: jest.fn(), sceneTime(){ return now; } });
		same.finishStateData({ data: { stage: 2 }, reason: 'background-full', requestKind: 'full', started: 0, sig: { scene: 's', base: 'b', time: '2026/12/09|20:00:00|1' } });
		expect(same.requestPlaybackCalibration).not.toHaveBeenCalled();
		// 只校准天象:投影到画面时刻,回来后按发出那一刻比对
		const scn = fnBody(SRC, 'async requestSceneCalibration(syncTimeArg, reason)');
		expect(scn).toMatch(/updateProjectedTime\(this\.sceneTime\(\), fields\)/);
		expect(scn).toMatch(/this\.recalibratePlaybackNow\(sceneTimeKey\(syncTime\)\);/);
	});

	test('在途校准回来后补发等着的那次;排着的强制校准优先', async ()=>{
		const mk = (extra)=>Object.assign(Object.create(play), {
			state: { data: {}, speed: 3600, time: { clone(){ return this; } } }, _isUnmounted: false, renderer: null,
			getEffectiveFields(){ return {}; }, planetariumExtras(){ return {}; }, sceneTime(){ return 'now'; },
		}, extra);
		const a = mk({ _recalibAfterFlight: true });
		const spy = jest.spyOn(a, 'recalibratePlaybackNow').mockImplementation(()=>{});
		await a.requestPlaybackCalibration('t0').catch(()=>{});
		expect(spy).toHaveBeenCalledTimes(1);
		expect(a._recalibAfterFlight).toBe(false);
	});

	test('只校准天象:发出后已有整场落地则丢掉;还有整场在途时不熄灭提示;缓存是完整星表则之后整场也取完整', ()=>{
		const scn = fnBody(SRC, 'async requestSceneCalibration(syncTimeArg, reason)');
		expect(scn).toMatch(/const busy = !!this\.requestInFlight;[\s\S]*?syncing: busy \? prev\.syncing : false,/);
		expect(scn).toMatch(/cachePlanetariumState\(this\.state\.data\);\s*\n\s*this\.recalibratePlaybackNow\(sceneTimeKey\(syncTime\)\);/);
		const boot = fnBody(SRC, 'bootstrapState()');
		expect(boot).toMatch(/if\(!this\._isUnmounted && !this\.requestInFlight\)\{\s*\n\s*this\.requestSceneCalibration/);
		const me = sceneMe();
		me.renderCachedState({ meta: { renderedCatalogCount: 8404 } });
		expect(me._starsWantFull).toBe(true);
		const lite = sceneMe({ scheduleBackgroundFull: jest.fn() });
		lite.renderCachedState({ meta: { renderedCatalogCount: 800 } });
		expect(lite.scheduleBackgroundFull).toHaveBeenCalledTimes(1);   // 亮集照旧后台补全
	});

	test('跳的整场还没落地时换地点:立即整场重取(不走防抖的后台全量)', ()=>{
		const mk = (pending)=>Object.assign(Object.create(play), {
			renderer: { updateProjectedTime: ()=>0 }, state: { data: {}, metrics: {} }, _jumpFullPending: pending,
			sceneTime(){ return null; }, getEffectiveFields(){ return {}; }, setState(){},
			requestState: jest.fn(), scheduleBackgroundFull: jest.fn(),
		});
		const a = mk(true);
		a.applyFastSceneChange('observer');
		expect(a.requestState).toHaveBeenCalledWith(expect.objectContaining({ reason: 'jump', requestKind: 'full' }));
		expect(a.scheduleBackgroundFull).not.toHaveBeenCalled();
		const b = mk(false);
		b.applyFastSceneChange('observer');
		expect(b.scheduleBackgroundFull).toHaveBeenCalledTimes(1);
		expect(b.requestState).not.toHaveBeenCalled();
	});

	test('「因跳停播」只管紧接着那一次暂停:开播即作废,setupPlayback 每次先取出清掉', ()=>{
		const me = Object.assign(Object.create(play), { _pauseByJump: true, state: { speed: 0 }, setState(){} });
		me.changeSpeed(3600);
		expect(me._pauseByJump).toBe(false);
		const setup = fnBody(SRC, 'setupPlayback()');
		expect(setup).toMatch(/const byJump = !speed && !!this\._pauseByJump;\s*\n\s*this\._pauseByJump = false;\s*\n\s*if\(!speed\)\{/);
	});
});
