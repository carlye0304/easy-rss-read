// 画板荧光色（取值为色名，前端按 Light/Sepia/Dark 主题换成具体淡底色）
const BOARD_COLORS = Object.freeze(['yellow', 'green', 'blue', 'pink', 'purple', 'orange'] as const)
const NAME_WORDS = 6
const NAME_MAX = 80
const SPACE = ' '
const SPACES_RE = /\s+/

// 新画板按已有画板数量轮换配色
export function pickColor(count: number): string {
  return BOARD_COLORS[count % BOARD_COLORS.length] ?? BOARD_COLORS[0]
}

// 画板自动命名：优先用摘录所在文章标题，否则取摘录文本前几个词
export function autoName(title: string, text: string): string {
  const head = title.trim() || text.trim().split(SPACES_RE).slice(0, NAME_WORDS).join(SPACE)
  return head.slice(0, NAME_MAX)
}
