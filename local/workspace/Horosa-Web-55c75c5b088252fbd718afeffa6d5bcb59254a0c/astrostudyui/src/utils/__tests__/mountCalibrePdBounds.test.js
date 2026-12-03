// 挂载缓存口径签名含「主限界」全局开关:关掉界后,两层缓存不再判兼容(此前仍喂带界行的旧主限表)。
// 出厂(开着)不进签名:出厂态签名与此前一样,存量缓存不失效。
import { mountCalibreSignature } from '../mountCalibreSignature';
import { mergeGlobalSetupWrite } from '../globalSetupStore';

beforeEach(()=>{ window.localStorage.clear(); });

it('关掉主限界 → 签名变;再开回 → 回到出厂签名', ()=>{
	const factory = mountCalibreSignature();
	mergeGlobalSetupWrite({ showPdBounds: 1 });
	expect(mountCalibreSignature()).toBe(factory);
	mergeGlobalSetupWrite({ showPdBounds: 0 });
	expect(mountCalibreSignature()).not.toBe(factory);
	mergeGlobalSetupWrite({ showPdBounds: 1 });
	expect(mountCalibreSignature()).toBe(factory);
});
