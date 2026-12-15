import { useEffect, useState } from 'react'
import type { AiChannel, AiConfig, AiConfigIn, AiSlot, AiSlotIn, AiTestOut } from '@easy-rss/shared'
import { fetchAiConfig, postAiConfig, postAiTest } from '@/api/ai-config'

export interface SlotDraft {
  readonly baseUrl: string
  readonly model: string
  readonly apiKey: string
}

export type DraftMap = Record<AiChannel, SlotDraft>

export interface AiFormState {
  readonly config: AiConfig | null
  readonly drafts: DraftMap
  readonly saving: boolean
  readonly savedOk: boolean
  readonly testing: AiChannel | null
  readonly probes: Partial<Record<AiChannel, AiTestOut>>
  readonly editDraft: (id: AiChannel, patch: Partial<SlotDraft>) => void
  readonly onSave: () => void
  readonly onClearKey: (id: AiChannel) => Promise<void>
  readonly onTest: (id: AiChannel) => Promise<void>
}

export function useAiForm(): AiFormState {
  const [config, setConfig] = useState<AiConfig | null>(null)
  const [drafts, setDrafts] = useState<DraftMap>(_emptyDrafts)
  const [saving, setSaving] = useState(false)
  const [savedOk, setSavedOk] = useState(false)
  const [testing, setTesting] = useState<AiChannel | null>(null)
  const [probes, setProbes] = useState<Partial<Record<AiChannel, AiTestOut>>>({})

  useEffect(() => {
    void fetchAiConfig().then((loaded) => {
      setConfig(loaded)
      setDrafts(_toDrafts(loaded))
    })
  }, [])

  const _applySaved = (next: AiConfig): void => {
    setConfig(next)
    setDrafts(_toDrafts(next))
  }

  return {
    config,
    drafts,
    saving,
    savedOk,
    testing,
    probes,
    editDraft: (id, patch) => {
      setSavedOk(false)
      setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }))
    },
    onSave: () => { void _runSave(drafts, setSaving, setSavedOk, _applySaved) },
    onClearKey: (id) => _runClear(id, setSaving, _applySaved),
    onTest: (id) => _runTest(id, setTesting, setProbes),
  }
}

async function _runSave(
  drafts: DraftMap,
  setSaving: (v: boolean) => void,
  setSavedOk: (v: boolean) => void,
  apply: (next: AiConfig) => void,
): Promise<void> {
  setSaving(true)
  setSavedOk(false)
  try {
    apply(await postAiConfig(_buildPatch(drafts)))
    setSavedOk(true)
  } finally {
    setSaving(false)
  }
}

async function _runClear(
  id: AiChannel,
  setSaving: (v: boolean) => void,
  apply: (next: AiConfig) => void,
): Promise<void> {
  setSaving(true)
  try {
    apply(await postAiConfig({ [id]: { clearKey: true } }))
  } finally {
    setSaving(false)
  }
}

async function _runTest(
  id: AiChannel,
  setTesting: (v: AiChannel | null) => void,
  setProbes: (fn: (prev: Partial<Record<AiChannel, AiTestOut>>) => Partial<Record<AiChannel, AiTestOut>>) => void,
): Promise<void> {
  setTesting(id)
  try {
    const res = await postAiTest(id)
    setProbes((prev) => ({ ...prev, [id]: res }))
  } finally {
    setTesting(null)
  }
}

function _emptyDrafts(): DraftMap {
  const empty: SlotDraft = { baseUrl: '', model: '', apiKey: '' }
  return { main: empty, tutor: empty, search: empty, worker: empty }
}

function _toDrafts(config: AiConfig): DraftMap {
  const pick = (slot: AiSlot): SlotDraft => ({ baseUrl: slot.baseUrl, model: slot.model, apiKey: '' })
  return {
    main: pick(config.main),
    tutor: pick(config.tutor),
    search: pick(config.search),
    worker: pick(config.worker),
  }
}

function _buildPatch(drafts: DraftMap): AiConfigIn {
  const pack = (d: SlotDraft): AiSlotIn => ({
    baseUrl: d.baseUrl.trim(),
    model: d.model.trim(),
    apiKey: d.apiKey.trim() || undefined,
  })
  return {
    main: pack(drafts.main),
    tutor: pack(drafts.tutor),
    search: pack(drafts.search),
    worker: pack(drafts.worker),
  }
}
