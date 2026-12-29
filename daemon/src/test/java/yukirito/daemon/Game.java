package yukirito.daemon;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.lang.management.ManagementFactory;
import java.util.Arrays;
import javax.management.ObjectName;
import javax.management.StandardMBean;

/** Runs in the place of Minecraft: it publishes its ticks as the game does, and repeats what is typed. */
public final class Game {

    public interface Ticks {
        long[] gettickTimes();
    }

    private Game() {
    }

    public static void main(String[] args) throws Exception {
        long[] times = new long[100];
        Arrays.fill(times, 0, 50, 80_000_000L); //the others did not happen yet
        ManagementFactory.getPlatformMBeanServer().registerMBean(new StandardMBean((Ticks) () -> times, Ticks.class), new ObjectName("net.minecraft.server:type=Server"));
        System.out.println("Done (1.0s)! For help, type \"help\"");
        BufferedReader input = new BufferedReader(new InputStreamReader(System.in, "UTF-8"));
        for (String line; (line = input.readLine()) != null && !line.equals("stop"); ) {
            System.out.println("typed: " + line);
            if (!line.equals("crash")) continue;
            System.out.println("java.lang.OutOfMemoryError: Java heap space");
            System.exit(1);
        }
    }
}
