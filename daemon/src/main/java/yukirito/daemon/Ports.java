package yukirito.daemon;

import java.util.List;
import java.util.TreeSet;

/** The ports the servers may use from outside: those that the container publishes. */
final class Ports {

    private static final int HIDDEN = 40_000;

    private final String text;
    private final List<Integer> all;
    private final int own;

    /** @param text as 25565-25600, or many of these with commas @param own the port of the daemon itself */
    Ports(String text, int own) {
        this.text = text.replaceAll("\\s", "");
        this.own = own;
        TreeSet<Integer> found = new TreeSet<>();
        for (String part : this.text.split(",")) {
            if (!part.matches("\\d{1,5}(-\\d{1,5})?")) throw new IllegalArgumentException("PORTS não vale: " + text);
            String[] ends = part.split("-");
            int from = Integer.parseInt(ends[0]), to = Integer.parseInt(ends[ends.length - 1]);
            if (from < 1 || to > 65535 || from > to || to - from > 2000) throw new IllegalArgumentException("PORTS não vale: " + text);
            for (int port = from; port <= to; port++) found.add(port);
        }
        found.remove(own);
        all = List.copyOf(found);
    }

    List<Integer> all() {
        return all;
    }

    int own() {
        return own;
    }

    /** One that nobody reaches from outside, where the n-th server says in UDP who is on. */
    int hidden(int n) {
        int port = HIDDEN - 1;
        for (int i = 0; i <= n; i++) do port++; while (all.contains(port));
        return port;
    }

    @Override
    public String toString() {
        return text.replace("-", " a ").replace(",", ", ");
    }
}
