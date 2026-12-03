package spacex.astrostudycn.model;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

import boundless.utility.JsonUtility;
import spacex.astrostudy.constants.FiveElement;
import spacex.astrostudy.constants.PhaseType;
import spacex.astrostudy.constants.Polarity;
import spacex.astrostudy.constants.StemBranch;
import spacex.astrostudy.helper.NongliHelper;
import spacex.astrostudy.helper.WuXingPhaseHelper;
import spacex.astrostudy.model.NongLi;
import spacex.astrostudycn.constants.BaZiGender;
import spacex.astrostudycn.constants.TimeZiAlg;
import spacex.astrostudycn.constants.ZiWeiStarType;
import spacex.astrostudycn.helper.ZiWeiHelper;

public class ZiWeiChart {
	protected NongLi nongli;
	protected ZiWeiHouse[] houses = new ZiWeiHouse[12];
	protected int lifeHouseIndex = 0;
	protected int bodyHouseIndex = 0;
	protected int wuxingJu;
	protected String wuxingJuText;
	protected int ziweiIndex;
	protected BaZiGender gender;
	protected String yearGan;
	protected String yearZi;
	protected Polarity yearPolar;
	protected String timeZi;
	protected String lifeMaster;
	protected String bodyMaster;
	protected String zidou;
	protected String doujun;
	
	protected transient Map<String, Map<String, String>> mySihua;
	protected transient Map<String, Map<String, Set<String>>> mySihuaGan;
	
	protected Map<String, Integer> starsHouseIndex;
	
	protected String birth;
	protected String zone;
	protected String lon;
	protected String lat;
	protected int ad;
	protected int timeAlg = TimeZiAlg.RealSun.getCode();
	
	protected Map<String, Object> bazi = new HashMap<String, Object>();
	
	public ZiWeiChart(int ad, BaZiGender gender, String birth, String zone, String lon, String lat, boolean after23NewDay, Map<String, Map<String, String>> mysihua) {
		this(ad, gender, birth, zone, lon, lat, after23NewDay, mysihua, TimeZiAlg.RealSun, false);
	}
	
	public ZiWeiChart(int ad, BaZiGender gender, String birth, String zone, String lon, String lat, boolean after23NewDay, Map<String, Map<String, String>> mysihua, boolean adjustJieqi) {
		this(ad, gender, birth, zone, lon, lat, after23NewDay, mysihua, TimeZiAlg.RealSun, adjustJieqi);
	}
	
	public ZiWeiChart(int ad, BaZiGender gender, String birth, String zone, String lon, String lat, boolean after23NewDay, Map<String, Map<String, String>> mysihua, TimeZiAlg timeAlg) {
		this(ad, gender, birth, zone, lon, lat, after23NewDay, mysihua, timeAlg, false);
	}
	
	public ZiWeiChart(int ad, BaZiGender gender, String birth, String zone, String lon, String lat, boolean after23NewDay, Map<String, Map<String, String>> mysihua, TimeZiAlg timeAlg, boolean adjustJieqi) {
		this(ad, gender, birth, zone, lon, lat, after23NewDay, mysihua, timeAlg, adjustJieqi, true);
	}

	public ZiWeiChart(int ad, BaZiGender gender, String birth, String zone, String lon, String lat, boolean after23NewDay, Map<String, Map<String, String>> mysihua, TimeZiAlg timeAlg, boolean adjustJieqi, boolean lateZiHourUseNextDay) {
		this.gender = gender;
		this.birth = birth.replace('/', '-');
		this.zone = zone;
		this.lat = lat;
		this.lon = lon;
		this.ad = ad;
		TimeZiAlg useTimeAlg = timeAlg == null ? TimeZiAlg.RealSun : timeAlg;
		this.timeAlg = useTimeAlg.getCode();
		if(birth.startsWith("-")) {
			this.ad = -1;
		}

		this.mySihua = mysihua;
		initSihuaGan();

		boolean directTime = useTimeAlg == TimeZiAlg.DirectTime;
		this.nongli = resolveNongli(this.ad, birth, zone, lon, after23NewDay, directTime, lateZiHourUseNextDay);
		this.yearGan = this.nongli.year.substring(0, 1);
		this.yearZi = this.nongli.year.substring(1);
		this.timeZi = this.nongli.time.substring(1);
		this.yearPolar = StemBranch.getStemPolar(this.yearGan);

		for(int i=0; i<this.houses.length; i++) {
			this.houses[i] = new ZiWeiHouse();
		}

		this.starsHouseIndex = new HashMap<String, Integer>();
		this.bodyMaster = ZiWeiHelper.StarsBodyMaster.get(this.yearZi);
		this.zidou = ZiWeiHelper.getDouJun(starMonthName(), this.timeZi);
		int douidx = (StemBranch.BranchIndex.get(this.zidou) + StemBranch.BranchIndex.get(this.yearZi)) % 12;
		this.doujun = StemBranch.Branches[douidx];

		setup();
		// 命主按命宫地支取(《紫微斗数全书》卷二「安命主」:「假如午宫安命寻破军星……子宫安命寻贪狼星」);身主按生年支
		this.lifeMaster = ZiWeiHelper.StarsLifeMaster.get(this.houses[this.lifeHouseIndex].ganzi.substring(1));

		OnlyFourColumns bz = new OnlyFourColumns(ad, birth, zone, lon, lat, after23NewDay, gender, useTimeAlg, adjustJieqi, lateZiHourUseNextDay);
		this.bazi = bz.getNongli();

	}
	
	private static String getBaseLonByZone(String zone) {
		if(zone == null || zone.length() < 3) {
			return "0e00";
		}
		String sym = zone.substring(0, 1);
		String hour = zone.substring(1, 3);
		int h = 0;
		try {
			h = Integer.parseInt(hour);
		}catch(Exception e) {
		}
		int lon = h * 15;
		if("-".equals(sym)) {
			return String.format("%dw00", lon);
		}
		return String.format("%de00", lon);
	}
	
	private static NongLi resolveNongli(int ad, String birth, String zone, String lon, boolean after23NewDay, boolean directTime, boolean lateZiHourUseNextDay) {
		if(!directTime) {
			return NongliHelper.getNongLi(ad, birth, zone, lon, after23NewDay, false, lateZiHourUseNextDay);
		}
		try {
			NongLi res = NongliHelper.getNongLi(ad, birth, zone, lon, after23NewDay, true, lateZiHourUseNextDay);
			if(res != null) {
				return res;
			}
		}catch(Throwable e) {
		}
		String fallbackLon = getBaseLonByZone(zone);
		return NongliHelper.getNongLi(ad, birth, zone, fallbackLon, after23NewDay, false, lateZiHourUseNextDay);
	}
	
	private void initSihuaGan() {
		if(this.mySihua == null) {
			return;
		}
		
		Map<String, Map<String, String>> sihuamap = ZiWeiHelper.cloneSihua();
		sihuamap.putAll(this.mySihua);
		this.mySihua = sihuamap;
		
		this.mySihuaGan = new HashMap<String, Map<String, Set<String>>>();
		for(Map.Entry<String, Map<String, String>> entry : sihuamap.entrySet()) {
			String gan = entry.getKey();
			Map<String, String> stars = entry.getValue();
			for(Map.Entry<String, String> starentry : stars.entrySet()) {
				String star = starentry.getKey();
				String hua = starentry.getValue();
				Map<String, Set<String>> sihuagan = (Map<String, Set<String>>) this.mySihuaGan.get(star);
				if(sihuagan == null) {
					sihuagan = new HashMap<String, Set<String>>();
					this.mySihuaGan.put(star, sihuagan);
				}
				Set<String> set = (Set<String>) sihuagan.get(hua);
				if(set == null) {
					set = new HashSet<String>();
					sihuagan.put(hua, set);
				}
				set.add(gan);
			}
		}
	}
	
	private boolean isClockwise() {
		if((this.gender == BaZiGender.Male && this.yearPolar == Polarity.Positive) || 
				(this.gender == BaZiGender.Female && this.yearPolar == Polarity.Negative)) {
			return true;
		}
		return false;
	}
	
	private void setup() {
		setupHouseGanZi();
		setupLifeBodyHouse();
		setupZiWeiPos();
		setupStarsMain();
		setupStarsByYear();
		setupTianCouCai();
		setupStarsByMonth();
		setupStarsByTimeZi();
		setupStarsHuoLin();
		setupStarsByDays();
		setupStarsXunEmpty();
		setupStarsBosi();
		setupStarsJiang();
		setupStarsTaiSui();
		setupStarsTianShangShi();
		
		setupSmallDirection();
	}
	
	private void setupHouseGanZi() {
		String yeargan = this.yearGan;
		String startgan = ZiWeiHelper.HouseGanStart.get(yeargan);
		int startganIdx = StemBranch.StemIndex.get(startgan);
		this.houses[0].ganzi = StemBranch.Stems[startganIdx] + StemBranch.Branches[0];
		this.houses[1].ganzi = StemBranch.Stems[(startganIdx + 1) % 10] + StemBranch.Branches[1];
		
		for(int i=2; i<12; i++) {
			this.houses[i].ganzi = StemBranch.Stems[(startganIdx + i - 2) % 10] + StemBranch.Branches[i];
		}
	}
	
	// 闰月归月(十五分界):闰月初一至十五归本月,十六起归下月。归月后的月份同时用于定命身、五行局、按月布的星(月系星)与斗君
	// —— 此前只有命身用了归月后的月份,月系星与斗君仍按本月,闰月十六日以后出生者两者分叉(与本地引擎默认档、说明书不一致)。
	private static final String[] MONTH_NAMES = {"正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "腊月"};

	private int resolvedMonth() {
		int month = this.nongli.monthInt;
		if(this.nongli.leap && this.nongli.dayInt >= 16) {
			month++;
		}
		return month;
	}

	private String starMonthName() {
		return MONTH_NAMES[(resolvedMonth() - 1) % 12];
	}

	private void setupLifeBodyHouse() {
		int month = resolvedMonth();
		int loc = StemBranch.BranchIndex.get(StemBranch.BRANCH_YIN) + month - 1;
		int tmIdx = StemBranch.BranchIndex.get(this.nongli.time.substring(1));
		
		this.lifeHouseIndex = (loc - tmIdx + 24) % 12;
		this.bodyHouseIndex = (loc + tmIdx) % 12;
		
		this.houses[this.lifeHouseIndex].isLife = true;
		this.houses[this.bodyHouseIndex].isBody = true;
		
		String lifeganzi = this.houses[this.lifeHouseIndex].ganzi;
		FiveElement nayingelem = StemBranch.getNaYingElement(lifeganzi);
		this.wuxingJu = ZiWeiHelper.FiveElementNum.get(nayingelem.toString());
		this.wuxingJuText = ZiWeiHelper.WuxingJuText.get(this.wuxingJu);
		
		String zi = WuXingPhaseHelper.getPhaseZi(PhaseType.ShuiTu, nayingelem, "长生");
		int csIdx = StemBranch.BranchIndex.get(zi);
				
		for(int i=0; i<12; i++) {
			int phaseIdx = csIdx;
			if(isClockwise()) {
				phaseIdx = (i - csIdx + 24) % 12;
			}else {
				phaseIdx = (csIdx - i + 24) % 12;
			}
			this.houses[i].phase = ZiWeiHelper.ChangSheng12[phaseIdx];
			
			int delta = i - this.lifeHouseIndex;
			int idx = Math.abs(delta);
			if(delta > 0) {
				idx = 12 - delta;
			}
			this.houses[i].name = ZiWeiHelper.Houses[idx];
			if(isClockwise()) {
				if(idx == 0) {
					this.houses[i].direction[0] = this.wuxingJu;
					this.houses[i].direction[1] = this.wuxingJu + 9;
				}else {
					this.houses[i].direction[0] = 10*(12-idx) + this.wuxingJu;
					this.houses[i].direction[1] = 10*(12-idx) + this.wuxingJu + 9;					
				}
			}else {
				this.houses[i].direction[0] = 10*idx + this.wuxingJu;
				this.houses[i].direction[1] = 10*idx + this.wuxingJu + 9;				
			}
		}
	}
	
	private void setupZiWeiPos() {
		int rest = this.nongli.dayInt % this.wuxingJu;
		int div = this.nongli.dayInt / this.wuxingJu;
		if(rest == 0) {
			this.ziweiIndex = (1 + div) % 12;
		}else {
			div++;
			rest = this.wuxingJu * div - this.nongli.dayInt;
			if(rest % 2 == 0) {
				this.ziweiIndex = (1 + div + rest) % 12;
			}else {
				this.ziweiIndex = (1 + div - rest + 24) % 12;
			}
		}
	}
	
	private void setupTianCouCai() {
		// 天才=命宫起子顺数至生年支;天寿=身宫起子顺数至生年支。
		// 🔴 旧实现走 Houses[11 - yearZiIdx] 宫名反查而恒偏一位:宫名第 k 位坐落在
		//    lifeIdx-k 支位,顺行 n 宫要的是 k=(12-n)%12 而非 11-n(仅子年因 idx>0 保护而正确)。
		//    实算:命宫子/年支巳 → 应落巳,旧法落午。前端 ZiweiCalc.js 原为逐字同构的同源
		//    实现,已双端同改;今与紧邻的天寿统一为直接支位算术。
		int yearziIdx0 = StemBranch.BranchIndex.get(this.yearZi);
		int caiIdx = (this.lifeHouseIndex + yearziIdx0 + 24) % 12;
		{
			String housezi = this.houses[caiIdx].ganzi.substring(1);
			ZiWeiStar star = new ZiWeiStar("天才", this.yearGan, housezi, this.mySihua, this.mySihuaGan);
			this.houses[caiIdx].addStar(star, ZiWeiStarType.StarOtherGood.getCode());
			this.starsHouseIndex.put("天才", caiIdx);
		}
		int idx;
		
		idx = this.bodyHouseIndex;
		int yearziIdx = StemBranch.BranchIndex.get(this.yearZi);
		idx = (idx + yearziIdx + 24) % 12;
		String housezi = this.houses[idx].ganzi.substring(1);
		ZiWeiStar star = new ZiWeiStar("天寿", this.yearGan, housezi, this.mySihua, this.mySihuaGan);
		this.houses[idx].addStar(star, ZiWeiStarType.StarOtherGood.getCode());
		this.starsHouseIndex.put("天寿", idx);
	}
		
	private void setupStarsMain() {
		int ziweiIdx = this.ziweiIndex;
		int tianfuidx = ziweiIdx;
		if(ziweiIdx >= 2 && ziweiIdx <= 8) {
			int delta = ziweiIdx - 2;
			tianfuidx = (2 - delta + 24) % 12;
		}else {
			int delta = ziweiIdx - 8;
			tianfuidx = (8 - delta + 24) % 12;
		}
		
		for(Map.Entry<String, Integer> entry: ZiWeiHelper.NorthStarsMainStep.entrySet()) {
			String star = entry.getKey();
			Integer step = entry.getValue();
			int idx = (ziweiIdx + step + 24) % 12;
			String housezi = this.houses[idx].ganzi.substring(1);
			ZiWeiStar zwstar = new ZiWeiStar(star, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
			this.houses[idx].starsMain.add(zwstar);
			this.starsHouseIndex.put(star, idx);
		}
		for(Map.Entry<String, Integer> entry: ZiWeiHelper.SouthStarsMainStep.entrySet()) {
			String star = entry.getKey();
			Integer step = entry.getValue();
			int idx = (tianfuidx + step + 24) % 12;
			String housezi = this.houses[idx].ganzi.substring(1);
			ZiWeiStar zwstar = new ZiWeiStar(star, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
			this.houses[idx].starsMain.add(zwstar);		
			this.starsHouseIndex.put(star, idx);
		}
	}
	
	private void setupStarsByYear() {
		for(Map.Entry<String, Map<String, Object>> entry : ZiWeiHelper.StarsYearGan.entrySet()) {
			String starname = entry.getKey();
			Map<String, Object> map = entry.getValue();
			int type = (int) map.get("type");
			Map<String, String> pos = (Map<String, String>) map.get("pos");
			String zi = pos.get(this.yearGan);
			if(zi.length() == 2) {
				int idx = StemBranch.BranchIndex.get(zi.substring(0, 1));
				String housezi = this.houses[idx].ganzi.substring(1);
				Polarity housepol = StemBranch.BranchPolarityMap.get(housezi);
				String sname = starname;
				if(housepol != this.yearPolar) {
					sname = "副" + starname;
				}
				ZiWeiStar star = new ZiWeiStar(sname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
				this.houses[idx].addStar(star, type);	
				this.starsHouseIndex.put(starname, idx);
				
				idx = StemBranch.BranchIndex.get(zi.substring(1));
				housezi = this.houses[idx].ganzi.substring(1);
				// 正副按「与年干同极性=正支」逐支各判(与旬空 setupStarsXunEmpty 同律)——
				// 旧实现第二支恒正名:截空对恒[阳支,阴支],阳年干出两颗正截空零副(与前端同构错,已双端同修)
				housepol = StemBranch.BranchPolarityMap.get(housezi);
				sname = starname;
				if(housepol != this.yearPolar) {
					sname = "副" + starname;
				}
				star = new ZiWeiStar(sname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
				this.houses[idx].addStar(star, type);
				this.starsHouseIndex.put(starname, idx);
			}else {
				int idx = StemBranch.BranchIndex.get(zi);
				String housezi = this.houses[idx].ganzi.substring(1);
				ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
				this.houses[idx].addStar(star, type);	
				this.starsHouseIndex.put(starname, idx);
			}
		}
		
		for(Map.Entry<String, Map<String, Object>> entry : ZiWeiHelper.StarsYearZi.entrySet()) {
			String starname = entry.getKey();
			if(YEAR_HORSE.equals(starname)) {
				continue;   // 「年马」与按生年支起的天马逐支同位、本是同一颗星:只出天马(见 setupStarsByMonth 之后)
			}
			Map<String, Object> map = entry.getValue();
			int type = (int) map.get("type");
			Map<String, String> pos = (Map<String, String>) map.get("pos");
			String zi = pos.get(this.yearZi);
			int idx = StemBranch.BranchIndex.get(zi);
			String housezi = this.houses[idx].ganzi.substring(1);
			ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
			this.houses[idx].addStar(star, type);
			this.starsHouseIndex.put(starname, idx);
		}
	}
	
	private static final String HORSE = "天马";
	private static final String YEAR_HORSE = "年马";

	private void setupStarsByMonth() {
		for(Map.Entry<String, Map<String, Object>> entry : ZiWeiHelper.StarsMonth.entrySet()) {
			String starname = entry.getKey();
			if(HORSE.equals(starname)) {
				continue;   // 天马按生年支起(下),不按生月
			}
			Map<String, Object> map = entry.getValue();
			int type = (int) map.get("type");
			Map<String, String> pos = (Map<String, String>) map.get("pos");
			String zi = pos.get(starMonthName());
			int idx = StemBranch.BranchIndex.get(zi);
			String housezi = this.houses[idx].ganzi.substring(1);
			ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
			this.houses[idx].addStar(star, type);
			this.starsHouseIndex.put(starname, idx);
		}
		// 天马按生年支起(《紫微斗数全书》卷二「安天马星诀 论本生年支」:「寅午戌人马居申,申子辰人马居寅,巳酉丑人马居亥,亥卯未人马居巳」),
		// 位置表即年支系「年马」那一行
		Map<String, Object> horse = ZiWeiHelper.StarsYearZi.get(YEAR_HORSE);
		if(horse != null) {
			Map<String, String> hpos = (Map<String, String>) horse.get("pos");
			String hzi = hpos.get(this.yearZi);
			int hidx = StemBranch.BranchIndex.get(hzi);
			String hhousezi = this.houses[hidx].ganzi.substring(1);
			ZiWeiStar hstar = new ZiWeiStar(HORSE, this.yearGan, hhousezi, this.mySihua, this.mySihuaGan);
			this.houses[hidx].addStar(hstar, (int) horse.get("type"));
			this.starsHouseIndex.put(HORSE, hidx);
		}
	}
	
	private void setupStarsByTimeZi() {
		for(Map.Entry<String, Map<String, Object>> entry : ZiWeiHelper.StarsTimeZi.entrySet()) {
			String starname = entry.getKey();
			Map<String, Object> map = entry.getValue();
			int type = (int) map.get("type");
			Map<String, String> pos = (Map<String, String>) map.get("pos");
			String zi = pos.get(this.timeZi);
			int idx = StemBranch.BranchIndex.get(zi);
			String housezi = this.houses[idx].ganzi.substring(1);
			ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
			this.houses[idx].addStar(star, type);
			this.starsHouseIndex.put(starname, idx);
		}
	}
	
	private void setupStarsHuoLin() {
		Map<String, Object> stars = (Map<String, Object>) ZiWeiHelper.StarsHuoLin.get(this.yearZi);
		for(Map.Entry<String, Object> entry : stars.entrySet()) {
			String starname = entry.getKey();
			Map<String, Object> map = (Map<String, Object>)entry.getValue();
			String zi = (String)map.get(this.timeZi);
			int idx = StemBranch.BranchIndex.get(zi);
			String housezi = this.houses[idx].ganzi.substring(1);
			ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
			this.houses[idx].addStar(star, ZiWeiStarType.StarEvil.getCode());
			this.starsHouseIndex.put(starname, idx);
		}
	}
	
	private void setupStarsByDays() {
		String starname = "三台";
		int idx = (this.starsHouseIndex.get("左辅") + this.nongli.dayInt + 11) % 12;
		String housezi = this.houses[idx].ganzi.substring(1);
		ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
		this.houses[idx].addStar(star, ZiWeiStarType.StarOtherGood.getCode());
		this.starsHouseIndex.put(starname, idx);
		
		starname = "八座";
		idx = (this.starsHouseIndex.get("右弼") - this.nongli.dayInt + 37) % 12;
		housezi = this.houses[idx].ganzi.substring(1);
		star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
		this.houses[idx].addStar(star, ZiWeiStarType.StarOtherGood.getCode());
		this.starsHouseIndex.put(starname, idx);
		
		starname = "恩光";
		idx = (this.starsHouseIndex.get("文昌") + this.nongli.dayInt + 10) % 12;
		housezi = this.houses[idx].ganzi.substring(1);
		star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
		this.houses[idx].addStar(star, ZiWeiStarType.StarOtherGood.getCode());
		this.starsHouseIndex.put(starname, idx);
		
		starname = "天贵";
		idx = (this.starsHouseIndex.get("文曲") + this.nongli.dayInt + 10) % 12;
		housezi = this.houses[idx].ganzi.substring(1);
		star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
		this.houses[idx].addStar(star, ZiWeiStarType.StarOtherGood.getCode());
		this.starsHouseIndex.put(starname, idx);
	}
	
	private void setupStarsXunEmpty() {
		Set<String> emptySet = StemBranch.getXunEmptySet(this.nongli.year);
		for(int i=0; i<this.houses.length; i++) {
			ZiWeiHouse house = this.houses[i];
			String zi = house.ganzi.substring(1);
			if(emptySet.contains(zi)) {
				String starname = "旬空";
				Polarity housepol = StemBranch.BranchPolarityMap.get(zi);
				if(housepol != this.yearPolar) {
					starname = "副" + starname;
				}
				ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, zi, this.mySihua, this.mySihuaGan);
				house.addStar(star, ZiWeiStarType.StarOtherBad.getCode());	
				this.starsHouseIndex.put(starname, i);
			}
		}
	}
	
	private void setupStarsBosi() {
		int lucunidx = this.starsHouseIndex.get("禄存");
		if(this.isClockwise()) {
			for(int i=0; i<ZiWeiHelper.StarsBosi.length; i++) {
				String starname = ZiWeiHelper.StarsBosi[i];
				int houseidx = (i + lucunidx) % 12;
				String housezi = this.houses[houseidx].ganzi.substring(1);
				ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
				this.houses[houseidx].addStar(star, ZiWeiStarType.StarSmall.getCode());
				this.starsHouseIndex.put("Y" + starname, houseidx);
			}
		}else {
			for(int i=0; i<ZiWeiHelper.StarsBosi.length; i++) {
				String starname = ZiWeiHelper.StarsBosi[i];
				int houseidx = (lucunidx - i + 24) % 12;
				String housezi = this.houses[houseidx].ganzi.substring(1);
				ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
				this.houses[houseidx].addStar(star, ZiWeiStarType.StarSmall.getCode());
				this.starsHouseIndex.put("Y" + starname, houseidx);
			}
		}
	}
	
	private void setupStarsTaiSui() {
		int yearidx = StemBranch.BranchIndex.get(this.yearZi);
		for(int i=0; i<this.houses.length; i++) {
			int idx = (i - yearidx + 24) % 12;
			String starname = ZiWeiHelper.StarsTaiSui[idx];
			String housezi = this.houses[i].ganzi.substring(1);
			ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, housezi, this.mySihua, this.mySihuaGan);
			this.houses[i].addStar(star, ZiWeiStarType.StarSmall.getCode());
			this.starsHouseIndex.put("Y" + starname, i);
		}
	}
	
	// P2-4 天伤/天使：固定夹迁移 —— 天伤守交友宫(命前7宫职)、天使守疾厄宫(命前5宫职)，归杂凶。
	private void setupStarsTianShangShi() {
		int illIdx = (this.lifeHouseIndex - 5 + 12) % 12;     // 疾厄宫 → 天使
		int friendIdx = (this.lifeHouseIndex - 7 + 12) % 12;  // 交友宫 → 天伤
		String fz = this.houses[friendIdx].ganzi.substring(1);
		ZiWeiStar tianShang = new ZiWeiStar("天伤", this.yearGan, fz, this.mySihua, this.mySihuaGan);
		this.houses[friendIdx].addStar(tianShang, ZiWeiStarType.StarOtherBad.getCode());
		this.starsHouseIndex.put("天伤", friendIdx);
		String iz = this.houses[illIdx].ganzi.substring(1);
		ZiWeiStar tianShi = new ZiWeiStar("天使", this.yearGan, iz, this.mySihua, this.mySihuaGan);
		this.houses[illIdx].addStar(tianShi, ZiWeiStarType.StarOtherBad.getCode());
		this.starsHouseIndex.put("天使", illIdx);
	}

	private void setupStarsJiang() {
		Map<String, String> map = ZiWeiHelper.StarsJiang.get(this.yearZi);
		for(Map.Entry<String, String> entry : map.entrySet()) {
			String starname = entry.getKey();
			String zi = entry.getValue();
			int houseidx = StemBranch.BranchIndex.get(zi);
			ZiWeiStar star = new ZiWeiStar(starname, this.yearGan, zi, this.mySihua, this.mySihuaGan);
			this.houses[houseidx].addStar(star, ZiWeiStarType.StarSmall.getCode());
			this.starsHouseIndex.put("Y" + starname, houseidx);
		}
	}
	
	private void setupSmallDirection() {
		for(int i=0; i<100; i++) {
			int idx = ZiWeiHelper.getSmallDirectioinHouse(i, this.yearZi, this.gender);
			this.houses[idx].addSmallDirection(i + 1);
		}
	}
	
	public static void main(String[] args) {
		String zone = "+08:00";
		String lon = "119e18";
		String lat = "26n06";
		String date = "1976-10-01 01:50";
		date = "2019-05-10 15:46";
		date = "1985-02-13 22:38:00";
//		lon = "120e18";
		
		int ad = 1;
		if(date.startsWith("-")) {
			ad = -1;
		}
		ZiWeiChart chart = new ZiWeiChart(ad, BaZiGender.Female, date, zone, lon, lat, false, null);
		
		String json = JsonUtility.encodePretty(chart);
		System.out.println(json);
	}
}
