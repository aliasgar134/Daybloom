package app.daybloom;

import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Arrays;
import static app.daybloom.ForegroundLedger.Kind.*;

public final class LedgerTest {
    private static final ZoneId utc=ZoneId.of("UTC");
    private static long time(String start){
        return ZonedDateTime.parse(start).toInstant().toEpochMilli();
    }
    private static long m(int minutes){return 60_000L*minutes;}
    private static void same(long expected,long actual,String message){
        if(expected!=actual)throw new AssertionError(message+" expected "+expected+" but got "+actual);
    }
    private static void transitionTest(){
        long t=time("2026-12-31T08:00Z");
        ForegroundLedger f=new ForegroundLedger(utc,t);
        f.event(t,RESUME,"a","main");
        f.event(t+m(10),RESUME,"a","modal");
        f.event(t+m(11),STOP,"a","main");
        f.event(t+m(14),RESUME,"b","second");
        f.event(t+m(15),PAUSE,"a","modal");
        f.event(t+m(23),LOCK,null,null);
        f.event(t+m(23),OFF,null,null);
        f.event(t+m(33),ON,null,null);
        f.event(t+m(35),UNLOCK,null,null);
        f.event(t+m(35),UNLOCK,null,null);
        f.event(t+m(41),PAUSE,"b","second");
        f.flush(t+m(60));
        ForegroundLedger.Day day=f.days.get(LocalDate.parse("2026-12-31"));
        same(29,day.minutes(),"screen time during unlocked foreground activity");
        same(m(14),day.apps.get("a"),"old activity stop must not steal time");
        same(m(15),day.apps.get("b"),"lock interval excluded");
        same(m(29),day.hours[8],"hourly bucket");
        same(1,day.unlocks,"no double-counted unlocks");
    }
    private static void unprotectedBootTest(){
        long t=time("2027-01-01T07:00Z");
        ForegroundLedger f=new ForegroundLedger(utc,t,false);
        f.event(t,STARTUP,null,null);
        f.event(t+m(1),ON,null,null);
        f.event(t+m(2),RESUME,"reader","main");
        f.event(t+m(9),OFF,null,null);
        f.event(t+m(15),ON,null,null);
        f.flush(t+m(18));
        ForegroundLedger.Day day=f.days.get(LocalDate.parse("2027-01-01"));
        same(10,day.minutes(),"no credential or keyguard events after boot");
        if(f.reportsUnlocks())throw new AssertionError("unlock support must not be invented");
        f.event(t+m(18),LOCK,null,null);
        f.event(t+m(20),RESUME,"reader","another");
        f.event(t+m(23),UNLOCK,null,null);
        f.flush(t+m(26));
        same(13,day.minutes(),"an explicit lock still wins on a device without a PIN");
        same(1,day.unlocks,"one actual unlock");
        if(!f.reportsUnlocks())throw new AssertionError("real unlock was ignored");
    }
    private static void midnightTest(){
        long t=time("2026-12-31T23:00Z");
        ForegroundLedger f=new ForegroundLedger(utc,t);
        f.event(t-m(5),RESUME,"reading","book");
        f.event(t+m(69),SHUTDOWN,null,null);
        f.event(t+m(120),STARTUP,null,null);
        f.event(t+m(121),RESUME,"home","launcher");
        f.event(t+m(122),UNLOCK,null,null);
        f.flush(t+m(124));
        same(2,f.days.size(),"two days");
        same(60,f.days.get(LocalDate.parse("2026-12-31")).minutes(),"clamp prior day");
        ForegroundLedger.Day d=f.days.get(LocalDate.parse("2027-01-01"));
        same(11,d.minutes(),"ignore shutdown and lock");
        same(m(9),d.hours[0],"partial hour");
        same(m(2),d.hours[1],"post unlock");
    }
    private static void dstTest(String start, int hours,int repeatedHour,int minutes) {
        ZoneId ny=ZoneId.of("America/New_York");
        LocalDate date=LocalDate.parse(start);
        long midnight=date.atStartOfDay(ny).toInstant().toEpochMilli();
        ForegroundLedger ledger=new ForegroundLedger(ny,midnight);
        ledger.event(midnight,RESUME,"active","app");
        ledger.flush(date.plusDays(1).atStartOfDay(ny).toInstant().toEpochMilli());
        ForegroundLedger.Day d=ledger.days.get(date);
        same(hours*60,d.minutes(),"DST day length");
        same(m(minutes),d.hours[repeatedHour],"hour in the DST shift");
    }
    private static void roundingTest(){
        ForegroundLedger.Day day=new ForegroundLedger.Day();
        long[] appTimes={31000,32000,29000,28000};
        for(int i=0;i<appTimes.length;i++)day.add("app"+i,i,appTimes[i]);
        same(2,day.minutes(),"two minutes overall");
        same(2,Arrays.stream(day.round(day.hours)).sum(),"all bars add up");
        same(2,Arrays.stream(day.round(appTimes)).sum(),"app durations add up");
        same(1,day.round(appTimes)[1],"largest remainder");
    }
    public static void main(String[] args){
        transitionTest();midnightTest();roundingTest();unprotectedBootTest();
        dstTest("2026-03-08",23,2,0);
        dstTest("2026-11-01",25,1,120);
        System.out.println("6 Android ledger scenarios passed.");
    }
}
