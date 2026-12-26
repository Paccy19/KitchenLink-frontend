/** Demo errors: the demo server turns these into the API's error shape. */
export class HttpError extends Error {
  constructor(status, message, code = '', details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Same calls as the backend's ApiError, for the copied service-menu modules. */
export const ApiError = {
  badRequest: (message, details) => new HttpError(400, message, 'VALIDATION_ERROR', details),
};
