import { Client } from '@colyseus/sdk';
import { CLIENT_MESSAGE, SERVER_EVENT } from '@fart-together/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { createFartServer, type FartServer } from '../server.js';

const servers: FartServer[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.stop()));
});

function waitFor(predicate: () => boolean, timeoutMs = 2500): Promise<void> {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;
    const interval = setInterval(() => {
      if (predicate()) {
        clearInterval(interval);
        resolve();
      } else if (Date.now() >= deadline) {
        clearInterval(interval);
        reject(new Error('Timed out waiting for authoritative state patch.'));
      }
    }, 20);
  });
}

describe('GameRoom signaling, lobby, and relay integration', () => {
  it('joins up to four clients, rejects a fifth, supports side/color selection, and migrates host on leave', async () => {
    const server = await createFartServer();
    servers.push(server);
    const port = await server.listen(0, '127.0.0.1');
    const endpoint = `ws://127.0.0.1:${port}`;
    const host = await new Client(endpoint).create('game', { nickname: 'Alpha' });

    const rooms = [host];
    for (const nickname of ['Bravo', 'Charlie', 'Delta']) {
      const joined = await new Client(endpoint).joinById(host.roomId, { nickname });
      rooms.push(joined);
    }
    await waitFor(() => host.state.players.size === 4);

    expect(host.state.hostId).toBe(host.sessionId);
    const colors = [...host.state.players.values()].map((player) => player.color);
    expect(new Set(colors).size).toBe(4);
    expect(host.state.phase).toBe('LOBBY');

    await expect(new Client(endpoint).joinById(host.roomId, { nickname: 'Echo' })).rejects.toThrow();

    // Select startSide and hippoColor in lobby
    host.send(CLIENT_MESSAGE.selectSide, { startSide: 'front' });
    host.send(CLIENT_MESSAGE.selectColor, { color: 'purple' });
    await waitFor(
      () =>
        host.state.players.get(host.sessionId)?.startSide === 'front' &&
        host.state.players.get(host.sessionId)?.color === 'purple'
    );

    // Host migration when host leaves
    const secondRoom = rooms[1]!;
    await host.leave();
    await waitFor(() => secondRoom.state.hostId === secondRoom.sessionId);

    await Promise.all(rooms.slice(1).map((room) => room.leave().catch(() => {})));
  });

  it('relays WebRTC signaling, fallback inputs/snapshots, and supports reconnection', async () => {
    const server = await createFartServer();
    servers.push(server);
    const port = await server.listen(0, '127.0.0.1');
    const endpoint = `ws://127.0.0.1:${port}`;

    const clientA = new Client(endpoint);
    const clientB = new Client(endpoint);
    const clientC = new Client(endpoint);

    const roomA = await clientA.create('game', { nickname: 'One' });
    const roomB = await clientB.joinById(roomA.roomId, { nickname: 'Two' });
    const roomC = await clientC.joinById(roomA.roomId, { nickname: 'Three' });
    await waitFor(() => roomA.state.players.size === 3 && roomC.state.players.size === 3);

    // WebRTC offer/answer relay
    let receivedOfferFrom = '';
    let receivedAnswerFrom = '';
    roomB.onMessage(SERVER_EVENT.webrtcOffer, (payload: { fromId?: string }) => {
      receivedOfferFrom = payload.fromId ?? '';
    });
    roomA.onMessage(SERVER_EVENT.webrtcAnswer, (payload: { fromId?: string }) => {
      receivedAnswerFrom = payload.fromId ?? '';
    });
    roomA.send(CLIENT_MESSAGE.webrtcOffer, { targetId: roomB.sessionId, sdp: { type: 'offer', sdp: 'v=0' } });
    await waitFor(() => receivedOfferFrom === roomA.sessionId);
    roomB.send(CLIENT_MESSAGE.webrtcAnswer, { targetId: roomA.sessionId, sdp: { type: 'answer', sdp: 'v=0' } });
    await waitFor(() => receivedAnswerFrom === roomB.sessionId);

    // Start race before relaying snapshots
    roomA.onMessage(SERVER_EVENT.started, () => {});
    roomB.onMessage(SERVER_EVENT.started, () => {});
    roomC.onMessage(SERVER_EVENT.started, () => {});
    roomC.onMessage(SERVER_EVENT.relaySnapshot, () => {});
    roomA.send(CLIENT_MESSAGE.start, { force: true });
    await waitFor(() => roomA.state.phase === 'RACING');

    // Relay fallback: Guest B -> Host A input, Host A -> Guest B/C snapshot
    let hostReceivedInputSeq = 0;
    let guestReceivedSnapshotTick = 0;
    roomA.onMessage(SERVER_EVENT.relayInput, (payload: { fromId?: string; command?: { sequence?: number } }) => {
      if (payload.fromId === roomB.sessionId) {
        hostReceivedInputSeq = payload.command?.sequence ?? 0;
      }
    });
    roomB.onMessage(SERVER_EVENT.relaySnapshot, (snapshot: { tick?: number }) => {
      guestReceivedSnapshotTick = snapshot.tick ?? 0;
    });

    roomB.send(CLIENT_MESSAGE.relayInput, { move: 1, gas: true, sequence: 42 });
    await waitFor(() => hostReceivedInputSeq === 42);

    roomA.send(CLIENT_MESSAGE.relaySnapshot, {
      tick: 77,
      phase: 'RACING',
      levelId: 'canyon-start',
      checkpointIndex: 1,
      levelElapsedMs: 1500,
      totalCampaignMs: 1500,
      countdownRemainingMs: 0,
      nextLevelCountdownMs: 0,
      raftHealth: 4,
      maxRaftHealth: 4,
      deathCount: 0,
      raft: { position: { x: 10, y: 20, z: 0 }, linearVelocity: { x: 2, y: 0, z: 0 }, rotationY: 0, angularVelocityY: 0 },
      players: [],
      obstacles: []
    });
    await waitFor(() => guestReceivedSnapshotTick === 77 && roomA.state.tick === 77);

    // Reconnection
    const tokenC = roomC.reconnectionToken;
    await roomC.leave(false);
    await waitFor(() => roomA.state.players.get(roomC.sessionId)?.status === 'disconnected');

    const reconnectedC = await clientC.reconnect(tokenC);
    await waitFor(() => roomA.state.players.get(reconnectedC.sessionId)?.status === 'connected');

    await Promise.all([
      roomA.leave().catch(() => {}),
      roomB.leave().catch(() => {}),
      reconnectedC.leave().catch(() => {})
    ]);
  });

  it('supports level selection, ready toggle, and race start', async () => {
    const server = await createFartServer();
    servers.push(server);
    const port = await server.listen(0, '127.0.0.1');
    const endpoint = `ws://127.0.0.1:${port}`;

    const client1 = new Client(endpoint);
    const client2 = new Client(endpoint);
    const room1 = await client1.create('game', { nickname: 'Lead' });
    const room2 = await client2.joinById(room1.roomId, { nickname: 'Mate' });
    await waitFor(() => room1.state.players.size === 2);

    room1.send(CLIENT_MESSAGE.selectLevel, { levelId: 'the-gauntlet' });
    await waitFor(() => room1.state.levelId === 'the-gauntlet' && room2.state.levelId === 'the-gauntlet');

    room1.send(CLIENT_MESSAGE.ready, { ready: true });
    await waitFor(() => room1.state.players.get(room1.sessionId)?.ready === true);

    let started = false;
    room1.onMessage(SERVER_EVENT.started, () => { started = true; });
    room2.onMessage(SERVER_EVENT.started, () => {});
    room1.send(CLIENT_MESSAGE.start, { force: true });
    await waitFor(() => room1.state.phase === 'RACING' && started);

    await Promise.all([room1.leave(), room2.leave()]);
  });

  it('handles 2-player lobby -> start -> player leave -> rejoin without ghosts -> lobby exit', async () => {
    const server = await createFartServer();
    servers.push(server);
    const port = await server.listen(0, '127.0.0.1');
    const endpoint = `ws://127.0.0.1:${port}`;

    const client1 = new Client(endpoint);
    const client2 = new Client(endpoint);
    const room1 = await client1.create('game', { nickname: 'Host', clientId: 'tab-1' });
    const room2 = await client2.joinById(room1.roomId, { nickname: 'Guest', clientId: 'tab-2' });
    await waitFor(() => room1.state.players.size === 2 && room2.state.players.size === 2);

    // Start match
    room1.onMessage(SERVER_EVENT.started, () => {});
    room2.onMessage(SERVER_EVENT.started, () => {});
    room1.send(CLIENT_MESSAGE.start, { force: true });
    await waitFor(() => room1.state.phase === 'RACING');

    // Guest leaves cleanly -> immediately removed, no ghost
    const oldGuestId = room2.sessionId;
    await room2.leave(true);
    await waitFor(() => room1.state.players.size === 1 && !room1.state.players.has(oldGuestId));

    // Guest rejoins with same clientId -> still only 2 players, no duplicate ghost
    const room2Rejoined = await client2.joinById(room1.roomId, { nickname: 'Guest', clientId: 'tab-2' });
    await waitFor(() => room1.state.players.size === 2 && room2Rejoined.state.players.size === 2);

    // Both leave
    await room2Rejoined.leave(true);
    await waitFor(() => room1.state.players.size === 1);
    await room1.leave(true);
  });
});
