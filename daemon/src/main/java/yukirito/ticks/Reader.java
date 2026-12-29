package yukirito.ticks;

import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import javax.management.JMException;
import javax.management.MBeanServer;
import javax.management.MBeanServerFactory;
import javax.management.ObjectName;

/**
 * The only thing of ours that runs inside a server: every few seconds it prints how long the ticks of the game take, which the daemon takes out before the console.
 * The game itself publishes that, with enable-jmx-monitoring. It only reads. It is compiled for Java 8, the oldest that a server uses, and can use nothing of the daemon.
 */
public final class Reader implements Runnable {

    /** The same as in Ticks. */
    public static final String MARK = "[yukirito:ticks] ";

    private final OutputStream output;
    private final long pause;

    private Reader(OutputStream output, long pause) {
        this.output = output;
        this.pause = pause;
    }

    /** @param pause how long between two readings, in milliseconds */
    public static void premain(String pause) {
        //the real one: the game puts another in System.out, which gives a time to each line
        Thread thread = new Thread(new Reader(new FileOutputStream(FileDescriptor.out), Long.parseLong(pause)), "yukirito-ticks");
        thread.setDaemon(true);
        thread.start();
    }

    @Override
    public void run() {
        try {
            ObjectName name = new ObjectName("net.minecraft.server:type=Server");
            while (true) {
                Thread.sleep(pause);
                double took = took(name);
                if (took > 0) output.write((MARK + took + "\n").getBytes(StandardCharsets.US_ASCII)); //all at once, so that no other line gets in the middle
            }
        } catch (InterruptedException | IOException | JMException ignored) { //the server is ending
        }
    }

    /** In milliseconds, 0 while nobody knows. */
    private static double took(ObjectName name) {
        for (MBeanServer server : MBeanServerFactory.findMBeanServer(null)) { //never makes one: that is of the game
            if (!server.isRegistered(name)) continue;
            double all = mean(read(server, name, "tickTimes")) / 1e6;
            Object recent = all > 0 ? null : read(server, name, "averageTickTime");
            return recent instanceof Number ? ((Number) recent).doubleValue() : all;
        }
        return 0;
    }

    private static Object read(MBeanServer server, ObjectName name, String attribute) {
        try {
            return server.getAttribute(name, attribute);
        } catch (JMException | RuntimeException e) { //each program may have only one of them
            return null;
        }
    }

    /** Of the last ticks, without those that did not happen yet. */
    private static double mean(Object times) {
        if (!(times instanceof long[])) return 0;
        double sum = 0;
        int count = 0;
        for (long one : (long[]) times) {
            if (one <= 0) continue;
            sum += one;
            count++;
        }
        return count == 0 ? 0 : sum / count;
    }
}
