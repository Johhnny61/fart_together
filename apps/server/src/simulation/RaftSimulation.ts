import RAPIER from '@dimforge/rapier3d-compat';
import { GAME_CONFIG } from '@fart-together/game-config';
import { radialGasReaction, type ObstacleConfig, type PlayerInputCommand } from '@fart-together/shared';
import { createServerObstacle, type ServerObstacle } from '../obstacles/ServerObstacles.js';

export interface SimulationPlayer {
  id: string;
  orbitAngle: number;
  input: PlayerInputCommand;
}

export interface SimulationStepResult {
  lethalObstacleId?: string;
}

export class RaftSimulation {
  readonly world: RAPIER.World;
  readonly body: RAPIER.RigidBody;
  readonly collider: RAPIER.Collider;
  obstacles: ServerObstacle[];
  private elapsedSeconds = 0;
  private disposed = false;

  constructor(
    obstacleConfigs: readonly ObstacleConfig[] = GAME_CONFIG.race.obstacles,
    startPosition: { x: number; y: number; z: number } = { x: 0, y: 0.78, z: 0 }
  ) {
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.world.timestep = GAME_CONFIG.simulation.fixedTimeStepSeconds;
    this.body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(startPosition.x, startPosition.y, startPosition.z)
        .enabledTranslations(true, false, true)
        .enabledRotations(false, true, false)
        .setLinearDamping(GAME_CONFIG.raft.linearDamping)
        .setAngularDamping(GAME_CONFIG.raft.angularDamping)
        .setAdditionalMass(GAME_CONFIG.raft.mass)
    );
    this.collider = this.world.createCollider(
      RAPIER.ColliderDesc.cylinder(GAME_CONFIG.raft.height / 2, GAME_CONFIG.raft.radius)
        .setFriction(GAME_CONFIG.raft.friction)
        .setRestitution(GAME_CONFIG.raft.restitution),
      this.body
    );
    this.obstacles = obstacleConfigs.map((config) => createServerObstacle(config, this.world));
  }

  step(players: Iterable<SimulationPlayer>): SimulationStepResult {
    if (this.disposed) return {};
    const dt = GAME_CONFIG.simulation.fixedTimeStepSeconds;
    this.elapsedSeconds += dt;

    for (const player of players) {
      if (!player.input.gas) continue;
      const reaction = radialGasReaction(player.orbitAngle);
      const magnitude = GAME_CONFIG.gas.impulsePerSecond * dt;
      const localPoint = {
        x: Math.cos(player.orbitAngle) * GAME_CONFIG.character.seatRadius,
        y: 0,
        z: Math.sin(player.orbitAngle) * GAME_CONFIG.character.seatRadius
      };
      const rotation = this.body.rotation();
      const position = this.body.translation();
      const impulse = rotate(reaction.x * magnitude, reaction.y, reaction.z * magnitude, rotation);
      const offset = rotate(localPoint.x, localPoint.y, localPoint.z, rotation);
      this.body.applyImpulseAtPoint(
        impulse,
        { x: position.x + offset.x, y: position.y + offset.y, z: position.z + offset.z },
        true
      );
    }

    let lethalObstacleId: string | undefined;
    for (const obstacle of this.obstacles) {
      const result = obstacle.update(this.elapsedSeconds, dt, this.body, GAME_CONFIG.raft.radius);
      if (result.lethalHit && !lethalObstacleId) {
        lethalObstacleId = obstacle.id;
      }
    }

    this.world.step();
    this.limitVelocity(this.body.linvel(), GAME_CONFIG.raft.maxLinearSpeed, (velocity) =>
      this.body.setLinvel(velocity, true)
    );
    this.limitVelocity(this.body.angvel(), GAME_CONFIG.raft.maxAngularSpeed, (velocity) =>
      this.body.setAngvel(velocity, true)
    );
    return { lethalObstacleId };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const obstacle of this.obstacles) {
      obstacle.dispose();
    }
    this.world.free();
  }

  reloadObstacles(
    obstacleConfigs: readonly ObstacleConfig[],
    startPosition: { x: number; y: number; z: number }
  ): void {
    if (this.disposed) return;
    for (const obstacle of this.obstacles) {
      obstacle.dispose();
    }
    this.elapsedSeconds = 0;
    this.reset(startPosition);
    this.obstacles = obstacleConfigs.map((config) => createServerObstacle(config, this.world));
  }

  reset(position: { x: number; y: number; z: number }): void {
    if (this.disposed) return;
    this.body.setTranslation(position, true);
    this.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  private limitVelocity(
    velocity: { x: number; y: number; z: number },
    maximum: number,
    write: (velocity: { x: number; y: number; z: number }) => void
  ): void {
    const length = Math.hypot(velocity.x, velocity.y, velocity.z);
    if (length <= maximum) return;
    const scale = maximum / length;
    write({ x: velocity.x * scale, y: velocity.y * scale, z: velocity.z * scale });
  }
}

function rotate(x: number, y: number, z: number, quaternion: { x: number; y: number; z: number; w: number }) {
  const ix = quaternion.w * x + quaternion.y * z - quaternion.z * y;
  const iy = quaternion.w * y + quaternion.z * x - quaternion.x * z;
  const iz = quaternion.w * z + quaternion.x * y - quaternion.y * x;
  const iw = -quaternion.x * x - quaternion.y * y - quaternion.z * z;
  return {
    x: ix * quaternion.w + iw * -quaternion.x + iy * -quaternion.z - iz * -quaternion.y,
    y: iy * quaternion.w + iw * -quaternion.y + iz * -quaternion.x - ix * -quaternion.z,
    z: iz * quaternion.w + iw * -quaternion.z + ix * -quaternion.y - iy * -quaternion.x
  };
}
