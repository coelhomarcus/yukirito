package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.IOException;
import java.time.Duration;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.UnaryOperator;

/** What happens by itself at a time somebody chose on the panel: each server has its schedules, and each schedule one or more tasks, in order. */
final class Agenda {

    enum Action {
        /** Types something on the console of the server. */
        COMMAND, START, STOP, RESTART, BACKUP,
        /** A backup only of the worlds. */
        WORLD
    }

    /** Later than this, because this program was off, it does not happen any more. */
    static final long LATE = Duration.ofMinutes(5).toMillis();
    private static final int LONGEST_COMMAND = 1000, LONGEST_NAME = 60, MOST_TASKS = 10, LONGEST_PAUSE = 900;

    static final int MOST = 30;

    private final Servers servers;
    private final Backups backups;
    /** Those whose tasks are going on, by the server and the number. */
    private final Set<String> running = ConcurrentHashMap.newKeySet();

    Agenda(Servers servers, Backups backups) {
        this.servers = servers;
        this.backups = backups;
    }

    void start() {
        Thread.ofPlatform().daemon().name("agenda").start(() -> {
            while (true) {
                try {
                    Thread.sleep(1000);
                } catch (InterruptedException e) {
                    return;
                }
                long now = System.currentTimeMillis();
                for (Server server : servers.all()) {
                    for (Definition.Schedule schedule : server.read(one -> List.copyOf(one.schedules))) {
                        try {
                            check(server, schedule, now);
                        } catch (IOException | RuntimeException e) {
                            System.err.println("Agenda de " + server.id + ": " + e.getMessage());
                        }
                    }
                }
            }
        });
    }

    private void check(Server server, Definition.Schedule schedule, long now) throws IOException {
        if (!schedule.active() || schedule.at() == 0 || now < schedule.at()) return;
        //what comes next is kept before anything happens, so that a restart does not bring the same one back
        long next = schedule.once() ? 0 : schedule.cron().next(now, ZoneId.systemDefault());
        change(server, schedule.id(), one -> with(one, !one.once(), next, one.lastAt(), one.lastError()));
        if (now - schedule.at() > LATE) finish(server, schedule.id(), now, "O daemon estava desligado na hora.");
        else if (!schedule.online() || schedule.tasks().getFirst().action() == Action.START || server.unit.state() == Unit.State.ON) begin(server, schedule, now);
    }

    private static Definition.Schedule with(Definition.Schedule one, boolean active, long at, long lastAt, String lastError) {
        return new Definition.Schedule(one.id(), one.name(), one.cron(), active, one.once(), one.online(), at, lastAt, lastError, one.tasks());
    }

    private static void change(Server server, long id, UnaryOperator<Definition.Schedule> change) throws IOException {
        server.change(one -> one.schedules.replaceAll(schedule -> schedule.id() == id ? change.apply(schedule) : schedule));
    }

    private static void finish(Server server, long id, long now, String error) throws IOException {
        change(server, id, one -> with(one, one.active(), one.at(), now, error == null ? "" : error));
    }

    /** @return false if it is already going on */
    private boolean begin(Server server, Definition.Schedule schedule, long now) throws IOException {
        String key = server.id + "/" + schedule.id();
        if (!running.add(key)) return false;
        try {
            finish(server, schedule.id(), now, null);
        } catch (IOException e) {
            running.remove(key);
            throw e;
        }
        Thread.startVirtualThread(() -> {
            String error;
            try {
                error = run(server, schedule);
            } catch (RuntimeException e) {
                error = String.valueOf(e.getMessage());
            }
            running.remove(key);
            try {
                if (error != null) finish(server, schedule.id(), now, error);
            } catch (IOException e) {
                System.err.println("Agenda de " + server.id + ": " + e.getMessage());
            }
        });
        return true;
    }

    /** One task after the other. The first that fails ends it. @return what went wrong, null if nothing */
    private String run(Server server, Definition.Schedule schedule) {
        for (Definition.Task task : schedule.tasks()) {
            try {
                Thread.sleep(task.pause() * 1000L);
                switch (task.action()) {
                    case COMMAND -> {
                        if (!server.unit.command(task.text())) return "O servidor estava desligado.";
                    }
                    case START, STOP, RESTART -> {
                        String action = task.action().name().toLowerCase();
                        if (task.warn() == 0 || server.unit.state() != Unit.State.ON) server.turn(action);
                        else if (!server.warn(action, task.warn()).await()) return "Foi cancelado enquanto avisava no chat.";
                    }
                    case BACKUP, WORLD -> backups.makeNow(server, task.text(), task.action() == Action.WORLD);
                }
            } catch (IOException | IllegalArgumentException e) {
                if ((task.action() == Action.BACKUP || task.action() == Action.WORLD) && e instanceof IllegalArgumentException) servers.notices().backupFailed(server.name(), "Era a hora de " + schedule.name() + ", mas não começou: " + e.getMessage()); //one that began is told by who makes it
                return e.getMessage();
            } catch (InterruptedException e) {
                return "O daemon parou.";
            }
        }
        return null;
    }

    /** The backup that a new server begins with, at dawn, when no other server makes its own. @param own what it already has */
    static Definition.Schedule daily(List<Definition.Schedule> own, Collection<Server> others) {
        Set<String> taken = new HashSet<>();
        for (Server server : others) for (Definition.Schedule schedule : server.read(one -> List.copyOf(one.schedules))) taken.add(schedule.cron().hour() + ":" + schedule.cron().minute());
        int at = 5 * 60;
        while (at < 8 * 60 && taken.contains(at / 60 + ":" + at % 60)) at += 10;
        Cron cron = new Cron(String.valueOf(at % 60), String.valueOf(at / 60), "*", "*", "*");
        return new Definition.Schedule(own.stream().mapToLong(Definition.Schedule::id).max().orElse(0) + 1, "Backup todo dia", cron, true, false, false, cron.next(System.currentTimeMillis(), ZoneId.systemDefault()), 0, "", List.of(new Definition.Task(Action.BACKUP, "Da madrugada", 0)));
    }

    // ---- what the panel asks

    JsonObject list(Server server) {
        JsonArray list = new JsonArray();
        for (Definition.Schedule schedule : server.read(one -> List.copyOf(one.schedules))) {
            JsonObject json = tell(schedule);
            json.addProperty("id", schedule.id());
            if (schedule.active() && schedule.at() > 0) json.addProperty("next", schedule.at());
            if (schedule.lastAt() > 0) json.addProperty("last", schedule.lastAt());
            if (!schedule.lastError().isEmpty()) json.addProperty("error", schedule.lastError());
            if (running.contains(server.id + "/" + schedule.id())) json.addProperty("running", true);
            list.add(json);
        }
        JsonObject answer = new JsonObject();
        answer.add("schedules", list);
        return answer;
    }

    /** What somebody chose of it, as `read` takes it back. */
    static JsonObject tell(Definition.Schedule schedule) {
        JsonObject json = new JsonObject();
        json.addProperty("name", schedule.name());
        json.addProperty("minute", schedule.cron().minute());
        json.addProperty("hour", schedule.cron().hour());
        json.addProperty("day", schedule.cron().day());
        json.addProperty("month", schedule.cron().month());
        json.addProperty("week", schedule.cron().week());
        json.addProperty("active", schedule.active());
        json.addProperty("once", schedule.once());
        json.addProperty("online", schedule.online());
        JsonArray tasks = new JsonArray();
        for (Definition.Task task : schedule.tasks()) {
            JsonObject one = new JsonObject();
            one.addProperty("action", task.action().name());
            one.addProperty("text", task.text());
            one.addProperty("pause", task.pause());
            one.addProperty("warn", task.warn());
            tasks.add(one);
        }
        json.add("tasks", tasks);
        return json;
    }

    /** One that never happened yet. Refuses what isn't right. */
    static Definition.Schedule read(long id, JsonObject body) {
        String name = plain(body.get("name").getAsString());
        if (name.isEmpty()) throw new IllegalArgumentException("Dê um nome.");
        if (name.length() > LONGEST_NAME) throw new IllegalArgumentException("O nome passa de " + LONGEST_NAME + " letras.");
        Cron cron = new Cron(body.get("minute").getAsString(), body.get("hour").getAsString(), body.get("day").getAsString(), body.get("month").getAsString(), body.get("week").getAsString());
        long next = cron.next(System.currentTimeMillis(), ZoneId.systemDefault());
        boolean active = body.get("active").getAsBoolean();
        return new Definition.Schedule(id, name, cron, active, body.get("once").getAsBoolean(), body.get("online").getAsBoolean(), active ? next : 0, 0, "", tasks(body.getAsJsonArray("tasks")));
    }

    /** @param body a whole schedule with its tasks. With an id it takes the place of that one, and without it is new */
    JsonObject save(Server server, JsonObject body) throws IOException {
        Definition.Schedule fresh = read(0, body);
        long[] id = {body.has("id") ? body.get("id").getAsLong() : 0};
        server.change(one -> {
            if (id[0] == 0) {
                if (one.schedules.size() >= MOST) throw new IllegalArgumentException("A agenda está cheia: são " + MOST + " no máximo.");
                id[0] = one.schedules.stream().mapToLong(Definition.Schedule::id).max().orElse(0) + 1;
                one.schedules.add(as(fresh, id[0], 0));
                return;
            }
            if (one.schedules.stream().noneMatch(schedule -> schedule.id() == id[0])) throw gone();
            one.schedules.replaceAll(old -> old.id() == id[0] ? as(fresh, id[0], old.lastAt()) : old);
        });
        JsonObject answer = list(server);
        answer.addProperty("saved", id[0]);
        return answer;
    }

    private static Definition.Schedule as(Definition.Schedule one, long id, long lastAt) {
        return new Definition.Schedule(id, one.name(), one.cron(), one.active(), one.once(), one.online(), one.at(), lastAt, "", one.tasks());
    }

    private static IllegalArgumentException gone() {
        return new IllegalArgumentException("Isso já saiu da agenda.");
    }

    static List<Definition.Task> tasks(JsonArray given) {
        List<Definition.Task> tasks = new ArrayList<>();
        for (JsonElement element : given) {
            JsonObject json = element.getAsJsonObject();
            Action action;
            try {
                action = Action.valueOf(json.get("action").getAsString());
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("Escolha o que vai acontecer.");
            }
            String text = action == Action.COMMAND || action == Action.BACKUP || action == Action.WORLD ? plain(json.get("text").getAsString()) : "";
            if (action == Action.COMMAND) {
                text = text.replaceFirst("^/", "");
                if (text.isEmpty()) throw new IllegalArgumentException("Escreva o comando.");
                if (text.matches("(?i)(stop|end|shutdown|restart)( .*)?")) throw new IllegalArgumentException("Para isso, use as tarefas de ligar, desligar e reiniciar.");
            }
            int longest = action == Action.COMMAND ? LONGEST_COMMAND : LONGEST_NAME, pause = json.get("pause").getAsInt();
            if (text.length() > longest) throw new IllegalArgumentException("O texto passa de " + longest + " letras.");
            if (pause < 0 || pause > LONGEST_PAUSE) throw new IllegalArgumentException("A espera vai de 0 a " + LONGEST_PAUSE + " segundos.");
            int warn = (action == Action.STOP || action == Action.RESTART) && json.has("warn") ? json.get("warn").getAsInt() : 0;
            if (warn != 0) Countdown.check(action.name().toLowerCase(), warn);
            tasks.add(new Definition.Task(action, text, pause, warn));
        }
        if (tasks.isEmpty()) throw new IllegalArgumentException("Falta ao menos uma tarefa.");
        if (tasks.size() > MOST_TASKS) throw new IllegalArgumentException("São " + MOST_TASKS + " tarefas no máximo.");
        return tasks;
    }

    private static String plain(String text) {
        return text.replaceAll("\\p{Cntrl}", " ").strip();
    }

    JsonObject remove(Server server, long id) throws IOException {
        server.change(one -> one.schedules.removeIf(schedule -> schedule.id() == id));
        return list(server);
    }

    /** Does it now, without changing when it comes next. */
    JsonObject runNow(Server server, long id) throws IOException {
        Definition.Schedule schedule = server.read(one -> one.schedules.stream().filter(each -> each.id() == id).findFirst().orElse(null));
        if (schedule == null) throw gone();
        if (!begin(server, schedule, System.currentTimeMillis())) throw new IllegalArgumentException("Já está acontecendo.");
        return list(server);
    }
}
