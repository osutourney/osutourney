import type {
  CreateDivisionDto,
  CreateTournamentDto,
  DivisionLadderDto,
  UpdateDivisionDto,
  UpdateTournamentDto,
} from '@osutourney/contracts/dashboard';
import { DomainError } from '@osutourney/domain-kit';

export * from './division-assignment.js';
export * from './division-impact.js';

export interface TournamentRepository {
  create(input: CreateTournamentDto & { ownerUserId: number | null }): Promise<unknown>;
  get(id: number): Promise<unknown>;
  listByGuild(guildId: string): Promise<unknown[]>;
  update(id: number, input: UpdateTournamentDto): Promise<unknown>;
  delete(id: number): Promise<unknown>;
}

export type DivisionRow = {
  id: number;
  edition_id: number;
  name: string;
  slug: string;
  description?: string | null;
  color?: string | null;
  settings?: Record<string, unknown> | null;
  active?: boolean;
  capacity?: number | null;
  status?: string | null;
  eligibility_rules?: Record<string, unknown> | null;
  winner_team_id?: number | null;
  winner_source?: string | null;
  winner_confirmed_at?: Date | null;
  winner_confirmed_by?: number | null;
};

/** Legacy extras kept in settings jsonb for old clients. */
const NEST_SETTING_KEYS = [
  'code', 'parent_division_id', 'eligibility_policy_id',
] as const;

type NestSettingKey = typeof NEST_SETTING_KEYS[number];
type DivisionNestFields = 'level' | 'ladder' | 'isDefault' | 'rules' | NestSettingKey;
type DivisionWrite = Omit<CreateDivisionDto, DivisionNestFields> & {
  eligibility_rules?: Record<string, unknown> | null;
  status?: string;
};

export interface DivisionRepository {
  create(input: DivisionWrite): Promise<unknown>;
  get(id: number): Promise<DivisionRow | undefined>;
  listByEdition(editionId: number): Promise<DivisionRow[]>;
  findDefault(editionId: number): Promise<DivisionRow | undefined>;
  update(id: number, input: Partial<DivisionWrite> & { settings?: Record<string, unknown> }): Promise<unknown>;
  delete(id: number): Promise<unknown>;
  reorder(editionId: number, ids: number[]): Promise<void>;
  /** The edition is being played or already was. */
  isEditionUnderway(editionId: number): Promise<boolean>;
}

export type DivisionLadder = DivisionLadderDto;
export type RepechageMode = DivisionLadder['repechageMode'];

export type PresentedDivision = DivisionRow & {
  level: number;
  ladder: DivisionLadder;
  isDefault: boolean;
  sortOrder: number;
  code?: string;
  capacity?: number | null;
  parent_division_id?: number | null;
  eligibility_policy_id?: number | null;
  rules?: Record<string, unknown>;
};

export function defaultDivisionLadder(): DivisionLadder {
  return {
    promoteCount: 0,
    relegateCount: 0,
    repechagePromoteCount: 0,
    repechageRelegateCount: 0,
    repechageMode: 'none',
  };
}

export function normalizeDivisionLadder(
  level: number,
  ladder: Partial<DivisionLadder> | undefined,
  maxLevel: number,
): DivisionLadder {
  const base = { ...defaultDivisionLadder(), ...ladder };
  if (level <= 1) {
    base.promoteCount = 0;
    base.repechagePromoteCount = 0;
  }
  if (level >= maxLevel) {
    base.relegateCount = 0;
    base.repechageRelegateCount = 0;
  }
  base.promoteCount = Math.max(0, base.promoteCount ?? 0);
  base.relegateCount = Math.max(0, base.relegateCount ?? 0);
  base.repechagePromoteCount = Math.max(0, base.repechagePromoteCount ?? 0);
  base.repechageRelegateCount = Math.max(0, base.repechageRelegateCount ?? 0);
  base.repechageMode = base.repechageMode ?? 'none';
  return base;
}

export function divisionLevelOf(division: { settings?: Record<string, unknown> | null }): number {
  const level = Number(division.settings?.level ?? 0);
  return Number.isFinite(level) && level > 0 ? level : 1;
}

export function isDefaultDivision(division: { settings?: Record<string, unknown> | null }): boolean {
  return division.settings?.isDefault === true;
}

export function validateDivisionOrder(existingIds: number[], requestedIds: number[]): void {
  if (existingIds.length !== requestedIds.length) throw DomainError.invalid('Division order must include every division');
  if (new Set(requestedIds).size !== requestedIds.length) throw DomainError.invalid('Division order contains duplicates');
  if (requestedIds.some((id) => !existingIds.includes(id))) throw DomainError.invalid('Division does not belong to edition');
}

export function assertDivisionOwned(division: DivisionRow | undefined, editionId: number): DivisionRow {
  if (!division || division.edition_id !== editionId) throw DomainError.notFound('Division not found');
  return division;
}

export function presentDivision(row: DivisionRow | undefined | null): PresentedDivision | undefined {
  if (!row) return undefined;
  const settings = isObject(row.settings) ? row.settings : {};
  const level = divisionLevelOf(row);
  const sortOrder = Number(settings.sortOrder);
  const capacity = row.capacity ?? Number(settings.capacity);
  return {
    ...row,
    level,
    ladder: { ...defaultDivisionLadder(), ...asLadder(settings.ladder) },
    isDefault: settings.isDefault === true,
    sortOrder: Number.isFinite(sortOrder) ? sortOrder : level - 1,
    ...(typeof settings.code === 'string' ? { code: settings.code } : {}),
    ...(Number.isFinite(capacity) && capacity > 0 ? { capacity } : {}),
    ...(settings.parent_division_id === null || typeof settings.parent_division_id === 'number'
      ? { parent_division_id: settings.parent_division_id as number | null }
      : {}),
    ...(settings.eligibility_policy_id === null || typeof settings.eligibility_policy_id === 'number'
      ? { eligibility_policy_id: settings.eligibility_policy_id as number | null }
      : {}),
    ...(isObject(settings.rules) ? { rules: settings.rules } : {}),
  };
}

export function prepareDivisionCreate(
  input: CreateDivisionDto,
  siblings: Array<{ settings?: Record<string, unknown> | null }>,
): DivisionWrite {
  const siblingLevels = siblings.map(divisionLevelOf);
  const level = input.level ?? (Math.max(0, ...siblingLevels) + 1 || 1);
  const maxLevel = Math.max(level, ...siblingLevels, 1);
  const settings = {
    ...(isObject(input.settings) ? input.settings : {}),
    ...nestExtrasFromInput(input),
    level,
    sortOrder: siblings.length,
    ladder: normalizeDivisionLadder(level, input.ladder ?? asLadder(input.settings?.ladder), maxLevel),
    isDefault: input.isDefault ?? input.settings?.isDefault === true,
  };
  const eligibilityRules = input.rules
    ?? (isObject(input.settings?.rules) ? input.settings.rules : undefined);
  return {
    ...stripNestFields({ ...input, settings }),
    ...(eligibilityRules ? { eligibility_rules: eligibilityRules } : {}),
  };
}

export function prepareDivisionUpdate(
  current: DivisionRow,
  input: UpdateDivisionDto,
  siblings: Array<{ settings?: Record<string, unknown> | null }>,
): Partial<DivisionWrite> & { settings: Record<string, unknown> } {
  const level = input.level ?? divisionLevelOf(current);
  const siblingLevels = siblings.map(divisionLevelOf);
  const maxLevel = Math.max(level, ...siblingLevels, 1);
  const currentSettings = isObject(current.settings) ? current.settings : {};
  const nextSettings: Record<string, unknown> = {
    ...currentSettings,
    ...(isObject(input.settings) ? input.settings : {}),
    ...nestExtrasFromInput(input),
    level,
    ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
  };
  if (input.ladder || input.level !== undefined || input.settings?.ladder !== undefined) {
    nextSettings.ladder = normalizeDivisionLadder(
      level,
      input.ladder ?? asLadder(input.settings?.ladder) ?? asLadder(currentSettings.ladder),
      maxLevel,
    );
  }
  const eligibilityRules = input.rules
    ?? (isObject(input.settings?.rules) ? input.settings.rules : current.eligibility_rules);
  return {
    ...stripNestFields(input),
    settings: nextSettings,
    ...(eligibilityRules !== undefined ? { eligibility_rules: eligibilityRules } : {}),
  };
}

function nestExtrasFromInput(input: CreateDivisionDto | UpdateDivisionDto): Record<string, unknown> {
  const extras: Record<string, unknown> = {};
  if (input.code !== undefined) extras.code = input.code;
  if (input.parent_division_id !== undefined) extras.parent_division_id = input.parent_division_id;
  if (input.eligibility_policy_id !== undefined) extras.eligibility_policy_id = input.eligibility_policy_id;
  if (input.rules !== undefined) extras.rules = input.rules;
  return extras;
}

function stripNestFields<T extends Record<string, unknown>>(input: T): Omit<T, DivisionNestFields> {
  const {
    level: _level,
    ladder: _ladder,
    isDefault: _isDefault,
    code: _code,
    parent_division_id: _parent,
    eligibility_policy_id: _policy,
    rules: _rules,
    ...rest
  } = input as T & Record<DivisionNestFields, unknown>;
  return rest as Omit<T, DivisionNestFields>;
}

function asLadder(value: unknown): Partial<DivisionLadder> | undefined {
  return isObject(value) ? value as Partial<DivisionLadder> : undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
