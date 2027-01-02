/** Ruído de valor em JS, para terreno e distribuição de cenário. */
const hash = (x: number, z: number) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = hash(i, j), q = hash(i + 1, j), r = hash(i, j + 1), s = hash(i + 1, j + 1);
  return p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b;
}
export function fbm(x: number, z: number, octaves = 5): number {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x, z); norm += amp;
    amp *= 0.5;
    const t = x * 1.62 - z * 1.18 + 17.3; z = x * 1.18 + z * 1.62 + 9.1; x = t;
  }
  return sum / norm;
}
/** Cristas afiadas, para serras. */
export function ridge(x: number, z: number, octaves = 5): number {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * (1 - Math.abs(noise(x, z) * 2 - 1)) ** 2; norm += amp;
    amp *= 0.5;
    const t = x * 1.7 - z * 1.1 + 31.7; z = x * 1.1 + z * 1.7 + 3.9; x = t;
  }
  return sum / norm;
}
/** O mesmo ruído em GLSL. */
export const NOISE = /* glsl */ `
float nh(vec2 p){ p=fract(p*vec2(127.1,311.7)*.0173); p+=dot(p,p.yx+19.19); return fract((p.x+p.y)*p.x*43.7); }
float nv(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(nh(i),nh(i+vec2(1,0)),f.x),mix(nh(i+vec2(0,1)),nh(i+vec2(1,1)),f.x),f.y); }
float nf(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*nv(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
`;
