package yukirito.daemon;

import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** The usual reasons for a server not to start, in words, and what may solve each one. Nothing is decided by it: whoever reads it presses the button, or not. */
final class Causes {

    /** What a person can do about it with one button. */
    enum Fix {JAVA, MEMORY, PORT, EULA, PROGRAM, FLAGS}

    /**
     * @param fix null if there is no button for it
     * @param least the smallest Java it accepts and @param most the largest, 0 for what wasn't said
     */
    record Cause(String text, Fix fix, int least, int most) {
    }

    private record Known(Pattern pattern, String text, Fix fix) {
        Known(String pattern, String text, Fix fix) {
            this(Pattern.compile(pattern), text, fix);
        }
    }

    private static final String TAKEN = "A porta já está em uso.";
    private static final List<Known> KNOWN = List.of(
            new Known("UnsupportedClassVersionError|requires (running the server with )?Java|requires version \\d+ or later of .{1,100}\\(java\\)|Unsupported Java detected", "O programa não aceita este Java: troque em Configurações, Programa.", Fix.JAVA),
            new Known("Missing or unsupported mandatory dependencies|requires .{1,200}which is missing!", "Faltam mods que outros pedem: veja quais em Mods.", null),
            new Known("FAILED TO BIND TO PORT|Can't bind to", TAKEN, Fix.PORT),
            new Known("Address already in use", "Uma porta que ele usa já está em uso.", null),
            new Known("Could not reserve enough space|insufficient memory|Cannot allocate memory|unable to create (new )?native thread", "A máquina não tem RAM livre para ele: desligue outro servidor ou diminua a RAM deste.", null),
            new Known("OutOfMemoryError", "Faltou memória RAM: aumente em Configurações, Memória RAM.", Fix.MEMORY),
            new Known("need to agree to the EULA", "Falta aceitar a EULA, em eula.txt.", Fix.EULA),
            new Known("Unable to access jarfile|Could not find or load main class", "O programa do servidor não está na pasta: reinstale em Configurações, Programa.", Fix.PROGRAM),
            new Known("session.lock|already locked", "O mundo está aberto em outro servidor.", null),
            new Known("Unrecognized (VM )?option", "Uma das opções do Java não existe: confira em Configurações, Programa.", Fix.FLAGS));
    /** The number of a class file is that of its Java plus 44. */
    private static final Pattern CLASS = Pattern.compile("class file version (\\d{2,3})"), LEAST = Pattern.compile("requires (?:running the server with )?Java (\\d{1,3})|requires version (\\d{1,3}) or later"), MOST = Pattern.compile("Only up to Java (\\d{1,3})");
    private static final int CLASSES = 44;

    private Causes() {
    }

    /** @return null if it is none of them */
    static Cause of(List<String> lines) {
        for (String line : lines.reversed()) {
            for (Known one : KNOWN) {
                if (!one.pattern.matcher(line).find()) continue;
                //the program says which port it is some lines before the error itself
                if (one.text.startsWith("Uma porta") && lines.stream().anyMatch(each -> each.contains("FAILED TO BIND TO PORT") || each.contains("Can't bind to"))) return new Cause(TAKEN, Fix.PORT, 0, 0);
                if (one.fix != Fix.JAVA) return new Cause(one.text, one.fix, 0, 0);
                int least = number(CLASS, line);
                return new Cause(one.text, one.fix, least > CLASSES ? least - CLASSES : number(LEAST, line), number(MOST, line));
            }
        }
        return null;
    }

    private static int number(Pattern pattern, String line) {
        Matcher matcher = pattern.matcher(line);
        if (!matcher.find()) return 0;
        for (int i = 1; i <= matcher.groupCount(); i++) if (matcher.group(i) != null) return Integer.parseInt(matcher.group(i));
        return 0;
    }
}
