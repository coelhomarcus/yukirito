package yukirito.daemon;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.CountDownLatch;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Uploads whose connection drops. */
class TransfersTest {

    private static final String ID = "abcdef0123456789";

    @TempDir
    Path data;

    @Test
    void anUploadGoesOnFromWhereItStopped() throws Exception {
        Transfers transfers = new Transfers(data);
        byte[] all = "abcdefghi".getBytes();
        assertEquals(0, transfers.arrived(ID).get("size").getAsLong());
        assertNull(transfers.receive(ID, 0, 9, new ByteArrayInputStream(all, 0, 3)));
        assertEquals(3, transfers.arrived(ID).get("size").getAsLong(), "the answer was lost, and the piece wasn't");

        //the connection dropped, and nobody told the daemon: the same piece comes by another one
        CountDownLatch halfway = new CountDownLatch(1), dropped = new CountDownLatch(1);
        Thread stuck = Thread.startVirtualThread(() -> assertThrows(IOException.class, () -> transfers.receive(ID, 3, 9, new InputStream() {
            private int at;

            @Override
            public int read() {
                return -1;
            }

            @Override
            public int read(byte[] bytes, int from, int length) throws IOException {
                if (at++ == 1) {
                    halfway.countDown();
                    try {
                        dropped.await();
                    } catch (InterruptedException e) {
                        throw new IOException(e);
                    }
                }
                bytes[from] = 'X';
                return at > 2 ? -1 : 1;
            }
        })));
        halfway.await();
        assertEquals(3, transfers.arrived(ID).get("size").getAsLong(), "the half that came doesn't count");
        assertNull(transfers.receive(ID, 3, 9, new ByteArrayInputStream(all, 3, 3)));
        dropped.countDown();
        stuck.join();
        Path whole = transfers.receive(ID, 6, 9, new ByteArrayInputStream(all, 6, 3));
        assertArrayEquals(all, Files.readAllBytes(whole));

        JsonObject answer = new JsonObject();
        answer.addProperty("whole", true);
        transfers.finish(ID, answer);
        assertEquals(answer, transfers.arrived(ID).get("done"), "for who didn't hear it");
        transfers.drop(ID);
        assertFalse(Files.exists(whole));
        assertFalse(transfers.arrived(ID).has("done"));
        assertThrows(IllegalArgumentException.class, () -> transfers.arrived("../../servers"));
    }
}
