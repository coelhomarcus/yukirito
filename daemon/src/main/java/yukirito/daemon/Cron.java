package yukirito.daemon;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.BitSet;

/** When something happens again, in the five fields of cron: minute, hour, day of the month, month and day of the week, where Sunday is 0. */
record Cron(String minute, String hour, String day, String month, String week) {

    /** A date like February 30th never comes. */
    private static final int FARTHEST = 366 * 8;

    Cron {
        minute = tidy(minute);
        hour = tidy(hour);
        day = tidy(day);
        month = tidy(month);
        week = tidy(week);
    }

    private static String tidy(String field) {
        String text = field.replaceAll("\\s", "");
        return text.isEmpty() ? "*" : text;
    }

    /** The first time after a moment. Throws if a field is wrong or there is no such day. */
    long next(long after, ZoneId zone) {
        BitSet minutes = read(minute, 0, 59, "o minuto"), hours = read(hour, 0, 23, "a hora"), days = read(day, 1, 31, "o dia do mês"), months = read(month, 1, 12, "o mês"), weekdays = read(week, 0, 7, "o dia da semana");
        if (weekdays.get(7)) weekdays.set(0);
        //as cron does: with both days chosen, any of them is enough
        boolean both = !day.startsWith("*") && !week.startsWith("*");
        LocalDate date = Instant.ofEpochMilli(after).atZone(zone).toLocalDate();
        for (int i = 0; i < FARTHEST; i++, date = date.plusDays(1)) {
            boolean inMonth = days.get(date.getDayOfMonth()), inWeek = weekdays.get(date.getDayOfWeek().getValue() % 7);
            if (!months.get(date.getMonthValue()) || !(both ? inMonth || inWeek : inMonth && inWeek)) continue;
            for (int h = hours.nextSetBit(0); h >= 0; h = hours.nextSetBit(h + 1)) {
                for (int m = minutes.nextSetBit(0); m >= 0; m = minutes.nextSetBit(m + 1)) {
                    long at = ZonedDateTime.of(date, java.time.LocalTime.of(h, m), zone).toInstant().toEpochMilli();
                    if (at > after) return at;
                }
            }
        }
        throw new IllegalArgumentException("Esse dia nunca chega: confira o dia e o mês.");
    }

    /** One field, like *, 5, 1-5, 1,3 or *&#47;10. */
    private static BitSet read(String field, int least, int most, String name) {
        BitSet set = new BitSet();
        for (String part : field.split(",", -1)) {
            if (!part.matches("(\\*|\\d{1,2}(-\\d{1,2})?)(/\\d{1,2})?")) throw wrong(field, name);
            String[] sides = part.split("/");
            int step = sides.length > 1 ? Integer.parseInt(sides[1]) : 1, from = least, to = most;
            if (!sides[0].equals("*")) {
                String[] ends = sides[0].split("-");
                from = Integer.parseInt(ends[0]);
                to = ends.length > 1 ? Integer.parseInt(ends[1]) : sides.length > 1 ? most : from;
            }
            if (step < 1 || from < least || to > most || from > to) throw wrong(field, name);
            for (int value = from; value <= to; value += step) set.set(value);
        }
        return set;
    }

    private static IllegalArgumentException wrong(String field, String name) {
        return new IllegalArgumentException("Não entendi " + name + ": " + field);
    }
}
