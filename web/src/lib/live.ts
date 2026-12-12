// Real-time connection to the server (WebSocket /ws), reconnected automatically.
//   sent:     {"x","y","c"}
//   received: {"t":"b","p":[x,y,c, x,y,c, …]} batch of painted pixels; painting faster than a human closes it
// There is no acknowledgement: a pixel sent is painted unless it is refused, and the server refuses silently (rights,
// storage error). So a pixel sent but not broadcast back within ECHO_MS counts as refused.
const RECONNECT_MS = 1000 // plus up to as much at random: after a server restart, clients do not all come back at once
const ECHO_MS = 3000 // the server broadcasts every 100 ms: a pixel still not back by then was refused

type Message = { t: 'b'; p: number[] }

export type LiveHandlers = {
  onOpen: () => void
  onClose: () => void
  onPixel: (x: number, y: number, c: number) => void
  onRefused: (x: number, y: number) => void // a pixel sent never came back: what it covers is to be shown again
}

/** WebSocket URL of the page's server (wss over https). */
export const wsUrl = ({ protocol, host }: { protocol: string; host: string }) =>
  `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws`

export class Live {
  private ws?: WebSocket
  private stopped = false
  private retry?: ReturnType<typeof setTimeout> // the next attempt after a drop
  private unconfirmed = new Map<string, ReturnType<typeof setTimeout>>() // pixels sent, waiting for their echo

  constructor(private handlers: LiveHandlers) {}

  get open() {
    return this.ws?.readyState === WebSocket.OPEN
  }

  connect() {
    const ws = new WebSocket(wsUrl(location))
    this.ws = ws
    ws.onopen = () => {
      this.handlers.onOpen()
    }
    ws.onmessage = (event: MessageEvent<string>) => {
      const message = JSON.parse(event.data) as Message
      for (let i = 0; i < message.p.length; i += 3) {
        const [x, y] = [message.p[i], message.p[i + 1]]
        this.settle(x, y) // ours, or someone else's painted over it: either way the pixel shown is now the server's
        this.handlers.onPixel(x, y, message.p[i + 2])
      }
    }
    ws.onclose = () => {
      if (this.stopped) return
      // Before the handler: it may close or reconnect, which cancels this attempt.
      this.retry = setTimeout(
        () => {
          this.connect()
        },
        RECONNECT_MS * (1 + Math.random()),
      )
      this.handlers.onClose()
    }
  }

  /** Sends a pixel; false if the connection is not open. onRefused follows if it is not broadcast back. */
  send(x: number, y: number, c: number): boolean {
    if (!this.open) return false
    this.ws?.send(JSON.stringify({ x, y, c }))
    const key = this.settle(x, y) // sent again: waits from now
    this.unconfirmed.set(
      key,
      setTimeout(() => {
        this.unconfirmed.delete(key)
        this.handlers.onRefused(x, y)
      }, ECHO_MS),
    )
    return true
  }

  /** Stops waiting for pixel (x, y)'s echo; returns its key. */
  private settle(x: number, y: number) {
    const key = `${String(x)}:${String(y)}`
    clearTimeout(this.unconfirmed.get(key))
    this.unconfirmed.delete(key)
    return key
  }

  /** Opens a new connection without signalling a disconnection: the server reads the account
   *  when a connection opens, so this follows a sign-in, a pseudo or a sign-out. */
  reconnect() {
    clearTimeout(this.retry)
    const old = this.ws
    if (old) {
      old.onclose = null
      old.close()
    }
    this.connect()
  }

  close() {
    this.stopped = true
    clearTimeout(this.retry)
    for (const timer of this.unconfirmed.values()) clearTimeout(timer)
    this.ws?.close()
  }
}
