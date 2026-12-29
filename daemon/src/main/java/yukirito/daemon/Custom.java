package yukirito.daemon;

import java.io.IOException;
import java.util.List;

/** Whatever somebody sends: another program, or one of their own. */
final class Custom implements Software {

    @Override
    public String name() {
        return "Jar próprio";
    }

    @Override
    public String about() {
        return "Você envia o programa, com o nome server.jar.";
    }

    @Override
    public Catalog catalog() {
        return new Catalog(List.of(), null);
    }

    @Override
    public Installed install(String version, Workshop workshop) throws IOException {
        if (workshop.folder().has(JAR)) workshop.say("O programa é o " + JAR + " que está na pasta.");
        else workshop.say("A pasta está pronta. Envie o programa em Arquivos, com o nome " + JAR + ", e ligue o servidor.");
        return new Installed("", 0, LAUNCH);
    }
}
