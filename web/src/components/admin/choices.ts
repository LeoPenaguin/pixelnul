// What a board's owner chooses: who may see it and place pixels on it, and the roles given by pseudo.
import type { Role } from '../../lib/api'

export const SEE = [
  { value: 'everyone', text: 'Tout le monde', sub: 'même sans compte' },
  { value: 'signedin', text: 'Connectés', sub: 'avec un compte' },
  { value: 'invited', text: 'Invités', sub: 'avec un rôle' },
]

export const PLACE = [
  { value: 'signedin', text: 'Connectés', sub: 'avec un compte' },
  { value: 'invited', text: 'Joueurs', sub: 'nommés par toi' },
  { value: 'team', text: "L'équipe", sub: 'seulement' },
]

export const ROLE_NAMES: Record<Role, string> = { admin: 'Administrateur', player: 'Joueur', viewer: 'Spectateur' }

export const ROLES: { value: Role; text: string; sub: string }[] = [
  { value: 'admin', text: ROLE_NAMES.admin, sub: 'modère' },
  { value: 'player', text: ROLE_NAMES.player, sub: 'pose des pixels' },
  { value: 'viewer', text: ROLE_NAMES.viewer, sub: 'regarde' },
]
