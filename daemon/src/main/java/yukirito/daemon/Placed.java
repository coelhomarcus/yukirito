package yukirito.daemon;

import java.io.IOException;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * What a repository put in the folder of a server, to know later what somebody changed. The programs also write over their own settings when they
 * start, with more lines and in their order, and that isn't a change of anybody: how they left each file in the first start is kept too.
 *
 * @param given the sums as it came, by the path
 * @param left the sums as the program left them, only of those it wrote over
 * @param settled if the program already had its first start with these
 */
record Placed(Map<String, String> given, Map<String, String> left, boolean settled) {

    static final Placed NOTHING = new Placed(Map.of(), Map.of(), true);

    /** @param now the sum of what is there, null for nothing */
    boolean isOurs(String path, String now) {
        return now != null && given.containsKey(path) && (now.equals(given.get(path)) || now.equals(left.get(path)));
    }

    /** With those of a newer version. */
    Placed next(Map<String, String> sums) {
        Map<String, String> same = new LinkedHashMap<>(left);
        same.keySet().removeIf(path -> !given.get(path).equals(sums.get(path)));
        return new Placed(sums, same, false);
    }

    /** Before the first start: those that nobody changed until now. */
    Map<String, String> untouched(Folder folder) throws IOException {
        Map<String, String> all = new HashMap<>();
        for (String path : given.keySet()) {
            String now = Merge.sum(folder, path);
            if (isOurs(path, now)) all.put(path, now);
        }
        return all;
    }

    /** After it. @param untouched what the program found */
    Placed settle(Folder folder, Map<String, String> untouched) throws IOException {
        Map<String, String> after = new LinkedHashMap<>(left);
        for (String path : untouched.keySet()) {
            String now = Merge.sum(folder, path);
            if (now != null && !now.equals(given.get(path))) after.put(path, now);
        }
        return new Placed(given, after, true);
    }
}
