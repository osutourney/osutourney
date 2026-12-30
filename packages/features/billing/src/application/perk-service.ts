import type { OpsPerksView, PerkAudience, PerkInput, PerkKind } from '@osutourney/contracts';
import { DomainError } from '@osutourney/domain-kit';
import { perkEffects, type Perk, type PerkEffects } from '../domain/perks.js';
import type { PerkRow, PerkStore } from '../stores.js';

/** Who did what; the actor comes from the request context. */
type AuditPort = (input: { action: string; entityType: string; entityId: string; after?: unknown }) => Promise<void>;

const toPerk = (row: PerkRow): Perk & { id: number } => ({
  id: row.id,
  kind: row.kind as PerkKind,
  name: row.name,
  description: row.description,
  amount: row.amount,
  reference: row.reference,
  audience: row.audience as PerkAudience,
  active: row.active,
});

/** Tournament names belong to the tournament module. */
type NamesPort = (tournamentIds: number[]) => Promise<Map<number, string>>;

/** Donation perks: operators edit them here; billing asks what a tournament gets. */
export class PerkService {
  constructor(
    private readonly store: PerkStore,
    private readonly audit: AuditPort,
    private readonly names: NamesPort,
  ) {}

  private log(action: string, id: number, after?: unknown) {
    return this.audit({ action: `perk.${action}`, entityType: 'license_perk', entityId: String(id), after });
  }

  async overview(): Promise<OpsPerksView> {
    const [perks, supporters] = await Promise.all([this.store.perks(), this.store.supporters()]);
    const names = await this.names(supporters.map((row) => row.tournament_id));
    return {
      perks: perks.map(toPerk),
      supporters: supporters.map((row) => ({ ...row, name: names.get(row.tournament_id) ?? `#${row.tournament_id}` })),
    };
  }

  async effectsFor(tournamentId: number): Promise<PerkEffects> {
    const [perks, isSupporter] = await Promise.all([
      this.store.perks(), this.store.isSupporter(tournamentId),
    ]);
    return perkEffects(perks.map(toPerk), isSupporter);
  }

  async create(input: PerkInput) {
    const row = await this.store.insertPerk(input);
    if (!row) throw new Error('Perk could not be created');
    await this.log('create', row.id, row);
    return toPerk(row);
  }

  async update(id: number, input: Partial<PerkInput>) {
    const row = await this.store.updatePerk(id, input);
    if (!row) throw DomainError.notFound('Perk not found');
    await this.log('update', id, row);
    return toPerk(row);
  }

  async remove(id: number) {
    if (!(await this.store.deletePerk(id))) throw DomainError.notFound('Perk not found');
    await this.log('delete', id);
    return { ok: true as const };
  }

  async addSupporter(input: { tournament_id: number; note: string; user_id?: number }) {
    await this.store.addSupporter(input);
    await this.log('supporter.add', input.tournament_id, input);
    return { ok: true as const };
  }

  async removeSupporter(tournamentId: number) {
    if (!(await this.store.removeSupporter(tournamentId))) throw DomainError.notFound('Supporter not found');
    await this.log('supporter.remove', tournamentId);
    return { ok: true as const };
  }
}
