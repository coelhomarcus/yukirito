package yukirito.daemon;

import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class AgendaTest {

    private static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");

    private static long at(int day, int hour, int minute) {
        return ZonedDateTime.of(2026, 12, day, hour, minute, 0, 0, ZONE).toInstant().toEpochMilli();
    }

    private static long next(String cron, long after) {
        String[] fields = cron.split(" ");
        return new Cron(fields[0], fields[1], fields[2], fields[3], fields[4]).next(after, ZONE);
    }

    @Test
    void findsTheNextTime() {
        long now = at(26, 5, 0); //a Saturday
        assertEquals(at(27, 5, 0), next("0 5 * * *", now), "every day, and never the same moment again");
        assertEquals(at(28, 5, 0), next("0 5 * * 1", now), "the 28th is a Monday");
        assertEquals(at(26, 20, 30), next("30 20 * * 6", now), "still today");
        assertEquals(at(27, 9, 0), next("0 9 * * 7", now), "7 is Sunday, as 0");
        assertEquals(at(26, 5, 10), next("*/10 * * * *", now));
        assertEquals(at(26, 5, 15), next("15,45 4-6 * * *", now));
        assertEquals(at(31, 23, 59), next("59 23 31 12 *", now));
        assertEquals(at(27, 0, 0), next("0 0 31 12 0", now), "with both days, any of them");
    }

    @Test
    void refusesWhatIsNotATime() {
        for (String wrong : List.of("60 5 * * *", "0 24 * * *", "a 5 * * *", "0 5 0 * *", "0 5 * 13 *", "0 5 * * 8", "*/0 5 * * *", "5-1 5 * * *", "1, 5 * * *", "0 5 30 2 *")) {
            assertThrows(IllegalArgumentException.class, () -> next(wrong, at(26, 5, 0)), wrong);
        }
        assertEquals(new Cron("*", "5", "*", "*", "*"), new Cron("", " 5 ", "*", "", "*"), "an empty field is any");
    }

    @Test
    void readsTheTasks() {
        List<Definition.Task> tasks = Agenda.tasks(JsonParser.parseString("[{action:COMMAND,text:'/say oi',pause:0},{action:BACKUP,text:'',pause:5}]").getAsJsonArray());
        assertEquals(List.of(new Definition.Task(Agenda.Action.COMMAND, "say oi", 0), new Definition.Task(Agenda.Action.BACKUP, "", 5)), tasks);
        assertEquals(List.of(300, 0, 0), Agenda.tasks(JsonParser.parseString("[{action:RESTART,text:'',pause:0,warn:300},{action:STOP,text:'',pause:0},{action:START,text:'',pause:0,warn:60}]").getAsJsonArray()).stream().map(Definition.Task::warn).toList());
        for (String wrong : List.of("[{action:STOP,text:'',pause:0,warn:5}]", "[]", "[{action:NADA,text:'',pause:0}]", "[{action:COMMAND,text:' ',pause:0}]", "[{action:COMMAND,text:'stop',pause:0}]", "[{action:STOP,text:'',pause:-1}]")) {
            assertThrows(IllegalArgumentException.class, () -> Agenda.tasks(JsonParser.parseString(wrong).getAsJsonArray()), wrong);
        }
    }
}
