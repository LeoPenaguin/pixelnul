// The page's board and who looks at it: the configuration, the account and their rights there (runes class wired
// by App).
import {
  fetchBoard,
  fetchConfig,
  fetchMe,
  HttpError,
  saveBoardAccess,
  type Board,
  type Config,
  type User,
} from './lib/api'

const REFUSALS = [401, 403] // the board cannot be seen: sign in, or not invited

/** The status of a refusal to see the board, or 0 for any other failure. */
const refusalOf = (error: unknown) => (error instanceof HttpError && REFUSALS.includes(error.status) ? error.status : 0)

export class Session {
  config = $state<Config>()
  board = $state<Board>()
  me = $state<User | null>(null) // signed-in user (sign-in on only)
  providers = $state<string[]>([]) // sign-in services; none: anyone paints
  refused = $state(0) // one of REFUSALS, once the board turned out not to be seen

  /** The user as the board sees them: admin if of its team. */
  get user(): User | null {
    return this.me && this.board ? { ...this.me, admin: this.board.access.admin } : this.me
  }

  /** The board, if the user owns it: they choose who may see it and place pixels on it, and give roles. */
  get owned() {
    return this.board?.access.own ? this.board : undefined
  }

  /** Sign-in on, and the user must sign in, or choose a pseudo. */
  get needsAccount() {
    return this.providers.length > 0 && !this.me?.pseudo
  }

  /** Why no pixel can be placed here whatever the quota; '' if they can. */
  get blocked() {
    if (this.me?.banned) return 'Ton compte est banni : tu ne peux plus poser de pixels'
    if (this.board?.access.place === false) return 'Tu ne peux pas poser de pixels sur cette toile'
    return ''
  }

  /** Loads it all: the configuration, or null if the board cannot be seen. Rejects if the server cannot be reached. */
  async load() {
    // /api/me answers null when signed out, or when sign-in is off.
    const [common, me] = await Promise.all([fetchConfig(), fetchMe()])
    let board: Board
    try {
      board = await fetchBoard()
    } catch (error) {
      this.refused = refusalOf(error)
      if (!this.refused) throw error
      this.providers = common.auth
      return null
    }
    // All at once, after the last wait: App wires the board in the same turn, before its effects run.
    this.providers = common.auth
    this.me = me
    this.board = board
    this.config = { ...common, worldWidth: board.width, worldHeight: board.height }
    return this.config
  }

  /** Signed out, or the account deleted: back to watching, with the rights of anyone, if they may still see it. */
  async leave() {
    this.me = null
    await this.recheck()
  }

  /** Reads the board again: the rights may have changed, or it may no longer be seen. */
  async recheck() {
    try {
      this.board = await fetchBoard()
    } catch (error) {
      this.refused = refusalOf(error) // other failures are harmless: the rights shown are corrected on the next load
    }
  }

  /** The pseudo was chosen or changed. */
  named(pseudo: string) {
    if (this.me) this.me.pseudo = pseudo
  }

  /** Its owner saves who may see the board and place pixels on it; resolves to the reason of a refusal, or null. */
  saveAccess = async (see: string, place: string) => {
    const refusal = await saveBoardAccess(see, place)
    if (!refusal && this.board) Object.assign(this.board, { see, place })
    return refusal
  }
}
