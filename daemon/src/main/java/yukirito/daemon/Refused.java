package yukirito.daemon;

/** It can't start, and there is a button for it. */
final class Refused extends IllegalArgumentException {

    final Causes.Fix fix;

    Refused(String message, Causes.Fix fix) {
        super(message);
        this.fix = fix;
    }
}
