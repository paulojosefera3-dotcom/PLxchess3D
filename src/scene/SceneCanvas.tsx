import { Canvas } from '@react-three/fiber';
import { Stars } from '@react-three/drei';
import { ChessBoard3D } from './ChessBoard3D';
import { CombatRig3D } from './CombatRig3D';
import { CameraRig } from './CameraRig';

function Arena() {
  return <>
    <color attach="background" args={['#101015']} />
    <fog attach="fog" args={['#101015', 16, 31]} />
    <ambientLight intensity={1.08} color="#d0c1bd" />
    <directionalLight position={[-6, 12, 8]} intensity={2.15} color="#ffe0b0" />
    <directionalLight position={[6, 7, -6]} intensity={1.25} color="#9aa9ef" />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.66, 0]}>
      <planeGeometry args={[180, 180]} /><meshStandardMaterial color="#14141d" roughness={0.92} />
    </mesh>
    <Stars radius={65} depth={35} count={1400} factor={3} saturation={0.24} fade speed={0.25} />
    <ChessBoard3D />
    <CombatRig3D />
    <CameraRig />
  </>;
}

export function SceneCanvas() {
  return <Canvas fallback={<div className="scene-loading scene-fallback" role="status">Este navegador não conseguiu iniciar o WebGL. Atualize o navegador ou tente outro dispositivo.</div>} dpr={[1, 1.5]} camera={{ position: [0, 15, 10], fov: 42, near: 0.1, far: 180 }} gl={{ antialias: true, powerPreference: 'high-performance' }}>
    <Arena />
  </Canvas>;
}
