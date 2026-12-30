import type { RosterSources } from '../sources.js';
import type { AuditRecorder } from '@osutourney/audit';
import type { RosterStore } from '../stores.js';
import type { OsuUserFetcher } from './osu-user-fetcher.js';
import { type TeamInviteNotice } from '../roster-support.js';
import { RosterTeams } from './roster-teams.js';
import { PlayerProfiles } from './player-profiles.js';
import { PlayerRegistrar } from './player-registrar.js';
import { TeamInvites } from './team-invites.js';
import { SelfRegistration } from './self-registration.js';
import { Screenings } from './screenings-service.js';
import { ScreeningAnnouncements } from './screening-announcements.js';
import { TeamBalancing } from './team-balancing.js';
import { StaffRegistry } from './staff-registry.js';
export { normalizeTeamInput, nextAutoTeamName, buildPlayerUpdatePatch, RosterError, checkEditionEligibility, playerPp } from '../roster-support.js';
export type { StaffActorOptions, RosterOverride, TeamInviteNotice } from '../roster-support.js';

export class RosterService {
  private readonly teams: RosterTeams;
  private readonly profiles: PlayerProfiles;
  private readonly registrar: PlayerRegistrar;
  private readonly invites: TeamInvites;
  private readonly self: SelfRegistration;
  private readonly screenings: Screenings;
  private readonly announcements: ScreeningAnnouncements;
  private readonly balancing: TeamBalancing;
  private readonly staff: StaffRegistry;

  constructor(
    private readonly store: RosterStore,
    private readonly audit: AuditRecorder,
    private readonly sources: RosterSources,
    private readonly osuUsers: OsuUserFetcher | null = null,
    /** Tells a player that a team invited them. */
    private readonly inviteNotifier: ((notice: TeamInviteNotice) => Promise<void>) | null = null,
  ) {
    this.teams = new RosterTeams(this.store, this.audit, this.sources);
    this.profiles = new PlayerProfiles(this.store, this.audit, this.osuUsers, this.teams, this.sources);
    this.registrar = new PlayerRegistrar(this.store, this.audit, this.profiles, this.teams, this.sources);
    this.invites = new TeamInvites(this.store, this.audit, this.inviteNotifier, this.teams, this.registrar, this.sources);
    this.self = new SelfRegistration(this.store, this.teams, this.registrar, this.invites, this.sources);
    this.screenings = new Screenings(this.store, this.audit, this.sources);
    this.announcements = new ScreeningAnnouncements(this.store, this.audit, this.teams, this.screenings, this.sources);
    this.balancing = new TeamBalancing(this.store, this.audit, this.teams, this.sources);
    this.staff = new StaffRegistry(this.store, this.audit, this.sources);
  }
  /** Staff/manual refresh of live osu! stats (rank, PP, cover, country). */
  refreshPlayerFromOsu: PlayerProfiles['refreshPlayerFromOsu'] = (...args) => this.profiles.refreshPlayerFromOsu(...args);
  /** Registers the job that reads every player of the edition from osu! again. */
  enqueueRefreshStats: PlayerProfiles['enqueueRefreshStats'] = (...args) => this.profiles.enqueueRefreshStats(...args);
  /** Worker entry: one player at a time, slowly enough for the osu! API limit. */
  runRefreshStats: PlayerProfiles['runRefreshStats'] = (...args) => this.profiles.runRefreshStats(...args);
  /** Works out BWS and tier of every player again, from what is stored, after the rules change. */
  recalculateStats: PlayerProfiles['recalculateStats'] = (...args) => this.profiles.recalculateStats(...args);
  /** Loads external ratings by osu! id or username; returns the names that nobody has here. */
  importRatings: PlayerProfiles['importRatings'] = (...args) => this.profiles.importRatings(...args);
  registerPlayer: PlayerRegistrar['registerPlayer'] = (...args) => this.registrar.registerPlayer(...args);
  /**
   * Public portal self-registration. With `teamId` it also asks that team's captain to join
   * (player-formed editions only). For `teamSize === 1`, creates a solo team from the
   * player's osu! profile (name / avatar / cover).
   */
  selfRegisterPlayer: SelfRegistration['selfRegisterPlayer'] = (...args) => this.self.selfRegisterPlayer(...args);
  /** Public portal: create a team, become captain and invite the members (player-formed editions). */
  selfCreateTeam: SelfRegistration['selfCreateTeam'] = (...args) => this.self.selfCreateTeam(...args);
  updatePlayerStatus: PlayerRegistrar['updatePlayerStatus'] = (...args) => this.registrar.updatePlayerStatus(...args);
  updatePlayer: PlayerRegistrar['updatePlayer'] = (...args) => this.registrar.updatePlayer(...args);
  getPlayer: RosterTeams['getPlayer'] = (...args) => this.teams.getPlayer(...args);
  getTeam: RosterTeams['getTeam'] = (...args) => this.teams.getTeam(...args);
  /** Logged-in user's roster presence in an edition (portal My team). */
  getMeInEdition: RosterTeams['getMeInEdition'] = (...args) => this.teams.getMeInEdition(...args);
  listPlayers: RosterTeams['listPlayers'] = (...args) => this.teams.listPlayers(...args);
  assignToTeam: RosterTeams['assignToTeam'] = (...args) => this.teams.assignToTeam(...args);
  releaseFromTeam: RosterTeams['releaseFromTeam'] = (...args) => this.teams.releaseFromTeam(...args);
  createTeam: RosterTeams['createTeam'] = (...args) => this.teams.createTeam(...args);
  updateTeam: RosterTeams['updateTeam'] = (...args) => this.teams.updateTeam(...args);
  deleteTeam: RosterTeams['deleteTeam'] = (...args) => this.teams.deleteTeam(...args);
  listTeamsByEdition: RosterTeams['listTeamsByEdition'] = (...args) => this.teams.listTeamsByEdition(...args);
  createStaffMember: StaffRegistry['createStaffMember'] = (...args) => this.staff.createStaffMember(...args);
  /** Player/self apply: inactive until a host approves. Honors staff registration window when set. */
  applyStaffMember: StaffRegistry['applyStaffMember'] = (...args) => this.staff.applyStaffMember(...args);
  deleteStaffMember: StaffRegistry['deleteStaffMember'] = (...args) => this.staff.deleteStaffMember(...args);
  setStaffStatus: StaffRegistry['setStaffStatus'] = (...args) => this.staff.setStaffStatus(...args);
  updateStaffMember: StaffRegistry['updateStaffMember'] = (...args) => this.staff.updateStaffMember(...args);
  /** Adds, changes or removes the staff row of a user, with the same limits as editing it. */
  setStaffByUser: StaffRegistry['setStaffByUser'] = (...args) => this.staff.setStaffByUser(...args);
  listStaff: StaffRegistry['listStaff'] = (...args) => this.staff.listStaff(...args);
  hasManageAll: StaffRegistry['hasManageAll'] = (...args) => this.staff.hasManageAll(...args);
  createInvite: TeamInvites['createInvite'] = (...args) => this.invites.createInvite(...args);
  /** Captain invites one player by osu! id or username. */
  invitePlayer: TeamInvites['invitePlayer'] = (...args) => this.invites.invitePlayer(...args);
  requestToJoin: TeamInvites['requestToJoin'] = (...args) => this.invites.requestToJoin(...args);
  /**
   * A player or captain answers a pending invite. The invited player accepts or rejects an
   * invite and the captain cancels it; for a join request it is the other way around.
   */
  respondInvite: TeamInvites['respondInvite'] = (...args) => this.invites.respondInvite(...args);
  /** Pending invites a visitor can act on: received, plus those of the team they lead. */
  listMyInvites: TeamInvites['listMyInvites'] = (...args) => this.invites.listMyInvites(...args);
  acceptInvite: TeamInvites['acceptInvite'] = (...args) => this.invites.acceptInvite(...args);
  rejectInvite: TeamInvites['rejectInvite'] = (...args) => this.invites.rejectInvite(...args);
  cancelInvite: TeamInvites['cancelInvite'] = (...args) => this.invites.cancelInvite(...args);
  listInvites: TeamInvites['listInvites'] = (...args) => this.invites.listInvites(...args);
  screenPlayer: Screenings['screenPlayer'] = (...args) => this.screenings.screenPlayer(...args);
  revertScreening: Screenings['revertScreening'] = (...args) => this.screenings.revertScreening(...args);
  listScreenings: Screenings['listScreenings'] = (...args) => this.screenings.listScreenings(...args);
  finalizeScreening: Screenings['finalizeScreening'] = (...args) => this.screenings.finalizeScreening(...args);
  /**
   * Enqueue a single worker job that auto-approves pending players who pass
   * edition eligibility. Returns the job_run row for progress polling.
   */
  enqueueAutoScreen: Screenings['enqueueAutoScreen'] = (...args) => this.screenings.enqueueAutoScreen(...args);
  getJobRun: Screenings['getJobRun'] = (...args) => this.screenings.getJobRun(...args);
  /**
   * Worker entry: approve every pending player that passes edition rank/country rules.
   * Progress goes over WS (`screening.auto_approve.progress`); job_runs is updated sparingly.
   */
  runAutoScreen: Screenings['runAutoScreen'] = (...args) => this.screenings.runAutoScreen(...args);
  listAppeals: Screenings['listAppeals'] = (...args) => this.screenings.listAppeals(...args);
  /** Go repairRoster replace: swap outgoing (on team) with incoming (teamless). */
  repairRoster: TeamBalancing['repairRoster'] = (...args) => this.balancing.repairRoster(...args);
  /** Go rostersTransfer — accepted player to target team. */
  transferRoster: TeamBalancing['transferRoster'] = (...args) => this.balancing.transferRoster(...args);
  /**
   * Snake-draft free agents, best rank first, into auto teams. Open spots of existing teams
   * are filled together with the new teams, and whoever is left becomes a reserve. With tiers,
   * every team gets its share of each one.
   */
  balanceFreeAgents: TeamBalancing['balanceFreeAgents'] = (...args) => this.balancing.balanceFreeAgents(...args);
  getScreeningAnnounceTemplate: ScreeningAnnouncements['getScreeningAnnounceTemplate'] = (...args) => this.announcements.getScreeningAnnounceTemplate(...args);
  announceScreeningResults: ScreeningAnnouncements['announceScreeningResults'] = (...args) => this.announcements.announceScreeningResults(...args);
}
