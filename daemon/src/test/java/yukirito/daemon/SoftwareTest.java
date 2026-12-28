package yukirito.daemon;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SoftwareTest {

    @Test
    void versionsGoByTheirNumbers() {
        assertEquals(List.of("26.4.1", "26.1", "1.21.11", "1.21.9", "1.21", "1.8.8"), List.of("1.21", "26.1", "1.8.8", "1.21.11", "26.4.1", "1.21.9").stream().sorted(Versions.ORDER.reversed()).toList());
        assertTrue(Versions.isRelease("26.4"));
        for (String other : List.of("26.4-rc-1", "25w14a", "1.21.11-pre1", "4.4.2-SNAPSHOT", "26")) assertFalse(Versions.isRelease(other), other);
    }

    @Test
    void eachVersionHasItsJava() {
        Map.of("1.8.8", 8, "1.16.5", 8, "1.17.1", 17, "1.20.4", 17, "1.20.5", 21, "1.21.11", 21, "26.1", 25, "26.4.1", 25).forEach((version, java) -> assertEquals(java, Versions.java(version), version));
    }

    @Test
    void neoForgeTellsItsMinecraft() {
        Map.of("20.2.88", "1.20.2", "21.0.167", "1.21", "21.11.0-beta", "1.21.11", "26.3.0.119", "26.3", "26.4.1.7-beta", "26.4.1").forEach((build, version) -> assertEquals(version, NeoForge.minecraft(build), build));
        for (String other : List.of("0.25w14craftmine.3-beta", "26.1.0.0-alpha.1+snapshot-1", "47.1.5")) assertNull(NeoForge.minecraft(other), other);
    }

    @Test
    void thePortGoesIntoTheFileAndNothingElseChanges() {
        String text = "#Minecraft server properties\r\nmotd=A\\=B\r\nserver-port=25565\r\nserver-port=1\r\nview-distance=10\r\n";
        assertEquals("#Minecraft server properties\nmotd=A\\=B\nserver-port=25570\nview-distance=10\nserver-ip=\n", Properties.with(text, new java.util.TreeMap<>(Map.of("server-port", "25570", "server-ip", ""))));
        assertEquals("server-port=1\n", Properties.with("", Map.of("server-port", "1")));
    }

    @Test
    void portsAreThoseOfTheRange() {
        Ports ports = new Ports("25565-25567, 25570", 25566);
        assertEquals(List.of(25565, 25567, 25570), ports.all());
        for (String wrong : List.of("", "a", "5-1", "70000", "1-", "0")) assertThrows(IllegalArgumentException.class, () -> new Ports(wrong, 1), wrong);
    }

    @Test
    void onlyOptionsOfJavaAreOptions() {
        assertEquals("-XX:+UseG1GC -Da=b", Servers.checkFlags("  -XX:+UseG1GC   -Da=b "));
        for (String wrong : List.of("rm", "-Xmx4G", "-jar", "-Da=b outro.jar", "-Xms1G")) assertThrows(IllegalArgumentException.class, () -> Servers.checkFlags(wrong), wrong);
    }

    @Test
    void theUsualErrorsHaveWords() {
        assertEquals("A porta já está em uso.", Causes.of(List.of("x", "**** FAILED TO BIND TO PORT!", "y")));
        assertNull(Causes.of(List.of("Done (1.2s)!")));
    }
}
