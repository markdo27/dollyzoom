// Collects axis-aligned boxes and line segments, then merges them into one mesh per palette key
// plus one LineSegments, so the whole station draws in a couple dozen calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PaletteKey } from './palette';
import { applyHaze } from './haze';

export type Box = readonly [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];

export interface BuiltPart {
  readonly group: THREE.Group;
  readonly materials: ReadonlyMap<PaletteKey, THREE.MeshBasicMaterial>;
  readonly lineMaterial: THREE.LineBasicMaterial;
}

export class PartBuilder {
  private readonly boxes = new Map<PaletteKey, THREE.BufferGeometry[]>();
  private readonly lines: number[] = [];

  /** Solid box, outlined on all 12 edges unless `outline` is false. */
  box(key: PaletteKey, b: Box, outline = true): this {
    const [x0, x1, y0, y1, z0, z1] = normalise(b);
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const list = this.boxes.get(key) ?? [];
    list.push(g);
    this.boxes.set(key, list);
    if (outline) this.boxEdges([x0, x1, y0, y1, z0, z1]);
    return this;
  }

  line(a: readonly [number, number, number], b: readonly [number, number, number]): this {
    this.lines.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    return this;
  }

  boxEdges(b: Box): this {
    const [x0, x1, y0, y1, z0, z1] = normalise(b);
    const xs = [x0, x1];
    const ys = [y0, y1];
    const zs = [z0, z1];
    for (const y of ys) for (const z of zs) this.line([x0, y, z], [x1, y, z]);
    for (const x of xs) for (const z of zs) this.line([x, y0, z], [x, y1, z]);
    for (const x of xs) for (const y of ys) this.line([x, y, z0], [x, y, z1]);
    return this;
  }

  get lineCount(): number {
    return this.lines.length / 6;
  }

  keys(): PaletteKey[] {
    return [...this.boxes.keys()];
  }

  /** `haze: false` keeps the part out of the noir depth haze (the far sky, the moon). */
  build(opts: { readonly haze?: boolean } = {}): BuiltPart {
    const hazed = opts.haze !== false;
    const group = new THREE.Group();
    const materials = new Map<PaletteKey, THREE.MeshBasicMaterial>();
    for (const [key, geos] of this.boxes) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) throw new Error(`Could not merge geometry for "${key}"`);
      const mat = new THREE.MeshBasicMaterial({
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
      if (hazed) {
        const weight = key === 'light' ? 0.16 : key === 'signal' ? 0.25 : 0.92;
        applyHaze(mat, weight);
      }
      materials.set(key, mat);
      group.add(new THREE.Mesh(merged, mat));
    }
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(this.lines, 3));
    const lineMaterial = new THREE.LineBasicMaterial();
    if (hazed) applyHaze(lineMaterial);
    group.add(new THREE.LineSegments(lineGeo, lineMaterial));
    return { group, materials, lineMaterial };
  }
}

function normalise(b: Box): Box {
  const [x0, x1, y0, y1, z0, z1] = b;
  return [Math.min(x0, x1), Math.max(x0, x1), Math.min(y0, y1), Math.max(y0, y1), Math.min(z0, z1), Math.max(z0, z1)];
}
