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

  step() {
    this.advance(((this.direction || -1) * turn) / 4);
  }

  private advance(delta: number) {
    if (this.progress === 1) return;
    this.angle += delta;
    this.travel += delta;
    if (!this.direction && Math.abs(this.travel) > Math.PI / 3)
      this.direction = Math.sign(this.travel);
    const turns = this.direction * this.travel;
    this.progress = turns >= required - 1e-8 ? 1 : Math.max(this.progress, turns / required);
  }
}
