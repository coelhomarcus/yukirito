package yukirito.panel;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import java.util.Base64;

import static org.junit.jupiter.api.Assertions.assertEquals;

class SkinsTest {

    private static final String CODE = "1a4af718455d4aab528e7a61f86fa25e6a369d1768dcb13f7df319a713eb810b";
    private static final Skins.Skin STANDARD = new Skins.Skin(Skins.Kind.STANDARD, "", false);

    @Test
    void theCodeAndTheArmsComeFromTheProfile() {
        assertEquals(new Skins.Skin(Skins.Kind.OWN, CODE, false), Skins.read(profile("{\"SKIN\":{\"url\":\"http://textures.minecraft.net/texture/" + CODE + "\"}}")));
        assertEquals(new Skins.Skin(Skins.Kind.OWN, CODE, true), Skins.read(profile("{\"SKIN\":{\"url\":\"http://textures.minecraft.net/texture/" + CODE + "\",\"metadata\":{\"model\":\"slim\"}}}")));
    }

    @Test
    void withoutOneOfItsOwnItIsTheStandard() {
        assertEquals(STANDARD, Skins.read(profile("{}")));
        assertEquals(STANDARD, Skins.read(profile("{\"CAPE\":{\"url\":\"http://textures.minecraft.net/texture/" + CODE + "\"}}")));
    }

    @Test
    void nothingButACodeGetsThrough() {
        assertEquals(STANDARD, Skins.read(profile("{\"SKIN\":{\"url\":\"http://example.com/<script>\"}}")));
        assertEquals(STANDARD, Skins.read(profile("{\"SKIN\":{\"url\":\"http://example.com/..\"}}")));
    }

    @Test
    void aNameThatNoAccountCanHaveIsNotAskedAbout() {
        for (String name : new String[]{".bedrock", "../profile", "a?b", "", "name_that_is_too_long"}) assertEquals(Skins.Kind.NOBODY, new Skins().of(name).kind(), name);
    }

    private static JsonObject profile(String textures) {
        String value = Base64.getEncoder().encodeToString(("{\"textures\":" + textures + "}").getBytes());
        return JsonParser.parseString("{\"properties\":[{\"name\":\"textures\",\"value\":\"" + value + "\"}]}").getAsJsonObject();
    }
}
