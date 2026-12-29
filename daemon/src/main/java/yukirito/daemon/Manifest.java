package yukirito.daemon;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The yukirito.json of a repository: the servers it has. Its fields are in docs/GITHUB.md and docs/yukirito.schema.json, which change together with this.
 * Anybody can write one, so nothing in it is trusted, and a field that doesn't exist is refused: it is almost always one that was typed wrong.
 */
record Manifest(String name, Map<String, Variable> variables, List<One> servers) {

    /** Has only one of the three. @param length of what is made up, 0 for none @param question what is asked of who creates it */
    record Variable(String value, int length, String question) {
    }

    /**
     * One of its servers.
     *
     * @param key what it is called in the file, and by the others in it
     * @param software the id of one of ours
     * @param port the one it would like, 0 for any
     * @param files where they come from, in order: a folder of the repository or, after "release:", a .zip of the release. The last ones go over the others
     * @param fill which of the files have ${...} in them
     */
    record One(String key, String name, String software, String version, int memory, int port, boolean internal, int java, String flags, boolean again, List<String> files, List<String> fill, Map<String, Variable> variables) {
    }

    static final String FILE = "yukirito.json", RELEASE = "release:";
    static final int MOST_SERVERS = 30, LARGEST = 1 << 20, LONGEST_SECRET = 256;
    private static final Set<String> FIELDS = Set.of("$schema", "name", "variables", "servers"),
            OWN = Set.of("name", "program", "version", "memory", "port", "access", "java", "flags", "restart", "files", "fill", "variables");

    private static IllegalArgumentException wrong(String where, String what) {
        return new IllegalArgumentException("O " + FILE + " tem um erro" + (where.isEmpty() ? "" : " em " + where) + ": " + what);
    }

    static Manifest read(String text) {
        JsonObject json;
        try {
            json = JsonParser.parseString(text).getAsJsonObject();
        } catch (JsonParseException | IllegalStateException e) {
            throw new IllegalArgumentException("O " + FILE + " não é um JSON válido. Falta ou sobra alguma vírgula, aspas ou chave?");
        }
        known(json, FIELDS, "");
        JsonObject all = object(json, "servers", "");
        if (all == null || all.isEmpty()) throw wrong("", "falta dizer os servidores, em \"servers\".");
        if (all.size() > MOST_SERVERS) throw wrong("servers", "são no máximo " + MOST_SERVERS + " servidores.");
        List<One> servers = new ArrayList<>();
        for (String key : all.keySet()) {
            String where = "servers." + key;
            if (!key.matches("[a-z0-9][a-z0-9_-]{0,29}")) throw wrong(where, "a chave de um servidor só tem letras minúsculas, números, - e _.");
            JsonObject one = object(all, key, "servers");
            servers.add(server(key, one, where));
        }
        String name = text(json, "name", "", "");
        if (name.length() > Servers.LONGEST_NAME) throw wrong("name", "o nome passa de " + Servers.LONGEST_NAME + " letras.");
        Manifest manifest = new Manifest(name.strip(), variables(json, ""), List.copyOf(servers));
        List<Integer> ports = new ArrayList<>();
        for (One one : servers) {
            if (one.port > 0 && ports.contains(one.port)) throw wrong("servers." + one.key, "a porta " + one.port + " já é de outro servidor do arquivo.");
            ports.add(one.port);
        }
        return manifest;
    }

    private static One server(String key, JsonObject json, String where) {
        known(json, OWN, where);
        String program = text(json, "program", "", where), version = text(json, "version", "", where), access = text(json, "access", "players", where), restart = text(json, "restart", "on-failure", where);
        if (program.isEmpty()) throw wrong(where, "falta \"program\", como \"paper\" ou \"velocity\".");
        boolean custom = program.equals("custom");
        if (custom != version.isEmpty()) throw wrong(where, custom ? "um programa seu, \"custom\", não tem \"version\"." : "falta \"version\".");
        if (!version.isEmpty() && !version.matches("[\\w.+-]{1,40}")) throw wrong(where, "a versão não vale.");
        if (!access.equals("players") && !access.equals("proxy")) throw wrong(where, "\"access\" é \"players\" ou \"proxy\".");
        if (!restart.equals("on-failure") && !restart.equals("always")) throw wrong(where, "\"restart\" é \"on-failure\" ou \"always\".");
        int memory = number(json, "memory", 0, where), port = number(json, "port", 0, where), java = number(json, "java", 0, where);
        if (memory <= 0) throw wrong(where, "falta \"memory\", a RAM em MB, como 2048.");
        if (port < 0 || port > 65535) throw wrong(where, "a porta não vale.");
        String flags;
        try {
            flags = Servers.checkFlags(text(json, "flags", "", where));
        } catch (IllegalArgumentException e) {
            throw wrong(where, e.getMessage());
        }
        List<String> files = new ArrayList<>(), fill = new ArrayList<>();
        for (String each : list(json, "files", where)) files.add(each.startsWith(RELEASE) ? RELEASE + asset(each.substring(RELEASE.length()), where) : path(each, where));
        if (files.isEmpty()) throw wrong(where, "falta \"files\", de onde vêm os arquivos dele.");
        for (String each : list(json, "fill", where)) {
            String path = path(each, where);
            if (path.isEmpty()) throw wrong(where, "\"fill\" é uma lista de arquivos.");
            fill.add(path);
        }
        String name = text(json, "name", key, where).strip();
        if (name.isEmpty() || name.length() > Servers.LONGEST_NAME) throw wrong(where, "o nome tem de 1 a " + Servers.LONGEST_NAME + " letras.");
        return new One(key, name, program, version, memory, port, access.equals("proxy"), java, flags, restart.equals("always"), List.copyOf(files), List.copyOf(fill), variables(json, where));
    }

    private static String asset(String name, String where) {
        if (!name.matches("[A-Za-z0-9][\\w.+-]{0,199}") || !name.toLowerCase().endsWith(".zip")) throw wrong(where, "depois de \"" + RELEASE + "\" vai o nome de um .zip da versão.");
        return name;
    }

    /** Without what isn't needed in it, and empty for the whole repository. */
    private static String path(String given, String where) {
        try {
            if (given.startsWith("/")) throw new IllegalArgumentException();
            return given.equals(".") ? "" : String.join("/", Folder.parts(given.startsWith("./") ? given.substring(2) : given));
        } catch (IllegalArgumentException e) {
            throw wrong(where, "o caminho \"" + given + "\" não vale. Ele começa na pasta, sem / nem ..");
        }
    }

    private static Map<String, Variable> variables(JsonObject from, String where) {
        JsonObject json = object(from, "variables", where);
        Map<String, Variable> variables = new LinkedHashMap<>();
        if (json == null) return variables;
        if (json.size() > Servers.MOST_VARIABLES) throw wrong(where, "são variáveis demais.");
        for (Map.Entry<String, JsonElement> each : json.entrySet()) {
            String name = each.getKey(), at = (where.isEmpty() ? "" : where + ".") + "variables." + name;
            if (!name.matches(Servers.VARIABLE)) throw wrong(at, "esse nome não vale para uma variável.");
            if (each.getValue().isJsonPrimitive()) {
                String value = each.getValue().getAsString();
                if (value.length() > Servers.LONGEST_VARIABLE || value.indexOf('\0') >= 0) throw wrong(at, "o valor é grande demais.");
                variables.put(name, new Variable(value, 0, null));
                continue;
            }
            JsonObject how = each.getValue().isJsonObject() ? each.getValue().getAsJsonObject() : new JsonObject();
            if (how.size() != 1 || !how.has("generate") && !how.has("ask")) throw wrong(at, "é um texto, {\"generate\": 64} ou {\"ask\": \"a pergunta\"}.");
            if (how.has("generate")) {
                int length = number(how, "generate", 0, at);
                if (length < 16 || length > LONGEST_SECRET) throw wrong(at, "uma senha gerada tem de 16 a " + LONGEST_SECRET + " letras.");
                variables.put(name, new Variable(null, length, null));
            } else {
                String question = text(how, "ask", "", at).replaceAll("\\p{Cntrl}", " ").strip();
                if (question.isEmpty() || question.length() > 200) throw wrong(at, "a pergunta tem de 1 a 200 letras.");
                variables.put(name, new Variable(null, 0, question));
            }
        }
        return variables;
    }

    // ---- the pieces of the file, each one of the kind it should be

    private static void known(JsonObject json, Set<String> fields, String where) {
        for (String field : json.keySet()) if (!fields.contains(field)) throw wrong(where, "\"" + field + "\" não existe. Os que existem: " + String.join(", ", fields.stream().filter(one -> !one.startsWith("$")).sorted().toList()) + ".");
    }

    private static JsonObject object(JsonObject json, String field, String where) {
        if (!json.has(field)) return null;
        if (!json.get(field).isJsonObject()) throw wrong(where, "\"" + field + "\" precisa estar entre { e }.");
        return json.getAsJsonObject(field);
    }

    private static String text(JsonObject json, String field, String normal, String where) {
        if (!json.has(field)) return normal;
        if (!json.get(field).isJsonPrimitive() || !json.getAsJsonPrimitive(field).isString()) throw wrong(where, "\"" + field + "\" precisa ser um texto, entre aspas.");
        return json.get(field).getAsString();
    }

    private static int number(JsonObject json, String field, int normal, String where) {
        if (!json.has(field)) return normal;
        if (json.get(field).isJsonPrimitive() && json.getAsJsonPrimitive(field).isNumber() && json.get(field).getAsString().matches("\\d{1,7}")) return json.get(field).getAsInt();
        throw wrong(where, "\"" + field + "\" precisa ser um número inteiro, sem aspas.");
    }

    /** One text is a list of one. */
    private static List<String> list(JsonObject json, String field, String where) {
        List<String> all = new ArrayList<>();
        if (!json.has(field)) return all;
        JsonArray array = new JsonArray();
        if (json.get(field).isJsonArray()) array = json.getAsJsonArray(field);
        else array.add(json.get(field));
        if (array.size() > 100) throw wrong(where, "\"" + field + "\" tem coisas demais.");
        for (JsonElement each : array) {
            if (!each.isJsonPrimitive() || !each.getAsJsonPrimitive().isString()) throw wrong(where, "\"" + field + "\" precisa ser um texto, ou uma lista deles.");
            all.add(each.getAsString());
        }
        return all;
    }
}
