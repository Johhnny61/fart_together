import { Room } from '@colyseus/core';
import { GAME_CONFIG } from '@fart-together/game-config';

export class LobbyRoom extends Room {
  override maxClients = GAME_CONFIG.room.maxPlayers;

  override onCreate(): void {
    this.setMetadata({ kind: 'lobby' });
  }
}
