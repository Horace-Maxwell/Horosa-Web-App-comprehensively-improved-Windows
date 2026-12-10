package spacex.astrostudycn.model;

import org.junit.Assert;
import org.junit.Test;
import spacex.astrostudy.helper.NongliHelper;
import spacex.astrostudy.model.NongLi;

import spacex.astrostudy.constants.PhaseType;
import spacex.astrostudy.model.FourColumns;
import spacex.astrostudycn.constants.BaZiGender;
import spacex.astrostudycn.constants.TimeZiAlg;

/**
 * 年柱按立春本身判定 + 换算后跨出节气窗时重取窗口:
 * ① 二月立春前出生算上一年(节气窗会在生辰前补项以包住生辰,立春不在固定下标);
 * ② 儒略历年份(约 800–1582 年)立春落在一月下旬,一月立春后出生算当年;
 * ③ 真太阳时 / 平太阳时换算跨过立春:年柱只按换算后时刻与立春比较,不再另进一年;
 * ④ 换算后跨回交节前、落出按钟表时刻取的节气窗:重取窗口,不再报错,月柱按换算后时刻。
 * 需本地 Python 计算服务(127.0.0.1:8899)在线。
 */
public class BaZiLichunWindowTest {

	private static final String ZONE = "+08:00";

	private static BaZiDirect direct(String birth, String zone, String lon, String lat, TimeZiAlg alg) {
		BaZiDirect bz = new BaZiDirect(birth.startsWith("-") ? -1 : 1, birth, zone, lon, lat, alg, false, "年日", true, true, false, true);
		bz.calculate(PhaseType.HuoTu);
		return bz;
	}

	private static String yearMonth(BaZi bz) {
		FourColumns fc = bz.getFourColums();
		return fc.year.ganzi + fc.month.ganzi;
	}

	@Test
	public void februaryBeforeLichunIsPreviousYear() {
		// 2026 年立春 02-04 04:02(+08:00):逐日逐时按钟表时刻与立春比较
		String[] hours = {"00:30:00", "06:00:00", "12:00:00", "18:00:00", "23:30:00"};
		for (int d = 1; d <= 5; d++) {
			for (String h : hours) {
				String b = String.format("2026-02-%02d %s", d, h);
				boolean before = d < 4 || (d == 4 && h.compareTo("04:02:19") < 0);
				Assert.assertEquals(b, before ? "乙巳己丑" : "丙午庚寅", yearMonth(direct(b, ZONE, "118e27", "31n38", TimeZiAlg.DirectTime)));
			}
		}
		Assert.assertEquals("乙巳己丑", yearMonth(direct("2026-02-04 03:55:00", ZONE, "118e27", "31n38", TimeZiAlg.DirectTime)));
		Assert.assertEquals("丙午庚寅", yearMonth(direct("2026-02-04 04:10:00", ZONE, "118e27", "31n38", TimeZiAlg.DirectTime)));
		Assert.assertEquals("癸亥乙丑", yearMonth(direct("1984-02-01 12:00:00", ZONE, "118e27", "31n38", TimeZiAlg.RealSun)));
		// 南半球:年柱同样以立春为界(月柱另按南半球换算,此处不断言)
		Assert.assertEquals("乙巳", direct("2026-02-02 12:00:00", "+10:00", "151e12", "33s52", TimeZiAlg.DirectTime).getFourColums().year.ganzi);
	}

	@Test
	public void julianEraLichunInLateJanuary() {
		// 1000 年立春 01-30 03:24(+08:00,儒略历)
		Assert.assertEquals("己亥丁丑", yearMonth(direct("1000-01-29 12:00:00", ZONE, "118e27", "31n38", TimeZiAlg.DirectTime)));
		Assert.assertEquals("庚子戊寅", yearMonth(direct("1000-01-30 12:00:00", ZONE, "118e27", "31n38", TimeZiAlg.DirectTime)));
		Assert.assertEquals("庚子戊寅", yearMonth(direct("1000-01-31 12:00:00", ZONE, "118e27", "31n38", TimeZiAlg.RealSun)));
		Assert.assertEquals("庚子戊寅", yearMonth(direct("1000-02-01 12:00:00", ZONE, "118e27", "31n38", TimeZiAlg.DirectTime)));
		// 现代一月照旧算上一年
		Assert.assertEquals("乙巳己丑", yearMonth(direct("2026-01-31 12:00:00", ZONE, "118e27", "31n38", TimeZiAlg.RealSun)));
	}

	@Test
	public void solarTimeDoesNotMoveLichun() {
		// 126°38′E:真太阳时约 +10 分、平太阳时约 +24 分;1990 年立春 02-04 10:14(+08:00)。
		// 交节是天文瞬间:钟表 10:08 这一刻在立春前,三种时间算法年柱、月柱都是己巳丁丑(换算只改日柱、时柱)
		Assert.assertEquals("己巳丁丑", yearMonth(direct("1990-02-04 10:08:00", ZONE, "126e38", "45n45", TimeZiAlg.RealSun)));
		Assert.assertEquals("己巳丁丑", yearMonth(direct("1990-02-04 10:08:00", ZONE, "126e38", "45n45", TimeZiAlg.LocalMao)));
		Assert.assertEquals("己巳丁丑", yearMonth(direct("1990-02-04 10:08:00", ZONE, "126e38", "45n45", TimeZiAlg.DirectTime)));
		// 钟表 10:20 在立春后:三种算法都是庚午戊寅
		Assert.assertEquals("庚午戊寅", yearMonth(direct("1990-02-04 10:20:00", ZONE, "126e38", "45n45", TimeZiAlg.RealSun)));
		Assert.assertEquals("庚午戊寅", yearMonth(direct("1990-02-04 10:20:00", ZONE, "126e38", "45n45", TimeZiAlg.DirectTime)));
	}

	@Test
	public void farWestSolarTimeKeepsAbsoluteJie() {
		// 87°36′E 真太阳时 / 平太阳时约 −2 小时:1990 年芒种 06-06 06:46(+08:00)后 40 分钟出生。
		// 交节按出生的绝对时刻比:已过芒种 → 壬午月(换算后的视时虽在 06:46 前,也不退回辛巳);八字、六壬、四柱农历同一口径
		for (TimeZiAlg alg : new TimeZiAlg[] {TimeZiAlg.RealSun, TimeZiAlg.LocalMao, TimeZiAlg.DirectTime}) {
			Assert.assertEquals(alg.name(), "庚午壬午", yearMonth(direct("1990-06-06 07:26:30", ZONE, "87e36", "43n48", alg)));
			LiuReng lr = new LiuReng(1, "1990-06-06 07:26:30", ZONE, "87e36", "43n48", alg, false, "日", true, true);
			lr.calculate(PhaseType.ShuiTu);
			Assert.assertEquals(alg.name(), "庚午壬午", yearMonth(lr));
			OnlyFourColumns of = new OnlyFourColumns(1, "1990-06-06 07:26:30", ZONE, "87e36", "43n48", true, BaZiGender.Male, alg, false, true);
			FourColumns fc = (FourColumns) of.getNongli().get("bazi");
			Assert.assertEquals(alg.name(), "庚午壬午", fc.year.ganzi + fc.month.ganzi);
		}
		// 钟表在交节前:辛巳月
		Assert.assertEquals("庚午辛巳", yearMonth(direct("1990-06-06 06:30:00", ZONE, "87e36", "43n48", TimeZiAlg.RealSun)));
		// 共用农历入口(/nongli/time 等)同口径:真太阳时的节气年、月柱、所在节气按钟表时刻,不随视时退回小满
		NongLi nl = NongliHelper.getNongLi(1, "1990-06-06 07:26:30", ZONE, "87e36", true, false, true);
		Assert.assertEquals("壬午", nl.monthGanZi);
		Assert.assertEquals("芒种", nl.jieqi);
	}
	@Test
	public void latitudeAdjustedLichunYear() {
		// 按纬度调整节气:北纬 50° 立春后挪约 30 天(2026 年约 03-06),其前仍是乙巳年;
		// 南纬 66° 前挪约 62 天,2027 年的立春挪进 2026 年十二月初,其后已是丁未年(年柱不能只看本历年的立春)
		Assert.assertEquals("乙巳", adjusted("2026-03-01 12:00:00", "+01:00", "10e00", "50n00").getFourColums().year.ganzi);
		Assert.assertEquals("丙午", adjusted("2026-03-15 12:00:00", "+01:00", "10e00", "50n00").getFourColums().year.ganzi);
		Assert.assertEquals("丙午", adjusted("2026-11-20 12:00:00", "-03:00", "50w00", "66s00").getFourColums().year.ganzi);
		Assert.assertEquals("丁未", adjusted("2026-12-25 12:00:00", "-03:00", "50w00", "66s00").getFourColums().year.ganzi);
		Assert.assertEquals("丙午", adjusted("2026-01-10 12:00:00", "-03:00", "50w00", "66s00").getFourColums().year.ganzi);
		// 儒略历 1100 年:1101 年立春约 01-25,南纬 66° 前挪约 62 天到十一月下旬
		Assert.assertEquals("庚辰", adjusted("1100-11-10 12:00:00", "-03:00", "50w00", "66s00").getFourColums().year.ganzi);
		Assert.assertEquals("辛巳", adjusted("1100-12-10 12:00:00", "-03:00", "50w00", "66s00").getFourColums().year.ganzi);
		// 节气窗按「生辰 - 挪动天数」取:高纬各月都不再报窗口不够
		for (int mo = 1; mo <= 12; mo++) {
			String b = String.format("2026-%02d-15 12:00:00", mo);
			Assert.assertNotNull(b, adjusted(b, "+01:00", "10e00", "60n00").getFourColums().month.ganzi);
			Assert.assertNotNull(b, adjusted(b, "-03:00", "50w00", "60s00").getFourColums().month.ganzi);
		}
	}

	private static BaZiDirect adjusted(String birth, String zone, String lon, String lat) {
		BaZiDirect bz = new BaZiDirect(1, birth, zone, lon, lat, TimeZiAlg.DirectTime, false, "年日", true, true, true, true);
		bz.calculate(PhaseType.HuoTu);
		return bz;
	}

	@Test
	public void farBcLichunDriftsPastFebruary() {
		// 儒略历相对季节约 128 年漂一天:公元前 5000 年立春约 03-15、公元前 8000 年约 04-06、公元前 12000 年约 05-04(+08:00)。
		// 立春前的三~五月仍是上一年;期望值与计算服务 kin_year_domain.extreme_pillars 同一口径(太阳视黄经 315°)
		String[][] cases = {
			{"-5000-03-05 12:00:00", "庚子己丑"}, {"-5000-03-20 12:00:00", "辛丑庚寅"}, {"-5000-01-10 12:00:00", "庚子丁亥"},
			{"-8000-03-25 12:00:00", "庚子己丑"}, {"-8000-06-10 12:00:00", "辛丑壬辰"},
			{"-12000-04-20 12:00:00", "庚申己丑"}, {"-12000-05-20 12:00:00", "辛酉庚寅"}, {"-12000-01-15 12:00:00", "庚申丙戌"},
		};
		for (String[] c : cases) {
			Assert.assertEquals(c[0], c[1], yearMonth(direct(c[0], ZONE, "116e24", "39n54", TimeZiAlg.DirectTime)));
			NongLi nl = NongliHelper.getNongLi(-1, c[0], ZONE, "116e24", true, false, true);
			Assert.assertEquals(c[0] + " /nongli", c[1], nl.yearJieqi + nl.monthGanZi);
		}
	}
}
