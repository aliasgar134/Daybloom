package app.daybloom;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;

public final class HealthWindowTest {
    private static void check(boolean value){if(!value)throw new AssertionError();}
    private static void rejected(Runnable job){
        try{job.run();throw new AssertionError("Invalid input accepted");}catch(IllegalArgumentException expected){}
    }
    public static void main(String[] args){
        ZoneId ny=ZoneId.of("America/New_York");
        Instant now=Instant.parse("2026-03-12T12:25:00Z");
        HealthWindow current=new HealthWindow("2026-03-12",now,ny);
        check(current.dayEnd.equals(now)&&current.sleepEnd.equals(now));
        check(current.dayStart.equals(Instant.parse("2026-03-12T04:00:00Z")));
        check(current.sleepStart.equals(Instant.parse("2026-03-11T22:00:00Z")));
        HealthWindow spring=new HealthWindow("2026-03-08",now,ny);
        check(Duration.between(spring.dayStart,spring.dayEnd).toHours()==23);
        check(Duration.between(spring.sleepStart,spring.sleepEnd).toHours()==17);
        HealthWindow fall=new HealthWindow("2026-11-01",Instant.parse("2026-11-02T14:10:00Z"),ny);
        check(Duration.between(fall.dayStart,fall.dayEnd).toHours()==25);
        check(Duration.between(fall.sleepStart,fall.sleepEnd).toHours()==19);
        rejected(()->new HealthWindow("2026-03-13",now,ny));
        rejected(()->new HealthWindow("2026-02-10",now,ny));
        check(HealthWindow.minutes(26430000)==441);
        check(HealthWindow.milliliters(1.375)==1375);
        check(HealthWindow.steps(8276)==8276);
        rejected(()->HealthWindow.steps(-1));
        rejected(()->HealthWindow.minutes(Long.MAX_VALUE));
        rejected(()->HealthWindow.milliliters(Double.NaN));
        rejected(()->HealthWindow.milliliters(100));
        check(HealthWindow.kilocalories(512.4)==512);
        check(HealthWindow.meters(7420.6)==7421);
        rejected(()->HealthWindow.kilocalories(20001));
        rejected(()->HealthWindow.meters(-3));
        System.out.println("Health windows, clock changes, conversions and validation passed");
    }
}
