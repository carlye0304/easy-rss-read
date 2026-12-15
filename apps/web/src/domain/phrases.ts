// 常见英文固定词组、动词短语与技术搭配表（按 2–4 词贪心最长匹配预划分）
const MAX_WORDS = 4
const MIN_WORDS = 2
const SPACE = ' '

const VERB_STEMS: ReadonlyMap<string, string> = new Map([
  ['takes', 'take'], ['took', 'take'], ['taken', 'take'], ['taking', 'take'],
  ['relies', 'rely'], ['relied', 'rely'], ['relying', 'rely'],
  ['deals', 'deal'], ['dealt', 'deal'], ['dealing', 'deal'],
  ['carries', 'carry'], ['carried', 'carry'], ['carrying', 'carry'],
  ['leads', 'lead'], ['led', 'lead'], ['leading', 'lead'],
  ['results', 'result'], ['resulted', 'result'], ['resulting', 'result'],
  ['focuses', 'focus'], ['focused', 'focus'], ['focusing', 'focus'],
  ['breaks', 'break'], ['broke', 'break'], ['broken', 'break'], ['breaking', 'break'],
  ['sets', 'set'], ['setting', 'set'],
  ['runs', 'run'], ['ran', 'run'], ['running', 'run'],
  ['keeps', 'keep'], ['kept', 'keep'], ['keeping', 'keep'],
  ['comes', 'come'], ['came', 'come'], ['coming', 'come'],
  ['turns', 'turn'], ['turned', 'turn'], ['turning', 'turn'],
  ['points', 'point'], ['pointed', 'point'], ['pointing', 'point'],
  ['ends', 'end'], ['ended', 'end'], ['ending', 'end'],
  ['falls', 'fall'], ['fell', 'fall'], ['fallen', 'fall'], ['falling', 'fall'],
  ['scales', 'scale'], ['scaled', 'scale'], ['scaling', 'scale'],
  ['spins', 'spin'], ['spun', 'spin'], ['spinning', 'spin'],
  ['tears', 'tear'], ['tore', 'tear'], ['torn', 'tear'], ['tearing', 'tear'],
  ['locks', 'lock'], ['locked', 'lock'], ['locking', 'lock'],
  ['rolls', 'roll'], ['rolled', 'roll'], ['rolling', 'roll'],
  ['trades', 'trade'], ['traded', 'trade'], ['trading', 'trade'],
  ['depends', 'depend'], ['depended', 'depend'], ['depending', 'depend'],
  ['builds', 'build'], ['built', 'build'], ['building', 'build'],
  ['works', 'work'], ['worked', 'work'], ['working', 'work'],
  ['looks', 'look'], ['looked', 'look'], ['looking', 'look'],
  ['makes', 'make'], ['made', 'make'], ['making', 'make'],
  ['gives', 'give'], ['gave', 'give'], ['given', 'give'], ['giving', 'give'],
  ['holds', 'hold'], ['held', 'hold'], ['holding', 'hold'],
  ['figures', 'figure'], ['figured', 'figure'], ['figuring', 'figure'],
  ['opts', 'opt'], ['opted', 'opt'], ['opting', 'opt'],
  ['stands', 'stand'], ['stood', 'stand'], ['standing', 'stand'],
  ['speeds', 'speed'], ['sped', 'speed'], ['speeding', 'speed'],
  ['slows', 'slow'], ['slowed', 'slow'], ['slowing', 'slow'],
  ['cuts', 'cut'], ['cutting', 'cut'],
  ['picks', 'pick'], ['picked', 'pick'], ['picking', 'pick'],
  ['backs', 'back'], ['backed', 'back'], ['backing', 'back'],
  ['lines', 'line'], ['lined', 'line'], ['lining', 'line'],
  ['brings', 'bring'], ['brought', 'bring'], ['bringing', 'bring'],
  ['puts', 'put'], ['putting', 'put'],
  ['gets', 'get'], ['got', 'get'], ['gotten', 'get'], ['getting', 'get'],
  ['goes', 'go'], ['went', 'go'], ['gone', 'go'], ['going', 'go'],
  ['agents', 'agent'], ['models', 'model'], ['calls', 'call'], ['caps', 'cap'],
  ['filters', 'filter'], ['times', 'time'], ['loops', 'loop'], ['cases', 'case'],
  ['limits', 'limit'], ['effects', 'effect'], ['requests', 'request'],
])

const PHRASE_SET: ReadonlySet<string> = new Set([
  // 4-word idioms & connectors
  'on the other hand', 'at the same time', 'out of the box', 'state of the art',
  'a wide range of', 'as a result of', 'in the context of', 'for the sake of',
  'in the long run', 'in the first place', 'with respect to the',
  // 3-word phrases & phrasal verbs
  'in order to', 'as well as', 'in terms of', 'in addition to', 'as long as',
  'take advantage of', 'come up with', 'fall back on', 'keep up with', 'get rid of',
  'make use of', 'pay attention to', 'in contrast to', 'on top of', 'at scale with',
  'end to end', 'day to day', 'step by step', 'side by side', 'face to face',
  'chain of thought', 'large language model', 'in favor of', 'regardless of whether',
  'as opposed to', 'in response to', 'by means of', 'at the expense', 'in charge of',
  'look forward to', 'put up with', 'run out of', 'catch up with', 'live up to',
  // 2-word connectors & idioms
  'due to', 'based on', 'rather than', 'even though', 'so far', 'at least',
  'at scale', 'by default', 'in practice', 'in contrast', 'for instance', 'for example',
  'in fact', 'in short', 'in general', 'in particular', 'such as', 'instead of',
  'apart from', 'prior to', 'up to', 'as if', 'even if', 'no longer', 'at once',
  'after all', 'above all', 'vice versa', 'per se', 'ad hoc', 'status quo',
  // 2-word phrasal verbs
  'carry out', 'figure out', 'break down', 'set up', 'rely on', 'deal with',
  'focus on', 'lead to', 'result in', 'point out', 'end up', 'turn out',
  'trade off', 'roll out', 'scale up', 'scale down', 'opt out', 'opt in',
  'spin up', 'tear down', 'lock down', 'sign in', 'log in', 'look up',
  'make up', 'take over', 'hold on', 'give up', 'run into', 'depend on',
  'build on', 'work out', 'pick up', 'back up', 'line up', 'bring up',
  'put off', 'get through', 'go through', 'speed up', 'slow down', 'cut off',
  'stand out', 'stand for', 'check out', 'find out', 'sort out', 'rule out',
  'phase out', 'lay out', 'map out', 'play out', 'hand off', 'kick off',
  // 2-word AI & engineering collocations
  'context window', 'prompt injection', 'tool calling', 'function calling', 'fine tuning',
  'few shot', 'zero shot', 'system call', 'open source', 'machine learning',
  'deep learning', 'neural network', 'reinforcement learning', 'coding agent',
  'side effect', 'real time', 'edge case', 'race condition', 'rate limit',
  'pull request', 'code review', 'least privilege', 'resource cap', 'cold start',
  'boot time', 'cache hit', 'token budget', 'shell command', 'syscall filter',
  'startup overhead', 'prompt caching', 'attention head', 'vector store',
  'knowledge graph', 'memory leak', 'data flow', 'control flow', 'type safety',
  'unit test', 'root cause', 'best practice', 'first class', 'high level', 'low level',
])

export interface RawTok {
  readonly start: number
  readonly end: number
  readonly raw: string
  readonly lower: string
}

// 从 toks[idx] 起贪心匹配最长固定词组（仅合并中间以单空格相连的词）
export function matchPhrase(sentence: string, toks: readonly RawTok[], idx: number): number {
  const maxLen = Math.min(MAX_WORDS, toks.length - idx)
  for (let len = maxLen; len >= MIN_WORDS; len -= 1) {
    if (!_singleSpaced(sentence, toks, idx, len)) {
      continue
    }
    const exact = _joinWords(toks, idx, len, false)
    if (PHRASE_SET.has(exact)) {
      return len
    }
    const normed = _joinWords(toks, idx, len, true)
    if (normed !== exact && PHRASE_SET.has(normed)) {
      return len
    }
  }
  return 1
}

function _singleSpaced(sentence: string, toks: readonly RawTok[], idx: number, len: number): boolean {
  for (let i = idx; i < idx + len - 1; i += 1) {
    const gap = sentence.slice(toks[i]!.end, toks[i + 1]!.start)
    if (gap !== SPACE) {
      return false
    }
  }
  return true
}

function _joinWords(toks: readonly RawTok[], idx: number, len: number, stem: boolean): string {
  const parts: string[] = []
  for (let i = idx; i < idx + len; i += 1) {
    const w = toks[i]!.lower
    parts.push(stem ? (VERB_STEMS.get(w) ?? w) : w)
  }
  return parts.join(SPACE)
}
