/**
 * The application's source of the current time (D19). Services receive a Clock instead of
 * calling `new Date()`, so tests can fix or move time.
 */
export type Clock = () => Date;

export const systemClock: Clock = () => new Date();
