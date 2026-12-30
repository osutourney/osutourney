import { DomainError } from './domain-error.js';
export { DomainError, isDomainError, type DomainErrorKind } from './domain-error.js';
export { configureSecrets, decryptSecret, encryptSecret } from './secret-crypto.js';

/** The edition cannot start while screening appeals are still waiting for a decision. */
export class PendingAppealsError extends DomainError {
  constructor(readonly count: number) {
    super(
      `Cannot start the tournament: ${count} screening appeal${count === 1 ? ' is' : 's are'} still pending`,
      'conflict',
      'PENDING_APPEALS',
    );
    this.name = 'PendingAppealsError';
  }
}

export type DomainEvent<TPayload = unknown> = {
  event_id: string;
  type: string;
  occurredAt: Date;
  payload: TPayload;
};

export abstract class Entity<TId extends string = string> {
  protected constructor(readonly id: TId) {}
}

export abstract class ValueObject<T> {
  protected constructor(readonly value: T) {}

  equals(other: ValueObject<T>): boolean {
    return Object.is(this.value, other.value);
  }
}

export type Ok<T> = { ok: true; value: T };
export type Err<E> = { ok: false; error: E };
export type Result<T, E> = Ok<T> | Err<E>;

export function ok<T>(value: T): Ok<T> {
  return { ok: true, value };
}

export function err<E>(error: E): Err<E> {
  return { ok: false, error };
}

export type Observer<TEvent> = {
  handle(event: TEvent): Promise<void> | void;
};

export async function notifyObservers<TEvent>(
  observers: readonly Observer<TEvent>[],
  event: TEvent,
): Promise<void> {
  for (const observer of observers) {
    await observer.handle(event);
  }
}
