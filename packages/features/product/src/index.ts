import type { ProductSources } from './sources.js';
import type { ProductStore } from './stores.js';
import { type AuditRecorder } from '@osutourney/audit';
import type { WorkspaceInviteNotifier } from './application/workspaces/workspace-settings.js';
import { ProductLookups } from './application/product-lookups.js';
import { SheetWriter } from './application/sheets/sheet-writer.js';
import { WorkspaceViews } from './application/workspaces/workspace-views.js';
import { TeamSheetEditing } from './application/sheets/sheet-editing.js';
import { SheetAutomation } from './application/sheets/sheet-automation.js';
import { WorkspaceMembers } from './application/workspaces/workspace-members.js';
import { WorkspaceRounds } from './application/workspaces/workspace-rounds.js';
import { Workspaces } from './application/workspaces/workspaces.js';
import { Availability } from './application/availability/availability.js';
import { ScheduleRequests } from './application/schedule-requests/schedule-requests.js';
export { lobbySchedulePatch } from './application/schedule-requests/apply-schedule-request.js';
export type { WorkspaceInviteNotifier } from './application/workspaces/workspace-settings.js';

export * from './infrastructure/writes.js';
export {
  aggregateTeamCalendarCells,
  buildUserCalendarCells,
  mergeWeeklySlots,
  teamCellColor,
} from './domain/availability/availability-resolve.js';
export type {
  AvailabilityCell,
  AvailabilityStatus,
  TeamCellColor,
  TimedSlot,
  WeeklyAvailabilitySlot,
} from './domain/availability/availability-resolve.js';
export type { JsonObject } from './domain/sheets/team-sheet-fields.js';
export {
  patchSheetContent,
  upsertComfortEntry,
  upsertVoteEntry,
} from './domain/sheets/team-sheet-fields.js';
export {
  generateLineupForBeatmap,
  rankLineupCandidates,
} from './domain/sheets/team-sheet-lineup.js';
export {
  needsWorkspaceRoundsNormalization,
  normalizeWorkspaceRounds,
} from './domain/workspaces/workspace-rounds-normalize.js';
export {
  findQualifierLobbyContainingTeam,
  isQualifierRound,
  joinQualifierLobbyMembership,
  resolveEditionTeamForUser,
  switchQualifierLobbyMembership,
} from './application/schedule-requests/qualifier-lobby-membership.js';

export class ProductService {
  private readonly lookups: ProductLookups;
  private readonly sheets: SheetWriter;
  private readonly views: WorkspaceViews;
  private readonly editing: TeamSheetEditing;
  private readonly automation: SheetAutomation;
  private readonly members: WorkspaceMembers;
  private readonly rounds: WorkspaceRounds;
  private readonly workspaces: Workspaces;
  private readonly availability: Availability;
  private readonly schedule: ScheduleRequests;

  constructor(
    store: ProductStore,
    audit: AuditRecorder,
    inviteNotifier: WorkspaceInviteNotifier | undefined,
    /** Public web origin: invitation links sent outside the app must carry it. */
    frontendUrl: string,
    sources: ProductSources,
  ) {
    this.lookups = new ProductLookups(store, sources);
    this.sheets = new SheetWriter(store, audit, this.lookups);
    this.views = new WorkspaceViews(store, audit, this.lookups, this.sheets);
    this.editing = new TeamSheetEditing(store, audit, this.sheets, this.views, this.lookups);
    this.automation = new SheetAutomation(store, this.editing, this.sheets, this.lookups);
    this.members = new WorkspaceMembers(store, audit, inviteNotifier, frontendUrl, this.views, this.lookups);
    this.rounds = new WorkspaceRounds(this.views, this.lookups);
    this.workspaces = new Workspaces(store, audit, this.sheets, this.members, this.views, this.lookups);
    this.availability = new Availability(store, audit, this.lookups);
    this.schedule = new ScheduleRequests(store, audit, this.lookups);
  }
  ensureTeamSheet: SheetWriter['ensureTeamSheet'] = (...args) => this.sheets.ensureTeamSheet(...args);
  ensureTeamSheetFromRound: SheetWriter['ensureTeamSheetFromRound'] = (...args) => this.sheets.ensureTeamSheetFromRound(...args);
  syncTeamSheetsForTeam: SheetWriter['syncTeamSheetsForTeam'] = (...args) => this.sheets.syncTeamSheetsForTeam(...args);
  /** Empty when none of the asked maps is on this sheet or the team has no roster. */
  generateLineups: SheetAutomation['generateLineups'] = (...args) => this.automation.generateLineups(...args);
  upsertTeamSheet: TeamSheetEditing['upsertTeamSheet'] = (...args) => this.editing.upsertTeamSheet(...args);
  getTeamSheet: TeamSheetEditing['getTeamSheet'] = (...args) => this.editing.getTeamSheet(...args);
  /** The sheet as its page shows it: published maps only, with the people behind the ids. */
  viewTeamSheet: TeamSheetEditing['viewTeamSheet'] = (...args) => this.editing.viewTeamSheet(...args);
  /** Sheets a team can open: those of a mappool only while it is published. */
  listTeamSheets: SheetWriter['listTeamSheets'] = (...args) => this.sheets.listTeamSheets(...args);
  listEditionSheets: TeamSheetEditing['listEditionSheets'] = (...args) => this.editing.listEditionSheets(...args);
  getSheetField: TeamSheetEditing['getSheetField'] = (...args) => this.editing.getSheetField(...args);
  patchSheetField: TeamSheetEditing['patchSheetField'] = (...args) => this.editing.patchSheetField(...args);
  upsertSheetVote: TeamSheetEditing['upsertSheetVote'] = (...args) => this.editing.upsertSheetVote(...args);
  upsertSheetMark: TeamSheetEditing['upsertSheetMark'] = (...args) => this.editing.upsertSheetMark(...args);
  upsertSheetComment: TeamSheetEditing['upsertSheetComment'] = (...args) => this.editing.upsertSheetComment(...args);
  upsertSheetComfort: TeamSheetEditing['upsertSheetComfort'] = (...args) => this.editing.upsertSheetComfort(...args);
  upsertSheetLineupEntry: TeamSheetEditing['upsertSheetLineupEntry'] = (...args) => this.editing.upsertSheetLineupEntry(...args);
  listSheetRounds: TeamSheetEditing['listSheetRounds'] = (...args) => this.editing.listSheetRounds(...args);
  createSheetRound: TeamSheetEditing['createSheetRound'] = (...args) => this.editing.createSheetRound(...args);
  listSheetBeatmaps: TeamSheetEditing['listSheetBeatmaps'] = (...args) => this.editing.listSheetBeatmaps(...args);
  createSheetBeatmap: TeamSheetEditing['createSheetBeatmap'] = (...args) => this.editing.createSheetBeatmap(...args);
  /**
   * Import a normalized osu! match into a team sheet. Players are matched by
   * `users.osu_id`; beatmaps by `beatmaps.osu_beatmap_id` or sheet metadata.
   * Rows live in top-level `content.scores` so `generateLineups` can use them.
   */
  importTeamSheetScores: SheetAutomation['importTeamSheetScores'] = (...args) => this.automation.importTeamSheetScores(...args);
  setReaders: TeamSheetEditing['setReaders'] = (...args) => this.editing.setReaders(...args);
  createJoinLink: TeamSheetEditing['createJoinLink'] = (...args) => this.editing.createJoinLink(...args);
  ensureWorkspace: Workspaces['ensureWorkspace'] = (...args) => this.workspaces.ensureWorkspace(...args);
  createStandaloneWorkspace: Workspaces['createStandaloneWorkspace'] = (...args) => this.workspaces.createStandaloneWorkspace(...args);
  listMyWorkspaces: Workspaces['listMyWorkspaces'] = (...args) => this.workspaces.listMyWorkspaces(...args);
  /**
   * Ensure a linked workspace for the caller's team in an edition, sync mappool
   * sheets, and return the workspace + default practice sheet id.
   */
  ensureEditionTeamWorkspace: Workspaces['ensureEditionTeamWorkspace'] = (...args) => this.workspaces.ensureEditionTeamWorkspace(...args);
  normalizeWorkspaceIfNeeded: WorkspaceViews['normalizeWorkspaceIfNeeded'] = (...args) => this.views.normalizeWorkspaceIfNeeded(...args);
  getWorkspace: Workspaces['getWorkspace'] = (...args) => this.workspaces.getWorkspace(...args);
  getWorkspaceByTeam: Workspaces['getWorkspaceByTeam'] = (...args) => this.workspaces.getWorkspaceByTeam(...args);
  bulkAddRoundBeatmaps: WorkspaceRounds['bulkAddRoundBeatmaps'] = (...args) => this.rounds.bulkAddRoundBeatmaps(...args);
  patchWorkspacePrep: Workspaces['patchWorkspacePrep'] = (...args) => this.workspaces.patchWorkspacePrep(...args);
  deleteRound: WorkspaceRounds['deleteRound'] = (...args) => this.rounds.deleteRound(...args);
  removeBeatmapFromRound: WorkspaceRounds['removeBeatmapFromRound'] = (...args) => this.rounds.removeBeatmapFromRound(...args);
  updateRoundBeatmap: WorkspaceRounds['updateRoundBeatmap'] = (...args) => this.rounds.updateRoundBeatmap(...args);
  createWorkspaceJoinLink: WorkspaceMembers['createWorkspaceJoinLink'] = (...args) => this.members.createWorkspaceJoinLink(...args);
  getWorkspaceJoinLink: WorkspaceMembers['getWorkspaceJoinLink'] = (...args) => this.members.getWorkspaceJoinLink(...args);
  revokeWorkspaceJoinLink: WorkspaceMembers['revokeWorkspaceJoinLink'] = (...args) => this.members.revokeWorkspaceJoinLink(...args);
  acceptWorkspaceOpenToken: WorkspaceMembers['acceptWorkspaceOpenToken'] = (...args) => this.members.acceptWorkspaceOpenToken(...args);
  getWorkspaceSheet: Workspaces['getWorkspaceSheet'] = (...args) => this.workspaces.getWorkspaceSheet(...args);
  upsertWorkspaceSheet: Workspaces['upsertWorkspaceSheet'] = (...args) => this.workspaces.upsertWorkspaceSheet(...args);
  listInvites: WorkspaceMembers['listInvites'] = (...args) => this.members.listInvites(...args);
  declineInvite: WorkspaceMembers['declineInvite'] = (...args) => this.members.declineInvite(...args);
  transferCaptain: WorkspaceMembers['transferCaptain'] = (...args) => this.members.transferCaptain(...args);
  updateTeamIcon: Workspaces['updateTeamIcon'] = (...args) => this.workspaces.updateTeamIcon(...args);
  resolveUserId: WorkspaceMembers['resolveUserId'] = (...args) => this.members.resolveUserId(...args);
  createInvite: WorkspaceMembers['createInvite'] = (...args) => this.members.createInvite(...args);
  acceptInvite: WorkspaceMembers['acceptInvite'] = (...args) => this.members.acceptInvite(...args);
  listRounds: WorkspaceRounds['listRounds'] = (...args) => this.rounds.listRounds(...args);
  upsertRound: WorkspaceRounds['upsertRound'] = (...args) => this.rounds.upsertRound(...args);
  /**
   * Without an edition there is no mappool to pick from: the osu! id is the map's id. With
   * `replaces_beatmap_id` it takes the place of that map, keeping the team's notes on it.
   */
  addOsuBeatmapToRound: WorkspaceRounds['addOsuBeatmapToRound'] = (...args) => this.rounds.addOsuBeatmapToRound(...args);
  addBeatmapToRound: WorkspaceRounds['addBeatmapToRound'] = (...args) => this.rounds.addBeatmapToRound(...args);
  /** Guests can be taken off; the players of the edition team come and go with the roster. */
  removeMember: WorkspaceMembers['removeMember'] = (...args) => this.members.removeMember(...args);
  /**
   * General workspace edit. Settings are deep-merged so partial edits cannot
   * erase rounds, prep or join links; people only change through their own actions.
   */
  patchWorkspaceGeneral: Workspaces['patchWorkspaceGeneral'] = (...args) => this.workspaces.patchWorkspaceGeneral(...args);
  updateWorkspaceIcon: Workspaces['updateWorkspaceIcon'] = (...args) => this.workspaces.updateWorkspaceIcon(...args);
  upsertWeekly: Availability['upsertWeekly'] = (...args) => this.availability.upsertWeekly(...args);
  /** Global availability by default (`edition_id` null). */
  getMine: Availability['getMine'] = (...args) => this.availability.getMine(...args);
  getGlobalOrLegacyMine: Availability['getGlobalOrLegacyMine'] = (...args) => this.availability.getGlobalOrLegacyMine(...args);
  setDateOverrides: Availability['setDateOverrides'] = (...args) => this.availability.setDateOverrides(...args);
  upsertDayOverride: Availability['upsertDayOverride'] = (...args) => this.availability.upsertDayOverride(...args);
  deleteDayOverride: Availability['deleteDayOverride'] = (...args) => this.availability.deleteDayOverride(...args);
  myCalendar: Availability['myCalendar'] = (...args) => this.availability.myCalendar(...args);
  teamCalendar: Availability['teamCalendar'] = (...args) => this.availability.teamCalendar(...args);
  /** Always on behalf of a team: the one named (the caller checks who may), else the player's. */
  createScheduleRequest: ScheduleRequests['createScheduleRequest'] = (...args) => this.schedule.createScheduleRequest(...args);
  /** Free self-serve join to an open qualifier lobby (no staff approval). */
  joinQualifierLobbyDirect: ScheduleRequests['joinQualifierLobbyDirect'] = (...args) => this.schedule.joinQualifierLobbyDirect(...args);
  /** Free self-serve move between qualifier lobbies (no staff approval). */
  switchQualifierLobbyDirect: ScheduleRequests['switchQualifierLobbyDirect'] = (...args) => this.schedule.switchQualifierLobbyDirect(...args);
  listScheduleRequests: ScheduleRequests['listScheduleRequests'] = (...args) => this.schedule.listScheduleRequests(...args);
  /**
   * Requests a player may see: their own (or their teams') plus match-time proposals of the
   * edition, which opposing captains must be able to find to accept. Non-participants see none.
   */
  listScheduleRequestsForUser: ScheduleRequests['listScheduleRequestsForUser'] = (...args) => this.schedule.listScheduleRequestsForUser(...args);
  /**
   * Opposing captain accepts a pending match-time proposal.
   * Qualifier kinds do not require peer accept — staff can approve from `pending`.
   */
  peerAcceptScheduleRequest: ScheduleRequests['peerAcceptScheduleRequest'] = (...args) => this.schedule.peerAcceptScheduleRequest(...args);
  approveScheduleRequest: ScheduleRequests['approveScheduleRequest'] = (...args) => this.schedule.approveScheduleRequest(...args);
  rejectScheduleRequest: ScheduleRequests['rejectScheduleRequest'] = (...args) => this.schedule.rejectScheduleRequest(...args);
}
export * from './application/team-access.js';
export * from './infrastructure/product-reads.js';
export { productResourceParent } from './infrastructure/resource-parents.js';
export { productImageColumns } from './infrastructure/resource-parents.js';
export { readWorkspace } from './infrastructure/resource-parents.js';
export type { Handle, ProductSources } from './sources.js';
export type { ProductStore } from './stores.js';
export { createProductStore } from './infrastructure/store.js';
