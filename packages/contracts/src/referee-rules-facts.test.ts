import { describe, expect, it } from 'vitest';
import { formatBestOfLabel, refereeRulesFacts, timerSecondsForDraftStep } from './referee-rules-facts.js';

describe('refereeRulesFacts', () => {
  it('cascades timers and formats BO / team size / score mode', () => {
    const facts = refereeRulesFacts({
      draft: {
        rules: {
          bestOf: 5,
          firstTo: 3,
          bansPerTeam: 2,
          protectsPerTeam: 1,
          protectOrder: 'abba',
          banOrder: 'abab',
        },
        phases: [],
        protects: [],
        bans: [],
        picks: [],
        score: { red: 0, blue: 0 },
        status: 'drafting',
      },
      roundSettings: {
        format: 'team_match',
        lineupMode: 'strict',
        playersPerSide: 4,
        warmups: true,
        timers: { draft_action_sec: 100, pick_sec: 60, timeout_sec: 120 },
        mp: { scoreMode: 3, teamMode: 2, winCondition: 'ScoreV2' },
        rollOutcome: 'winner_first_pick',
      },
      editionSettings: {
        match_rules: {
          timers: { draft_action_sec: 120 },
          maxAbortsPerMap: 2,
          timeoutsPerTeam: 1,
        },
        fmRules: {
          requiredGroups: [{ anyOf: [['HD'], ['HR']], count: 1 }],
          scope: 'per_team',
        },
      },
    });

    expect(facts.teamSizeLabel).toBe('4v4');
    expect(formatBestOfLabel(facts)).toBe('BO5');
    expect(facts.scoreModeLabel).toBe('ScoreV2');
    expect(facts.teamModeLabel).toBe('TeamVS');
    expect(facts.winConditionLabel).toBe('ScoreV2');
    expect(facts.format).toBe('team_match');
    expect(facts.lineupMode).toBe('strict');
    expect(facts.protectOrder).toBe('abba');
    expect(facts.banOrder).toBe('abab');
    expect(facts.rollOutcome).toBe('winner_first_pick');
    expect(facts.warmups).toBe(true);
    expect(facts.maxAbortsPerMap).toBe(2);
    expect(facts.timeoutsPerTeam).toBe(1);
    expect(facts.timers.pickSec).toBe(60);
    expect(facts.timers.protectSec).toBe(100);
    expect(facts.timers.timeoutSec).toBe(120);
    expect(facts.fmSummary).toContain('HD');
  });

  it('picks timer seconds by draft step', () => {
    const timers = { protectSec: 30, banSec: 45, pickSec: 90 };
    expect(timerSecondsForDraftStep('protect', timers)).toBe(30);
    expect(timerSecondsForDraftStep('ban', timers)).toBe(45);
    expect(timerSecondsForDraftStep('pick', timers)).toBe(90);
    expect(timerSecondsForDraftStep(null, {})).toBe(90);
  });

  it('fills engine default protect/ban order and first pick when unset', () => {
    const facts = refereeRulesFacts({
      roundSettings: {
        format: 'team_match',
        draft: { bansPerTeam: 1, protectsPerTeam: 1 },
      },
    });
    expect(facts.protectOrder).toBe('abab');
    expect(facts.banOrder).toBe('abba');
    expect(facts.firstPick).toBe('roll');
  });
});
