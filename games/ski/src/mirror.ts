/**
 * Planar reflection on ice: the surroundings are drawn a second time from below the snow, small and only where the run
 * is icy. The snow shader looks the picture up. A slope is not flat, so the mirror lies along the next metres of the
 * run and the shader fades it out where the snow leaves that plane.
 */
import * as THREE from 'three';

/** Shared with the snow material: picture, world → picture, plane (normal, offset), strength. */
export const iceMirror = {
  picture: { value: null as THREE.Texture | null },
  look: { value: new THREE.Matrix4() },
  plane: { value: new THREE.Vector4(0, 1, 0, 0) },
  on: { value: 0 },
};

/** Mirrors a point at the plane n·x = d. */
export function mirrored(p: THREE.Vector3, n: THREE.Vector3, d: number): THREE.Vector3 {
  return p.clone().addScaledVector(n, -2 * (p.dot(n) - d));
}

export class Mirror {
  private readonly target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  private readonly cam = new THREE.PerspectiveCamera();
  private readonly size = new THREE.Vector2();

  /** Draws the reflection for this frame. `at`: point of the plane, `n`: its normal, `strength` 0..1. */
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, at: THREE.Vector3, n: THREE.Vector3, strength: number, hidden: readonly THREE.Object3D[]): void {
    const d = at.dot(n);
    iceMirror.on.value = camera.position.dot(n) - d > 0.2 ? strength : 0;
    if (!iceMirror.on.value) return;
    r.getDrawingBufferSize(this.size);
    const [w, h] = [Math.ceil(this.size.x / 2), Math.ceil(this.size.y / 2)];
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    const { cam } = this;
    camera.updateMatrixWorld();
    const ahead = camera.getWorldDirection(new THREE.Vector3()).add(camera.position);
    cam.position.copy(mirrored(camera.position, n, d));
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    cam.up.copy(up.addScaledVector(n, -2 * up.dot(n)));
    cam.lookAt(mirrored(ahead, n, d));
    cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    cam.updateMatrixWorld();
    const seen = hidden.filter((o) => o.visible);
    for (const o of seen) o.visible = false;
    const shadows = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false; // the shadows of the last frame are good enough
    iceMirror.picture.value = null;
    r.setRenderTarget(this.target);
    r.render(scene, cam);
    r.setRenderTarget(null);
    r.shadowMap.autoUpdate = shadows;
    for (const o of seen) o.visible = true;
    iceMirror.picture.value = this.target.texture;
    iceMirror.plane.value.set(n.x, n.y, n.z, d);
    iceMirror.look.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  }

  dispose(): void {
    this.target.dispose();
    iceMirror.picture.value = null;
    iceMirror.on.value = 0;
  }
}
