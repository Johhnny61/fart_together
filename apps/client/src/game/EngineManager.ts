import { Engine } from '@babylonjs/core';

export class EngineManager {
  private readonly engine: Engine;
  private resizeObserver?: ResizeObserver;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.engine = new Engine(
      canvas,
      true,
      {
        preserveDrawingBuffer: true,
        stencil: true
      },
      true
    );
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.engine.setHardwareScalingLevel(1 / Math.min(dpr, 2));
  }

  get instance(): Engine {
    return this.engine;
  }

  start(render: () => void): void {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas);
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', this.resize);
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
    window.removeEventListener('orientationchange', this.resize);
    this.engine.stopRenderLoop();
    this.engine.dispose();
  }
}
