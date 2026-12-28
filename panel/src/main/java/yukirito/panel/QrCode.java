package yukirito.panel;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** Draws a text as a QR code: bytes, medium correction, versions 1 to 10 (up to 213 bytes), always with the first mask. */
final class QrCode {

    private static final int[] CORRECTION = {10, 16, 26, 18, 24, 16, 18, 22, 22, 26};
    private static final int[] BLOCKS = {1, 1, 1, 2, 2, 4, 4, 4, 5, 5};

    private final int version, size;
    private final boolean[][] dark, fixed;

    static String svg(String text) {
        QrCode code = new QrCode(text.getBytes(StandardCharsets.UTF_8));
        StringBuilder path = new StringBuilder();
        for (int y = 0; y < code.size; y++) {
            for (int x = 0; x < code.size; x++) if (code.dark[y][x]) path.append("M").append(x + 4).append(' ').append(y + 4).append("h1v1h-1z");
        }
        int side = code.size + 8;
        return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + side + " " + side + "\" shape-rendering=\"crispEdges\">"
                + "<path fill=\"#fff\" d=\"M0 0h" + side + "v" + side + "H0z\"/><path d=\"" + path + "\"/></svg>";
    }

    private QrCode(byte[] text) {
        int version = 1;
        while (version <= 10 && dataLength(version) < text.length + (version < 10 ? 2 : 3)) version++;
        if (version > 10) throw new IllegalArgumentException("texto longo demais");
        this.version = version;
        size = version * 4 + 17;
        dark = new boolean[size][size];
        fixed = new boolean[size][size];
        drawPatterns();
        drawData(withCorrection(data(text)));
    }

    /** How many modules hold data and correction. */
    private static int rawModules(int version) {
        int result = (16 * version + 128) * version + 64;
        if (version >= 2) {
            int align = version / 7 + 2;
            result -= (25 * align - 10) * align - 55;
            if (version >= 7) result -= 36;
        }
        return result;
    }

    private static int dataLength(int version) {
        return rawModules(version) / 8 - CORRECTION[version - 1] * BLOCKS[version - 1];
    }

    private byte[] data(byte[] text) {
        byte[] data = new byte[dataLength(version)];
        int at = put(data, 0, 4, 4);
        at = put(data, at, text.length, version < 10 ? 8 : 16);
        for (byte b : text) at = put(data, at, b & 255, 8);
        at += Math.min(4, data.length * 8 - at);
        for (int i = (at + 7) / 8, pad = 0xEC; i < data.length; i++, pad ^= 0xEC ^ 0x11) data[i] = (byte) pad;
        return data;
    }

    private static int put(byte[] data, int at, int value, int bits) {
        for (int i = bits - 1; i >= 0; i--, at++) data[at >> 3] |= (byte) ((value >> i & 1) << 7 - (at & 7));
        return at;
    }

    /** Splits the data in blocks, gives each its correction and weaves them together. */
    private byte[] withCorrection(byte[] data) {
        int blocks = BLOCKS[version - 1], correction = CORRECTION[version - 1], raw = rawModules(version) / 8;
        int shorts = blocks - raw % blocks, length = raw / blocks - correction;
        byte[] divisor = divisor(correction);
        byte[][] parts = new byte[blocks][], corrections = new byte[blocks][];
        for (int i = 0, at = 0; i < blocks; i++) {
            parts[i] = Arrays.copyOfRange(data, at, at += length + (i < shorts ? 0 : 1));
            corrections[i] = remainder(parts[i], divisor);
        }
        byte[] result = new byte[raw];
        int at = 0;
        for (int i = 0; i <= length; i++) for (byte[] part : parts) if (i < part.length) result[at++] = part[i];
        for (int i = 0; i < correction; i++) for (byte[] part : corrections) result[at++] = part[i];
        return result;
    }

    private static byte[] divisor(int degree) {
        byte[] result = new byte[degree];
        result[degree - 1] = 1;
        for (int i = 0, root = 1; i < degree; i++, root = multiply(root, 2)) {
            for (int j = 0; j < degree; j++) {
                result[j] = (byte) multiply(result[j] & 255, root);
                if (j + 1 < degree) result[j] ^= result[j + 1];
            }
        }
        return result;
    }

    private static byte[] remainder(byte[] data, byte[] divisor) {
        byte[] result = new byte[divisor.length];
        for (byte b : data) {
            int factor = (b ^ result[0]) & 255;
            System.arraycopy(result, 1, result, 0, result.length - 1);
            result[result.length - 1] = 0;
            for (int i = 0; i < result.length; i++) result[i] ^= (byte) multiply(divisor[i] & 255, factor);
        }
        return result;
    }

    private static int multiply(int a, int b) {
        int result = 0;
        for (int i = 7; i >= 0; i--) {
            result = result << 1 ^ (result >>> 7) * 0x11D;
            result ^= (b >>> i & 1) * a;
        }
        return result;
    }

    private void set(int x, int y, boolean black) {
        dark[y][x] = black;
        fixed[y][x] = true;
    }

    private void drawPatterns() {
        for (int i = 0; i < size; i++) {
            set(6, i, i % 2 == 0);
            set(i, 6, i % 2 == 0);
        }
        drawFinder(3, 3);
        drawFinder(size - 4, 3);
        drawFinder(3, size - 4);
        if (version > 1) {
            int count = version / 7 + 2, step = count == 2 ? size - 13 : (version * 4 + count * 2 + 1) / (count * 2 - 2) * 2;
            int[] places = new int[count];
            places[0] = 6;
            for (int i = count - 1, at = size - 7; i > 0; i--, at -= step) places[i] = at;
            for (int i = 0; i < count; i++) {
                for (int j = 0; j < count; j++) {
                    if (i == 0 && j == 0 || i == 0 && j == count - 1 || i == count - 1 && j == 0) continue;
                    for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) set(places[i] + dx, places[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) != 1);
                }
            }
        }
        int format = withRest(0, 10, 0x537) ^ 0x5412; //medium correction is 0, and so is the mask
        for (int i = 0; i <= 5; i++) set(8, i, bit(format, i));
        set(8, 7, bit(format, 6));
        set(8, 8, bit(format, 7));
        set(7, 8, bit(format, 8));
        for (int i = 9; i < 15; i++) set(14 - i, 8, bit(format, i));
        for (int i = 0; i < 8; i++) set(size - 1 - i, 8, bit(format, i));
        for (int i = 8; i < 15; i++) set(8, size - 15 + i, bit(format, i));
        set(8, size - 8, true);
        if (version >= 7) {
            int bits = withRest(version, 12, 0x1F25);
            for (int i = 0; i < 18; i++) {
                set(size - 11 + i % 3, i / 3, bit(bits, i));
                set(i / 3, size - 11 + i % 3, bit(bits, i));
            }
        }
    }

    private static int withRest(int data, int bits, int generator) {
        int rest = data;
        for (int i = 0; i < bits; i++) rest = rest << 1 ^ (rest >>> bits - 1) * generator;
        return data << bits | rest;
    }

    private static boolean bit(int value, int index) {
        return (value >>> index & 1) != 0;
    }

    private void drawFinder(int x, int y) {
        for (int dy = -4; dy <= 4; dy++) {
            for (int dx = -4; dx <= 4; dx++) {
                int distance = Math.max(Math.abs(dx), Math.abs(dy)), a = x + dx, b = y + dy;
                if (a >= 0 && a < size && b >= 0 && b < size) set(a, b, distance != 2 && distance != 4);
            }
        }
    }

    /** Up and down in columns of two, from the right, over everything that is not a pattern. */
    private void drawData(byte[] data) {
        int at = 0;
        for (int right = size - 1; right >= 1; right -= 2) {
            if (right == 6) right = 5;
            for (int row = 0; row < size; row++) {
                int y = (right + 1 & 2) == 0 ? size - 1 - row : row;
                for (int x = right; x > right - 2; x--) {
                    if (fixed[y][x]) continue;
                    boolean black = at < data.length * 8 && bit(data[at >> 3], 7 - (at & 7));
                    at++;
                    dark[y][x] = black ^ (x + y) % 2 == 0;
                }
            }
        }
    }
}
