package yukirito.panel;

/** The answer to a request that is not done, in the words the person sees. */
final class Refusal extends RuntimeException {

    final int status;

    Refusal(int status, String message) {
        super(message, null, false, false);
        this.status = status;
    }
}
