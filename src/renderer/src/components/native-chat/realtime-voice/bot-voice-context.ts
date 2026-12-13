import { createContext } from 'react'

export const BotVoiceContext = createContext<{ active: boolean; onToggle: () => void } | null>(null)
