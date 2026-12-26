const turn = 2 * Math.PI;
const required = 5 * turn;

// A ratchet engages in the first direction the visitor turns. Backtracking
// moves the grip but cannot ungrind tissue or earn progress by wobbling.
export class Crank {
  angle = Math.PI / 5;
  progress = 0;
  private travel = 0;
  private direction = 0;

  get clockwise() {
    return this.direction < 0;
  }

  drag(previous: number, current: number) {
    const delta = current - previous;
    this.advance(Math.atan2(Math.sin(delta), Math.cos(delta)));
  }

  step(distance = turn / 4) {
    this.advance((this.direction || -1) * distance);
  }

  private advance(delta: number) {
    if (this.progress === 1) return;
    this.angle += delta;
    this.travel += delta;
    if (!this.direction && Math.abs(this.travel) > 0.05) this.direction = Math.sign(this.travel);
    const turns = this.direction * this.travel;
    this.progress = turns >= required - 1e-8 ? 1 : Math.max(this.progress, turns / required);
  }
}

// Space and taps add travel, never an instantaneous change of pose.
// Integrate a damped drive in seconds instead of depending on OS key repeat.
export class Flywheel {
  private pending = 0;
  private velocity = 0;
  held = false;

  tap() {
    this.pending = Math.min(required, this.pending + turn * 0.55);
  }

  stop() {
    this.pending = this.velocity = 0;
    this.held = false;
  }

  tick(seconds: number) {
    const dt = Math.min(seconds, 0.1);
    if (this.held) this.pending = Math.max(this.pending, turn * 0.55);
    const target = Math.min(turn * 2, this.pending * 9);
    this.velocity += (target - this.velocity) * (1 - Math.exp(-dt * 13));
    const distance = Math.min(this.pending, this.velocity * dt);
    this.pending -= distance;
    if (this.pending < 0.001) this.pending = this.velocity = 0;
    return distance;
  }

  get moving() {
    return this.held || this.pending > 0;
  }
}
