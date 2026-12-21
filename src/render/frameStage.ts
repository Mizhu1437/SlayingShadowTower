import { Container, Graphics } from 'pixi.js';
import { FIELD_W, FIELD_H } from '../core/world';

/** 统一缩放场地与内框，外框和侧栏由DOM负责。 */
export class FrameStage {
  readonly root = new Container();
  readonly fieldHost = this.root.addChild(new Container());

  buildFieldBorder(): void {
    const border = new Graphics()
      .rect(0, 0, FIELD_W, FIELD_H)
      .stroke({ width: 1, color: 0x3a4a75, alpha: 0.5 });
    this.root.addChild(border);
  }
}
