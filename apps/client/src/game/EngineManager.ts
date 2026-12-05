import { Engine } from '@babylonjs/core';

export class EngineManager {
  private readonly engine: Engine;
  private resizeObserver?: ResizeObserver;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true, {
      adaptToDeviceRatio: true,
      antialias: true,
      preserveDrawingBuffer: false,
      stencil: true
    });
    this.engine.setHardwareScalingLevel(
      Math.min(window.devicePixelRatio, 2) / window.devicePixelRatio
    );
  }

  get instance(): Engine {
    return this.engine;
  }

  start(render: () => void): void {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    window.addEventListener('resize', this.resize);
    this.resize();
    this.engine.runRenderLoop(render);
  }

  resize = (): void => {
    if (!this.disposed) this.engine.resize();
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.resize);
    this.engine.stopRenderLoop();
    this.engine.dispose();
  }
}
