import type { ReactElement } from 'react'
import { Check, Loader2, Play, Trash2 } from 'lucide-react'
import { AI_CHANNEL } from '@easy-rss/shared'
import type { AiChannel, AiSlot, AiTestOut } from '@easy-rss/shared'
import { useAiForm } from '@/views/settings/useAiForm'
import type { SlotDraft } from '@/views/settings/useAiForm'

interface ChannelMeta {
  readonly id: AiChannel
  readonly title: string
  readonly urlHint: string
  readonly modelHint: string
  readonly needModel: boolean
}

const CHANNELS: readonly ChannelMeta[] = Object.freeze([
  {
    id: AI_CHANNEL.MAIN,
    title: '主模型（清洗 / 翻译 / 查词）',
    urlHint: 'https://api.openai.com/v1',
    modelHint: 'gpt-4o-mini',
    needModel: true,
  },
  {
    id: AI_CHANNEL.TUTOR,
    title: '导读伴侣 / 视觉模型',
    urlHint: '留空则沿用主模型',
    modelHint: 'gpt-4o / deepseek-chat',
    needModel: true,
  },
  {
    id: AI_CHANNEL.SEARCH,
    title: '联网检索（DeepSeek Tools）',
    urlHint: 'https://api.deepseek.com',
    modelHint: '',
    needModel: false,
  },
  {
    id: AI_CHANNEL.WORKER,
    title: '后台轻任务（记忆沉淀）',
    urlHint: '留空则沿用主模型',
    modelHint: 'deepseek-chat',
    needModel: true,
  },
])

const ICON_SZ = 14
const KEY_PLACE = 'API Key'
const TXT_SAVED = '已保存'
const TXT_SAVE = '保存配置'

export function AiSection(): ReactElement {
  const form = useAiForm()
  return (
    <section className="set-card" aria-label="AI providers">
      <div className="set-head-bar">
        <h2 className="set-head" data-content="settings">AI 模型与 API Key</h2>
        <SaveButton saving={form.saving} savedOk={form.savedOk} onClick={form.onSave} />
      </div>
      {CHANNELS.map((meta) => (
        <ChannelBlock
          key={meta.id}
          meta={meta}
          slot={form.config?.[meta.id]}
          draft={form.drafts[meta.id]}
          testing={form.testing === meta.id}
          probe={form.probes[meta.id]}
          onDraft={(patch) => { form.editDraft(meta.id, patch) }}
          onTest={() => { void form.onTest(meta.id) }}
          onClear={() => { void form.onClearKey(meta.id) }}
        />
      ))}
    </section>
  )
}

function SaveButton({
  saving,
  savedOk,
  onClick,
}: {
  readonly saving: boolean
  readonly savedOk: boolean
  readonly onClick: () => void
}): ReactElement {
  let icon: ReactElement | null = null
  if (saving) {
    icon = <Loader2 size={ICON_SZ} className="spin" />
  } else if (savedOk) {
    icon = <Check size={ICON_SZ} />
  }
  return (
    <button type="button" className="set-save-btn" disabled={saving} onClick={onClick} data-content="settings">
      {icon}
      {savedOk ? TXT_SAVED : TXT_SAVE}
    </button>
  )
}

function ChannelBlock(props: {
  readonly meta: ChannelMeta
  readonly slot: AiSlot | undefined
  readonly draft: SlotDraft
  readonly testing: boolean
  readonly probe: AiTestOut | undefined
  readonly onDraft: (patch: Partial<SlotDraft>) => void
  readonly onTest: () => void
  readonly onClear: () => void
}): ReactElement {
  const { meta, slot } = props
  const hasKey = Boolean(slot?.hasKey)
  return (
    <div className="ai-slot">
      <div className="ai-slot-top">
        <span className="ai-slot-title" data-content="settings">
          <i className="ai-dot" data-on={hasKey || undefined} aria-hidden="true" />
          {meta.title}
        </span>
        <div className="ai-slot-acts">
          {props.probe ? <ProbeTag probe={props.probe} /> : null}
          {hasKey ? (
            <button type="button" className="ai-mini-btn" aria-label={`Clear ${meta.id} key`} onClick={props.onClear}>
              <Trash2 size={ICON_SZ} />
            </button>
          ) : null}
          <button type="button" className="ai-mini-btn" aria-label={`Test ${meta.id}`} disabled={props.testing} onClick={props.onTest}>
            {props.testing ? <Loader2 size={ICON_SZ} className="spin" /> : <Play size={ICON_SZ} />}
          </button>
        </div>
      </div>
      <ChannelInputs meta={meta} keyHint={slot?.keyHint ?? ''} draft={props.draft} onDraft={props.onDraft} />
    </div>
  )
}

function ChannelInputs({
  meta,
  keyHint,
  draft,
  onDraft,
}: {
  readonly meta: ChannelMeta
  readonly keyHint: string
  readonly draft: SlotDraft
  readonly onDraft: (patch: Partial<SlotDraft>) => void
}): ReactElement {
  return (
    <div className="ai-grid" data-pair={!meta.needModel || undefined}>
      <input
        type="url"
        className="set-input"
        aria-label={`${meta.id} base URL`}
        placeholder={meta.urlHint}
        value={draft.baseUrl}
        onChange={(ev) => { onDraft({ baseUrl: ev.target.value }) }}
      />
      {meta.needModel ? (
        <input
          type="text"
          className="set-input"
          aria-label={`${meta.id} model`}
          placeholder={meta.modelHint}
          value={draft.model}
          onChange={(ev) => { onDraft({ model: ev.target.value }) }}
        />
      ) : null}
      <input
        type="password"
        className="set-input"
        aria-label={`${meta.id} API key`}
        placeholder={keyHint || KEY_PLACE}
        value={draft.apiKey}
        onChange={(ev) => { onDraft({ apiKey: ev.target.value }) }}
      />
    </div>
  )
}

function ProbeTag({ probe }: { readonly probe: AiTestOut }): ReactElement {
  const label = probe.ok ? `${String(probe.ms)}ms` : `ERR ${String(probe.status || '')}`.trim()
  return (
    <span className="ai-probe" data-ok={probe.ok || undefined} title={probe.error || undefined} data-content="settings">
      {label}
    </span>
  )
}
