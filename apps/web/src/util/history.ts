const POP_EVENT = 'popstate'

export interface HostPath {
  readonly path: string
  readonly search: string
}

export function readPath(): HostPath {
  return {
    path: window.location.pathname,
    search: window.location.search,
  }
}

export function pushPath(url: string, replace: boolean): void {
  const current = `${window.location.pathname}${window.location.search}`
  if (current === url) {
    return
  }
  if (replace) {
    window.history.replaceState(null, '', url)
    return
  }
  window.history.pushState(null, '', url)
}

export function onPathPop(listen: () => void): () => void {
  window.addEventListener(POP_EVENT, listen)
  return () => {
    window.removeEventListener(POP_EVENT, listen)
  }
}
