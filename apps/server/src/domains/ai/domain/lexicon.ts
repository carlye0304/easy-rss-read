import { AI_TERMS } from './terms-ai'
import { CORE_TERMS } from './terms-core'

export interface LexEntry {
  lemma: string
  ipa: string
  pos: string
  meaning: string
}

const FIELD_SEP = '|'

const AI_ENTRIES: ReadonlyMap<string, LexEntry> = _toMap(AI_TERMS)
const ENTRIES: ReadonlyMap<string, LexEntry> = _toMap([...AI_TERMS, ...CORE_TERMS])

export function findAiEntry(lemma: string): LexEntry | null {
  return AI_ENTRIES.get(lemma) ?? null
}

export function findEntry(lemma: string): LexEntry | null {
  return ENTRIES.get(lemma) ?? null
}

export function isLexWord(word: string): boolean {
  return ENTRIES.has(word)
}

export function lexSize(): number {
  return ENTRIES.size
}

function _toMap(lines: readonly string[]): ReadonlyMap<string, LexEntry> {
  return new Map(
    lines.map((line) => {
      const entry = _parseLine(line)
      return [entry.lemma, entry]
    }),
  )
}

function _parseLine(line: string): LexEntry {
  const [lemma = '', ipa = '', pos = '', meaning = ''] = line.split(FIELD_SEP)
  return {
    lemma,
    ipa,
    pos,
    meaning,
  }
}
