// The sign-in services the front knows. Brand colours on the icons only: the buttons keep the house look.
import Discord from '~icons/mingcute/discord-fill'
import Google from '~icons/mingcute/google-fill'

export const PROVIDERS: Record<string, { label: string; Icon: typeof Google; color: string } | undefined> = {
  google: { label: 'Google', Icon: Google, color: '#4285f4' },
  discord: { label: 'Discord', Icon: Discord, color: '#5865f2' },
}
