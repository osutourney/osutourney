import { describe, expect, it } from 'vitest';
import {
  buildDefaultScreeningAnnouncePreview,
  buildScreeningAnnounceSummary,
  defaultScreeningAnnounceTemplate,
  resolveAnnounceChannelId,
} from './screening-announce.js';

const usersById = new Map([
  [1, { username: 'alice', discordId: '111' }],
  [2, { username: 'bob', discordId: '222' }],
  [3, { username: 'carol', discordId: null }],
  [4, { username: 'dave', discordId: '444' }],
])

describe('buildScreeningAnnounceSummary', () => {
  it('lists only rejected screenings, split by appealable', () => {
    const summary = buildScreeningAnnounceSummary({
      editionName: 'Test',
      editionLink: 'https://example.com',
      teamSize: 1,
      players: [
        { id: 10, user_id: 1, status: 'accepted', team_id: null },
        { id: 20, user_id: 2, status: 'rejected', team_id: null },
        { id: 30, user_id: 3, status: 'rejected', team_id: null },
        { id: 40, user_id: 4, status: 'accepted', team_id: null },
      ],
      teams: [],
      screenings: [
        { player_id: 10, status: 'approved', appealable: false },
        { player_id: 20, status: 'rejected', appealable: true },
        { player_id: 30, status: 'rejected', appealable: false },
        { player_id: 40, status: 'approved', appealable: false },
      ],
      usersById,
    })

    expect(summary.accepted_count).toBe(2)
    expect(summary.appealable.map((r) => r.mention)).toEqual(['<@222>'])
    expect(summary.non_appealable.map((r) => r.mention)).toEqual(['carol'])
  })
})

describe('buildDefaultScreeningAnnouncePreview', () => {
  it('formats solo rejects as space-separated mentions', () => {
    const { preview } = buildDefaultScreeningAnnouncePreview({
      editionName: 'Solo Cup',
      editionLink: 'https://example.com/portal',
      teamSize: 1,
      players: [
        { id: 20, user_id: 2, status: 'rejected', team_id: null },
        { id: 30, user_id: 3, status: 'rejected', team_id: null },
      ],
      teams: [],
      screenings: [
        { player_id: 20, status: 'rejected', appealable: true },
        { player_id: 30, status: 'rejected', appealable: false },
      ],
      usersById,
    })

    expect(preview).toContain('**Solo Cup**')
    expect(preview).toContain('<@222>')
    expect(preview).toContain('carol')
    expect(preview).not.toMatch(/Neon Wolves|Free Agent —/)
  })

  it('formats team rejects as Team — mention lines', () => {
    const { preview, summary } = buildDefaultScreeningAnnouncePreview({
      editionName: 'Team Cup',
      editionLink: 'https://example.com/portal',
      teamSize: 2,
      players: [
        { id: 20, user_id: 2, status: 'rejected', team_id: 100 },
        { id: 30, user_id: 3, status: 'rejected', team_id: null },
      ],
      teams: [{ id: 100, name: 'Neon Wolves' }],
      screenings: [
        { player_id: 20, status: 'rejected', appealable: true },
        { player_id: 30, status: 'rejected', appealable: false },
      ],
      usersById,
      freeAgentLabel: 'Free Agent',
    })

    expect(summary.team_size).toBe(2)
    expect(preview).toContain('Neon Wolves — <@222>')
    expect(preview).toContain('Free Agent — carol')
  })
})

describe('defaultScreeningAnnounceTemplate', () => {
  it('has the same placeholders in both languages', () => {
    const read = (text: string) => text.match(/\{[^}]+\}/g)
    expect(read(defaultScreeningAnnounceTemplate('es'))).toEqual(read(defaultScreeningAnnounceTemplate('en')))
    expect(defaultScreeningAnnounceTemplate('es')).toContain('resultados del screening')
  })
})

describe('resolveAnnounceChannelId', () => {
  it('prefers override, then flat keys, then channels by key', () => {
    expect(resolveAnnounceChannelId({ channelId: '1' }, '99')).toBe('99')
    expect(resolveAnnounceChannelId({
      announcementsChannelId: 'a1',
      channels: [{ key: 'announcements', discordChannelId: 'nested' }],
    })).toBe('a1')
    expect(resolveAnnounceChannelId({
      channels: [
        { key: 'results', discordChannelId: 'r1' },
        { key: 'announcements', discordChannelId: 'a2' },
      ],
    })).toBe('a2')
  })
})
