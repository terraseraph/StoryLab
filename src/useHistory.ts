import { useCallback, useRef, useState } from 'react'

/** Undo/redo over immutable snapshots. Gestures update live, then commit once when the finger lifts. */
export function useHistory<T>(initial: T) {
  const [state, setState] = useState({ past: [] as T[], present: initial, future: [] as T[] })
  const gestureStart = useRef<T | null>(null)
  const latest = useRef(state)
  latest.current = state

  /** A discrete edit: one undo step. */
  const commit = useCallback((fn: (p: T) => T) => {
    setState((s) => {
      const next = fn(s.present)
      if (next === s.present) return s
      return { past: [...s.past.slice(-60), s.present], present: next, future: [] }
    })
  }, [])

  const begin = useCallback(() => {
    gestureStart.current = latest.current.present
  }, [])

  /** A continuous edit during a gesture: no undo step yet. */
  const live = useCallback((fn: (p: T) => T) => {
    setState((s) => ({ ...s, present: fn(s.present) }))
  }, [])

  const end = useCallback(() => {
    const start = gestureStart.current
    gestureStart.current = null
    setState((s) => (start === null || start === s.present ? s : { past: [...s.past.slice(-60), start], present: s.present, future: [] }))
  }, [])

  const undo = useCallback(() => {
    setState((s) => (s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s))
  }, [])

  const redo = useCallback(() => {
    setState((s) => (s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s))
  }, [])

  const reset = useCallback((p: T) => setState({ past: [], present: p, future: [] }), [])

  return {
    project: state.present,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    commit,
    begin,
    live,
    end,
    undo,
    redo,
    reset,
  }
}
