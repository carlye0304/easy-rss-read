const LANG_EN = 'en-US'
const SPEAK_RATE = 0.95

// Web Speech API 英文朗读；宿主不支持时静默跳过
export function speak(text: string): void {
  const synth = window.speechSynthesis as SpeechSynthesis | undefined
  if (!synth || !text) {
    return
  }
  synth.cancel()
  const say = new SpeechSynthesisUtterance(text)
  say.lang = LANG_EN
  say.rate = SPEAK_RATE
  synth.speak(say)
}
