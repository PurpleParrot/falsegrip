import { describe, expect, it } from 'vitest'
import { changeVsLast, previousSession } from './sessions'
import { metricsFor } from './stats'
import { block, ex, session, set } from './test/fixtures'

const DAY = 86400000
const pull = ex({ bwPct: 100 })
const bench = ex({ name: 'Bench Press', equipment: 'barbell', bwPct: 0 })
const tr = (day: number, e: typeof pull, sets: ReturnType<typeof set>[], running = false) =>
  session(day * DAY, [block(e.id, sets)], running ? { endedAt: null } : {})
const reps = (n: number, weight = 0, bw: number | null = 80) => set({ weight, reps: n }, bw)

describe('changeVsLast', () => {
  it('compares the volume of a finished training with the last one', () => {
    expect(changeVsLast(tr(2, pull, [reps(11), reps(11)]), tr(1, pull, [reps(10), reps(10)]), pull, null)).toBeCloseTo(10)
    expect(changeVsLast(tr(2, pull, [reps(9)]), tr(1, pull, [reps(10)]), pull, null)).toBeCloseTo(-10)
    expect(changeVsLast(tr(2, pull, [reps(10)]), tr(1, pull, [reps(10), reps(10)]), pull, null)).toBeCloseTo(-50)
  })
  it('only compares the sets entered so far while running', () => {
    const last = tr(1, pull, [reps(10), reps(8), reps(6)])
    expect(changeVsLast(tr(2, pull, [reps(11), set({}), set({})], true), last, pull, null)).toBeCloseTo(10)
    expect(changeVsLast(tr(2, pull, [set({}), set({})], true), last, pull, null)).toBeNull()
  })
  it('counts extra sets and added weight', () => {
    expect(changeVsLast(tr(2, pull, [reps(10), reps(10)], true), tr(1, pull, [reps(10)]), pull, null)).toBeCloseTo(100)
    expect(changeVsLast(tr(2, pull, [reps(10, 8)]), tr(1, pull, [reps(10)]), pull, null)).toBeCloseTo(10)
  })
  it('ignores a changed body weight and works without one', () => {
    expect(changeVsLast(tr(2, pull, [reps(10, 0, 84)]), tr(1, pull, [reps(10, 0, 80)]), pull, null)).toBeCloseTo(0)
    expect(changeVsLast(tr(2, pull, [reps(11, 0, null)]), tr(1, pull, [reps(10, 0, null)]), pull, null)).toBeCloseTo(10)
  })
  it('waits for the weight of a barbell exercise, but compares reps if no weight is used at all', () => {
    expect(changeVsLast(tr(2, bench, [reps(10)], true), tr(1, bench, [reps(10, 60)]), bench, null)).toBeNull()
    expect(changeVsLast(tr(2, bench, [reps(12)], true), tr(1, bench, [reps(10)]), bench, null)).toBeCloseTo(20)
  })
  it('compares L and R separately matched, and holds by seconds', () => {
    const lunge = ex({ name: 'Lunge', unilateral: true, bwPct: 0 })
    const s = (l: number, r?: number) => ({ ...set({}), sides: { L: { weight: 10, reps: l }, ...(r ? { R: { weight: 10, reps: r } } : {}) } })
    expect(changeVsLast(tr(2, lunge, [s(11)], true), tr(1, lunge, [s(10, 4)]), lunge, null)).toBeCloseTo(10)
    const lsit = ex({ name: 'L-Sit', bwPct: 100, fields: { weight: false, reps: false, time: true } })
    expect(changeVsLast(tr(2, lsit, [set({ time: 15 })]), tr(1, lsit, [set({ time: 10 })]), lsit, null)).toBeCloseTo(50)
  })
  it('needs an earlier training; the latest one with filled sets of the same level counts', () => {
    const cur = tr(9, pull, [reps(10)])
    const a = tr(1, pull, [reps(10)])
    const b = tr(3, pull, [reps(12)])
    const empty = tr(5, pull, [set({})])
    const other = session(6 * DAY, [block(pull.id, [reps(1)], { levelId: 'x' })])
    const gone = { ...tr(7, pull, [reps(1)]), deletedAt: 1 }
    expect(previousSession([b, a, empty, other, gone, cur, tr(10, pull, [reps(1)])], pull, null, cur.startedAt, cur.id)).toBe(b)
    expect(changeVsLast(cur, previousSession([cur], pull, null, cur.startedAt, cur.id), pull, null)).toBeNull()
  })
})

describe('changeVsLast metrics', () => {
  const last = tr(1, bench, [reps(8, 60), reps(8, 60)])
  const cur = tr(2, bench, [reps(6, 70), reps(6, 70)])
  it('heavier with fewer reps: less volume and reps, but a better 1RM', () => {
    expect(changeVsLast(cur, last, bench, null, null, 'volume')).toBeCloseTo(-12.5)
    expect(changeVsLast(cur, last, bench, null, null, 'reps')).toBeCloseTo(-25)
    // 70 × (1 + 5/30) = 81.67 vs 60 × (1 + 7/30) = 74
    expect(changeVsLast(cur, last, bench, null, null, 'e1rm')).toBeCloseTo((70 * (1 + 5 / 30)) / 74 * 100 - 100)
  })
  it('reps ignores a missing weight, holds use seconds', () => {
    expect(changeVsLast(tr(2, bench, [reps(10)], true), last, bench, null, null, 'reps')).toBeCloseTo(25)
    const lsit = ex({ name: 'L-Sit', bwPct: 100, fields: { weight: false, reps: false, time: true } })
    const a = tr(1, lsit, [set({ time: 10 }), set({ time: 20 })])
    const b = tr(2, lsit, [set({ time: 24 }), set({ time: 12 })])
    expect(changeVsLast(b, a, lsit, null, null, 'reps')).toBeCloseTo(20)
    expect(changeVsLast(b, a, lsit, null, null, 'e1rm')).toBeCloseTo(20)
  })
})

describe('total reps metric', () => {
  it('exists for every exercise that records reps', () => {
    expect(metricsFor(pull, undefined).map((m) => m.id)).toContain('totalReps')
    const lv = ex({ levels: [{ id: 'a', name: 'Tuck', intensity: 100 }] })
    expect(metricsFor(lv, null).map((m) => m.id)).toContain('totalReps')
    expect(metricsFor(lv, 'a').map((m) => m.id)).toContain('totalReps')
    const hold = ex({ fields: { weight: false, reps: false, time: true } })
    expect(metricsFor(hold, undefined).map((m) => m.id)).not.toContain('totalReps')
  })
})
