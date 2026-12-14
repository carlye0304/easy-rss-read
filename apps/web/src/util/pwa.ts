const SW_URL = '/sw.js'

// 仅在生产构建注册 Service Worker，开发态避免缓存干扰热更新
export function registerWorker(): void {
  if (!import.meta.env.PROD) {
    return
  }
  const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined
  worker?.register(SW_URL).catch(() => undefined)
}
