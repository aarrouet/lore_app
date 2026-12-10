/** Bad input from the client: answered with HTTP 400 and the message. */
export class InputError extends Error {
  override name = "InputError";
}

/** Missing world, entry or revision: answered with HTTP 404. */
export class NotFoundError extends Error {
  override name = "NotFoundError";
}
