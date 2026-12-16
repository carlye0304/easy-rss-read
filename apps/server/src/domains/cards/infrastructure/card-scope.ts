// 卡组范围：ids = 指定卡片，arts = 这些文章制出的卡；两者取并集
export interface CardScope {
  ids: string[]
  arts: string[]
}

export interface ScopeArgs {
  any: number
  ids: string
  arts: string
}

// 没给范围（@any = 1）时不过滤
export const SCOPE_SQL = `(@any = 1 OR id IN (SELECT value FROM json_each(@ids))
  OR article_id IN (SELECT value FROM json_each(@arts)))`

export function scopeArgs(scope: CardScope | null): ScopeArgs {
  return {
    any: scope ? 0 : 1,
    ids: JSON.stringify(scope?.ids ?? []),
    arts: JSON.stringify(scope?.arts ?? []),
  }
}
