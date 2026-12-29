package yukirito.panel;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class AssetsTest {

    private static final Pattern NAMED = Pattern.compile("[\"'(`](?:/assets|\\.)/([\\w.-]+\\.(?:js|css|png|webp|woff2))[\"')`]");

    /** Without it, a type of file that Vite starts to make would only be missed by who opens the page that uses it. */
    @Test
    void everyFileThatIsNamedIsServed() throws Exception {
        var files = Assets.load().files();
        int found = 0;
        for (var asset : files.entrySet()) {
            if (asset.getValue().small() == null) continue;
            Matcher named = NAMED.matcher(text(asset.getValue()));
            while (named.find()) {
                assertTrue(files.containsKey("/assets/" + named.group(1)), named.group(1) + " em " + asset.getKey());
                found++;
            }
        }
        assertTrue(found >= 4, "só " + found);
    }

    /** The security policy of {@link Web} refuses what is written in the page itself. */
    @Test
    void nothingIsWrittenInThePage() throws Exception {
        String page = text(Assets.load().files().get(Assets.PAGE));
        assertFalse(page.contains("<style"), "estilo na página");
        assertFalse(Pattern.compile("<script(?![^>]*\\bsrc=)|\\s(?:style|on\\w+)=").matcher(page).find(), "script ou estilo na página");
        assertTrue(page.contains("{{nonce}}") && page.contains("{{version}}"), "falta o que Web preenche");
    }

    @Test
    void everyPlaceOfThePanelIsThePage() {
        for (String place : new String[]{"/", "/admin", "/admin/atividade", "/admin/github", "/github", "/github/owner/name.js", "/conta", "/servidor/abc12345", "/servidor/abc12345/editar/plugins/a.js"}) assertEquals(Assets.PAGE, Assets.nameOf(place));
        for (String other : new String[]{"/assets/index-1.js", "/administrador", "/favicon.ico", "/contas", "/githubs"}) assertEquals(other, Assets.nameOf(other));
    }

    private static String text(Assets.Asset asset) {
        return new String(asset.body(), StandardCharsets.UTF_8);
    }
}
