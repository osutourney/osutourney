export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type LogFields = Record<string, unknown>;

export function createLogger(service: string, level: LogLevel = 'info') {
  const order: Record<LogLevel, number> = {
    debug: 10,
    info: 20,
    warn: 30,
    error: 40,
  };

  function write(next: LogLevel, message: string, fields?: LogFields) {
    if (order[next] < order[level]) {
      return;
    }

    const line = {
      ts: new Date().toISOString(),
      service,
      level: next,
      message,
      ...fields,
    };
    const payload = JSON.stringify(line);
    if (next === 'error') {
      console.error(payload);
      return;
    }
    console.log(payload);
  }

  return {
    debug: (message: string, fields?: LogFields) => write('debug', message, fields),
    info: (message: string, fields?: LogFields) => write('info', message, fields),
    warn: (message: string, fields?: LogFields) => write('warn', message, fields),
    error: (message: string, fields?: LogFields) => write('error', message, fields),
  };
}

export function newCorrelationId(): string {
  return crypto.randomUUID();
}
