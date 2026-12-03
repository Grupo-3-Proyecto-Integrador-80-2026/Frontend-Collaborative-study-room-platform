/** Dos canales negociados una vez: encender un dispositivo después solo sustituye su pista. */
export class PeerMedia {
  readonly connection: RTCPeerConnection;
  private pendingIce: RTCIceCandidateInit[] = [];
  private work: Promise<void> = Promise.resolve();
  private closed = false;
  private local: MediaStream;
  private send: (event: string, data: object) => void;
  private failed: () => void;

  constructor(iceServers: RTCIceServer[], local: MediaStream,
    send: (event: string, data: object) => void,
    received: (stream: MediaStream) => void, failed: () => void) {
    this.local = local;
    this.send = send;
    this.failed = failed;
    this.connection = new RTCPeerConnection({ iceServers });
    const remote = new MediaStream();
    this.connection.ontrack = ({ track }) => {
      remote.addTrack(track);
      received(remote);
    };
    this.connection.onicecandidate = ({ candidate }) => {
      if (candidate) this.send('webrtc:ice-candidate', { candidate: candidate.toJSON() });
    };
    this.connection.onconnectionstatechange = () => {
      if (this.connection.connectionState === 'failed') this.failed();
    };
  }

  private enqueue(action: () => Promise<void>) {
    this.work = this.work.then(async () => {
      if (!this.closed) await action();
    }).catch(() => { if (!this.closed) this.failed(); });
  }

  offer() {
    this.enqueue(async () => {
      for (const kind of ['audio', 'video']) this.connection.addTransceiver(kind, { direction: 'sendrecv' });
      await this.syncTracks();
      await this.describe(await this.connection.createOffer());
    });
  }

  description(sdp: RTCSessionDescriptionInit) {
    this.enqueue(async () => {
      await this.connection.setRemoteDescription(sdp);
      for (const candidate of this.pendingIce) await this.connection.addIceCandidate(candidate);
      this.pendingIce = [];
      if (sdp.type === 'offer') {
        for (const channel of this.connection.getTransceivers()) channel.direction = 'sendrecv';
        await this.syncTracks();
        await this.describe(await this.connection.createAnswer());
      }
    });
  }

  candidate(candidate: RTCIceCandidateInit) {
    this.enqueue(async () => {
      if (this.connection.remoteDescription) await this.connection.addIceCandidate(candidate);
      else this.pendingIce.push(candidate);
    });
  }

  private async describe(sdp: RTCSessionDescriptionInit) {
    await this.connection.setLocalDescription(sdp);
    if (!this.closed) this.send(`webrtc:${sdp.type}`, { sdp });
  }

  tracksChanged() { this.enqueue(() => this.syncTracks()); }

  private async syncTracks() {
    for (const { sender, receiver } of this.connection.getTransceivers()) {
      const track = this.local.getTracks().find(item => item.kind === receiver.track.kind) ?? null;
      if (track !== sender.track) await sender.replaceTrack(track);
    }
  }

  close() {
    this.closed = true;
    this.connection.ontrack = this.connection.onicecandidate = this.connection.onconnectionstatechange = null;
    this.connection.close();
  }
}
