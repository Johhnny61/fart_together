export interface ControlConfig {
  fixedTimeStep: number;
  orbitSpeedRadiansPerSecond: number;
  gasImpulsePerSecond: number;
  maxLinearSpeed: number;
  maxAngularSpeed: number;
}

export const DEFAULT_CONTROL_CONFIG: Readonly<ControlConfig> = {
  fixedTimeStep: 1 / 60,
  orbitSpeedRadiansPerSecond: 1.85,
  gasImpulsePerSecond: 32,
  maxLinearSpeed: 5.2,
  maxAngularSpeed: 2.9
};
