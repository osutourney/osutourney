# Shared standards

The common base of every project of LEHENNA, Miliastry and OsuTourney. The same file lives in each repository: a
change here is copied to all of them. What is particular to this project is in [AGENTS.md](../AGENTS.md), **which wins
over this page**. Where things are: [map.md](map.md).

These rules apply to new code and to the code a change touches.

## How we work with Claude

| Role | Agent | Model | Does |
|---|---|---|---|
| Lead | main session | the one chosen | Understands the request, plans, delegates, reviews and reports |
| Reader | [`Explore`](../.claude/agents/Explore.md) | Haiku | Finds and reads; never writes |
| Writer | [`implementer`](../.claude/agents/implementer.md) | Sonnet | Writes and tests the code |

1. **Start from the map**, not from the tree: [map.md](map.md) and [AGENTS.md](../AGENTS.md) answer most "where is it".
2. **Send `Explore`** for what the map does not answer.
3. **Send `implementer`** every code change, with a self-contained task: goal, files, rules that matter, how to check it.
4. **Review** the diff and the checks before saying it is done.
5. **Keep the map true:** whoever adds, moves or removes a folder, entry point, command or generated file updates
   [map.md](map.md) in the same change.

A subagent does its own task and does not delegate it again.

## Code

- **SOLID:** one reason to change per unit; add features by adding code, not by growing a list or a `switch`;
  substitutable implementations; small interfaces; the domain never depends on infrastructure.
- **Reuse, never duplicate:** search before writing; if it almost fits, generalize it. A second copy is a bug.
- **Early returns and negated guards:** check what is wrong first and return. No `else` after `return`, no nested `if`
  when two guards do, no chained ternaries. In React, return loading, error and empty states before the content.
- **Simple:** the most direct solution, clean names, short functions. No abstraction without a current use.
- **Errors** are never swallowed: no empty `catch`, no ignored error.
- **Generated files** are never edited by hand: change the source and generate again.
- **Comments** explain why, not what.
- **Language:** identifiers and docs are in English; interface texts go through the translation system.

## Architecture

- **Boundaries:** storage, network and third-party libraries stay behind small interfaces declared by their consumer,
  wired in one place. A change in one piece stays in that piece; if it does not, fix the boundary first.
- **One owner** for each piece of data, behavior, markup and style.
- **Edges are validated:** nothing from a person, the network or a file is trusted before it is checked.
- **Thin entry points:** handlers and controllers translate; rules live in the domain. Slow work and side effects do not
  block a request.
- **A rule a machine can check becomes a check** in tests or CI.

## Tests

- Behavior changes come with a test; a bug fix comes with the test that fails without it.
- Replace the outside world with test doubles at the boundaries.
- Never skip or weaken a test to get green.

## Design (where there is an interface)

- **Tokens, not values:** colors, spacing, radius and motion come from the design tokens.
- **Own controls:** nothing native that cannot be fully styled (`<select>`, date, time, color and number inputs,
  `<progress>`, `<meter>`, `confirm()`, `prompt()`, unstyled `title` tooltips, browser validation bubbles).
- **Identity:** each product has its concept, motif and palette; dialogs and drawers feel part of it. A theme never
  changes the wording of errors, confirmations or security messages.
- **Color** on kickers, chips, markers, borders and hovers so a view never looks flat; it never carries meaning alone.
- **Motion:** short and calm, on `transform` and `opacity`; honor the system setting and let people reduce it.
- **Icons help:** when the icon says it all, drop the text and keep the accessible name.

## User experience

- **Easier than a field:** before a text input or a select, look for a control that explains itself (segmented choice,
  option cards, stepper with unit, switch, chips, date range).
- **Simple first:** show dependent fields only when they apply, keep advanced options folded, prefill what can be
  guessed and put help next to what it explains.
- **Every state is designed:** loading, empty (with what to do next), error and success.
- **Every action answers:** feedback on hover, focus and press; the button that started a request shows it is working;
  success and failure are told. No silent change.
- **Windows:** dialogs can be moved and resized, stay on screen and work from the keyboard; small screens turn this off.
- **One save per screen**, shown only while something changed.
- **Nothing destructive without confirmation.**
- **Accessible:** every control has a name, works with the keyboard and shows focus; Tab walks a form in order and arrows
  move inside a group; it works at 360 px wide with readable contrast.
- **Customizable:** effects, sounds and animations can be changed or turned off.
- **Words for people:** the language of who uses it, not of the system.

## Performance and security

- Designed to be fast: content that is read or indexed is server rendered, client code ships only where needed, and
  there is no avoidable work per frame, scroll or request.
- Secrets are never asked for in a chat, printed, committed or returned by an API.

## Git

- `type(scope): short description`, imperative, lowercase, in English: `feat`, `add`, `fix`, `refactor`, `delete`,
  `docs`, `test`, `chore`. `add` is a new file without new behavior; `chore` is versions, dependencies and tooling.
- One logical change per commit and a clean history. A version is `chore(release): new version <version>`.
- No `Co-Authored-By` lines and no session or tool links. Author and committer are the person who owns the change.
- Work happens on a branch. No merge or push to `main`, tag, release or rewrite of published history unless the owner asks.
- Run the project's checks before committing, and say what failed or was not run.

## Docs

- When behavior or a convention changes, its docs change in the same commit.
- Short, structured and in one place: link instead of copying.
