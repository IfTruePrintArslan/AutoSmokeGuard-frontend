import { describe, it, expect } from 'vitest'
import { stageLabel, pipelineStepIndex, describeFailure, isFinished } from '../analysisStatus'

describe('stageLabel', () => {
  it('humanises every backend stage', () => {
    expect(stageLabel('starting')).toBe('Starting')
    expect(stageLabel('loading')).toBe('Loading model')
    expect(stageLabel('segmenting')).toBe('Segmenting smoke')
    expect(stageLabel('writing artifacts')).toBe('Generating report')
  })
  it('falls back for empty or unknown stages', () => {
    expect(stageLabel('')).toBe('Processing')
    expect(stageLabel('mystery')).toBe('Processing')
  })
})

describe('pipelineStepIndex', () => {
  it('maps status and stage to a step', () => {
    expect(pipelineStepIndex('queued', 'queued')).toBe(0)
    expect(pipelineStepIndex('running', 'loading')).toBe(1)
    expect(pipelineStepIndex('running', 'segmenting')).toBe(2)
    expect(pipelineStepIndex('running', 'aggregating')).toBe(3)
    expect(pipelineStepIndex('running', 'writing artifacts')).toBe(4)
  })
  it('maps reading plates to the analysis step, not backwards from the stage before it', () => {
    expect(stageLabel('reading plates')).toBe('Reading number plates')
    expect(pipelineStepIndex('running', 'reading plates')).toBe(3)
    expect(pipelineStepIndex('running', 'reading plates')).toBeGreaterThanOrEqual(
      pipelineStepIndex('running', 'aggregating'),
    )
    expect(pipelineStepIndex('running', 'reading plates')).toBeLessThanOrEqual(
      pipelineStepIndex('running', 'writing artifacts'),
    )
  })
})

describe('describeFailure', () => {
  it('never uses the raw message as the summary and keeps it as technical detail', () => {
    const f = describeFailure('RuntimeError: CUDA out of memory. Tried to allocate 2.00 GiB')
    expect(f.summary).toBe("The analysis couldn't finish.")
    expect(f.reason).toMatch(/ran out of memory/)
    expect(f.technical).toMatch(/CUDA/)
  })
  it('recognises restarts and unreadable media', () => {
    expect(describeFailure('interrupted by server restart').reason).toMatch(/restarted/)
    expect(describeFailure('The media file could not be opened or decoded.').reason).toMatch(/could not be read/)
  })
  it('has a generic reason for unknown or empty messages', () => {
    expect(describeFailure('').technical).toBe('')
    expect(describeFailure('boom').reason).toMatch(/Run it again/)
  })
})

describe('isFinished', () => {
  it('is false for in-flight rows', () => {
    expect(isFinished({ status: 'running' })).toBe(false)
    expect(isFinished({ status: 'done' })).toBe(true)
  })
})

describe('cancel stages', () => {
  it('labels cancelling and cancelled', () => {
    expect(stageLabel('cancelling')).toBe('Cancelling')
    expect(stageLabel('cancelled')).toBe('Cancelled')
  })
  it('does not treat a cancelled row as finished (no metrics)', () => {
    expect(isFinished({ status: 'cancelled' })).toBe(false)
  })
})
