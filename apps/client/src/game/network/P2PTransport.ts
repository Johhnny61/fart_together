import type { NetworkWorldSnapshot, PlayerInputCommand } from '@fart-together/shared';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

const P2P_CONNECT_TIMEOUT_MS = 3000;

export interface P2PSignalSender {
  sendOffer(targetId: string, sdp: RTCSessionDescriptionInit): void;
  sendAnswer(targetId: string, sdp: RTCSessionDescriptionInit): void;
  sendIce(targetId: string, candidate: RTCIceCandidateInit): void;
}

export interface P2PTransportCallbacks {
  onSnapshot?: (snapshot: NetworkWorldSnapshot) => void;
  onRemoteInput?: (fromId: string, command: PlayerInputCommand) => void;
  onEvent?: (type: string, payload: unknown) => void;
  onPong?: (sentAt: number) => void;
  onTransportStateChange?: () => void;
}

interface PeerEntry {
  peerId: string;
  pc: RTCPeerConnection;
  stateChannel?: RTCDataChannel;
  eventsChannel?: RTCDataChannel;
  fallbackToRelay: boolean;
  timeoutTimer?: ReturnType<typeof setTimeout>;
}

export class P2PTransport {
  private readonly peers = new Map<string, PeerEntry>();
  private disposed = false;

  constructor(
    private readonly signalSender: P2PSignalSender,
    private readonly callbacks: P2PTransportCallbacks = {}
  ) {}

  get supported(): boolean {
    return typeof RTCPeerConnection !== 'undefined';
  }

  isPeerP2PReady(peerId: string): boolean {
    const entry = this.peers.get(peerId);
    if (!entry || entry.fallbackToRelay) return false;
    return (
      entry.stateChannel?.readyState === 'open' &&
      entry.eventsChannel?.readyState === 'open'
    );
  }

  getTransportMode(isHost: boolean, hostId: string | undefined, peerIds: readonly string[]): 'local' | 'p2p' | 'relay' {
    if (isHost) {
      const others = peerIds.filter((id) => id !== hostId);
      if (others.length === 0) return 'local';
      return others.some((id) => this.isPeerP2PReady(id)) ? 'p2p' : 'relay';
    }
    if (!hostId) return 'relay';
    return this.isPeerP2PReady(hostId) ? 'p2p' : 'relay';
  }

  /** Host calls this when room players change to initiate offers to new Guests. */
  syncHostPeers(selfId: string, remotePeerIds: readonly string[]): void {
    if (this.disposed) return;
    const active = new Set(remotePeerIds.filter((id) => id !== selfId));

    for (const peerId of [...this.peers.keys()]) {
      if (!active.has(peerId)) {
        this.closePeer(peerId);
      }
    }

    if (!this.supported) return;

    for (const peerId of active) {
      if (!this.peers.has(peerId)) {
        void this.initiateOffer(peerId);
      }
    }
  }

  /** Guest calls this to clean up old host peer connections on host migration. */
  keepOnlyPeer(peerId: string | undefined): void {
    for (const id of [...this.peers.keys()]) {
      if (id !== peerId) {
        this.closePeer(id);
      }
    }
  }

  async handleOffer(fromId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    if (this.disposed || !this.supported) return;
    this.closePeer(fromId);

    const entry = this.createPeerEntry(fromId);
    entry.pc.ondatachannel = (event) => {
      this.attachChannel(entry, event.channel);
    };

    try {
      await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      this.signalSender.sendAnswer(fromId, answer);
    } catch {
      this.markRelayFallback(entry);
    }
  }

  async handleAnswer(fromId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    const entry = this.peers.get(fromId);
    if (!entry || this.disposed) return;
    try {
      await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    } catch {
      this.markRelayFallback(entry);
    }
  }

  async handleIce(fromId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const entry = this.peers.get(fromId);
    if (!entry || this.disposed) return;
    try {
      await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {
      // Ignore stale ICE candidates
    }
  }

  /** Sends snapshot to P2P-ready guests; returns true if at least one peer needs Relay. */
  broadcastState(snapshot: NetworkWorldSnapshot, targetPeerIds: readonly string[]): boolean {
    let needsRelay = false;
    let serialized: string | undefined;

    for (const peerId of targetPeerIds) {
      const entry = this.peers.get(peerId);
      if (entry && !entry.fallbackToRelay && entry.stateChannel?.readyState === 'open') {
        try {
          serialized ??= JSON.stringify(snapshot);
          entry.stateChannel.send(serialized);
          continue;
        } catch {
          // Fall through to relay
        }
      }
      needsRelay = true;
    }

    return needsRelay;
  }

  /** Sends reliable event to P2P-ready guests; returns true if any peer needs Relay. */
  broadcastEvent(type: string, payload: unknown, targetPeerIds: readonly string[]): boolean {
    let needsRelay = false;
    const packet = JSON.stringify({ kind: 'event', type, payload });

    for (const peerId of targetPeerIds) {
      const entry = this.peers.get(peerId);
      if (entry && !entry.fallbackToRelay && entry.eventsChannel?.readyState === 'open') {
        try {
          entry.eventsChannel.send(packet);
          continue;
        } catch {
          // Fall through to relay
        }
      }
      needsRelay = true;
    }

    return needsRelay;
  }

  sendInputToHost(hostId: string, command: PlayerInputCommand): boolean {
    const entry = this.peers.get(hostId);
    if (!entry || entry.fallbackToRelay || entry.eventsChannel?.readyState !== 'open') {
      return false;
    }
    try {
      entry.eventsChannel.send(JSON.stringify({ kind: 'input', command }));
      return true;
    } catch {
      return false;
    }
  }

  sendPingToHost(hostId: string, sentAt: number): boolean {
    const entry = this.peers.get(hostId);
    if (!entry || entry.fallbackToRelay || entry.eventsChannel?.readyState !== 'open') {
      return false;
    }
    try {
      entry.eventsChannel.send(JSON.stringify({ kind: 'ping', sentAt }));
      return true;
    } catch {
      return false;
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const peerId of [...this.peers.keys()]) {
      this.closePeer(peerId);
    }
  }

  private async initiateOffer(peerId: string): Promise<void> {
    console.info('[P2P] Initiating WebRTC offer to peer', peerId);
    const entry = this.createPeerEntry(peerId);

    const stateChannel = entry.pc.createDataChannel('state-unreliable', {
      ordered: false,
      maxRetransmits: 0
    });
    const eventsChannel = entry.pc.createDataChannel('events-reliable', {
      ordered: true
    });
    this.attachChannel(entry, stateChannel);
    this.attachChannel(entry, eventsChannel);

    try {
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      this.signalSender.sendOffer(peerId, offer);
    } catch {
      this.markRelayFallback(entry);
    }
  }

  private createPeerEntry(peerId: string): PeerEntry {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const entry: PeerEntry = {
      peerId,
      pc,
      fallbackToRelay: false
    };
    this.peers.set(peerId, entry);

    entry.timeoutTimer = setTimeout(() => {
      if (!this.isPeerP2PReady(peerId)) {
        this.markRelayFallback(entry);
      }
    }, P2P_CONNECT_TIMEOUT_MS);

    pc.onicecandidate = (event) => {
      if (event.candidate && !this.disposed) {
        this.signalSender.sendIce(peerId, event.candidate.toJSON());
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.markRelayFallback(entry);
      }
    };

    return entry;
  }

  private attachChannel(entry: PeerEntry, channel: RTCDataChannel): void {
    if (channel.label === 'state-unreliable') {
      entry.stateChannel = channel;
      channel.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const snapshot = JSON.parse(event.data) as NetworkWorldSnapshot;
          this.callbacks.onSnapshot?.(snapshot);
        } catch {
          // Ignore malformed packet
        }
      };
    } else if (channel.label === 'events-reliable') {
      entry.eventsChannel = channel;
      channel.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const msg = JSON.parse(event.data) as {
            kind?: string;
            command?: PlayerInputCommand;
            type?: string;
            payload?: unknown;
            sentAt?: number;
          };
          if (msg.kind === 'input' && msg.command) {
            this.callbacks.onRemoteInput?.(entry.peerId, msg.command);
          } else if (msg.kind === 'event' && msg.type) {
            this.callbacks.onEvent?.(msg.type, msg.payload);
          } else if (msg.kind === 'ping' && typeof msg.sentAt === 'number') {
            if (channel.readyState === 'open') {
              channel.send(JSON.stringify({ kind: 'pong', sentAt: msg.sentAt }));
            }
          } else if (msg.kind === 'pong' && typeof msg.sentAt === 'number') {
            this.callbacks.onPong?.(msg.sentAt);
          }
        } catch {
          // Ignore malformed packet
        }
      };
    }

    channel.onopen = () => {
      if (this.isPeerP2PReady(entry.peerId)) {
        console.info('[P2P] DataChannels open (P2P active) with peer', entry.peerId);
        this.clearEntryTimeout(entry);
        entry.fallbackToRelay = false;
        this.callbacks.onTransportStateChange?.();
      }
    };

    channel.onclose = () => {
      this.markRelayFallback(entry);
    };
  }

  private markRelayFallback(entry: PeerEntry): void {
    this.clearEntryTimeout(entry);
    if (!entry.fallbackToRelay) {
      console.warn('[P2P] Falling back to Colyseus Relay for peer', entry.peerId);
      entry.fallbackToRelay = true;
      this.callbacks.onTransportStateChange?.();
    }
  }

  private clearEntryTimeout(entry: PeerEntry): void {
    if (entry.timeoutTimer !== undefined) {
      clearTimeout(entry.timeoutTimer);
      entry.timeoutTimer = undefined;
    }
  }

  private closePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.clearEntryTimeout(entry);
    try {
      entry.stateChannel?.close();
      entry.eventsChannel?.close();
      entry.pc.close();
    } catch {
      // Ignore close errors
    }
    this.peers.delete(peerId);
  }
}
