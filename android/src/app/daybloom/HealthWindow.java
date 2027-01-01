package app.daybloom;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/** Local calendar boundaries are intentional, including when the time zone changes offset. */
final class HealthWindow {
    final Instant dayStart,dayEnd,sleepStart,sleepEnd;
    final ZoneId zone;

    HealthWindow(String stamp,Instant now,ZoneId zone){
        this.zone=zone;
        LocalDate today=now.atZone(zone).toLocalDate();
        LocalDate day=LocalDate.parse(stamp);
        if(day.isAfter(today)||day.isBefore(today.minusDays(29)))throw new IllegalArgumentException();
        dayStart=day.atStartOfDay(zone).toInstant();
        dayEnd=earlier(now,day.plusDays(1).atStartOfDay(zone).toInstant());
        sleepStart=day.minusDays(1).atTime(18,0).atZone(zone).toInstant();
        sleepEnd=earlier(now,day.atTime(12,0).atZone(zone).toInstant());
    }

    private static Instant earlier(Instant a,Instant b){return a.isBefore(b)?a:b;}
    static int minutes(long millis){return checked(millis/60000.0,1440);}
    static int steps(long total){return checked(total,300000);}
    static int milliliters(double liters){return checked(liters*1000,30000);}
    static int kilocalories(double value){return checked(value,20000);}
    static int meters(double value){return checked(value,200000);}
    private static int checked(double value,int max){
        if(!Double.isFinite(value)||value<0||value>max)throw new IllegalArgumentException();
        return (int)Math.round(value);
    }
}
