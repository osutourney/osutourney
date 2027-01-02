/**
 * Actions the public site gives bbxlang sheets (`[button action=…]`, `[form action=…]`,
 * `[field action=…]`). The site registers a handler for each one; editors lint sheets
 * against this list, and `GET /bbx/manifest` publishes it for partner editors.
 */
export type BbxSiteAction = {
  name: string;
  /** What calls it, as bbxlang `deps()` reports it. */
  type: 'button' | 'form' | 'field';
  /** Form fields it reads. */
  fields?: string[];
  doc: string;
};

export const BBX_SITE_ACTIONS: readonly BbxSiteAction[] = [
  { name: 'auth.login', type: 'button', doc: 'Sign in with osu! and come back to this page.' },
  { name: 'auth.linkDiscord', type: 'button', doc: 'Link a Discord account and come back to this page.' },
  { name: 'event.follow', type: 'button', doc: 'Ask to be reminded of an event, or stop if already asked. `value`: the event id.' },
  { name: 'match.follow', type: 'button', doc: 'Ask to be reminded of a match, or stop if already asked. `value`: the match id.' },
  {
    name: 'registration.player',
    type: 'button',
    doc: 'Register the visitor as a player (a free agent when teams have more than one player).',
  },
  {
    name: 'registration.team',
    type: 'form',
    fields: ['name', 'members'],
    doc: 'Create a team with the visitor as captain and invite `members`: usernames or osu! ids, one per line or comma-separated.',
  },
  {
    name: 'registration.staff',
    type: 'form',
    fields: ['roles'],
    doc: 'Apply as staff: `roles` is a `checkboxes` field with `registration.staffRoles` as its options.',
  },
  { name: 'team.invite', type: 'form', fields: ['member'], doc: 'Invite one player to the visitor\'s team (captain): a username or osu! id.' },
  { name: 'team.requestJoin', type: 'button', doc: 'Ask a team to take the visitor (free agents); `value` is the team id.' },
  { name: 'team.acceptInvite', type: 'button', doc: 'Accept an invite, or a request to join (captain). `value`: its `id`.' },
  { name: 'team.rejectInvite', type: 'button', doc: 'Reject an invite, or a request to join (captain). `value`: its `id`.' },
  { name: 'team.cancelInvite', type: 'button', doc: 'Take back an invite sent by the captain, or a join request sent by the player. `value`: its `id`.' },
  { name: 'team.sheet', type: 'button', doc: 'Open the team sheet of the visitor\'s team.' },
  { name: 'team.icon', type: 'button', doc: 'Pick and upload the icon of the visitor\'s team (captain).' },
  { name: 'team.banner', type: 'button', doc: 'Pick and upload the banner of the visitor\'s team (captain).' },
  { name: 'screening.appeal', type: 'form', fields: ['message'], doc: 'Send a screening appeal with `message`.' },
  {
    name: 'screening.attach',
    type: 'button',
    doc: 'Inside the appeal form: pick files and send the appeal with them and the form\'s `message`.',
  },
] as const;

export const BBX_SITE_ACTION_NAMES: string[] = BBX_SITE_ACTIONS.map((action) => action.name);
