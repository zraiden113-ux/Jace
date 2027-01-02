import { InstancedMesh, Matrix4, type Mesh, type Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CIRCUITS, trackOf } from '../src/sim/tracks';
import { Corridor } from '../src/three/world/kit';
import { buildScenery } from '../src/three/world/scenery';
import { THEMES } from '../src/three/world/themes';

// As placas são desenhadas num canvas; aqui só interessa a forma das peças.
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === 'width' ? 10 : k === Symbol.toPrimitive ? () => 0 : pen), set: () => true, apply: () => pen });
vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => pen }), createElementNS: () => ({}) });

/** Tudo que entra no espaço de corrida: o metro da pista, o lado e a altura em que aparece. */
function invaders(index: number, rich: number): string[] {
  const track = trackOf(index), circuit = CIRCUITS[index], path = new Corridor(track), { group } = buildScenery(track, circuit, THEMES[circuit.id], { value: 0 }, rich), out: string[] = [], M = new Matrix4();
  group.updateMatrixWorld(true);
  const where = (p: Vector3) => {
    let best = Infinity, text = '';
    for (let i = 0; i < track.count; i++) {
      const o = i * 3, d = [p.x - track.p[o], p.y - track.p[o + 1], p.z - track.p[o + 2]], l = Math.hypot(...d);
      if (l < best) { best = l; const dot = (a: Float32Array) => d[0] * a[o] + d[1] * a[o + 1] + d[2] * a[o + 2]; text = `${(i / track.count).toFixed(3)} lado ${dot(track.r).toFixed(1)} altura ${dot(track.u).toFixed(1)}`; }
    }
    return text;
  };
  let n = 0;
  group.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    n++;
    mesh.geometry.computeBoundingSphere();
    const ball = mesh.geometry.boundingSphere!, many = o as InstancedMesh;
    // Mar, chão da cidade, planeta e trânsito voador não são peças.
    if (ball.radius > 2500 || !mesh.frustumCulled) return;
    for (let i = 0; i < (many.isInstancedMesh ? many.count : 1); i++) {
      M.copy(mesh.matrixWorld);
      if (many.isInstancedMesh) { const q = new Matrix4(); many.getMatrixAt(i, q); M.multiply(q); }
      const c = ball.center.clone().applyMatrix4(M);
      if (path.near(c.x, c.z).d > ball.radius * M.getMaxScaleOnAxis() + 20) continue;
      const p = path.hit(mesh.geometry, M);
      if (p) out.push(`malha ${n}${many.isInstancedMesh ? ' cópia ' + i : ''} (${mesh.geometry.type}, ${mesh.geometry.attributes.position.count} v): ${where(p)}`);
    }
  });
  return out;
}

describe.each(CIRCUITS.map((c, i) => [c.name, i] as const))('%s', (_, i) => {
  it.each([1, 0.5])('não tem cenário dentro da pista (riqueza %s)', (rich) => {
    const list = invaders(i, rich);
    if (list.length) console.log(CIRCUITS[i].name, rich, list.length, 'invasões\n' + list.slice(0, 14).join('\n'));
    expect(list).toEqual([]);
  }, 120_000);
});
