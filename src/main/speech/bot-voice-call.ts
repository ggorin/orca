import { readOpenAiSpeechApiKey } from './openai-api-key-store'

export async function connectBotVoice(offer: unknown, signal: AbortSignal): Promise<string> {
  if (typeof offer !== 'string' || !offer.startsWith('v=0') || offer.length > 100_000) {
    throw new Error('Invalid voice call offer')
  }
  const key = await readOpenAiSpeechApiKey()
  const body = new FormData()
  body.set('sdp', offer)
  body.set(
    'session',
    JSON.stringify({
      type: 'realtime',
      model: 'gpt-realtime',
      audio: {
        input: {
          transcription: { model: 'gpt-4o-mini-transcribe' },
          // Only the selected bot answers. Keep automatic barge-in during playback.
          turn_detection: {
            type: 'server_vad',
            silence_duration_ms: 750,
            create_response: false,
            interrupt_response: true
          }
        },
        output: { voice: 'marin' }
      }
    })
  )
  const response = await fetch('https://api.openai.com/v1/realtime/calls', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body,
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)])
  })
  if (!response.ok) {
    throw new Error(
      `OpenAI voice connection failed (HTTP ${response.status}). Check Realtime access and billing.`
    )
  }
  return response.text()
}
