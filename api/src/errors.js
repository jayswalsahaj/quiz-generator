// An error whose message is safe to show to the user.
// The error handler in app.js turns it into { error: message } with this status.
export class HttpError extends Error {
  constructor(status, message, options) {
    super(message, options);
    this.status = status;
  }
}
