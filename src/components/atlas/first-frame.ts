// WebGL submits drawing commands asynchronously. Poll once per paint so the
// loading mark can keep animating while the GPU finishes the first frame.
export async function waitForFrame(gl: WebGL2RenderingContext) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  if (!fence) throw new Error('Could not track the first WebGL frame');
  try {
    gl.flush();
    while (true) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const status = gl.clientWaitSync(fence, 0, 0);
      if (status === gl.WAIT_FAILED || gl.isContextLost()) throw new Error('WebGL frame failed');
      if (status !== gl.TIMEOUT_EXPIRED) return;
    }
  } finally {
    gl.deleteSync(fence);
  }
}
