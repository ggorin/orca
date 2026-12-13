import { ipcMain } from 'electron'
import { abortWhenRendererGone } from './renderer-requests/renderer-lifetime-abort'
import { connectBotVoice } from '../speech/bot-voice-call'
export function registerBotVoiceHandler(): void {
  ipcMain.handle('speech:connectBotVoice', async (event, offer: unknown) => {
    const lifetime = abortWhenRendererGone(event.sender)
    try {
      return await connectBotVoice(offer, lifetime.signal)
    } finally {
      lifetime.dispose()
    }
  })
}
