/** Photo textures and real mountain relief (games/ski/static/assets, sources in games/ski/README.md). Loaded once before the first course is built. */
import * as THREE from 'three';

/** Real terrain around the course: SIZE × SIZE samples, north up, centred on the race hill. */
export interface Relief {
  /** Height above sea level in m. */
  height: Float32Array;
  /** Half the side length in m. */
  half: number;
  /** Height of the race hill in m. */
  centre: number;
}
export const RELIEF_SIZE = 1024;

export interface SkiAssets {
  sky: THREE.Texture;
  snowN: THREE.Texture;
  rock: THREE.Texture;
  rockN: THREE.Texture;
  trees: THREE.Texture;
  relief: Record<'bernese' | 'kaiser', Relief>;
}

const url = (name: string): string => new URL(`assets/${name}.webp`, document.baseURI).href;

async function relief(name: string, half: number): Promise<Relief> {
  const img = await new THREE.ImageLoader().loadAsync(url(name));
  const c = document.createElement('canvas');
  c.width = c.height = RELIEF_SIZE;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, RELIEF_SIZE, RELIEF_SIZE).data;
  const height = new Float32Array(RELIEF_SIZE * RELIEF_SIZE);
  for (let i = 0; i < height.length; i++) height[i] = (px[i * 4]! * 256 + px[i * 4 + 1]!) * 2; // 2 m steps in red/green
  return { height, half, centre: height[(RELIEF_SIZE / 2) * RELIEF_SIZE + RELIEF_SIZE / 2]! };
}

export async function loadAssets(maxAniso: number): Promise<SkiAssets> {
  const load = new THREE.TextureLoader();
  const photo = async (name: string, colour: boolean, repeat = true): Promise<THREE.Texture> => {
    const t = await load.loadAsync(url(name));
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, maxAniso);
    return t;
  };
  const [sky, snowN, rock, rockN, trees, bernese, kaiser] = await Promise.all([
    photo('sky', true), photo('snow-n', false), photo('rock', true), photo('rock-n', false), photo('trees', true, false),
    relief('relief-bernese', 14000), relief('relief-kaiser', 19000),
  ]);
  sky.wrapT = THREE.ClampToEdgeWrapping;
  sky.generateMipmaps = false; // the seam at the back of the panorama would show as a line
  sky.minFilter = THREE.LinearFilter;
  return { sky, snowN, rock, rockN, trees, relief: { bernese, kaiser } };
}
