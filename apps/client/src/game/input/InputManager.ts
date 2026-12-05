import type { PointerEvent as ReactPointerEvent } from 'react';

export type InputAction = 'left' | 'right' | 'gas';

const KEY_ACTIONS: Readonly<Record<string, InputAction>> = {
  KeyA: 'left',
  KeyD: 'right',
  Space: 'gas'
};

export function deriveMoveAxis(leftPressed: boolean, rightPressed: boolean): number {
  return Number(rightPressed) - Number(leftPressed);
}

/** Unified keyboard and Pointer Events input, independent from gameplay and rendering. */
export class InputManager {
  private readonly keyboardActions = new Set<InputAction>();
  private readonly pointerActions = new Map<InputAction, Set<number>>();
  private attached = false;

  constructor() {
    (['left', 'right', 'gas'] as const).forEach((action) =>
      this.pointerActions.set(action, new Set())
    );
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.reset);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  isPressed(action: InputAction): boolean {
    return this.keyboardActions.has(action) || this.pointerActions.get(action)!.size > 0;
  }

  getMoveAxis(): number {
    return deriveMoveAxis(this.isPressed('left'), this.isPressed('right'));
  }

  onPointerDown(action: InputAction, event: ReactPointerEvent<HTMLButtonElement>): void {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    this.pointerActions.get(action)!.add(event.pointerId);
  }

  onPointerUp(action: InputAction, event: ReactPointerEvent<HTMLButtonElement>): void {
    this.pointerActions.get(action)!.delete(event.pointerId);
  }

  reset = (): void => {
    this.keyboardActions.clear();
    this.pointerActions.forEach((pointers) => pointers.clear());
  };

  dispose(): void {
    if (!this.attached) return;
    this.reset();
    this.attached = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.reset);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const action = KEY_ACTIONS[event.code];
    if (!action) return;
    event.preventDefault();
    this.keyboardActions.add(action);
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    const action = KEY_ACTIONS[event.code];
    if (!action) return;
    event.preventDefault();
    this.keyboardActions.delete(action);
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) this.reset();
  };
}
