package spacex.astrostudycn.model;

import java.util.Map;

import org.junit.Assert;
import org.junit.Test;

import spacex.astrostudy.helper.NongliHelper;
import spacex.astrostudy.model.NongLi;

/**
 * 农历带「当日 0 点(当地)正当令的节气」jieqiAtDayStart(节与中气都算)与它的交气时刻:
 * 前端本地节气表只覆盖公元 1–9999 年,域外靠它加当日交气(jieqi / jieqiTime)按钟表时刻定当令节气;
 * 此前域外只有 jiedelta「某节后第 N 天」(只认节),中气到下一个节之间的半个月错一气(金口诀按中气换将的月将晚一宫)。
 * 出口 toMap 必须带上(六壬 / 金口诀回包走它)。需本地 Python 计算服务(127.0.0.1:8899)在线。
 */
public class NongliJieqiAtDayStartTest {

	private static NongLi nongli(int ad, String birth) {
		return NongliHelper.getNongLi(ad, birth, "+08:00", "120e00", false, true);
	}

	@Test
	public void bcDateBetweenZhongqiAndNextJieGetsTheZhongqi() {
		// 公元前 500 年:雨水 02-24 09:59、惊蛰 03-11 16:45 —— 03-05 当令的是雨水,jiedelta 却只写「立春后第 N 天」
		NongLi mid = nongli(-1, "-500-03-05 10:00:00");
		Assert.assertEquals("雨水", mid.jieqiAtDayStart);
		Assert.assertTrue(mid.jieqiAtDayStartTime.startsWith("-500-02-24 "));
		Assert.assertTrue(mid.jiedelta.startsWith("立春后第"));
		Map<String, Object> out = mid.toMap();
		Assert.assertEquals("雨水", out.get("jieqiAtDayStart"));
		Assert.assertEquals(mid.jieqiAtDayStartTime, out.get("jieqiAtDayStartTime"));
	}

	@Test
	public void onTheJieqiDayTheFieldIsStillTheOneInEffectAtMidnight() {
		// 交气当天:0 点当令的是上一气,当日交气另在 jieqi / jieqiTime(前端按钟表时刻比)
		NongLi day = nongli(-1, "-500-02-24 08:00:00");
		Assert.assertEquals("立春", day.jieqiAtDayStart);
		Assert.assertEquals("雨水", day.jieqi);
		Assert.assertTrue(day.jieqiTime.startsWith("-500-02-24 09:59"));
	}

	@Test
	public void modernDateAgreesWithTheModernTable() {
		// 2026:雨水 02-18 23:51、惊蛰 03-05 21:58
		Assert.assertEquals("雨水", nongli(1, "2026-02-25 10:00:00").jieqiAtDayStart);
		Assert.assertEquals("惊蛰", nongli(1, "2026-03-10 10:00:00").jieqiAtDayStart);
		// 年初回看上一年:01-03 0 点当令的是上一年的冬至
		Assert.assertEquals("冬至", nongli(1, "2026-01-03 10:00:00").jieqiAtDayStart);
	}
}
