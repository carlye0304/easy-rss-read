import { useEffect, useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { ArrowRight, Globe, KeyRound, User } from 'lucide-react'
import type { RssConfig, RssInput } from '@easy-rss/shared'

export interface RssFormProps {
  readonly config: RssConfig | null
  readonly saving: boolean
  readonly error: boolean
  readonly onSubmit: (input: RssInput) => void
}

const STROKE = 1.75
const MASK_DOTS = '••••••••'
const URL_SAMPLE = 'https://rss.spiralpuff.com'
const USER_SAMPLE = 'reader'

export function RssForm({ config, saving, error, onSubmit }: RssFormProps): ReactElement {
  const [url, setUrl] = useState(config?.url ?? '')
  const [user, setUser] = useState(config?.user ?? '')
  const [pass, setPass] = useState('')

  useEffect(() => {
    if (config?.url) {
      setUrl(config.url)
    }
    if (config?.user) {
      setUser(config.user)
    }
  }, [config?.url, config?.user])

  const submit = (ev: FormEvent): void => {
    ev.preventDefault()
    onSubmit({
      url: url.trim() || URL_SAMPLE,
      user: user.trim(),
      pass: pass || undefined,
    })
  }

  return (
    <form className="rss-form" data-err={error || undefined} onSubmit={submit}>
      <RssField icon={<Globe size={16} strokeWidth={STROKE} />} type="url" value={url} sample={URL_SAMPLE} label="FreshRSS URL" onChange={setUrl} />
      <RssField icon={<User size={16} strokeWidth={STROKE} />} type="text" value={user} sample={USER_SAMPLE} label="FreshRSS user" onChange={setUser} />
      <div className="rss-last">
        <RssField icon={<KeyRound size={16} strokeWidth={STROKE} />} type="password" value={pass} sample={MASK_DOTS} label="FreshRSS password" onChange={setPass} />
        <button type="submit" className="rss-go" aria-label="Connect FreshRSS" disabled={saving}>
          <ArrowRight size={16} strokeWidth={STROKE} />
        </button>
      </div>
    </form>
  )
}

interface FieldProps {
  readonly icon: ReactElement
  readonly type: string
  readonly value: string
  readonly sample: string
  readonly label: string
  readonly onChange: (next: string) => void
}

function RssField(props: FieldProps): ReactElement {
  return (
    <label className="rss-field">
      {props.icon}
      <input
        type={props.type}
        value={props.value}
        placeholder={props.sample}
        aria-label={props.label}
        onChange={(ev) => {
          props.onChange(ev.target.value)
        }}
      />
    </label>
  )
}
