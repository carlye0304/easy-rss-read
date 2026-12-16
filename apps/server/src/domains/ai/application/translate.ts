import { AI_ENGINE, PARA_KIND } from '@easy-rss/shared'
import type { AiEngine, Para, ParaKind, ParaTrans, TransOut } from '@easy-rss/shared'
import { isChineseText, joinTrans } from '@/domains/ai/domain/local-trans'
import { splitSents } from '@/domains/ai/domain/sentences'
import { llmReady } from '@/gateway/llm'
import { translateGroups, worstEngine } from './trans-engines'
import type { LineOut } from './trans-engines'

export interface TransInput {
  paras: Para[]
  pids?: string[]
}

export interface TextTrans {
  text: string
  engine: AiEngine
}

const NO_TRANS = new Set<ParaKind>([PARA_KIND.CODE, PARA_KIND.IMAGE])

// 按段落 + 句子翻译；代码与图片段落跳过
export async function translateParas(input: TransInput): Promise<TransOut> {
  const wanted = input.pids ? new Set(input.pids) : null
  const paras = input.paras.filter((para) => !NO_TRANS.has(para.kind) && (!wanted || wanted.has(para.pid)))
  const outs = await translateGroups(paras.map((para) => _linesOf(para)))
  const items = paras.map((para, index) => _toItem(para, outs[index] ?? []))
  return {
    items,
    text: '',
    engine: worstEngine(outs.flat().map((out) => out.engine), _idleEngine()),
  }
}

export async function translateText(text: string): Promise<TextTrans> {
  const lines = splitSents(text)
  if (lines.length === 0) {
    return { text: '', engine: _idleEngine() }
  }
  const [outs = []] = await translateGroups([lines])
  return {
    text: joinTrans(outs.map((out) => out.trans)),
    engine: worstEngine(outs.map((out) => out.engine), _idleEngine()),
  }
}

function _linesOf(para: Para): string[] {
  return para.sents.length > 0 ? para.sents.map((sent) => sent.text) : [para.text]
}

function _toItem(para: Para, outs: LineOut[]): ParaTrans {
  const sents = para.sents.map((sent, index) => ({ sid: sent.sid, trans: outs[index]?.trans ?? '' }))
  const trans = isChineseText(para.text) ? para.text : joinTrans(outs.map((out) => out.trans))
  return {
    pid: para.pid,
    trans,
    sents,
  }
}

function _idleEngine(): AiEngine {
  return llmReady() ? AI_ENGINE.LLM : AI_ENGINE.ONLINE
}
