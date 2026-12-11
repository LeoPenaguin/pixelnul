// Real-time connection to the server (WebSocket /ws), reconnected automatically.
//   sent:     {"x","y","c"}
//   received: {"t":"q","n"} remaining quota; {"t":"b","p":[x,y,c, x,y,c, …]} batch of painted pixels
const RECONNECT_MS = 1000 // plus up to as much at random: after a server restart, clients do not all come back at once

type Message = { t: 'q'; n: number } | { t: 'b'; p: number[] }

export type LiveHandlers = {
  onOpen: () => void
  onClose: () => void
  onPixel: (x: number, y: number, c: number) => void
  onQuota: (n: number) => void
}

/** WebSocket URL of the page's server (wss over https). */
export const wsUrl = ({ protocol, host }: { protocol: string; host: string }) =>
  `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws`

export class Live {
  private ws?: WebSocket
  private stopped = false
  private retry?: ReturnType<typeof setTimeout> // the next attempt after a drop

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
      if (message.t === 'q') this.handlers.onQuota(message.n)
      else
        for (let i = 0; i < message.p.length; i += 3)
          this.handlers.onPixel(message.p[i], message.p[i + 1], message.p[i + 2])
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

  /** Sends a pixel; false if the connection is not open. */
  send(x: number, y: number, c: number): boolean {
    if (!this.open) return false
    this.ws?.send(JSON.stringify({ x, y, c }))
    return true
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
    this.ws?.close()
  }
}
