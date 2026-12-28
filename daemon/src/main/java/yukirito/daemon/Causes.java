package yukirito.daemon;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/** The usual reasons for a server not to start, in words. It only explains: nothing is decided by it. */
final class Causes {

    private static final Map<Pattern, String> KNOWN = new LinkedHashMap<>();

    static {
        KNOWN.put(Pattern.compile("UnsupportedClassVersionError|requires (running the server with )?Java|Unsupported Java detected"), "O programa não aceita este Java: troque em Configurações, Programa.");
        KNOWN.put(Pattern.compile("Missing or unsupported mandatory dependencies|requires .{1,200}which is missing!"), "Faltam mods que outros pedem: veja quais em Mods.");
        KNOWN.put(Pattern.compile("FAILED TO BIND TO PORT|Address already in use|Can't bind to"), "A porta já está em uso.");
        KNOWN.put(Pattern.compile("OutOfMemoryError|Could not reserve enough space|insufficient memory"), "Faltou memória RAM: aumente em Configurações, Memória RAM.");
        KNOWN.put(Pattern.compile("need to agree to the EULA"), "Falta aceitar a EULA, em eula.txt.");
        KNOWN.put(Pattern.compile("Unable to access jarfile|Could not find or load main class"), "O programa do servidor não está na pasta: reinstale em Configurações, Programa.");
        KNOWN.put(Pattern.compile("session.lock|already locked"), "O mundo está aberto em outro servidor.");
        KNOWN.put(Pattern.compile("Unrecognized (VM )?option|Unrecognized option"), "Uma das opções do Java não existe: confira em Configurações, Programa.");
    }

    private Causes() {
    }

    /** @return null if it is none of them */
    static String of(List<String> lines) {
        for (String line : lines.reversed()) {
            for (Map.Entry<Pattern, String> cause : KNOWN.entrySet()) if (cause.getKey().matcher(line).find()) return cause.getValue();
        }
        return null;
    }
}
