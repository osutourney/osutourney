import { EditionGates } from '../../platform/edition-gates.js';
import { refereeDispatchBodySchema } from '@osutourney/contracts/api-inputs';
import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  enqueueBanchoAddref,
  enqueueRefereeDispatch,
  enqueueToLiveReferee,
  enqueueToLobbyOwner,
  reclaimLobbyToDispatch,
} from '@osutourney/bancho-bot';
import { createQueuedBanchoInvitePort } from './queued-bancho-invite.js';
import { DomainError } from '@osutourney/domain-kit';
import { addrefStreamers, canAddrefInLobby, lobbyStreamerIds } from './streamer-addref.js';
import {
  banchoAddrefSchema,
  banchoFailoverSchema,
  banchoInviteSchema,
  lobbyAutorefereeSchema,
} from '@osutourney/contracts/competition';
import {
  assertBanchoAddref,
  assertBanchoFailover,
  assertBanchoInvite,
  getLobby,
  getLobbyAutorefSnapshot,
  getMatchByLobby,
  setLobbyAutorefereeEnabled,
  setLobbyDraftMode,
} from '@osutourney/competition';
import { StaffCapability } from '@osutourney/roster';
import { RequireStaffCapability } from '../../roster/require-staff-capability.decorator.js';
import { requireEntityId } from '../../../entity-id.js';
import {
  banchoEnv,
  banchoQueues,
  banchoIrcQueue,
  banchoDispatchQueue,
  banchoAffinity,
  banchoCapacityExceeded,
  competitionLog,
} from '../competition-runtime.js';
import { CompetitionContext } from './competition-context.js';

/** The osu! side of a lobby: autoreferee, invites and failover. */
@Controller('dashboard/competition')
export class LobbyBanchoController {
  constructor(
    private readonly gates: EditionGates,
    private readonly context: CompetitionContext,
  ) {}

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies/:id/autoref')
  async autoref(@Param('id') id: string) {
    const lobby = await getLobby(this.context.competition(), requireEntityId(id));
    if (!lobby) throw new NotFoundException('Lobby not found');
    const match = await getMatchByLobby(this.context.competition(), requireEntityId(id));
    return getLobbyAutorefSnapshot(lobby, match);
  }

  @Patch('lobbies/:id/autoref')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async patchAutoref(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const input = lobbyAutorefereeSchema.parse(body);
    const result = await setLobbyAutorefereeEnabled(
      this.context.competition(),
      this.context.audit(),
      lobbyId,
      input.enabled,
    );
    let bancho: { dispatched: boolean; workerId?: string; stopped?: boolean } | undefined;
    const accountKey = Number.isFinite(result.edition_id) && result.edition_id > 0
      ? `edition:${result.edition_id}`
      : banchoEnv.BANCHO_ACCOUNT_ID;
    if (!input.enabled) {
      try {
        await setLobbyDraftMode(this.context.competition(), this.context.audit(), lobbyId, 'manual');
      } catch (error) {
        competitionLog.warn('lobby.autoref.draft_mode_failed', {
          lobbyId,
          error: String(error),
        });
      }
      try {
        const { workerId } = await enqueueToLiveReferee(banchoQueues.get, banchoAffinity, lobbyId, {
          type: 'stop_auto_ref',
          accountKey,
          payload: {},
        });
        bancho = { dispatched: false, workerId: workerId ?? undefined, stopped: true };
      } catch (error) {
        competitionLog.warn('lobby.autoref.stop_enqueue_failed', {
          lobbyId,
          error: String(error),
        });
      }
    } else if (input.start !== false) {
      try {
        const routed = await enqueueToLobbyOwner(
          banchoQueues.get,
          banchoAffinity,
          {
            lobbyId,
            accountId: accountKey,
            maxConcurrent: await this.gates.lobbyLimit(Number(result.edition_id)),
            command: {
              type: 'start_auto_ref',
              accountKey,
              payload: {},
            },
          },
        );
        bancho = { dispatched: routed.dispatched, workerId: routed.workerId ?? undefined };
      } catch (error) {
        competitionLog.warn('lobby.autoref.start_enqueue_failed', {
          lobbyId,
          error: String(error),
        });
        if (error instanceof Error && error.message === 'bancho_capacity_exceeded') {
          await setLobbyAutorefereeEnabled(this.context.competition(), this.context.audit(), lobbyId, false);
          throw banchoCapacityExceeded(await this.gates.lobbyLimit(Number(result.edition_id)));
        }
        // Flag is persisted; staff can retry via referee dispatch.
      }
    }
    const lobby = await getLobby(this.context.competition(), lobbyId);
    const match = await getMatchByLobby(this.context.competition(), lobbyId);
    return {
      ...getLobbyAutorefSnapshot(lobby ?? {}, match),
      enabled: result.enabled,
      ...(bancho ? { bancho } : {}),
    };
  }

  @Post('lobbies/:id/referee_dispatch')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  async refereeDispatch(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const action = refereeDispatchBodySchema.parse(body);
    try {
      const { workerId } = await enqueueRefereeDispatch(banchoQueues.get, banchoAffinity, lobbyId, action);
      return { ok: true, queued: workerId != null };
    } catch (error) {
      competitionLog.warn('referee_dispatch.enqueue_failed', {
        lobbyId,
        actionType: typeof action.type === 'string' ? action.type : undefined,
        error: String(error),
      });
      throw new ServiceUnavailableException({
        message: 'Failed to enqueue referee_dispatch',
        error: 'REFEREE_DISPATCH_UNAVAILABLE',
        detail: String(error),
      });
    }
  }

  @Post('lobbies/:id/bancho-invite')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  banchoInvite(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const { player_id } = banchoInviteSchema.parse(body);
    return assertBanchoInvite(
      this.context.competition(), this.context.screening(), this.context.audit(), lobbyId, requireEntityId(player_id), undefined,
      createQueuedBanchoInvitePort(banchoIrcQueue, lobbyId),
    );
  }

  @Post('lobbies/:id/bancho-addref')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  banchoAddref(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const input = banchoAddrefSchema.parse(body);
    const osuId = input.osu_id != null ? requireEntityId(input.osu_id) : undefined;
    return assertBanchoAddref(
      this.context.competition(), this.context.audit(), lobbyId, { osu_id: osuId, username: input.username }, undefined,
      (externalId) => enqueueBanchoAddref(banchoIrcQueue, lobbyId, {
        externalId,
        osuId: input.osu_id,
        username: input.username,
      }),
    );
  }

  /** The streamers of the lobby ask the bot to make them referees of its room. */
  @Post('lobbies/:id/streamer-addref')
  @RequireStaffCapability(StaffCapability.JoinLobbyAsStreamer)
  async streamerAddref(@Param('id') id: string) {
    const lobbyId = requireEntityId(id);
    const lobby = await getLobby(this.context.competition(), lobbyId);
    if (!lobby) throw new NotFoundException('Lobby not found');
    if (!canAddrefInLobby(lobby)) {
      throw DomainError.conflict('The Autoreferee has no open room here: ask the referee');
    }
    const queued = await addrefStreamers(lobby, lobbyStreamerIds(lobby), (ids) => this.context.users(ids));
    if (queued === 0) throw DomainError.invalid('Assign a streamer with an osu! account first');
    await this.context.audit()({
      action: 'lobby.streamer-addref',
      entityType: 'lobby',
      entityId: String(lobbyId),
      after: { queued },
      metadata: { edition_id: lobby.edition_id },
    });
    return { ok: true, queued };
  }

  @Post('lobbies/:id/bancho-failover')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  banchoFailover(@Param('id') id: string, @Body() body: unknown) {
    const input = banchoFailoverSchema.parse(body ?? {});
    return assertBanchoFailover(
      this.context.competition(),
      this.context.audit(),
      requireEntityId(id),
      { worker_id: input.worker_id != null ? requireEntityId(input.worker_id) : undefined },
      undefined,
      async (lobbyId) => reclaimLobbyToDispatch(banchoAffinity, banchoDispatchQueue, lobbyId, 'manual'),
    );
  }
}
