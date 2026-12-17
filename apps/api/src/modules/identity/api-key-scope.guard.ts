import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import {
  apiKeyAllowsTournament,
  apiKeyRequiresWrite,
  type ApiKeyAuthContext,
} from '@osutourney/identity';
import {
  EditionResolverService,
  explicitEditionRef,
  resourceRefFromRequest,
} from '@osutourney/roster';
import type { AuthRequest } from './auth-request.js';

/**
 * Enforces guild/tournament scope and read|write mode for integration API keys.
 * No-op for JWT sessions.
 */
@Injectable()
export class ApiKeyScopeGuard implements CanActivate {
  constructor(private readonly editions: EditionResolverService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const auth = request.auth;
    if (!auth || auth.kind !== 'apiKey') return true;

    const path = request.path || request.url.split('?')[0] || '/';
    const method = request.method || 'GET';
    if (apiKeyRequiresWrite(path, method) && auth.accessMode !== 'write') {
      throw new ForbiddenException('API key is read-only');
    }

    const result = await this.assertScope(request, auth);
    if (!result.ok) throw new ForbiddenException(result.reason);
    return true;
  }

  private async assertScope(
    request: AuthRequest,
    auth: ApiKeyAuthContext,
  ): Promise<{ ok: true } | { ok: false; reason: string }> {
    const explicit = explicitEditionRef(request);
    if (explicit.invalid) return { ok: false, reason: 'Invalid edition_id' };

    let editionId = explicit.editionId ?? null;
    const resource = resourceRefFromRequest(request);
    if (resource.invalid) return { ok: false, reason: 'Invalid resource id' };

    if (resource.ref?.kind === 'guild') {
      if (String(resource.ref.id) !== auth.guildId) {
        return { ok: false, reason: 'API key guild scope mismatch' };
      }
      return { ok: true };
    }

    if (resource.ref?.kind === 'tournament') {
      return this.assertTournament(auth, Number(resource.ref.id));
    }

    if (resource.ref?.kind === 'edition') {
      editionId ??= Number(resource.ref.id);
    } else if (resource.ref) {
      const owned = await this.editions.resolveResource(resource.ref.kind, resource.ref.id);
      if (owned) {
        if (editionId && owned !== editionId) {
          return { ok: false, reason: 'Resource belongs to a different edition' };
        }
        editionId ??= owned;
      }
    }

    if (!editionId) return { ok: true };

    const tg = await this.editions.resolveTournamentGuild(editionId);
    if (!tg || tg.guildId !== auth.guildId) {
      return { ok: false, reason: 'API key guild scope mismatch' };
    }
    if (!apiKeyAllowsTournament(auth, tg.tournamentId)) {
      return { ok: false, reason: 'API key tournament scope mismatch' };
    }
    return { ok: true };
  }

  private async assertTournament(
    auth: ApiKeyAuthContext,
    tournamentId: number,
  ): Promise<{ ok: true } | { ok: false; reason: string }> {
    const scope = await this.editions.resolveScopeTarget('tournament', tournamentId);
    if (!scope.hostGuildId || scope.hostGuildId !== auth.guildId) {
      return { ok: false, reason: 'API key guild scope mismatch' };
    }
    if (!apiKeyAllowsTournament(auth, tournamentId)) {
      return { ok: false, reason: 'API key tournament scope mismatch' };
    }
    return { ok: true };
  }
}
