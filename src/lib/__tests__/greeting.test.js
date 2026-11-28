import { describe, it, expect } from 'vitest'
import { timeOfDayGreeting, greetingLine } from '../greeting'

describe('timeOfDayGreeting', () => {
  it.each([
    [9, 'Good morning'],
    [14, 'Good afternoon'],
    [20, 'Good evening'],
  ])('returns the right greeting for hour %i', (hour, expected) => {
    expect(timeOfDayGreeting(hour)).toBe(expected)
  })

  it.each([
    [0, 'Good morning'],
    [11, 'Good morning'],
    [12, 'Good afternoon'],
    [17, 'Good afternoon'],
    [18, 'Good evening'],
    [23, 'Good evening'],
  ])('handles the boundary at hour %i', (hour, expected) => {
    expect(timeOfDayGreeting(hour)).toBe(expected)
  })
})

describe('greetingLine', () => {
  it('appends the first name after a comma', () => {
    expect(greetingLine(9, 'Sara')).toBe('Good morning, Sara')
  })

  it('omits the comma entirely when the name is empty', () => {
    expect(greetingLine(9, '')).toBe('Good morning')
    expect(greetingLine(14, undefined)).toBe('Good afternoon')
    expect(greetingLine(20, '   ')).toBe('Good evening')
  })
})
