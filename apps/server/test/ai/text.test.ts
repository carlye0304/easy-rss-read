import { describe, expect, it } from 'vitest'
import { lexSize } from '@/domains/ai/domain/lexicon'
import { splitSents } from '@/domains/ai/domain/sentences'
import { lemmaOf, wordForms } from '@/domains/ai/application/text'

describe('splitSents', () => {
  it('handles abbreviations, decimals, ellipses and URLs', () => {
    const text =
      'Dr. Smith works at OpenAI Inc. in the U.S. today. He trained a 1.5B model, e.g. GPT-2. See Fig. 3 for details. ' +
      'It costs $2.50 per run... Really? Yes! Visit https://openai.com/research for more.'
    expect(splitSents(text)).toEqual([
      'Dr. Smith works at OpenAI Inc. in the U.S. today.',
      'He trained a 1.5B model, e.g. GPT-2.',
      'See Fig. 3 for details.',
      'It costs $2.50 per run...',
      'Really?',
      'Yes!',
      'Visit https://openai.com/research for more.',
    ])
  })

  it('keeps closing quotes and brackets with their sentence', () => {
    expect(splitSents('He said "it works." Then he left. (This is an aside.) Next one.')).toEqual([
      'He said "it works."',
      'Then he left.',
      '(This is an aside.)',
      'Next one.',
    ])
  })

  it('handles vs., i.e., Mr., No. and etc.', () => {
    expect(splitSents('GPT vs. Claude is a debate, i.e. a long one. Mr. Lee read No. 5 first. Done.')).toEqual([
      'GPT vs. Claude is a debate, i.e. a long one.',
      'Mr. Lee read No. 5 first.',
      'Done.',
    ])
    expect(splitSents('Apples, pears, etc. The end.')).toEqual(['Apples, pears, etc.', 'The end.'])
    expect(splitSents('Apples, pears, etc. and more.')).toEqual(['Apples, pears, etc. and more.'])
  })

  it('splits Chinese full stops', () => {
    expect(splitSents('这是第一句。这是第二句！第三句？')).toEqual(['这是第一句。', '这是第二句！', '第三句？'])
  })
})

describe('lemmaOf', () => {
  it.each([
    ['studies', 'study'],
    ['running', 'run'],
    ['made', 'make'],
    ['Models', 'model'],
    ["model's", 'model'],
    ['children', 'child'],
    ['using', 'use'],
    ['uses', 'use'],
    ['trained', 'train'],
    ['faster', 'fast'],
    ['bigger', 'big'],
    ['easier', 'easy'],
    ['computer', 'computer'],
    ['capabilities', 'capability'],
    ['embedded', 'embed'],
    ['boxes', 'box'],
    ['classes', 'class'],
    ['researchers', 'researcher'],
    ['was', 'be'],
    ['better', 'good'],
    ['this', 'this'],
    ['generated', 'generate'],
    ['applied', 'apply'],
    ['modelling', 'model'],
  ])('%s → %s', (word, lemma) => {
    expect(lemmaOf(word)).toBe(lemma)
  })

  it('ships a local lexicon with at least 150 entries', () => {
    expect(lexSize()).toBeGreaterThanOrEqual(150)
  })
})

describe('wordForms', () => {
  it('dedupes lowercase forms and skips code and image paragraphs', () => {
    const forms = wordForms([
      { pid: 'p1', kind: 'text', text: 'Models are trained. Models scale.', sents: [] },
      { pid: 'p2', kind: 'code', text: 'const secretVariable = 1', sents: [] },
      { pid: 'p3', kind: 'image', text: 'diagram', sents: [], src: 'x.png' },
    ])
    expect(forms).toEqual([
      { word: 'models', lemma: 'model' },
      { word: 'are', lemma: 'be' },
      { word: 'trained', lemma: 'train' },
      { word: 'scale', lemma: 'scale' },
    ])
  })

  it('reads words from para.sents when sentences are present', () => {
    const forms = wordForms([
      {
        pid: 'p1',
        kind: 'text',
        text: 'Models are trained. Agents reason.',
        sents: [{ sid: 'p1-s1', text: 'Agents reason.' }],
      },
    ])
    expect(forms).toEqual([
      { word: 'agents', lemma: 'agent' },
      { word: 'reason', lemma: 'reason' },
    ])
  })
})
