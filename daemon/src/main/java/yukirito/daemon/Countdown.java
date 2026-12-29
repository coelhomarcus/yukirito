package yukirito.daemon;

import java.io.IOException;
import java.util.List;

/** A server that will stop or restart, and tells it in the chat until then. */
final class Countdown {

    static final int SHORTEST = 10, LONGEST = 900;
    /** With how many seconds left it is told again. */
    private static final List<Integer> MARKS = List.of(600, 300, 120, 60, 30, 10, 5, 4, 3, 2, 1);

    final String action;
    private final Server server;
    private final long end;
    /** A proxy has no chat to tell it in. */
    private final boolean silent;
    private boolean over, done;

    /** @param after in seconds, already checked */
    Countdown(Server server, String action, int after, boolean silent) {
        this.server = server;
        this.action = action;
        this.silent = silent;
        end = System.currentTimeMillis() + after * 1000L;
        Thread.ofVirtual().name("aviso-" + server.id).start(() -> run(after));
    }

    static void check(String action, int after) {
        if (!action.equals("stop") && !action.equals("restart")) throw new IllegalArgumentException("Só dá para avisar antes de desligar ou de reiniciar.");
        if (after < SHORTEST || after > LONGEST) throw new IllegalArgumentException("O aviso vai de " + SHORTEST + " a " + LONGEST + " segundos.");
    }

    int left() {
        return (int) Math.max(0, Math.ceilDiv(end - System.currentTimeMillis(), 1000));
    }

    private void run(int after) {
        tell("O servidor vai " + verb() + " em " + words(after) + ".");
        try {
            for (int mark : MARKS) if (mark < after && await(end - mark * 1000L)) tell((mark > 5 ? "O servidor vai " + verb() + " em " : verb().equals("desligar") ? "Desligando em " : "Reiniciando em ") + words(mark) + ".");
            if (await(end)) server.leave(this);
        } catch (InterruptedException ignored) {
        } catch (IOException | IllegalArgumentException e) {
            server.say("Não deu para " + verb() + ": " + e.getMessage());
        } finally {
            finish(false);
        }
    }

    /** @return false if it isn't going to happen any more */
    private synchronized boolean await(long time) throws InterruptedException {
        for (long left; !over && (left = time - System.currentTimeMillis()) > 0; ) {
            wait(Math.min(left, 1000));
            if (server.unit.state() != Unit.State.ON) over = true; //it crashed, or somebody stopped it from inside
        }
        return !over;
    }

    /** Nothing else is told, nor happens. */
    void finish(boolean done) {
        server.forget(this); //without the lock: whoever holds that of the server may be waiting for this one
        synchronized (this) {
            if (!over) this.done = done;
            over = true;
            notifyAll();
        }
    }

    void cancel() {
        finish(false);
        tell("O servidor não vai mais " + verb() + ".");
    }

    /** Waits until it happens. @return false if it did not */
    synchronized boolean await() throws InterruptedException {
        while (!over) wait();
        return done;
    }

    private void tell(String text) {
        if (!silent) server.unit.command("say " + text);
    }

    private String verb() {
        return action.equals("stop") ? "desligar" : "reiniciar";
    }

    static String words(int seconds) {
        int minutes = seconds / 60;
        return seconds % 60 == 0 ? minutes + (minutes == 1 ? " minuto" : " minutos") : minutes > 0 ? words(minutes * 60) + " e " + words(seconds % 60) : seconds + (seconds == 1 ? " segundo" : " segundos");
    }
}
