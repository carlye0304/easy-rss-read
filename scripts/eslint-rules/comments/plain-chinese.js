'use strict'

/**
 * 强约束前后端注释说人话：
 * 命中高频晦涩黑话时直接报错，并给出直白的日常中文替代建议。
 */

const JARGON_REPLACEMENTS = Object.freeze({
  代际: '版本号 / 会话编号',
  回源: '请求后端 / 查接口',
  收口: '统一处理 / 集中清理',
  契约: '入参格式 / 返回格式 / 约定',
  兜底: '失败时默认返回 / 改用',
  透传: '原样传给 / 直接返回',
  归一化: '统一转成',
  薄导出: '只负责重新导出',
  薄封装: '简单包装',
  判别联合: '按状态区分的返回类型',
  在途: '请求还没返回时 / 进行中的',
  投影: '转换后的字段',
  正交: '互不影响 / 独立',
  拍平: '合并或简化结构',
  不变量: '业务上必须一直满足的规则',
  幂等重放: '重复提交时返回上次结果',
  副作用: '对缓存或状态的修改',
  哨兵: '特殊标记值',
  语义化: '好懂的 / 清晰的',
  锚点: '记录 / 标记',
  统一托管: '集中保存 / 统一管理',
  派生字段: '算出来的值 / 自动更新的字段',
  用户态: '跟着登录账号走的',
  意图状态: '待处理的切换记录 / 目标记录',
  消费并: '取走并 / 读完并',
  权威行: '数据库里的最新记录',
  权威用户: '数据库里的用户记录',
  权威载荷: '从数据库读出的完整字段',
  权威态: '数据库里的最新状态',
  预查: '提前查一次',
  条件写: '带条件的更新',
  失配: '条件不满足',
  裁决: '判断结果 / 决定怎么处理',
  胜出行: '先写入成功的那条记录',
  胜出态: '先写入成功的状态',
  偏离预期: '和之前读到的不一样',
  审计信息: '日志字段',
  单调推进: '只往更晚的时间更新',
  单调不回退: '只往更晚的时间更新（不回退）',
  单调取大值: '保留较晚的时间',
  落盘: '写入本地存储 / 写入数据库',
  落库: '写入数据库',
  编排: '按顺序调用 / 组织流程',
  收敛: '统一改成 / 合并为',
  闭环: '完整处理',
  承接: '负责处理',
  回放: '重试 / 重新发送',
  句柄: '具体对象名（如请求、定时器、追踪记录、锁对象）',
  交接: '跨页传递 / 传给下一页的临时数据',
  切片: '状态 / 数据对象',
  极窄: '只保留必要方法的 / 精简的',
  回写: '更新 / 写入 / 同步给',
  分发: '按情况决定去 / 根据结果分别处理',
  状态重载: '重新刷新页面',
  重载: '重新刷新页面 / 重新拉取',
  轻量详情: '只查职位状态和投递方式（不拉正文）',
  轻量投递: '只查职位状态和投递方式（不拉正文）',
  结构化返回: '返回结果',
  补丁: '要更新的页面字段',
  消化: '处理 / 按结果更新页面',
  消费: '取走并清掉 / 读走',
  视图对象: '页面展示数据',
  视图模型: '页面展示数据',
  视图: '页面展示数据 / 页面状态',
  前置条件: '前提条件 / 允许……的条件',
  入口处理: '直接写明具体动作（如打开底栏或跳投递页）',
  载荷: '接口返回的数据 / 传参数据',
  组装: '生成 / 准备好',
  拼装: '拼出 / 准备好',
  映射: '转成 / 对应到',
  上下文: '关联信息 / 附带信息',
  归因: '来源记录 / 追踪参数',
})

// 按词长从长到短匹配，避免“状态重载”“权威载荷”“视图对象”等复合词重复报短词。
const JARGON_ENTRIES = Object.entries(JARGON_REPLACEMENTS).sort(
  (a, b) => b[0].length - a[0].length,
)

// 页面层一句注释里同时堆砌 ≥ 2 个技术管道词时提示改用用户/页面视角重写。
const PIPELINE_TERMS = Object.freeze([
  '汇总',
  '分发',
  '响应',
  '映射',
  '组装',
  '拼装',
  '视图',
  '上下文',
  '重载',
  '归因',
  '降级',
  '入口处理',
  '透出',
  '流转',
  '调度',
  '聚合',
  '桥接',
  '适配',
  '串联',
  '托管',
  '触发器',
  '状态机',
  '轻量',
  '非正文状态',
  '非正文态',
  '按模式',
])

const SENTENCE_SEPARATORS = new Set(['。', '；', ';', '\n', '!', '！', '?', '？'])

function _splitSentences(raw) {
  const sentences = []
  let current = ''
  for (const ch of raw) {
    if (SENTENCE_SEPARATORS.has(ch)) {
      const cleaned = current.trim()
      if (cleaned) {
        sentences.push(cleaned)
      }
      current = ''
      continue
    }
    current += ch
  }
  const tail = current.trim()
  if (tail) {
    sentences.push(tail)
  }
  return sentences
}

function _findStackedPipelineTerms(sentence) {
  const matched = []
  let remaining = sentence
  for (const term of PIPELINE_TERMS) {
    if (remaining.includes(term)) {
      matched.push(term)
      remaining = remaining.split(term).join(' ')
    }
  }
  return matched
}

module.exports = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow opaque technical jargon in comments and suggest plain Chinese wording',
    },
    schema: [
      {
        type: 'object',
        properties: {
          checkPipelineStacking: { type: 'boolean' },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      avoidJargon: '注释尽量说人话，避免使用黑话“{{term}}”，建议改为：{{suggestion}}。',
      avoidPipelineStacking:
        '页面注释在一句话里堆砌了多个技术管道词（{{terms}}），读起来像在复述代码流转；请改用产品/用户视角说明“什么情况下页面会怎样”。',
    },
  },

  create(context) {
    const sourceCode = context.sourceCode
    const options = context.options[0] || {}
    const checkPipelineStacking = Boolean(options.checkPipelineStacking)

    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          let remaining = comment.value
          for (const [term, suggestion] of JARGON_ENTRIES) {
            if (remaining.includes(term)) {
              context.report({
                loc: comment.loc,
                messageId: 'avoidJargon',
                data: { term, suggestion },
              })
              remaining = remaining.split(term).join(' ')
            }
          }

          if (!checkPipelineStacking) {
            continue
          }
          for (const sentence of _splitSentences(comment.value)) {
            const stacked = _findStackedPipelineTerms(sentence)
            if (stacked.length >= 2) {
              context.report({
                loc: comment.loc,
                messageId: 'avoidPipelineStacking',
                data: { terms: stacked.join('、') },
              })
            }
          }
        }
      },
    }
  },
}
