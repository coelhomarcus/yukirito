package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.DateTimeException;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

/** Who is on a server, and its lists: operators, whitelist and banned. The game keeps them, and is who changes them, by commands. */
final class Players {

    /** @param list the file it changes, null for none @param in if the player ends up in it */
    private record Deed(String command, String list, boolean in, boolean reason) {
    }

    private static final String OPS = "ops.json", WHITE = "whitelist.json", BANNED = "banned-players.json", SEEN = "usercache.json";
    private static final Map<String, Deed> DEEDS = Map.of(
            "op", new Deed("op", OPS, true, false), "deop", new Deed("deop", OPS, false, false),
            "allow", new Deed("whitelist add", WHITE, true, false), "disallow", new Deed("whitelist remove", WHITE, false, false),
            "ban", new Deed("ban", BANNED, true, true), "pardon", new Deed("pardon", BANNED, false, false),
            "kick", new Deed("kick", null, false, true));
    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss Z");
    private static final int LARGEST = 8 << 20, MOST_SEEN = 200, LONGEST_REASON = 200;
    /** How long the game has to change the list, which may ask Mojang who somebody is. */
    private static final int TRIES = 60, PAUSE = 100;

    private Players() {
    }

    static JsonObject list(Server server) throws IOException {
        JsonObject answer = new JsonObject();
        if (server.unit.state() == Unit.State.ON) {
            try {
                Query.Answer now = Query.ask(server.read(one -> one.port));
                JsonArray names = new JsonArray();
                now.names().stream().sorted(String.CASE_INSENSITIVE_ORDER).forEach(names::add);
                answer.add("online", names);
                answer.addProperty("count", now.count());
                answer.addProperty("most", now.most());
            } catch (IOException ignored) { //the page says that it is not known
            }
        }
        JsonArray operators = new JsonArray(), allowed = new JsonArray(), banned = new JsonArray(), seen = new JsonArray();
        for (JsonObject one : read(server.folder, OPS)) operators.add(name(one));
        for (JsonObject one : read(server.folder, WHITE)) allowed.add(name(one));
        for (JsonObject one : read(server.folder, BANNED)) {
            JsonObject ban = new JsonObject();
            ban.addProperty("name", name(one));
            ban.addProperty("reason", text(one, "reason"));
            ban.addProperty("by", text(one, "source"));
            ban.addProperty("at", when(text(one, "created")));
            banned.add(ban);
        }
        List<JsonObject> known = new ArrayList<>(read(server.folder, SEEN));
        known.sort(Comparator.comparingLong((JsonObject one) -> when(text(one, "expiresOn"))).reversed());
        known.stream().limit(MOST_SEEN).forEach(one -> seen.add(name(one)));
        answer.add("operators", operators);
        answer.add("allowed", allowed);
        answer.add("banned", banned);
        answer.add("seen", seen);
        answer.addProperty("whitelist", server.options().getOrDefault("white-list", "false").equals("true"));
        return answer;
    }

    /** Types the command, and waits for the list to say that it worked: what the console prints may come from anybody. */
    static void act(Server server, String action, String name, String reason) throws IOException, InterruptedException {
        Deed deed = DEEDS.get(action);
        if (deed == null) throw new IllegalArgumentException("Ação desconhecida.");
        String command = command(deed, name, reason);
        if (server.unit.state() != Unit.State.ON) throw new IllegalArgumentException("O servidor precisa estar no ar.");
        if (deed.list != null && has(server.folder, deed.list, name) == deed.in) return;
        if (!server.unit.command(command)) throw new IllegalArgumentException("O servidor está desligado.");
        if (deed.list == null) return;
        for (int i = 0; i < TRIES; i++) {
            Thread.sleep(PAUSE);
            if (has(server.folder, deed.list, name) == deed.in) return;
        }
        throw new IllegalArgumentException(deed.in ? "O servidor não aceitou. Confira se o nome está certo: o motivo está no console." : "O servidor não tirou " + name + " da lista. O motivo está no console.");
    }

    static String command(String action, String name, String reason) {
        return command(DEEDS.get(action), name, reason);
    }

    /** A name is only letters that a command cannot take for something else. Those who come from Bedrock have a dot before it. */
    private static String command(Deed deed, String given, String said) {
        String name = given.strip(), reason = said.replaceAll("[\\p{Cntrl}\\s]+", " ").strip();
        if (!name.matches("[.*]?[A-Za-z0-9_]{1,16}")) throw new IllegalArgumentException("O nome de um jogador tem até 16 letras, números ou _.");
        if (reason.length() > LONGEST_REASON) throw new IllegalArgumentException("O motivo passa de " + LONGEST_REASON + " letras.");
        return deed.command + " " + name + (deed.reason && !reason.isEmpty() ? " " + reason : "");
    }

    private static boolean has(Folder folder, String file, String name) throws IOException {
        return read(folder, file).stream().anyMatch(one -> name(one).equalsIgnoreCase(name.strip()));
    }

    /** Those with a name. Empty if there is no file, or it is being written right now. */
    private static List<JsonObject> read(Folder folder, String file) throws IOException {
        byte[] bytes = folder.read(file, LARGEST);
        if (bytes == null) return List.of();
        List<JsonObject> all = new ArrayList<>();
        try {
            for (JsonElement each : JsonParser.parseString(new String(bytes, StandardCharsets.UTF_8)).getAsJsonArray()) if (each.isJsonObject() && !name(each.getAsJsonObject()).isEmpty()) all.add(each.getAsJsonObject());
        } catch (JsonParseException | IllegalStateException ignored) {
        }
        return all;
    }

    private static String name(JsonObject one) {
        return text(one, "name");
    }

    private static String text(JsonObject one, String key) {
        JsonElement value = one.get(key);
        return value == null || !value.isJsonPrimitive() ? "" : value.getAsString();
    }

    private static long when(String text) {
        try {
            return OffsetDateTime.parse(text, WHEN).toInstant().toEpochMilli();
        } catch (DateTimeException e) {
            return 0;
        }
    }
}
