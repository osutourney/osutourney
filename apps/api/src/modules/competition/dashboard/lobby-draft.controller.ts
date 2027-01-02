import { CompetitionStores } from '../competition-stores.js';
import { EditionGates } from '../../platform/edition-gates.js';
import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { enqueueToLobbyOwner } from '@osutourney/bancho-bot';
import {
  draftMapActionSchema,
  draftEditSchema,
  draftPlaySchema,
  draftRollSchema,
  draftScoreSchema,
  draftRollChoiceSchema,
  draftSidesSchema,
  startDraftSchema,
} from '@osutourney/contracts/competition';
import {
  chooseLobbyDraft,
  draftLobbyAction,
  editLobbyDraft,
  draftPlayResult,
  skipLobbyDraftStep,
  getLobbyDraft,
  patchLobbyDraftScore,
  patchLobbyDraftSides,
  rollLobbyDraft,
  startLobbyDraft,
  undoLobbyDraft,
} from '@osutourney/competition';
import { StaffCapability } from '@osutourney/roster';
import { RequireStaffCapability } from '../../roster/require-staff-capability.decorator.js';
import { requireEntityId } from '../../../entity-id.js';
import {
  banchoEnv,
  banchoQueues,
  banchoAffinity,
  banchoCapacityExceeded,
  dispatchToAutorefereeIfAuto,
} from '../competition-runtime.js';
import { CompetitionContext } from './competition-context.js';

/** The map draft of a lobby. */
@Controller('dashboard/competition')
export class LobbyDraftController {
  constructor(
    private readonly stores: CompetitionStores,
    private readonly gates: EditionGates,
    private readonly context: CompetitionContext,
  ) {}

  @RequireStaffCapability(StaffCapability.ReadDashboard)
  @Get('lobbies/:id/draft')
  getDraft(@Param('id') id: string) {
    return getLobbyDraft(this.context.competition(), requireEntityId(id));
  }

  @Post('lobbies/:id/draft/start')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async startDraft(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const input = startDraftSchema.parse(body ?? {});
    let allowAuto = false;
    let ircLimit = banchoEnv.BANCHO_MAX_CONCURRENT_LOBBIES;
    let accountKey: string | undefined;
    if (input.mode === 'auto') {
      const lobby = await this.context.competition().getLobby(lobbyId);
      const editionId = Number((lobby as Record<string, unknown> | undefined)?.edition_id);
      if (Number.isFinite(editionId) && editionId > 0) {
        accountKey = `edition:${editionId}`;
        ircLimit = await this.gates.lobbyLimit(editionId);
      }
      allowAuto = true;
    }
    const started = await startLobbyDraft(this.context.competition(), this.context.audit(), lobbyId, {
      mode: input.mode,
      mappool_id: input.mappool_id,
      rules: input.rules,
      locks: await this.stores.draftLocks(input.mappool_id),
      allowAuto,
    });
    if (input.mode === 'auto') {
      try {
        const routed = await enqueueToLobbyOwner(
          banchoQueues.get,
          banchoAffinity,
          {
            lobbyId,
            accountId: accountKey ?? banchoEnv.BANCHO_ACCOUNT_ID,
            maxConcurrent: ircLimit,
            command: {
              type: 'start_auto_ref',
              accountKey,
              payload: {
                mappool_id: input.mappool_id,
                rules: input.rules ?? {},
              },
            },
          },
        );
        return { ...started, bancho: { dispatched: routed.dispatched, workerId: routed.workerId } };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message === 'bancho_capacity_exceeded') {
          throw banchoCapacityExceeded(ircLimit);
        }
        throw error;
      }
    }
    return started;
  }

  @Post('lobbies/:id/draft/roll')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftRoll(@Param('id') id: string, @Body() body: unknown) {
    return rollLobbyDraft(this.context.competition(), this.context.audit(), requireEntityId(id), draftRollSchema.parse(body));
  }

  @Post('lobbies/:id/draft/choice')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftChoice(@Param('id') id: string, @Body() body: unknown) {
    return chooseLobbyDraft(this.context.competition(), this.context.audit(), requireEntityId(id), draftRollChoiceSchema.parse(body).choice);
  }

  @Post('lobbies/:id/draft/protect')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftProtect(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const parsed = draftMapActionSchema.parse(body);
    const beatmapId = requireEntityId(parsed.beatmap_id);
    const result = await draftLobbyAction(this.context.competition(), this.context.audit(), lobbyId, {
      type: 'protect', side: parsed.side, beatmap_id: beatmapId, slot: parsed.slot,
    });
    await dispatchToAutorefereeIfAuto(this.context.competition(), lobbyId, {
      type: 'draft.protect',
      slot: parsed.slot ?? parsed.beatmap_id,
      side: parsed.side,
    });
    return result;
  }

  @Post('lobbies/:id/draft/ban')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftBan(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const parsed = draftMapActionSchema.parse(body);
    const beatmapId = requireEntityId(parsed.beatmap_id);
    const result = await draftLobbyAction(this.context.competition(), this.context.audit(), lobbyId, {
      type: 'ban', side: parsed.side, beatmap_id: beatmapId, slot: parsed.slot,
    });
    await dispatchToAutorefereeIfAuto(this.context.competition(), lobbyId, {
      type: 'draft.ban',
      slot: parsed.slot ?? parsed.beatmap_id,
      side: parsed.side,
    });
    return result;
  }

  @Post('lobbies/:id/draft/pick')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftPick(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const parsed = draftMapActionSchema.parse(body);
    const beatmapId = requireEntityId(parsed.beatmap_id);
    const result = await draftLobbyAction(this.context.competition(), this.context.audit(), lobbyId, {
      type: 'pick', side: parsed.side, beatmap_id: beatmapId, slot: parsed.slot,
    });
    await dispatchToAutorefereeIfAuto(this.context.competition(), lobbyId, {
      type: 'draft.pick',
      slot: parsed.slot ?? parsed.beatmap_id,
      side: parsed.side,
    });
    return result;
  }

  @Post('lobbies/:id/draft/play')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftPlay(@Param('id') id: string, @Body() body: unknown) {
    return draftPlayResult(
      this.context.competition(), this.context.audit(), requireEntityId(id), draftPlaySchema.parse(body).winner,
    );
  }

  @Post('lobbies/:id/draft/undo')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftUndo(@Param('id') id: string) {
    const lobbyId = requireEntityId(id);
    const result = await undoLobbyDraft(this.context.competition(), this.context.audit(), lobbyId);
    await dispatchToAutorefereeIfAuto(this.context.competition(), lobbyId, { type: 'draft.undo' });
    return result;
  }

  @Post('lobbies/:id/draft/edit')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftEdit(@Param('id') id: string, @Body() body: unknown) {
    const lobbyId = requireEntityId(id);
    const { beatmap_id, ...parsed } = draftEditSchema.parse(body);
    const result = await editLobbyDraft(this.context.competition(), this.context.audit(), lobbyId, {
      ...parsed, beatmap_id: beatmap_id === undefined ? undefined : requireEntityId(beatmap_id),
    });
    if (beatmap_id !== undefined) {
      await dispatchToAutorefereeIfAuto(this.context.competition(), lobbyId, {
        type: 'draft.edit',
        kind: parsed.type,
        index: parsed.index,
        slot: parsed.slot ?? beatmap_id,
      });
    }
    return result;
  }

  @Post('lobbies/:id/draft/skip')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftSkip(@Param('id') id: string) {
    const lobbyId = requireEntityId(id);
    return skipLobbyDraftStep(this.context.competition(), this.context.audit(), lobbyId);
  }

  @Patch('lobbies/:id/draft/score')
  @RequireStaffCapability(StaffCapability.ModifyScores)
  async draftScore(@Param('id') id: string, @Body() body: unknown) {
    return patchLobbyDraftScore(this.context.competition(), this.context.audit(), requireEntityId(id), draftScoreSchema.parse(body));
  }

  @Patch('lobbies/:id/draft/sides')
  @RequireStaffCapability(StaffCapability.ModifyLobbies)
  async draftSides(@Param('id') id: string, @Body() body: unknown) {
    return patchLobbyDraftSides(
      this.context.competition(), this.context.audit(), requireEntityId(id), draftSidesSchema.parse(body),
    );
  }
}
