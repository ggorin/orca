import { useTranslate } from '@/i18n/use-translate'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Mic, MicOff, PhoneOff } from 'lucide-react'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { openVoiceSettings } from '@/components/dictation/dictation-toasts'
import { Button } from '@/components/ui/button'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import { useAppStore } from '@/store/index'
import type { NativeChatComposerProps } from '../composer/native-chat-composer-types'
import type { NativeChatStructuredComposerTransport } from '../composer/submit/native-chat-structured-composer-transport'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import { BotVoiceContext } from './bot-voice-context'
import { BotVoiceConnection } from './bot-voice-connection'

export function BotVoiceScope({
  composer,
  children
}: {
  composer: NativeChatComposerProps
  children: ReactNode
}) {
  const [active, setActive] = useState(false)
  const dictating = useAppStore((s) => s.dictationState !== 'idle' && s.dictationState !== 'error')
  const { voiceBot, structuredTransport: transport, recallSource, isWorking } = composer
  const available =
    voiceBot &&
    transport &&
    recallSource &&
    !isWebClientLocation() &&
    !dictating &&
    !composer.unavailableHint &&
    !transport.sendBlockedReason &&
    composer.canSend !== false
  if (active && !available) {
    setActive(false)
  }
  const control = useMemo(() => ({ active, onToggle: () => setActive(!active) }), [active])
  return (
    <BotVoiceContext.Provider value={available ? control : null}>
      {available && active ? (
        <NativeChatLiveVoicePanel
          name={voiceBot}
          transport={transport}
          messages={recallSource.messages}
          working={Boolean(isWorking)}
          onClose={() => setActive(false)}
        />
      ) : null}
      {children}
    </BotVoiceContext.Provider>
  )
}

type PanelProps = {
  name: string
  transport: NativeChatStructuredComposerTransport
  messages: readonly NativeChatMessage[]
  working: boolean
  onClose: () => void
}

function prose(message: NativeChatMessage): string {
  return message.blocks
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join(' ')
    .trim()
}

export function NativeChatLiveVoicePanel(props: PanelProps) {
  const t = useTranslate()
  const [phase, setPhase] = useState<'setup' | 'connecting' | 'listening' | 'speaking'>('setup')
  const [muted, setMuted] = useState(false)
  const [error, setError] = useState('')
  const [heard, setHeard] = useState('')
  const current = useRef(props)
  const connection = useRef<BotVoiceConnection | null>(null)
  const pending = useRef<{ text: string; previous: Set<string> } | null>(null)
  useLayoutEffect(() => {
    current.current = props
  })
  useLayoutEffect(() => {
    const hide = () => {
      if (document.hidden) {
        current.current.onClose()
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      connection.current?.close()
      connection.current = null
    }
  }, [])

  useEffect(() => {
    const turn = pending.current
    if (!turn || props.working) {
      return
    }
    const index = props.messages.findLastIndex((m) => m.role === 'user')
    const user = props.messages[index]
    if (
      !user ||
      turn.previous.has(user.id) ||
      prose(user) !== turn.text ||
      user.from ||
      user.asker
    ) {
      return
    }
    const reply = props.messages
      .slice(index + 1)
      .findLast((m) => m.role === 'assistant' && prose(m))
    if (!reply || reply.state === 'running') {
      return
    }
    pending.current = null
    if (
      !turn.previous.has(reply.id) &&
      (!user.turnId || !reply.turnId || user.turnId === reply.turnId)
    ) {
      connection.current?.speak(prose(reply))
    }
  }, [props.messages, props.working, heard])

  async function start() {
    if (connection.current) {
      return
    }
    setError('')
    setMuted(false)
    setPhase('connecting')
    const fail = (message: string) => {
      if (connection.current !== call) {
        return
      }
      call.close()
      connection.current = null
      pending.current = null
      setError(message)
      setPhase('setup')
    }
    const call: BotVoiceConnection = new BotVoiceConnection({
      ready: () => setPhase('listening'),
      speaking: (active) => setPhase(active ? 'speaking' : 'listening'),
      fail,
      heard: (text) => {
        const { transport, messages } = current.current
        const turn = { text, previous: new Set(messages.map((m) => m.id)) }
        pending.current = turn
        setHeard(text)
        const sent = transport.send(text, [])
        void Promise.resolve(sent)
          .then((ok) => {
            if (connection.current !== call) {
              return
            }
            if (!ok) {
              fail(
                t(
                  'components.botVoice.sendFailed',
                  'Could not send this message. Check the chat and try again.'
                )
              )
            } else {
              transport.onSubmitted?.()
            }
          })
          .catch((err) =>
            fail(
              readIpcErrorMessage(err) ??
                t('components.botVoice.failed', 'Voice call failed. Try again.')
            )
          )
      }
    })
    connection.current = call
    try {
      const status = await window.api.speech.getOpenAiApiKeyStatus()
      if (connection.current !== call) {
        return
      }
      if (!status.configured) {
        fail(t('components.botVoice.key', 'Add your OpenAI key in Voice settings to start a call.'))
        return
      }
      await call.start()
    } catch (err) {
      fail(
        readIpcErrorMessage(err) ?? t('components.botVoice.failed', 'Voice call failed. Try again.')
      )
    }
  }

  const setup = phase === 'setup'
  const status =
    phase === 'connecting'
      ? t('components.botVoice.connecting', 'Connecting…')
      : phase === 'speaking'
        ? t('components.botVoice.speaking', 'Speaking')
        : muted
          ? t('components.botVoice.muted', 'Muted')
          : props.working
            ? t('components.botVoice.working', 'Working · listening')
            : t('components.botVoice.listening', 'Listening')
  return (
    <section
      aria-label={t('components.botVoice.label', 'Bot voice call')}
      className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-card-foreground"
    >
      <div className={setup ? 'w-full min-w-0 space-y-1' : 'min-w-0 flex-1 basis-48'}>
        <div className="flex items-center gap-2 text-sm font-medium" role="status">
          <span aria-hidden className="flex gap-1">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={`size-1.5 rounded-full bg-current ${!setup && !muted ? 'motion-safe:animate-pulse' : ''}`}
                style={{ animationDelay: `${i * 150}ms` }}
              />
            ))}
          </span>
          <span className="truncate">
            {props.name} · {setup ? t('components.botVoice.setup', 'Voice call') : status}
          </span>
        </div>
        {setup ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'components.botVoice.privacy',
              'OpenAI Realtime receives microphone audio and bot replies for AI speech. API charges apply. Each spoken turn sends automatically to this chat.'
            )}
          </p>
        ) : null}
        {heard ? (
          <p className="line-clamp-2 break-words text-xs text-muted-foreground">
            {t('components.botVoice.you', 'You')} · {heard}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      {setup ? (
        <>
          <Button size="sm" variant="ghost" onClick={openVoiceSettings}>
            {t('components.botVoice.settings', 'Voice settings')}
          </Button>
          <Button size="sm" onClick={() => void start()}>
            {t('components.botVoice.start', 'Start call')}
          </Button>
        </>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          disabled={phase === 'connecting'}
          aria-pressed={muted}
          onClick={() => {
            connection.current?.mute(!muted)
            setMuted(!muted)
          }}
        >
          {muted ? <MicOff /> : <Mic />}
          {muted
            ? t('components.botVoice.unmute', 'Unmute')
            : t('components.botVoice.mute', 'Mute')}
        </Button>
      )}
      <Button
        className={setup ? 'ml-auto' : undefined}
        size="sm"
        variant="ghost"
        onClick={props.onClose}
      >
        {setup ? null : <PhoneOff />}
        {setup ? t('components.botVoice.close', 'Close') : t('components.botVoice.end', 'End call')}
      </Button>
    </section>
  )
}
