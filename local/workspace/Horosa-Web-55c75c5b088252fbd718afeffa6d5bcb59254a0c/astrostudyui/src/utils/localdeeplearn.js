import ev10000 from '../data/deeplearn/10000.json';
import { safeLocalStorageSet, readUserDataJson } from '../utils/safeStorage';
import ev20000 from '../data/deeplearn/20000.json';
import ev30000 from '../data/deeplearn/30000.json';
import ev40000 from '../data/deeplearn/40000.json';

const LocalDeepLearnKey = 'HorosaLocalDeepLearn';
// 命主实况(问卷)保存后广播:AI 分析页的挂载预览据此重读(subjectFacts 订阅)
export const FATE_EVENTS_CHANGED_EVENT = 'horosa:subject-facts-changed';

const DefaultEvents = {
    Evt10000: ev10000,
    Evt20000: ev20000,
    Evt30000: ev30000,
    Evt40000: ev40000,
};

// 问卷四组(与问卷抽屉的四个页签同序同名;题目与缺省值取各组 JSON)
export const FATE_EVENT_GROUPS = [
    { id: '10000', title: '六亲', events: ev10000 },
    { id: '20000', title: '富贵程度', events: ev20000 },
    { id: '30000', title: '职业', events: ev30000 },
    { id: '40000', title: '死亡方式', events: ev40000 },
];

function cloneObj(obj){
    return JSON.parse(JSON.stringify(obj));
}

// 存法版本:2 = 每题三态,没答的(不详)不落键。
// 旧存法(没有 v)的问卷每题都带缺省值(是非题缺省「否」、年龄题缺省 100),「答了否」与「没动过」分不出 ——
// 读旧存法时把缺省值一律当「不详」(是非题只认「是」、数值题只认不等于缺省的),免得没填的题被当成「已知为否」进验证统计。
// (「已知为否」与「没有资料」必须分开,否则统计无效。)
export const FATE_FORMAT_VERSION = 2;
const isBlank = (v)=>v === undefined || v === null || v === '';
// 没有版本号 = 旧存法;版本号 ≥ 2 都按三态读(将来的新版本不会被误当旧档)
const isLegacy = (rec)=>!(Number(rec && rec.v) >= FATE_FORMAT_VERSION);

function buildDefaultVals(evtMap){
    const vals = {};
    if(!evtMap){
        return vals;
    }
    Object.keys(evtMap).forEach((key)=>{ vals[key] = null; });   // 新问卷每题都是「不详」
    return vals;
}

// 一题存下的值 → 界面上的值(null = 不详)
function answerOf(cfg, raw, legacy){
    if(isBlank(raw)){ return null; }
    const n = Number(raw);
    if(!Number.isFinite(n)){ return null; }
    if(legacy){
        const def = Number(cfg && cfg.defval !== undefined ? cfg.defval : 0);
        if(cfg && cfg.type === 0){ return n === 1 ? 1 : null; }
        return n === def ? null : n;
    }
    return n;
}

function mergeVals(evtMap, vals, legacy){
    const res = {};
    if(!evtMap){
        return res;
    }
    Object.keys(evtMap).forEach((key)=>{ res[key] = answerOf(evtMap[key], vals ? vals[key] : undefined, legacy); });
    return res;
}

// 读端单源 readUserDataJson:坏数据先留档(留不成就不让之后的写盖掉原串),再当空
function readLocalStore(){
    return { ...readUserDataJson(LocalDeepLearnKey, {}) };
}

// 写不进(存储满 / 坏原串封锁)回 false
function writeLocalStore(data){
    try{
        return safeLocalStorageSet(LocalDeepLearnKey, JSON.stringify(data));
    }catch(e){
        return false;
    }
}

export function buildDefaultFateEvents(cid){
    return {
        Cid: cid,
        Evt10000: cloneObj(DefaultEvents.Evt10000),
        Evt20000: cloneObj(DefaultEvents.Evt20000),
        Evt30000: cloneObj(DefaultEvents.Evt30000),
        Evt40000: cloneObj(DefaultEvents.Evt40000),
        Val10000: buildDefaultVals(DefaultEvents.Evt10000),
        Val20000: buildDefaultVals(DefaultEvents.Evt20000),
        Val30000: buildDefaultVals(DefaultEvents.Evt30000),
        Val40000: buildDefaultVals(DefaultEvents.Evt40000),
    };
}

export function loadLocalFateEvents(cid){
    const def = buildDefaultFateEvents(cid);
    if(!cid){
        return def;
    }
    const store = readLocalStore();
    const localRec = store[cid];
    if(!localRec){
        return def;
    }
    const legacy = isLegacy(localRec);
    return {
        ...def,
        Val10000: mergeVals(def.Evt10000, localRec.Val10000, legacy),
        Val20000: mergeVals(def.Evt20000, localRec.Val20000, legacy),
        Val30000: mergeVals(def.Evt30000, localRec.Val30000, legacy),
        Val40000: mergeVals(def.Evt40000, localRec.Val40000, legacy),
    };
}

// 问卷里有没有还没保存的改动:界面上的答案(dl.Val*)与本机存的比,不详 / 空 / null 算同一种
export function isFateDirty(dl){
    if(!dl || !dl.Cid){ return false; }
    const saved = loadLocalFateEvents(dl.Cid);
    const norm = (v)=>(isBlank(v) ? null : Number(v));
    return FATE_EVENT_GROUPS.some((g)=>{
        const a = dl[`Val${g.id}`] || {}; const b = saved[`Val${g.id}`] || {};
        return Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).some((k)=>norm(a[k]) !== norm(b[k]));
    });
}

// 整库成批取:{ cid: 同 readFateAnswers 的结果 }(只读一次存储)
export function readAllFateAnswers(){
    const store = readLocalStore();
    const out = {};
    Object.keys(store).forEach((cid)=>{ const a = answersOfRecord(store[cid]); if(a){ out[cid] = a; } });
    return out;
}

// 某张命盘明确答过的题:{ [组 id]: { [题 id]: 数值 } },不详的不在里面(旧存法按上面的口径换算)。
// AI 的「命主实况」与验证页「我的命盘」样本都从这里取,口径一致
export function readFateAnswers(cid){
    return cid ? answersOfRecord(readLocalStore()[cid]) : null;
}
function answersOfRecord(rec){
    if(!rec || typeof rec !== 'object' || Array.isArray(rec)){ return null; }
    const legacy = isLegacy(rec);
    const out = {};
    FATE_EVENT_GROUPS.forEach((g)=>{
        const vals = rec[`Val${g.id}`];
        const got = {};
        Object.keys(g.events || {}).forEach((id)=>{
            const a = answerOf(g.events[id], vals && typeof vals === 'object' ? vals[id] : undefined, legacy);
            if(a !== null){ got[id] = a; }
        });
        out[g.id] = got;
    });
    return out;
}

// 某张命盘存下的原始答案({ Val10000, Val20000, Val30000, Val40000 });没填过 = null。只读,不补缺省、不克隆题目表
export function readLocalFateValues(cid){
    if(!cid){
        return null;
    }
    const rec = readLocalStore()[cid];
    return rec && typeof rec === 'object' && !Array.isArray(rec) ? rec : null;
}

// 回是否写进去了;写不进(存储满 / 坏原串封锁)不广播
export function saveLocalFateEvents(data){
    if(!data || !data.Cid){
        return false;
    }
    const cid = data.Cid;
    const store = readLocalStore();
    // 不详的题不落键(见 FATE_FORMAT_VERSION)
    const keep = (m)=>{ const o = {}; if(m && typeof m === 'object'){ Object.keys(m).forEach((k)=>{ if(!isBlank(m[k])){ o[k] = m[k]; } }); } return o; };
    store[cid] = {
        v: FATE_FORMAT_VERSION,
        Val10000: keep(data.Val10000),
        Val20000: keep(data.Val20000),
        Val30000: keep(data.Val30000),
        Val40000: keep(data.Val40000),
    };
    if(!writeLocalStore(store)){
        return false;
    }
    try{
        if(typeof window !== 'undefined' && typeof window.dispatchEvent === 'function'){
            window.dispatchEvent(new CustomEvent(FATE_EVENTS_CHANGED_EVENT, { detail: { cid } }));
        }
    }catch(e){ /* 旧环境无 CustomEvent:不广播,挂载预览下次打开时照样重读 */ }
    return true;
}
