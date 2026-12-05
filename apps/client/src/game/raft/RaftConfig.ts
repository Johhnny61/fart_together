export interface RaftVector3 {
  x: number;
  y: number;
  z: number;
}

export interface RaftConfig {
  radius: number;
  hullHeight: number;
  tubeThickness: number;
  mass: number;
  linearDamping: number;
  angularDamping: number;
  maxLinearSpeed: number;
  maxAngularSpeed: number;
  initialPosition: RaftVector3;
  initialRotation: { x: number; y: number; z: number; w: number };
}

/** Shared visual and physical dimensions for the raft. Units are metres. */
export const DEFAULT_RAFT_CONFIG: Readonly<RaftConfig> = {
  radius: 1.5,
  hullHeight: 0.34,
  tubeThickness: 0.38,
  mass: 18,
  linearDamping: 0.35,
  angularDamping: 0.6,
  maxLinearSpeed: 5.2,
  maxAngularSpeed: 2.9,
  initialPosition: { x: 0, y: 0.78, z: 0 },
  initialRotation: { x: 0, y: 0, z: 0, w: 1 }
};
