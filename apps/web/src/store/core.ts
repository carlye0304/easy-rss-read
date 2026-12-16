import { useSyncExternalStore } from 'react'

export interface Store<T> {
  readonly get: () => T
  readonly set: (patch: Partial<T>) => void
  readonly sub: (listen: () => void) => () => void
}

// 极简响应式状态容器：快照不可变，每次 set 生成新对象并通知订阅者
export function createStore<T extends object>(init: T): Store<T> {
  let snap = init
  const listeners = new Set<() => void>()
  return {
    get: () => snap,
    set: (patch) => {
      snap = { ...snap, ...patch }
      for (const listen of listeners) {
        listen()
      }
    },
    sub: (listen) => {
      listeners.add(listen)
      return () => {
        listeners.delete(listen)
      }
    },
  }
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.sub, store.get, store.get)
}
