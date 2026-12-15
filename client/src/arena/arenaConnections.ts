import { Connection, ConnectionState } from "../../../shared/net/connection.ts";

/**
 * Game connection over a WebRTC data channel (guest -> host).
 * Same interface as the WebsocketConnection used for dedicated servers,
 * so the game client doesn't need to know it's playing peer to peer.
 */
export class RtcConnection extends Connection {
    private _closed = false;
    private _closeReason = "";

    get state(): ConnectionState {
        if (this._closed) return ConnectionState.Closed;
        switch (this.channel.readyState) {
            case "connecting":
                return ConnectionState.Connecting;
            case "open":
                return ConnectionState.Open;
            case "closing":
                return ConnectionState.Closing;
            default:
                return ConnectionState.Closed;
        }
    }

    get bufferedAmount(): number {
        return this.channel.bufferedAmount;
    }

    constructor(readonly channel: RTCDataChannel) {
        super();
        channel.binaryType = "arraybuffer";

        const fireOpen = () => this.onOpen();
        if (channel.readyState === "open") {
            setTimeout(fireOpen, 0);
        } else {
            channel.onopen = fireOpen;
        }

        channel.onmessage = (e) => {
            if (typeof e.data === "string") {
                // the host sends the close reason as text right before closing
                this._closeReason = e.data;
                return;
            }
            this.onMessage(e.data as ArrayBuffer);
        };
        channel.onclose = () => {
            this._closed = true;
            this.onClose(this._closeReason ? 3000 : 1000, this._closeReason);
        };
        channel.onerror = () => {
            this.onError();
        };
    }

    send(data: BufferSource) {
        if (this.channel.readyState !== "open") return;
        this.channel.send(data as ArrayBuffer);
    }

    close(_reason?: string): void {
        this._closed = true;
        this.channel.close();
    }
}

/**
 * Connection used by the host's own game client, talks directly to the host worker
 * through the arena session (no network involved).
 */
export class LocalConnection extends Connection {
    private _state = ConnectionState.Connecting;

    get state(): ConnectionState {
        return this._state;
    }

    get bufferedAmount(): number {
        return 0;
    }

    constructor(
        private readonly _send: (data: ArrayBuffer) => void,
        private readonly _onLocalClose: () => void,
    ) {
        super();
        setTimeout(() => {
            if (this._state !== ConnectionState.Connecting) return;
            this._state = ConnectionState.Open;
            this.onOpen();
        }, 0);
    }

    /** Called by the session when the host worker sends data to this client */
    receive(data: ArrayBuffer) {
        if (this._state !== ConnectionState.Open) return;
        this.onMessage(data);
    }

    /** Called by the session when the host worker closes this client */
    remoteClose(reason?: string) {
        if (this._state === ConnectionState.Closed) return;
        this._state = ConnectionState.Closed;
        this.onClose(reason ? 3000 : 1000, reason ?? "");
    }

    send(data: BufferSource) {
        if (this._state !== ConnectionState.Open) return;
        let buf: ArrayBuffer;
        if (data instanceof ArrayBuffer) {
            buf = data.slice(0);
        } else {
            const view = data as ArrayBufferView;
            buf = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
        }
        this._send(buf);
    }

    close(_reason?: string): void {
        if (this._state === ConnectionState.Closed) return;
        this._state = ConnectionState.Closed;
        this._onLocalClose();
    }
}
