export class ValueError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "ValueError";
  }
}

export class IOError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "IOError";
  }
}

export class MemoryError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "MemoryError";
  }
}

export function coerceError(error: unknown): never {
  if (
    error instanceof ValueError ||
    error instanceof IOError ||
    error instanceof MemoryError ||
    error instanceof TypeError
  ) {
    throw error;
  }
  if (error instanceof Error) {
    if (error.name === "ValueError") {
      throw new ValueError(error.message, { cause: error });
    }
    if (error.name === "MemoryError") {
      throw new MemoryError(error.message, { cause: error });
    }
    if (error.name === "TypeError") {
      throw new TypeError(error.message, { cause: error });
    }
    throw new IOError(error.message, { cause: error });
  }
  throw new IOError(String(error));
}
