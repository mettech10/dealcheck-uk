"use client"

/**
 * Async wrapper for slider and share-card call sites.
 *
 * In local mode the value is computed during render, so the sliders
 * stay synchronous. In flask mode the request is debounced, aborted
 * when the inputs change, and never filled with local numbers.
 */

import { useEffect, useMemo, useState } from "react"
import type { ScoreResult } from "@/lib/dealScoring"
import type { BackendResults, CalculationResults, PropertyFormData } from "@/lib/types"
import { analyseDeal, analyseLocal, scoreLocal } from "./client"
import { engineSource } from "./flag"
import { ENGINE_UNAVAILABLE_MESSAGE } from "./messages"
import type { EngineAnalysis, EngineBatchRequestItem, EngineBatchResult } from "./types"
import { analyseBatch } from "./client"

const DEBOUNCE_MS = 400

function messageOf(err: unknown): string {
  return err instanceof Error && err.message ? err.message : ENGINE_UNAVAILABLE_MESSAGE
}

export function useEngineAnalysis(
  input: PropertyFormData | null,
  backend?: BackendResults | null,
): { analysis: EngineAnalysis | null; loading: boolean; error: string | null } {
  const flask = engineSource() === "flask"
  const local = useMemo(
    () => (flask || !input ? null : analyseLocal(input, backend ?? undefined)),
    [flask, input, backend],
  )
  const [remote, setRemote] = useState<EngineAnalysis | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!flask || !input) {
      setRemote(null)
      setLoading(false)
      setError(null)
      return
    }
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      setLoading(true)
      analyseDeal(input, backend ?? undefined, { signal: ctrl.signal })
        .then((analysis) => {
          if (ctrl.signal.aborted) return
          setRemote(analysis)
          setError(null)
        })
        .catch((err: unknown) => {
          if (ctrl.signal.aborted || (err instanceof Error && err.name === "AbortError")) return
          setRemote(null)
          setError(messageOf(err))
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoading(false)
        })
    }, DEBOUNCE_MS)
    return () => {
      ctrl.abort()
      clearTimeout(timer)
    }
  }, [flask, input, backend])

  if (!flask) return { analysis: local, loading: false, error: null }
  return { analysis: remote, loading, error }
}

/** Score for an already-calculated result. Local mode uses that result; flask rescores via the engine. */
export function useEngineScore(
  data: PropertyFormData,
  results: CalculationResults,
  backend?: BackendResults | null,
): { score: ScoreResult | null; loading: boolean; error: string | null } {
  const flask = engineSource() === "flask"
  const local = useMemo(
    () => (flask ? null : scoreLocal(data, results, backend ?? undefined)),
    [flask, data, results, backend],
  )
  const remote = useEngineAnalysis(flask ? data : null, backend)
  if (!flask) return { score: local, loading: false, error: null }
  return { score: remote.analysis?.score ?? null, loading: remote.loading, error: remote.error }
}

/** Several scenarios in one round trip. Local mode resolves immediately inside analyseBatch. */
export function useEngineBatch(
  items: EngineBatchRequestItem[] | null,
): { items: EngineBatchResult[] | null; loading: boolean; error: string | null } {
  const flask = engineSource() === "flask"
  const local = useMemo(() => {
    if (flask || !items) return null
    return items.map((item) => ({
      id: item.id,
      ok: true as const,
      data: analyseLocal(item.input, item.backend as BackendResults | undefined),
    }))
  }, [flask, items])
  const [remote, setRemote] = useState<EngineBatchResult[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const key = flask && items ? items.map((item) => item.id).join("|") : ""

  useEffect(() => {
    if (!flask || !items || items.length === 0) {
      setRemote(null)
      setLoading(false)
      setError(null)
      return
    }
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      setLoading(true)
      analyseBatch(items, { signal: ctrl.signal })
        .then((rows) => {
          if (ctrl.signal.aborted) return
          setRemote(rows)
          setError(null)
        })
        .catch((err: unknown) => {
          if (ctrl.signal.aborted || (err instanceof Error && err.name === "AbortError")) return
          setRemote(null)
          setError(messageOf(err))
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setLoading(false)
        })
    }, DEBOUNCE_MS)
    return () => {
      ctrl.abort()
      clearTimeout(timer)
    }
    // `items` is read from the closure. `key` changes when the scenario ids change;
    // callers should memoize `items` so input edits retrigger this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flask, key])

  if (!flask) return { items: local, loading: false, error: null }
  return { items: remote, loading, error }
}
