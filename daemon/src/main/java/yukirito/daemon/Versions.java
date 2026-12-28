package yukirito.daemon;

import java.util.Comparator;

/** Versions of Minecraft. After 1.21.11 came 26.1, with the year in front. */
final class Versions {

    /** By their numbers: 1.10 is after 1.9, and 26.1 after 1.21.11. */
    static final Comparator<String> ORDER = Versions::compare;

    private Versions() {
    }

    private static int compare(String a, String b) {
        String[] left = a.split("[.\\-+_]"), right = b.split("[.\\-+_]");
        for (int i = 0; i < Math.max(left.length, right.length); i++) {
            int difference = Integer.compare(number(left, i), number(right, i));
            if (difference != 0) return difference;
        }
        return a.compareTo(b);
    }

    private static int number(String[] parts, int index) {
        return index < parts.length && parts[index].matches("\\d{1,9}") ? Integer.parseInt(parts[index]) : 0;
    }

    /** Neither a snapshot nor something before the release. */
    static boolean isRelease(String version) {
        return version.matches("\\d+(\\.\\d+)+");
    }

    /** The Java it asks for, when nobody else tells. */
    static int java(String minecraft) {
        if (ORDER.compare(minecraft, "26") >= 0) return 25;
        if (ORDER.compare(minecraft, "1.20.5") >= 0) return 21;
        if (ORDER.compare(minecraft, "1.17") >= 0) return 17;
        return 8;
    }
}
