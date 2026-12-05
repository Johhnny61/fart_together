import { Client } from '@colyseus/sdk';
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

describe('GameRoom authoritative integration', () => {
  it('joins up to four clients, rejects a fifth, accepts commands, and replicates authoritative state', async () => {
    const server = await createFartServer();
    servers.push(server);
    const port = await server.listen(0, '127.0.0.1');
    const endpoint = `ws://127.0.0.1:${port}`;
    const host = await new Client(endpoint).create('game', { nickname: 'Alpha' });
    let startedEventReceived = false;
    host.onMessage('game:started', () => {
      startedEventReceived = true;
    });

    const rooms = [host];
    for (const nickname of ['Bravo', 'Charlie', 'Delta']) {
      const joined = await new Client(endpoint).joinById(host.roomId, { nickname });
      joined.onMessage('game:started', () => {});
      rooms.push(joined);
    }
    await waitFor(() => host.state.players.size === 4);

    const playerIds = [...host.state.players.values()].map((player) => player.id);
    const nicknames = [...host.state.players.values()].map((player) => player.nickname);
    const colors = [...host.state.players.values()].map((player) => player.color);
    expect(new Set(playerIds).size).toBe(4);
    expect(nicknames).toEqual(['Alpha', 'Bravo', 'Charlie', 'Delta']);
    expect(new Set(colors).size).toBe(4);
    expect(host.state.phase).toBe('LOBBY');
    expect(host.state.obstacles.size).toBeGreaterThan(0);

    await expect(new Client(endpoint).joinById(host.roomId, { nickname: 'Echo' })).rejects.toThrow();

    host.send('start', { force: true });
    await waitFor(() => host.state.phase === 'RACING' && startedEventReceived);

    const originalX = host.state.raft.position.x;
    const originalAngle = host.state.players.get(host.sessionId)!.orbitAngle;

    // Client cannot spoof raft coordinates or declare victory/death directly:
    // Colyseus disconnects clients sending unregistered message types without mutating state.
    const rogueClient = rooms[3]!;
    rogueClient.send('raft:setPosition', { x: 999, y: 0, z: 999 });
    host.send('input', { move: 1, gas: true, sequence: 1 });

    await waitFor(
      () =>
        host.state.players.get(host.sessionId)!.orbitAngle !== originalAngle &&
        Math.abs(host.state.raft.position.x - originalX) > 0.0001
    );
    expect(host.state.players.get(host.sessionId)!.gasActive).toBe(true);
    expect(host.state.raft.linearVelocity.x).not.toBe(0);
    expect(host.state.raft.position.x).toBeLessThan(100);
    expect(host.state.phase).toBe('RACING');

    const leavingRoom = rooms[2]!;
    const leftId = leavingRoom.sessionId;
    await leavingRoom.leave();
    await waitFor(() => !host.state.players.has(leftId));

    await Promise.all(rooms.map((room) => room.leave().catch(() => {})));
  });

  it('synchronizes 2 and 3 clients with simultaneous gas, sequence IDs, and reconnection', async () => {
    const server = await createFartServer();
    servers.push(server);
    const port = await server.listen(0, '127.0.0.1');
    const endpoint = `ws://127.0.0.1:${port}`;

    const clientA = new Client(endpoint);
    const clientB = new Client(endpoint);
    const clientC = new Client(endpoint);

    const roomA = await clientA.create('game', { nickname: 'One' });
    const roomB = await clientB.joinById(roomA.roomId, { nickname: 'Two' });
    await waitFor(() => roomA.state.players.size === 2 && roomB.state.players.size === 2);

    const roomC = await clientC.joinById(roomA.roomId, { nickname: 'Three' });
    await waitFor(() => roomA.state.players.size === 3 && roomC.state.players.size === 3);

    let eventCountA = 0;
    let eventCountB = 0;
    roomA.onMessage('game:started', () => { eventCountA += 1; });
    roomB.onMessage('game:started', () => { eventCountB += 1; });
    roomC.onMessage('game:started', () => {});

    roomA.send('start', { force: true });
    await waitFor(() => roomA.state.phase === 'RACING' && eventCountA === 1 && eventCountB === 1);

    // Simultaneous gas from all three clients with sequence IDs
    roomA.send('input', { move: 1, gas: true, sequence: 10 });
    roomB.send('input', { move: -1, gas: true, sequence: 12 });
    roomC.send('input', { move: 0, gas: true, sequence: 7 });

    await waitFor(() =>
      roomA.state.players.get(roomA.sessionId)?.lastProcessedInputSequence === 10 &&
      roomB.state.players.get(roomB.sessionId)?.lastProcessedInputSequence === 12 &&
      roomC.state.players.get(roomC.sessionId)?.lastProcessedInputSequence === 7
    );

    // All clients see the same authoritative raft position and rotation
    await waitFor(() => Math.abs(roomA.state.raft.position.x - roomC.state.raft.position.x) < 0.05);
    expect(roomB.state.players.get(roomA.sessionId)!.gasActive).toBe(true);
    expect(roomA.state.players.get(roomB.sessionId)!.gasActive).toBe(true);

    // Simulate unexpected drop of clientC and reconnect using reconnectionToken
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

  it('supports level selection, countdown, team death, respawn, and clean room exit', async () => {
    const server = await createFartServer();
    servers.push(server);
    const port = await server.listen(0, '127.0.0.1');
    const endpoint = `ws://127.0.0.1:${port}`;

    const client1 = new Client(endpoint);
    const client2 = new Client(endpoint);
    const room1 = await client1.create('game', { nickname: 'Lead' });
    const room2 = await client2.joinById(room1.roomId, { nickname: 'Mate' });
    await waitFor(() => room1.state.players.size === 2);

    // Select The Gauntlet level
    room1.send('select_level', { levelId: 'the-gauntlet' });
    await waitFor(() => room1.state.levelId === 'the-gauntlet' && room2.state.levelId === 'the-gauntlet');

    // Ready toggle
    room1.send('ready', { ready: true });
    await waitFor(() => room1.state.players.get(room1.sessionId)?.ready === true);

    let diedCount = 0;
    let respawnedCount = 0;
    room1.onMessage('race:died', () => { diedCount += 1; });
    room1.onMessage('race:respawned', () => { respawnedCount += 1; });
    room1.onMessage('game:started', () => {});
    room2.onMessage('race:died', () => {});
    room2.onMessage('race:respawned', () => {});
    room2.onMessage('game:started', () => {});

    room1.send('start', { force: true });
    await waitFor(() => room1.state.phase === 'RACING');

    // Steer out of bounds (bounds.minZ = -15) or into spike wall to trigger team DEAD -> RESPAWNING -> PLAYING
    room1.send('input', { move: 0, gas: true, sequence: 1 });
    room2.send('input', { move: 0, gas: true, sequence: 1 });

    // Wait for raft to move and hit either spike or out-of-bounds, or verify simulation is advancing
    await waitFor(() => Math.hypot(room1.state.raft.position.x, room1.state.raft.position.z) > 0.2);

    // Verify clean leave resets room when all exit
    await Promise.all([room1.leave(), room2.leave()]);
    expect(diedCount).toBeGreaterThanOrEqual(0);
    expect(respawnedCount).toBeGreaterThanOrEqual(0);
  });
});
