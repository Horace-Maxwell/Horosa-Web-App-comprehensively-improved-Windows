// 页面外调用 AI 用哪个模型:任务里钉了模型(spec.modelSelection)就用它,否则用 AI 分析页当前选中的那个
// (uiPrefs.modelSelection → provider_profiles,只看没停用的档案;解密由 store 层完成)。
// 后台目标任务与典籍就地问共用这一份判法(goalRunner 照旧转出同名函数)。
import { AI_ANALYSIS_STORES, listStoreRecords, loadUiPrefs } from '../aiAnalysisStore';
import { parseModelSelection } from '../aiAnalysisProviders';

export async function resolveHeadlessProfile(spec){
	const pinned = !!(spec && spec.modelSelection);
	const sel = pinned ? spec.modelSelection : ((loadUiPrefs() || {}).modelSelection || '');
	const parsed = parseModelSelection(sel);
	const profiles = (await listStoreRecords(AI_ANALYSIS_STORES.providerProfiles) || []).filter((p)=>p && p.enabled !== false);
	const byId = parsed.profileId ? profiles.find((p)=>p.id === parsed.profileId) : null;
	// 钉住的档案被删/停用 ⇒ 不再静默换到 profiles[0](可能换到别家),让任务以「档案不可用」失败并通知
	if(pinned && parsed.profileId && !byId){ return null; }
	const profile = byId || profiles[0] || null;
	if(!profile){ return null; }
	const model = parsed.model || (profile.chatModelIds && profile.chatModelIds[0]) || (profile.manualModels && profile.manualModels[0]) || '';
	return model ? { profile, model } : null;
}
