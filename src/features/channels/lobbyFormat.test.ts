import { describe, it, expect } from 'vitest'
import { gameSystemLabel, gameSystemLabelOrRaw } from './lobbyFormat'

describe('gameSystemLabel', () => {
  it('names a known system and treats none / missing as generic', () => {
    expect(gameSystemLabel('shadowdark')).toBe('Shadowdark')
    expect(gameSystemLabel('none')).toBe('None (Generic)')
    expect(gameSystemLabel(null)).toBe('None (Generic)')
    expect(gameSystemLabel(undefined)).toBe('None (Generic)')
  })
})

// #856: the admin console is a moderation surface, so it must not disguise a
// stored id it does not recognize as a real generic game.
describe('gameSystemLabelOrRaw', () => {
  it('shows the same labels as the player surfaces for known systems', () => {
    expect(gameSystemLabelOrRaw('shadowdark')).toBe('Shadowdark')
    expect(gameSystemLabelOrRaw('none')).toBe('None (Generic)')
    expect(gameSystemLabelOrRaw(null)).toBe('None (Generic)')
  })

  it('shows the stored id when no system has that id', () => {
    expect(gameSystemLabelOrRaw('dnd5e')).toBe('dnd5e')
  })
})
