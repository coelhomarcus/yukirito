package yukirito.daemon;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ManifestTest {

    private static String one(String more) {
        return "{\"servers\": {\"lobby\": {\"program\": \"paper\", \"version\": \"1.21.4\", \"memory\": 1024, \"files\": \"lobby\"" + (more.isEmpty() ? "" : ", " + more) + "}}}";
    }

    @Test
    void itReadsAWholeOne() {
        Manifest manifest = Manifest.read("""
                {"$schema": "x", "name": "Rede", "variables": {"SECRET": {"generate": 64}, "MODE": "easy"},
                 "servers": {
                   "proxy": {"program": "velocity", "version": "3.4.0", "memory": 512, "port": 25565, "files": ["./proxy", "release:proxy.zip"], "fill": ["forwarding.secret"]},
                   "match-1": {"name": "Partida 1", "program": "custom", "memory": 1024, "port": 25611, "access": "proxy", "java": 21, "flags": "-Dx=1", "restart": "always", "files": ".", "variables": {"TOKEN": {"ask": "Qual?"}}}
                 }}""");
        assertEquals("Rede", manifest.name());
        assertEquals(64, manifest.variables().get("SECRET").length());
        assertEquals("easy", manifest.variables().get("MODE").value());
        Manifest.One proxy = manifest.servers().getFirst(), match = manifest.servers().getLast();
        assertEquals(List.of("proxy", "release:proxy.zip"), proxy.files());
        assertEquals("proxy", proxy.name());
        assertEquals(List.of(""), match.files());
        assertTrue(match.internal() && match.again() && !proxy.internal() && !proxy.again());
        assertEquals("Qual?", match.variables().get("TOKEN").question());
    }

    /** What people copy to begin with always has to work. */
    @Test
    void theExampleIsRight() throws IOException {
        Path example = Path.of("..", "examples", "network");
        Manifest manifest = Manifest.read(Files.readString(example.resolve("yukirito.json")));
        assertEquals(List.of("proxy", "lobby", "survival"), manifest.servers().stream().map(Manifest.One::key).toList());
        for (Manifest.One one : manifest.servers()) {
            Path files = example.resolve(one.files().getFirst());
            for (String fill : one.fill()) {
                assertTrue(Files.readString(files.resolve(fill)).contains("${"), one.key() + ": " + fill);
            }
        }
    }

    @Test
    void itSaysWhatIsWrong() {
        Map<String, String> wrong = new LinkedHashMap<>();
        wrong.put("[]", "não é um JSON válido");
        wrong.put("{", "não é um JSON válido");
        wrong.put("{}", "falta dizer os servidores");
        wrong.put("{\"server\": {}}", "\"server\" não existe");
        wrong.put("{\"servers\": {\"../x\": {}}}", "a chave de um servidor");
        wrong.put("{\"servers\": {\"a\": 1}}", "entre { e }");
        wrong.put(one("\"mem\": 1"), "\"mem\" não existe");
        wrong.put(one("\"port\": \"25565\""), "número inteiro");
        wrong.put(one("\"port\": 1.5"), "número inteiro");
        wrong.put(one("\"port\": 70000"), "a porta não vale");
        wrong.put(one("\"access\": \"all\""), "\"access\" é");
        wrong.put(one("\"restart\": \"never\""), "\"restart\" é");
        wrong.put(one("\"variables\": {\"A B\": \"x\"}"), "esse nome não vale");
        wrong.put(one("\"variables\": {\"A\": {\"generate\": 4}}"), "de 16 a 256");
        wrong.put(one("\"variables\": {\"A\": {\"other\": 4}}"), "é um texto");
        wrong.put(one("\"fill\": \".\""), "lista de arquivos");
        wrong.put("{\"servers\": {\"a\": {\"program\": \"custom\", \"version\": \"1\", \"memory\": 512, \"files\": \"a\"}}}", "não tem \"version\"");
        wrong.put("{\"servers\": {\"a\": {\"program\": \"paper\", \"memory\": 512, \"files\": \"a\"}}}", "falta \"version\"");
        wrong.forEach((text, why) -> assertTrue(assertThrows(IllegalArgumentException.class, () -> Manifest.read(text), text).getMessage().contains(why), text));
    }

    @Test
    void itsPathsNeverLeaveTheRepository() {
        for (String path : List.of("../a", "a/../../b", "/etc", "a/..", "release:../a.zip", "release:a/b.zip", "release:a.jar")) {
            String text = one("").replace("\"files\": \"lobby\"", "\"files\": \"" + path + "\"");
            assertThrows(IllegalArgumentException.class, () -> Manifest.read(text), path);
        }
        assertThrows(IllegalArgumentException.class, () -> Manifest.read(one("\"fill\": [\"../x\"]")));
    }
}
