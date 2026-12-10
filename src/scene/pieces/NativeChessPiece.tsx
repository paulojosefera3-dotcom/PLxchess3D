import { useMemo } from 'react';
import * as THREE from 'three';
import type { Piece } from '../../chess/types';
import type { PieceTheme } from '../../store/useLearningStore';

const profiles = {
  base: [[0, 0], [.28, 0], [.34, .025], [.38, .065], [.385, .095], [.36, .12], [.325, .14], [.32, .17], [.29, .19], [.285, .215], [.24, .235], [.22, .27], [0, .27]],
  pawn: [[0, .23], [.20, .23], [.235, .27], [.22, .32], [.16, .38], [.13, .43], [.16, .49], [.20, .56], [.195, .62], [.15, .69], [.11, .73], [.09, .77], [0, .77]],
  knight: [[0, .24], [.19, .24], [.22, .3], [.19, .37], [.15, .43], [.13, .52], [.18, .60], [.23, .68], [.25, .76], [.22, .84], [.18, .89], [0, .89]],
  bishop: [[0, .24], [.2, .24], [.23, .3], [.2, .38], [.14, .47], [.12, .56], [.18, .65], [.21, .76], [.17, .87], [.12, .97], [.09, 1.08], [.06, 1.18], [.03, 1.27], [0, 1.3]],
  rook: [[0, .24], [.22, .24], [.26, .29], [.245, .35], [.20, .42], [.19, .53], [.225, .64], [.24, .76], [.25, .9], [.30, .96], [.32, 1.01], [.29, 1.07], [.245, 1.1], [.22, 1.15], [0, 1.15]],
  queen: [[0, .24], [.22, .24], [.255, .29], [.23, .36], [.17, .44], [.15, .57], [.20, .67], [.24, .79], [.23, .91], [.31, .96], [.29, 1.02], [.23, 1.06], [.24, 1.10], [.19, 1.14], [.15, 1.21], [.1, 1.28], [0, 1.31]],
  king: [[0, .24], [.23, .24], [.27, .3], [.24, .37], [.18, .45], [.16, .59], [.21, .69], [.25, .81], [.24, .94], [.32, .99], [.30, 1.05], [.23, 1.09], [.24, 1.14], [.20, 1.19], [.14, 1.23], [0, 1.25]],
} as const;

const horseOutline = (() => {
  const shape = new THREE.Shape();
  shape.moveTo(-.19, .28); shape.quadraticCurveTo(-.33, .41, -.29, .60); shape.quadraticCurveTo(-.26, .78, -.14, .9);
  shape.quadraticCurveTo(-.08, 1.01, -.1, 1.16); shape.lineTo(-.18, 1.35); shape.quadraticCurveTo(-.2, 1.42, -.12, 1.40);
  shape.lineTo(.02, 1.31); shape.quadraticCurveTo(.09, 1.28, .18, 1.31); shape.lineTo(.31, 1.40);
  shape.quadraticCurveTo(.37, 1.43, .35, 1.36); shape.lineTo(.27, 1.23); shape.quadraticCurveTo(.42, 1.13, .36, .99);
  shape.quadraticCurveTo(.33, .88, .24, .82); shape.quadraticCurveTo(.33, .66, .25, .50); shape.lineTo(.16, .29); shape.closePath();
  return shape;
})();

const horseGeometry = new THREE.ExtrudeGeometry(horseOutline, { depth: .25, bevelEnabled: true, bevelSegments: 4, steps: 1, bevelSize: .045, bevelThickness: .045, curveSegments: 14 });
horseGeometry.translate(0, 0, -.125);
const baseLathe = new THREE.LatheGeometry(profiles.base.map(([r, y]) => new THREE.Vector2(r, y)), 72);
const latheGeometry = Object.fromEntries(Object.entries(profiles).filter(([key]) => key !== 'base').map(([key, points]) => [key, new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 72)])) as Record<Exclude<keyof typeof profiles, 'base'>, THREE.LatheGeometry>;

interface Palette { body: THREE.MeshPhysicalMaterial; trim: THREE.MeshPhysicalMaterial; inlay: THREE.MeshStandardMaterial; gem: THREE.MeshPhysicalMaterial }
const materials: Record<Piece['color'], Palette> = {
  w: {
    body: new THREE.MeshPhysicalMaterial({ color: '#e8e0ce', roughness: .24, metalness: .035, clearcoat: .42, clearcoatRoughness: .22 }),
    trim: new THREE.MeshPhysicalMaterial({ color: '#a48b62', roughness: .27, metalness: .48, clearcoat: .32 }),
    inlay: new THREE.MeshStandardMaterial({ color: '#51483c', roughness: .36, metalness: .22 }),
    gem: new THREE.MeshPhysicalMaterial({ color: '#506c70', roughness: .16, metalness: .34, clearcoat: .8, emissive: '#172b2a', emissiveIntensity: .22 }),
  },
  b: {
    body: new THREE.MeshPhysicalMaterial({ color: '#111417', roughness: .24, metalness: .26, clearcoat: .58, clearcoatRoughness: .19 }),
    trim: new THREE.MeshPhysicalMaterial({ color: '#4a5055', roughness: .22, metalness: .62, clearcoat: .45 }),
    inlay: new THREE.MeshStandardMaterial({ color: '#050607', roughness: .31, metalness: .18 }),
    gem: new THREE.MeshPhysicalMaterial({ color: '#b4c5cb', roughness: .2, metalness: .58, clearcoat: .7 }),
  },
};

const themeFinishes: Record<Exclude<PieceTheme, 'classic'>, Pick<Palette, 'trim' | 'gem'>> = {
  napoleonic: {
    trim: new THREE.MeshPhysicalMaterial({ color: '#c79547', roughness: .24, metalness: .72, clearcoat: .6 }),
    gem: new THREE.MeshPhysicalMaterial({ color: '#315f8f', roughness: .18, metalness: .38, clearcoat: .85, emissive: '#0a1c34', emissiveIntensity: .15 }),
  },
  medieval: {
    trim: new THREE.MeshPhysicalMaterial({ color: '#9b794b', roughness: .3, metalness: .64, clearcoat: .4 }),
    gem: new THREE.MeshPhysicalMaterial({ color: '#8d3646', roughness: .18, metalness: .36, clearcoat: .8, emissive: '#27090e', emissiveIntensity: .16 }),
  },
};

const napoleonicCloth = new THREE.MeshPhysicalMaterial({ color: '#263f61', roughness: .34, metalness: .08, clearcoat: .3 });
const napoleonicFeather = new THREE.MeshPhysicalMaterial({ color: '#8c2730', roughness: .38, metalness: .04 });

function Lathe({ name, palette, y = 0, material = 'body', scale = 1 }: { name: keyof typeof latheGeometry | 'base'; palette: Palette; y?: number; material?: keyof Palette; scale?: number }) {
  const geometry = name === 'base' ? baseLathe : latheGeometry[name];
  return <mesh geometry={geometry} position={[0, y, 0]} scale={scale} material={palette[material]} castShadow receiveShadow />;
}

function Collar({ y, radius, palette, tube = .025 }: { y: number; radius: number; palette: Palette; tube?: number }) {
  return <mesh position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={palette.trim} castShadow><torusGeometry args={[radius, tube, 12, 72]} /></mesh>;
}

function Finial({ x, z, y, height, palette, gem = false }: { x: number; z: number; y: number; height: number; palette: Palette; gem?: boolean }) {
  return <group position={[x, y, z]}>
    <mesh position={[0, height * .38, 0]} material={palette.trim} castShadow><coneGeometry args={[.055, height * .78, 24, 4]} /></mesh>
    <mesh position={[0, height * .84, 0]} material={gem ? palette.gem : palette.body} castShadow><sphereGeometry args={[.044, 18, 14]} /></mesh>
  </group>;
}

function Knight({ palette, theme }: { palette: Palette; theme: PieceTheme }) {
  const eye = palette.gem;
  return <group>
    <Lathe name="knight" palette={palette} />
    <mesh geometry={horseGeometry} position={[0, .12, 0]} material={palette.body} castShadow receiveShadow />
    <mesh position={[.22, 1.32, .15]} scale={[.17, .095, .105]} material={palette.body} castShadow><sphereGeometry args={[1, 30, 20]} /></mesh>
    <mesh position={[.335, 1.34, .18]} scale={[.12, .052, .06]} material={palette.trim} castShadow><sphereGeometry args={[1, 24, 16]} /></mesh>
    {[-1, 1].map((side) => <group key={side}>
      <mesh position={[-.125, 1.46, side * .075]} rotation={[0, 0, -.2]} material={palette.body} castShadow><coneGeometry args={[.066, .28, 24, 4]} /></mesh>
      <mesh position={[.075, 1.24, side * .126]} scale={[.035, .04, .019]} material={eye}><sphereGeometry args={[1, 20, 16]} /></mesh>
    </group>)}
    {Array.from({ length: 7 }, (_, index) => <mesh key={index} position={[-.16 + index * .025, .64 + index * .105, -.12]} rotation={[0, 0, -.42]} material={palette.trim} castShadow><coneGeometry args={[.072, .18, 18, 3]} /></mesh>)}
    <mesh position={[.20, 1.19, .01]} rotation={[.08, 0, .35]} material={palette.trim}><torusGeometry args={[.19, .016, 10, 48, Math.PI * .62]} /></mesh>
    {theme === 'napoleonic' && <group>
      <mesh position={[.005, 1.48, -.02]} rotation={[0, 0, -.05]} scale={[.22, .055, .14]} material={napoleonicCloth} castShadow><sphereGeometry args={[1, 32, 20]} /></mesh>
      <mesh position={[-.12, 1.49, -.02]} rotation={[0, 0, -.25]} scale={[.08, .055, .14]} material={palette.trim} castShadow><sphereGeometry args={[1, 24, 16]} /></mesh>
      <mesh position={[.03, 1.59, -.015]} rotation={[0, 0, -.18]} material={napoleonicFeather} castShadow><coneGeometry args={[.052, .24, 16, 3]} /></mesh>
      <mesh position={[.005, 1.47, .112]} material={palette.trim} castShadow><sphereGeometry args={[.035, 20, 16]} /></mesh>
    </group>}
    <Collar y={.43} radius={.17} palette={palette} tube={.018} />
  </group>;
}

export function NativeChessPiece({ piece, theme = 'classic' }: { piece: Piece; theme?: PieceTheme }) {
  const basePalette = materials[piece.color];
  const palette = theme === 'classic' ? basePalette : { ...basePalette, ...themeFinishes[theme] };
  const crown = useMemo(() => Array.from({ length: piece.type === 'k' ? 8 : 7 }, (_, i) => {
    const angle = (i / (piece.type === 'k' ? 8 : 7)) * Math.PI * 2;
    return { x: Math.cos(angle) * (piece.type === 'k' ? .2 : .18), z: Math.sin(angle) * (piece.type === 'k' ? .2 : .18), i };
  }), [piece.type]);

  return <group dispose={null}>
    <Lathe name="base" palette={palette} />
    <mesh position={[0, .075, 0]} rotation={[Math.PI / 2, 0, 0]} material={palette.trim}><torusGeometry args={[.34, .012, 10, 72]} /></mesh>
    <mesh position={[0, .164, 0]} rotation={[Math.PI / 2, 0, 0]} material={palette.trim}><torusGeometry args={[.29, .009, 10, 72]} /></mesh>
    {piece.type === 'p' && <>
      <Lathe name="pawn" palette={palette} />
      <Collar y={.47} radius={.16} palette={palette} tube={.025} />
      <mesh position={[0, .91, 0]} scale={[.19, .19, .19]} material={palette.body} castShadow receiveShadow><sphereGeometry args={[1, 40, 32]} /></mesh>
      <mesh position={[0, 1.06, .025]} material={palette.gem} castShadow><sphereGeometry args={[.038, 18, 14]} /></mesh>
    </>}
    {piece.type === 'n' && <Knight palette={palette} theme={theme} />}
    {piece.type === 'b' && <>
      <Lathe name="bishop" palette={palette} />
      <Collar y={.49} radius={.165} palette={palette} tube={.024} />
      <mesh position={[0, 1.16, .105]} rotation={[0, 0, -.32]} material={palette.inlay} castShadow><capsuleGeometry args={[.018, .19, 6, 12]} /></mesh>
      <mesh position={[0, 1.31, 0]} material={palette.trim} castShadow><sphereGeometry args={[.055, 24, 18]} /></mesh>
      <mesh position={[0, 1.39, 0]} material={palette.gem} castShadow><sphereGeometry args={[.042, 20, 16]} /></mesh>
    </>}
    {piece.type === 'r' && <>
      <Lathe name="rook" palette={palette} />
      <Collar y={.53} radius={.21} palette={palette} tube={.026} />
      <mesh position={[0, 1.14, 0]} material={palette.trim}><torusGeometry args={[.25, .035, 14, 72]} /></mesh>
      {Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return <mesh key={i} position={[Math.cos(a) * .22, 1.24, Math.sin(a) * .22]} material={palette.body} castShadow receiveShadow><cylinderGeometry args={[.067, .075, .22, 24, 1]} /></mesh>; })}
      <mesh position={[0, 1.28, 0]} material={palette.trim}><torusGeometry args={[.12, .012, 10, 48]} /></mesh>
    </>}
    {piece.type === 'q' && <>
      <Lathe name="queen" palette={palette} />
      <Collar y={.6} radius={.185} palette={palette} tube={.024} />
      <mesh position={[0, 1.19, 0]} material={palette.trim}><torusGeometry args={[.21, .032, 14, 64]} /></mesh>
      {crown.map((point) => <Finial key={point.i} {...point} y={1.19} height={.24} palette={palette} gem />)}
      <mesh position={[0, 1.55, 0]} material={palette.gem} castShadow><sphereGeometry args={[.09, 32, 24]} /></mesh>
      <mesh position={[0, 1.58, 0]} scale={[1.25, .38, 1.25]} material={palette.trim}><torusGeometry args={[.09, .015, 10, 48]} /></mesh>
    </>}
    {piece.type === 'k' && <>
      <Lathe name="king" palette={palette} />
      <Collar y={.61} radius={.195} palette={palette} tube={.025} />
      <mesh position={[0, 1.22, 0]} material={palette.trim}><torusGeometry args={[.22, .034, 14, 64]} /></mesh>
      {crown.map((point) => <Finial key={point.i} {...point} y={1.21} height={.21} palette={palette} gem={point.i % 2 === 0} />)}
      <mesh position={[0, 1.55, 0]} material={palette.trim} castShadow><cylinderGeometry args={[.035, .045, .32, 24]} /></mesh>
      <mesh position={[0, 1.61, 0]} material={palette.trim} castShadow><boxGeometry args={[.29, .055, .07]} /></mesh>
      <mesh position={[0, 1.72, 0]} material={palette.gem} castShadow><sphereGeometry args={[.056, 24, 20]} /></mesh>
    </>}
  </group>;
}
