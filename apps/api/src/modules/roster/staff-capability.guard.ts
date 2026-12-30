import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { parseUserId } from '@osutourney/contracts/ids';
import {
  apiKeyAllowsTournament,
  apiKeyAllowsWrite,
  type ApiKeyAuthContext,
} from '@osutourney/identity';
import {
  EditionResolverService,
  StaffCapability,
  StaffPermissionService,
  StaffScopeError,
  explicitEditionRef,
  namedResources,
  lobbyRoleCapability,
  resourceRefFromRequest,
  type ResourceRef,
  type StaffScopeTarget,
} from '@osutourney/roster';
import { GuildAdminAccessService } from '../discord-bot/guild-admin-access.service.js';
import {
  STAFF_CAPABILITY_KEY,
  STAFF_EDITION_WIDE_KEY,
  STAFF_LOBBY_ROLE_KEY,
  type StaffAuthorizationCode,
} from './staff-capability.constants.js';

type StaffRequest = {
  userId?: string;
  /** Edition the capability was checked on, for the audit entries of the request. */
  auditEditionId?: number;
  auth?: ApiKeyAuthContext | { kind: 'jwt'; userId: string };
  method?: string;
  body?: Record<string, unknown>;
  params?: Record<string, unknown>;
  query?: Record<string, unknown>;
  route?: { path?: string };
};

export class StaffAuthorizationException extends HttpException {
  constructor(
    readonly code: StaffAuthorizationCode,
    message: string,
    status: HttpStatus = HttpStatus.FORBIDDEN,
  ) {
    super({ message, error: code, statusCode: status }, status);
  }
}

@Injectable()
export class StaffCapabilityGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: StaffPermissionService,
    private readonly editions: EditionResolverService,
    private readonly guildAdmin: GuildAdminAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const staticCapability = this.reflector.getAllAndOverride<StaffCapability>(
      STAFF_CAPABILITY_KEY,
      [context.getHandler(), context.getClass()],
    );
    const lobbyRole = this.reflector.getAllAndOverride<boolean>(
      STAFF_LOBBY_ROLE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!staticCapability && !lobbyRole) return true;

    const request = context.switchToHttp().getRequest<StaffRequest>();
    if (!request.userId) {
      throw new StaffAuthorizationException(
        'AUTH_REQUIRED', 'Authentication required', HttpStatus.UNAUTHORIZED,
      );
    }

    if (request.auth?.kind === 'apiKey') {
      return this.allowApiKey(request, request.auth);
    }

    let capability: StaffCapability | undefined = staticCapability;
    if (lobbyRole) {
      const role = request.params?.role;
      capability = typeof role === 'string' ? lobbyRoleCapability(role) : undefined;
      if (!capability) {
        throw new StaffAuthorizationException('INSUFFICIENT_CAPABILITY', 'Unsupported lobby role');
      }
    }

    if (!capability) {
      throw new StaffAuthorizationException('INSUFFICIENT_CAPABILITY', 'Staff capability required');
    }

    const explicit = explicitEditionRef(request);
    if (explicit.invalid) {
      throw new StaffAuthorizationException(
        'INVALID_ID', 'Invalid edition_id', HttpStatus.BAD_REQUEST,
      );
    }

    const resource = resourceRefFromRequest(request);
    if (resource.invalid) {
      throw new StaffAuthorizationException(
        'INVALID_ID', 'Invalid resource id', HttpStatus.BAD_REQUEST,
      );
    }

    const user_id = parseUserId(request.userId);
    if (!user_id) {
      throw new StaffAuthorizationException(
        'INVALID_ID', 'Invalid user id', HttpStatus.BAD_REQUEST,
      );
    }

    let edition_id = explicit.editionId;
    if (resource.ref) {
      // Reading a tournament or guild takes any of its editions; everything else, the latest.
      const readScope = capability === StaffCapability.ReadDashboard
        && (resource.ref.kind === 'tournament' || resource.ref.kind === 'guild');
      const ownedEdition = (readScope && !edition_id
        ? await this.editions.resolveStaffEdition(resource.ref.kind as 'tournament' | 'guild', resource.ref.id, user_id)
        : null) ?? await this.editions.resolveResource(resource.ref.kind, resource.ref.id);
      if (ownedEdition) {
        if (edition_id && ownedEdition !== edition_id) {
          throw new StaffAuthorizationException(
            'INSUFFICIENT_CAPABILITY', 'Resource belongs to a different edition',
          );
        }
        edition_id ??= ownedEdition;
      } else if (edition_id) {
        // A guild or tournament without editions cannot vouch for an edition named next to it.
        throw new StaffAuthorizationException(
          'INSUFFICIENT_CAPABILITY', 'Resource belongs to a different edition',
        );
      } else if (resource.ref.kind === 'guild' || resource.ref.kind === 'tournament') {
        // Pre-staff bootstrap: no edition yet (or empty guild). Discord guild admins may proceed.
        const scope = await this.editions.resolveScopeTarget(resource.ref.kind, resource.ref.id);
        const guildId = scope.hostGuildId
          ?? (resource.ref.kind === 'guild' ? String(resource.ref.id) : null);
        if (await this.guildAdmin.runsTournament(request.userId, { ...scope, hostGuildId: guildId })) {
          const tournamentId = resource.ref.kind === 'tournament' ? Number(resource.ref.id) : undefined;
          await this.assertNamedInScope(request, resource.ref, { tournamentId, guildId: guildId ?? undefined });
          return true;
        }
        throw new StaffAuthorizationException(
          'EDITION_NOT_RESOLVED', 'Resource edition could not be resolved', HttpStatus.NOT_FOUND,
        );
      } else {
        throw new StaffAuthorizationException(
          'EDITION_NOT_RESOLVED', 'Resource edition could not be resolved', HttpStatus.NOT_FOUND,
        );
      }
    }
    if (!edition_id) {
      throw new StaffAuthorizationException(
        'EDITION_NOT_RESOLVED', 'edition_id could not be resolved', HttpStatus.NOT_FOUND,
      );
    }

    await this.assertNamedInScope(request, resource.ref, await this.editionScope(edition_id));

    // Tournament and guild routes borrow an edition only to check the role.
    if (resource.ref?.kind !== 'tournament' && resource.ref?.kind !== 'guild') request.auditEditionId = edition_id;

    const target = await this.scopeTarget(request, resource, this.reflector.getAllAndOverride<boolean>(
      STAFF_EDITION_WIDE_KEY,
      [context.getHandler(), context.getClass()],
    ) === true);
    try {
      const allowed = await this.permissions.hasCapability(
        edition_id, user_id, capability, target,
      );
      if (allowed) return true;
    } catch (error) {
      if (!(error instanceof StaffScopeError)) throw error;
      // Fall through to guild-admin override below.
    }

    // The owner of the tournament and the admins of its Discord server keep full control. Both
    // come from the edition itself: most routes only name the edition, and a guild sent by the
    // client must not decide who owns it.
    const host = await this.editions.resolveScopeTarget('edition', edition_id);
    if (await this.guildAdmin.runsTournament(request.userId, host)) {
      return true;
    }
    throw new StaffAuthorizationException('INSUFFICIENT_CAPABILITY', 'Insufficient staff capability');
  }

  /** Write keys with matching guild/tournament scope bypass staff capability checks. */
  private async allowApiKey(request: StaffRequest, auth: ApiKeyAuthContext): Promise<boolean> {
    const method = (request.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && !apiKeyAllowsWrite(auth)) {
      throw new StaffAuthorizationException('INSUFFICIENT_CAPABILITY', 'API key is read-only');
    }

    const explicit = explicitEditionRef(request);
    if (explicit.invalid) {
      throw new StaffAuthorizationException(
        'INVALID_ID', 'Invalid edition_id', HttpStatus.BAD_REQUEST,
      );
    }
    const resource = resourceRefFromRequest(request);
    if (resource.invalid) {
      throw new StaffAuthorizationException(
        'INVALID_ID', 'Invalid resource id', HttpStatus.BAD_REQUEST,
      );
    }

    if (resource.ref?.kind === 'guild') {
      if (String(resource.ref.id) !== auth.guildId) {
        throw new StaffAuthorizationException('INSUFFICIENT_CAPABILITY', 'API key guild scope mismatch');
      }
      await this.assertNamedInScope(request, resource.ref, { guildId: auth.guildId });
      return true;
    }
    if (resource.ref?.kind === 'tournament') {
      const scope = await this.editions.resolveScopeTarget('tournament', resource.ref.id);
      if (!scope.hostGuildId || scope.hostGuildId !== auth.guildId) {
        throw new StaffAuthorizationException('INSUFFICIENT_CAPABILITY', 'API key guild scope mismatch');
      }
      if (!apiKeyAllowsTournament(auth, resource.ref.id)) {
        throw new StaffAuthorizationException('INSUFFICIENT_CAPABILITY', 'API key tournament scope mismatch');
      }
      await this.assertNamedInScope(request, resource.ref, {
        tournamentId: Number(resource.ref.id), guildId: auth.guildId,
      });
      return true;
    }

    let edition_id = explicit.editionId;
    if (resource.ref) {
      const owned = await this.editions.resolveResource(resource.ref.kind, resource.ref.id);
      if (owned) {
        if (edition_id && owned !== edition_id) {
          throw new StaffAuthorizationException(
            'INSUFFICIENT_CAPABILITY', 'Resource belongs to a different edition',
          );
        }
        edition_id ??= owned;
      }
    }
    if (!edition_id) {
      throw new StaffAuthorizationException(
        'EDITION_NOT_RESOLVED', 'edition_id could not be resolved', HttpStatus.NOT_FOUND,
      );
    }
    const tg = await this.editions.resolveTournamentGuild(edition_id);
    if (!tg || tg.guildId !== auth.guildId) {
      throw new StaffAuthorizationException('INSUFFICIENT_CAPABILITY', 'API key guild scope mismatch');
    }
    if (!apiKeyAllowsTournament(auth, tg.tournamentId)) {
      throw new StaffAuthorizationException('INSUFFICIENT_CAPABILITY', 'API key tournament scope mismatch');
    }
    await this.assertNamedInScope(request, resource.ref, {
      editionId: edition_id, tournamentId: tg.tournamentId, guildId: auth.guildId,
    });
    return true;
  }

  private async editionScope(editionId: number) {
    const host = await this.editions.resolveTournamentGuild(editionId);
    return { editionId, tournamentId: host?.tournamentId, guildId: host?.guildId ?? undefined };
  }

  /**
   * The capability was checked on one id of the request, and the handler may act on another one:
   * a player of your own edition next to the tournament of someone else. So everything named has
   * to belong to what was authorized.
   */
  private async assertNamedInScope(
    request: StaffRequest,
    checked: ResourceRef | undefined,
    scope: { editionId?: number; tournamentId?: number; guildId?: string },
  ): Promise<void> {
    const method = (request.method ?? 'GET').toUpperCase();
    // Moving a tournament names the new server; its handler checks who administers it.
    const movesTournament = checked?.kind === 'tournament' && (method === 'PATCH' || method === 'PUT');
    const outside = await Promise.all(namedResources(request).map(async (ref) => {
      if (ref.kind === checked?.kind && ref.id === checked.id) return false;
      if (ref.kind === 'guild') {
        return !movesTournament && scope.guildId !== undefined && ref.id !== scope.guildId;
      }
      if (ref.kind === 'tournament') return scope.tournamentId !== undefined && ref.id !== scope.tournamentId;
      if (scope.editionId === undefined) return false;
      const owner = await this.editions.resolveResource(ref.kind, ref.id);
      return owner !== null && owner !== scope.editionId;
    }));
    if (outside.includes(true)) {
      throw new StaffAuthorizationException(
        'INSUFFICIENT_CAPABILITY', 'Resource belongs to a different edition',
      );
    }
  }

  private async scopeTarget(
    request: StaffRequest,
    resource: ReturnType<typeof resourceRefFromRequest>,
    declaredEditionWide: boolean,
  ): Promise<StaffScopeTarget> {
    const derived = resource.ref
      ? await this.editions.resolveScopeTarget(resource.ref.kind, resource.ref.id)
      : {};
    const reads = (request.method ?? 'GET').toUpperCase() === 'GET';
    // A change to the whole edition has no country or division: letting the client name one
    // would let scoped staff pass the check and still change everything.
    const editionWide = !reads && (declaredEditionWide
      || (resource.ref?.kind === 'edition' && Object.keys(request.params ?? {}).length > 0));
    // A change takes its values from the body; its query is not what gets written.
    const values: Record<string, unknown> = editionWide ? {} : {
      ...(reads ? request.query : {}),
      ...request.body,
    };
    const pick = (...keys: string[]): string | null | undefined => {
      for (const key of keys) {
        const value = values[key];
        if (typeof value === 'string' || typeof value === 'number') return String(value);
        if (value === null) return null;
      }
      return undefined;
    };
    // Resource-derived scope context wins; client input may only fill gaps.
    const scopeValue = (
      fromResource: string | null | undefined,
      ...keys: string[]
    ): string | null | undefined => fromResource !== undefined ? fromResource : pick(...keys);
    return {
      countryCode: scopeValue(derived.countryCode, 'country_code', 'countryCode'),
      regionCode: scopeValue(derived.regionCode, 'region_code', 'regionCode'),
      divisionId: scopeValue(derived.divisionId, 'division_id', 'divisionId'),
      hostGuildId: scopeValue(
        derived.hostGuildId,
        'host_guild_id', 'guild_id', 'hostGuildId', 'guildId',
      ),
    };
  }
}
