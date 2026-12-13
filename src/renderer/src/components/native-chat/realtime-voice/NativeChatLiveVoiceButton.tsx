import { AudioLines } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

export function NativeChatLiveVoiceButton({
  disabled,
  isActive,
  onToggle
}: {
  disabled: boolean
  isActive: boolean
  onToggle: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = isActive
    ? t('components.native-chat.composer.stopLiveVoice', 'End live voice')
    : t('components.native-chat.composer.startLiveVoice', 'Open bot voice call')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={isActive ? 'secondary' : 'ghost'}
          size="icon-sm"
          aria-label={label}
          aria-pressed={isActive}
          disabled={disabled}
          onClick={onToggle}
          className="pointer-coarse:size-11"
        >
          <AudioLines className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
