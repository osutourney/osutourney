import { NotFoundException } from '@nestjs/common';
import { parseEntityId, parseUserId } from '@osutourney/contracts/ids';

export function requireEntityId(ref: string | number, label = 'Resource'): number {
  const id = parseEntityId(ref);
  if (!id) throw new NotFoundException(`${label} not found`);
  return id;
}

export function requireUserId(ref: string | number): number {
  const id = parseUserId(ref);
  if (!id) throw new NotFoundException('User not found');
  return id;
}

export function entityIdFromQuery(ref: string | undefined): number | undefined {
  if (!ref) return undefined;
  return parseEntityId(ref) ?? undefined;
}