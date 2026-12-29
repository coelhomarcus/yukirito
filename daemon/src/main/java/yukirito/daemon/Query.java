package yukirito.daemon;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetSocketAddress;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

/** Asks a server of Minecraft who is on, by the protocol it has for that. Only this machine reaches it: the port isn't one of those open to the outside. */
final class Query {

    record Answer(int count, int most, List<String> names) {
    }

    private static final int PATIENCE = 1500, LARGEST = 1 << 16;

    private Query() {
    }

    static Answer ask(int port) throws IOException {
        try (DatagramSocket socket = new DatagramSocket()) {
            socket.connect(new InetSocketAddress("127.0.0.1", port));
            socket.setSoTimeout(PATIENCE);
            int session = ThreadLocalRandom.current().nextInt() & 0x0F0F0F0F;
            byte[] token = send(socket, ByteBuffer.allocate(7).put((byte) 0xFE).put((byte) 0xFD).put((byte) 9).putInt(session), 9, session);
            int challenge = Integer.parseInt(new String(token, StandardCharsets.US_ASCII).replace("\0", "").strip());
            return read(send(socket, ByteBuffer.allocate(15).put((byte) 0xFE).put((byte) 0xFD).put((byte) 0).putInt(session).putInt(challenge).putInt(0), 0, session));
        } catch (NumberFormatException e) {
            throw new IOException("a resposta não se entende");
        }
    }

    private static byte[] send(DatagramSocket socket, ByteBuffer question, int type, int session) throws IOException {
        socket.send(new DatagramPacket(question.array(), question.position()));
        DatagramPacket packet = new DatagramPacket(new byte[LARGEST], LARGEST);
        socket.receive(packet);
        ByteBuffer answer = ByteBuffer.wrap(packet.getData(), 0, packet.getLength());
        if (answer.remaining() < 5 || answer.get() != type || answer.getInt() != session) throw new IOException("a resposta não se entende");
        byte[] rest = new byte[answer.remaining()];
        answer.get(rest);
        return rest;
    }

    /** A title of 11 letters, names and values until an empty name, a title of 10 letters, and the players until an empty one. */
    static Answer read(byte[] bytes) throws IOException {
        int[] at = {11};
        Map<String, String> facts = new HashMap<>();
        for (String key; !(key = word(bytes, at)).isEmpty(); ) facts.put(key, word(bytes, at));
        at[0] += 10;
        List<String> names = new ArrayList<>();
        for (String name; !(name = word(bytes, at)).isEmpty(); ) names.add(name);
        try {
            return new Answer(Integer.parseInt(facts.getOrDefault("numplayers", "")), Integer.parseInt(facts.getOrDefault("maxplayers", "")), names);
        } catch (NumberFormatException e) {
            throw new IOException("a resposta não se entende");
        }
    }

    private static String word(byte[] bytes, int[] at) {
        int from = at[0], to = from;
        while (to < bytes.length && bytes[to] != 0) to++;
        at[0] = to + 1;
        return from >= bytes.length ? "" : new String(bytes, from, to - from, StandardCharsets.UTF_8);
    }
}
