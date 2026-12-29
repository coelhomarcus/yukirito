package yukirito.daemon;

import java.io.IOException;
import java.io.StringReader;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** What of server.properties the panel shows as a form. All the rest is of whoever edits the file. */
final class Options {

    static final String FILE = "server.properties";
    private static final int LARGEST = 1 << 20;
    private static final List<String> SWITCH = List.of("true", "false");

    /**
     * @param words the ones it can be, null for a number or a text. The place in the list is what versions before 1.14 write
     * @param most of a number, or how long a text can be
     * @param start what it is where there is no file yet, null for the ones that not every version has
     * @param command what changes it with the server on, with true and false as on and off, null if it only counts from the next start
     * @param shape of a text that isn't the message, null for the others
     */
    private record Rule(List<String> words, int least, int most, String start, String command, Pattern shape) {

        Rule(List<String> words, int least, int most, String start, String command) {
            this(words, least, most, start, command, null);
        }

        String check(String name, String given) {
            String value = given.strip();
            if (shape != null) {
                if (!shape.matcher(value).matches()) throw new IllegalArgumentException("Valor inválido para " + name + ".");
            } else if (words != null) {
                if (!words.contains(value)) throw new IllegalArgumentException("Valor desconhecido para " + name + ".");
            } else if (most == LONGEST_MOTD) {
                value = value.replace("\r\n", "\n");
                if (value.length() > most) throw new IllegalArgumentException("A mensagem passa de " + most + " letras.");
                if (value.chars().filter(each -> each == '\n').count() > 1) throw new IllegalArgumentException("A mensagem tem no máximo duas linhas.");
                if (value.chars().anyMatch(each -> each != '\n' && Character.isISOControl(each))) throw new IllegalArgumentException("A mensagem tem uma letra que não vale.");
            } else if (!value.matches("\\d{1,9}") || Integer.parseInt(value) < least || Integer.parseInt(value) > most) {
                throw new IllegalArgumentException("O valor de " + name + " vai de " + least + " a " + most + ".");
            } else {
                value = String.valueOf(Integer.parseInt(value));
            }
            return value;
        }
    }

    private static final int LONGEST_MOTD = 300;
    private static final Map<String, Rule> RULES = new LinkedHashMap<>();

    static {
        RULES.put("motd", new Rule(null, 0, LONGEST_MOTD, "A Minecraft Server", null));
        RULES.put("max-players", new Rule(null, 1, 10_000, "20", null));
        RULES.put("gamemode", new Rule(List.of("survival", "creative", "adventure", "spectator"), 0, 0, "survival", "defaultgamemode"));
        RULES.put("force-gamemode", new Rule(SWITCH, 0, 0, null, null));
        RULES.put("difficulty", new Rule(List.of("peaceful", "easy", "normal", "hard"), 0, 0, "easy", "difficulty"));
        RULES.put("pvp", new Rule(SWITCH, 0, 0, null, null));
        RULES.put("allow-flight", new Rule(SWITCH, 0, 0, "false", null));
        RULES.put("white-list", new Rule(SWITCH, 0, 0, "false", "whitelist"));
        RULES.put("online-mode", new Rule(SWITCH, 0, 0, "true", null));
        RULES.put("view-distance", new Rule(null, 2, 32, "10", null));
        RULES.put("simulation-distance", new Rule(null, 3, 32, null, null));
        RULES.put("spawn-protection", new Rule(null, 0, 1000, "16", null));
        RULES.put("allow-nether", new Rule(SWITCH, 0, 0, null, null));
        RULES.put("spawn-monsters", new Rule(SWITCH, 0, 0, null, null));
        RULES.put("enable-command-block", new Rule(SWITCH, 0, 0, null, null));
        //of the resource pack, which Textures writes together
        RULES.put("resource-pack", new Rule(null, 0, 0, "", null, Pattern.compile("|https?://[^\\s\\p{Cntrl}]{1,1000}")));
        for (String sum : List.of("resource-pack-sha1", "resource-pack-hash")) RULES.put(sum, new Rule(null, 0, 0, null, null, Pattern.compile("|[0-9a-fA-F]{40}")));
        RULES.put("require-resource-pack", new Rule(SWITCH, 0, 0, null, null));
        RULES.put("resource-pack-prompt", new Rule(null, 0, 0, null, null, Pattern.compile("[^\\p{Cntrl}]{0,2000}")));
    }

    private Options() {
    }

    /** What each one is, only those this version of the game has. @param waiting what was chosen and the running server may have written over */
    static Map<String, String> read(Folder folder, Map<String, String> waiting) throws IOException {
        String text = text(folder);
        java.util.Properties file = parse(text == null ? "" : text);
        Map<String, String> values = new LinkedHashMap<>();
        RULES.forEach((key, rule) -> {
            String value = waiting.getOrDefault(key, file.getProperty(key, rule.start));
            if (value == null) return;
            value = key.equals("motd") ? value : value.strip();
            if (rule.words != null && rule.words != SWITCH && value.matches("\\d") && Integer.parseInt(value) < rule.words.size()) value = rule.words.get(Integer.parseInt(value));
            values.put(key, value);
        });
        return values;
    }

    /** Refuses what the game would not take, before anything is written. */
    static Map<String, String> check(Map<String, String> given) {
        Map<String, String> values = new LinkedHashMap<>();
        given.forEach((key, value) -> {
            Rule rule = RULES.get(key);
            if (rule == null) throw new IllegalArgumentException("Esta opção não se muda por aqui: " + key + ".");
            values.put(key, rule.check(key, value));
        });
        return values;
    }

    /** Only these lines of the file change. */
    static void write(Folder folder, Map<String, String> values) throws IOException {
        String text = text(folder);
        java.util.Properties file = parse(text == null ? "" : text);
        Map<String, String> lines = new LinkedHashMap<>();
        values.forEach((key, value) -> {
            List<String> words = RULES.get(key).words;
            //every version takes the number, and the old ones take nothing else
            boolean number = words != null && words != SWITCH && file.getProperty(key, "0").strip().matches("\\d+");
            lines.put(key, number ? String.valueOf(words.indexOf(value)) : escape(value));
        });
        String next = Properties.with(text == null ? "" : text, lines);
        if (!next.equals(text)) folder.write(FILE, next.getBytes(StandardCharsets.UTF_8));
    }

    /** What to type for it to count right away, null if it waits for the next start. */
    static String command(String key, String value) {
        String command = RULES.get(key).command;
        return command == null ? null : command + " " + switch (value) {
            case "true" -> "on";
            case "false" -> "off";
            default -> value;
        };
    }

    /** What somebody wrote by hand in the file, of the keys that were waiting. */
    static Map<String, String> again(String text, Map<String, String> waiting) {
        java.util.Properties file = parse(text);
        Map<String, String> kept = new LinkedHashMap<>();
        waiting.keySet().forEach(key -> {
            String value = file.getProperty(key);
            if (value == null) return;
            try {
                kept.putAll(check(Map.of(key, value)));
            } catch (IllegalArgumentException ignored) { //it is of whoever wrote it, and stays only in the file
            }
        });
        return kept;
    }

    /** Null if there is none yet. */
    private static String text(Folder folder) throws IOException {
        byte[] bytes = folder.read(FILE, LARGEST);
        if (bytes == null && folder.has(FILE)) throw new IllegalArgumentException("O " + FILE + " não é um arquivo comum.");
        return bytes == null ? null : new String(bytes, StandardCharsets.UTF_8);
    }

    private static java.util.Properties parse(String text) {
        java.util.Properties file = new java.util.Properties();
        try {
            file.load(new StringReader(text));
        } catch (IOException | IllegalArgumentException e) {
            throw new IllegalArgumentException("O " + FILE + " tem uma linha estragada: corrija em Arquivos.");
        }
        return file;
    }

    /** As Java writes it: old versions of the game only read plain letters. */
    static String escape(String value) {
        StringBuilder text = new StringBuilder();
        for (char each : value.toCharArray()) {
            if (each == '\\') text.append("\\\\");
            else if (each == '\n') text.append("\\n");
            else if (each < ' ' || each > '~') text.append(String.format("\\u%04X", (int) each));
            else if (each == ' ' && text.isEmpty()) text.append("\\ ");
            else text.append(each);
        }
        return text.toString();
    }
}
