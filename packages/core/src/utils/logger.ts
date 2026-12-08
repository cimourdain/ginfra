import { Logger as TsLogger, type ILogObj, type ISettingsParam } from "tslog"

/**
 * Thin wrapper around tslog's Logger, providing a stable abstraction so the
 * underlying logging library can be swapped without touching call-sites.
 *
 * All logging in this repository must go through this class — never import
 * tslog (or any other logging library) directly outside of this file.
 *
 * Usage:
 *   // Per-file root logger (use the module path relative to src/ as the name):
 *   const fileLogger = new Logger("cloud-providers/inspector.class")
 *
 *   // Per-instance child logger (retains parent name in prefix chain):
 *   this.logger = fileLogger.getSubLogger(this.constructor.name)
 */
export class Logger {
  /** Set to drop the trace and debug messages of every logger, e.g. in a command line tool. */
  static quiet = false

  readonly #inner: TsLogger<ILogObj>

  /**
   * Creates a root logger identified by `name`, or wraps an existing tslog
   * instance (used internally by `getSubLogger`).
   *
   * @param nameOrInner - Either a string name for a new root logger, or an
   *   existing `TsLogger` instance to wrap (used by `getSubLogger`).
   * @param settings - Optional tslog settings to merge, excluding `name`
   *   (which is taken from `nameOrInner` when it is a string).
   */
  constructor(
    nameOrInner: string | TsLogger<ILogObj>,
    settings?: Omit<ISettingsParam<ILogObj>, "name">
  ) {
    if (typeof nameOrInner === "string") {
      this.#inner = new TsLogger<ILogObj>({ name: nameOrInner, ...settings })
    } else {
      this.#inner = nameOrInner
    }
  }

  /**
   * Returns a child logger whose name is appended to this logger's name chain.
   * Useful for creating per-instance loggers from a shared file-level logger.
   */
  getSubLogger(name: string): Logger {
    return new Logger(this.#inner.getSubLogger({ name }))
  }

  /** Logs a trace-level message (finest granularity, rarely needed in production). */
  trace(...args: unknown[]): void {
    if (!Logger.quiet) this.#inner.trace(...args)
  }

  /** Logs a debug-level message for step-by-step execution tracing. */
  debug(...args: unknown[]): void {
    if (!Logger.quiet) this.#inner.debug(...args)
  }

  /** Logs an info-level message for significant lifecycle events. */
  info(...args: unknown[]): void {
    this.#inner.info(...args)
  }

  /** Logs a warning for unexpected but recoverable situations. */
  warn(...args: unknown[]): void {
    this.#inner.warn(...args)
  }

  /**
   * Logs an error. Must be called immediately before every `throw` statement,
   * with all context variables needed to reproduce or diagnose the problem.
   */
  error(...args: unknown[]): void {
    this.#inner.error(...args)
  }

  /** Logs a fatal error for unrecoverable process-level failures. */
  fatal(...args: unknown[]): void {
    this.#inner.fatal(...args)
  }
}
