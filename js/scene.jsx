import React, { useEffect, useRef, useMemo } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Stars, OrbitControls, Html } from '@react-three/drei';
import { PassportHub, usePassportSignedIn } from './passport-hub.jsx';

// --- Components ---

// 3D Earth & Satellite Scene
function Earth({ index }) {
    const meshRef = useRef();
    
    useFrame((state) => {
        if(meshRef.current) {
            meshRef.current.rotation.y = state.clock.elapsedTime * 0.02;
        }
    });

    // Calculate rotation based on index to show "different parts of the world"
    const earthRotation = [0.2, index * 2.5, 0];

    return (
        <group rotation={earthRotation}>
            <mesh ref={meshRef} position={[0, -2.5, 0]}>
                <sphereGeometry args={[2, 64, 64]} />
                <meshStandardMaterial 
                    color="#1a4d8c" 
                    emissive="#051020"
                    roughness={0.6}
                    metalness={0.2}
                    wireframe={true}
                />
            </mesh>
        </group>
    );
}

// --- Procedural spacecraft materials ---
const _texCache = {};
function canvasTex(key, w, h, draw) {
    if (_texCache[key]) return _texCache[key];
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return (_texCache[key] = t);
}
// Solar cell grid: dark cells, silver bus bars, faint diagonal sheen
function solarTex(color) {
    return canvasTex('solar' + color, 512, 128, (g, w, h) => {
        g.fillStyle = '#b8bcc4'; g.fillRect(0, 0, w, h);
        const cols = 16, rows = 4, pad = 2;
        const cw = w / cols, ch = h / rows;
        for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
            const gr = g.createLinearGradient(x * cw, y * ch, (x + 1) * cw, (y + 1) * ch);
            gr.addColorStop(0, color); gr.addColorStop(1, '#020814');
            g.fillStyle = gr;
            g.fillRect(x * cw + pad, y * ch + pad, cw - pad * 2, ch - pad * 2);
            g.fillStyle = 'rgba(160,190,255,0.18)';
            g.fillRect(x * cw + pad, y * ch + ch / 2, cw - pad * 2, 1);
        }
    });
}
// Crinkled multilayer-insulation foil
function foilTex(base) {
    return canvasTex('foil' + base, 256, 256, (g, w, h) => {
        g.fillStyle = base; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) {
            const x = Math.random() * w, y = Math.random() * h, r = 6 + Math.random() * 28;
            g.fillStyle = Math.random() > 0.5 ? 'rgba(255,240,200,0.10)' : 'rgba(60,35,0,0.12)';
            g.beginPath();
            g.moveTo(x, y);
            for (let k = 0; k < 5; k++) g.lineTo(x + (Math.random() - 0.5) * r * 2, y + (Math.random() - 0.5) * r * 2);
            g.fill();
        }
    });
}

// Neutral studio reflections so metal reads as metal instead of black plastic
function SpaceEnvironment() {
    const { gl, scene } = useThree();
    useEffect(() => {
        const pmrem = new THREE.PMREMGenerator(gl);
        const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environment = env;
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.1;
        return () => { scene.environment = null; env.dispose(); pmrem.dispose(); };
    }, [gl, scene]);
    return null;
}

// One solar array wing: boom + yoke + framed panel segments with cell texture
function SolarWing({ side, inner = 0.5, length = 1.6, height = 0.36, segments = 2, color = '#0b2a6b' }) {
    const map = solarTex(color);
    const segLen = length / segments;
    return (
        <group>
            {/* boom from bus to array */}
            <mesh position={[side * (inner + 0.15), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.025, 0.025, 0.3, 8]} />
                <meshStandardMaterial color="#c9ced6" metalness={1} roughness={0.25} />
            </mesh>
            {/* solar array drive */}
            <mesh position={[side * inner, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.06, 0.06, 0.08, 16]} />
                <meshStandardMaterial color="#2b2f36" metalness={0.8} roughness={0.4} />
            </mesh>
            {Array.from({ length: segments }).map((_, i) => (
                <group key={i} position={[side * (inner + 0.32 + segLen * (i + 0.5)), 0, 0]}>
                    <mesh castShadow>
                        <boxGeometry args={[segLen - 0.03, height, 0.025]} />
                        <meshStandardMaterial attach="material-0" color="#9aa1ab" metalness={0.9} roughness={0.3} />
                        <meshStandardMaterial attach="material-1" color="#9aa1ab" metalness={0.9} roughness={0.3} />
                        <meshStandardMaterial attach="material-2" color="#9aa1ab" metalness={0.9} roughness={0.3} />
                        <meshStandardMaterial attach="material-3" color="#9aa1ab" metalness={0.9} roughness={0.3} />
                        <meshPhysicalMaterial attach="material-4" map={map} metalness={0.35} roughness={0.18} clearcoat={1} clearcoatRoughness={0.08} />
                        <meshStandardMaterial attach="material-5" color="#1c1f26" metalness={0.4} roughness={0.7} />
                    </mesh>
                </group>
            ))}
        </group>
    );
}

function SatelliteModel({ satellite, isSelected }) {
    const meshRef = useRef();
    const pulseRef = useRef();
    const hoverRef = useRef(false);
    const [hovered, setHovered] = React.useState(false);
    const { visuals } = satellite;

    // subtle randomized spin speeds per satellite
    const spin = useMemo(() => {
        return {
            x: 0.0008 + (Math.abs(satellite.position) % 7) * 0.0002,
            y: 0.001 + (Math.abs(satellite.position) % 5) * 0.00025,
            z: 0.0006 + (Math.abs(satellite.position) % 3) * 0.00015
        };
    }, [satellite.position]);

    useFrame((state) => {
        if (meshRef.current) {
            // 3-axis stabilized: slow yaw with tiny attitude wobble (no tumbling)
            const t = state.clock.elapsedTime;
            meshRef.current.rotation.y = t * spin.y * 60;
            meshRef.current.rotation.x = Math.sin(t * 0.3 + satellite.position) * 0.06;
            meshRef.current.rotation.z = Math.cos(t * 0.25 + satellite.position) * 0.04;

            // gentle bob to simulate orbit perturbation
            const up = 0.45 + Math.sin(state.clock.elapsedTime * (0.2 + (satellite.position % 3) * 0.05)) * 0.08;
            meshRef.current.position.y = up;

            // pulse emitter scale
            if (pulseRef.current) {
                const s = 1 + Math.abs(Math.sin(state.clock.elapsedTime * 2 + satellite.position)) * 0.12;
                pulseRef.current.scale.set(s, s, s);
            }
        }
    });

    // PBR base material helper
    const isGold = visuals.type === 'zenith';
    const bodyMap = isGold ? foilTex('#c89f33') : null;
    const baseMat = (color, metalness = 0.7, roughness = 0.35) => (
        isGold
            ? <meshStandardMaterial map={bodyMap} color="#ffffff" metalness={1} roughness={0.32} />
            : <meshStandardMaterial color={color} metalness={Math.min(metalness, 0.6)} roughness={Math.max(roughness, 0.3)} />
    );

    // click should dispatch custom event (App can listen externally if needed)
    const handleClick = (e) => {
        e.stopPropagation();
        window.dispatchEvent(new CustomEvent('satelliteClick', { detail: { id: satellite.id, specs: satellite.specs || {}, name: satellite.name } }));
        // also set selected index via DOM event (App is already listening selection through UI controls)
        // fallback: console for diagnostics
        console.log('Satellite clicked:', satellite.id);
    };

    // tooltip Html overlay for hover
    const TooltipHtml = ({ children }) => (
        <Html center distanceFactor={8} className="sat-tooltip" style={{ pointerEvents: 'none', transform: 'translateY(-40px)' }}>
            <div style={{ background: 'rgba(0,0,0,0.7)', padding: '6px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.06)', fontFamily: 'Space Grotesk, monospace', fontSize: 12 }}>
                {children}
            </div>
        </Html>
    );

    // Build a more detailed survey-grade satellite model
    return (
        <group ref={meshRef} position={[satellite.position, 0, 0]} onClick={handleClick} onPointerOver={(e) => { e.stopPropagation(); setHovered(true); }} onPointerOut={(e) => { e.stopPropagation(); setHovered(false); }}>
            {/* subtle selection ring */}
            {isSelected && (
                <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -1.6, 0]}>
                    <ringGeometry args={[1.3, 1.45, 64]} />
                    <meshBasicMaterial color={visuals.panelColor || '#00aaff'} opacity={0.7} transparent side={THREE.DoubleSide} />
                </mesh>
            )}

            <group rotation={[0.35, 0, 0.12]}>
                {/* Main bus variations */}
                <group>
                    {/* cylindrical bus variants */}
                    {visuals.compactCyl && (
                        <mesh castShadow receiveShadow>
                            <cylinderGeometry args={[0.6, 0.6, 1.2, 32]} />
                            {baseMat(visuals.bodyColor || '#cbd5e1', 0.85, 0.28)}
                        </mesh>
                    )}

                    {/* hexagonal / box styles */}
                    {visuals.hexBus && (
                        <mesh castShadow receiveShadow>
                            <boxGeometry args={[1.05, 0.9, 1.05]} />
                            {baseMat(visuals.bodyColor || '#cbd5e1', 0.7, 0.3)}
                        </mesh>
                    )}

                    {visuals.heavyBus && (
                        <mesh castShadow receiveShadow>
                            <boxGeometry args={[1.4, 1.1, 1.2]} />
                            {baseMat(visuals.bodyColor || '#b08f5a', 0.75, 0.32)}
                        </mesh>
                    )}

                    {!visuals.compactCyl && !visuals.hexBus && !visuals.heavyBus && (
                        <mesh castShadow receiveShadow>
                            <boxGeometry args={[1, 1.0, 0.9]} />
                            {baseMat(visuals.bodyColor || '#d1d5db', 0.7, 0.35)}
                        </mesh>
                    )}

                    {/* radiator panel */}
                    <mesh position={[0, 0, visuals.heavyBus || visuals.compactCyl ? 0.61 : visuals.hexBus ? 0.535 : 0.46]}>
                        <planeGeometry args={[0.6, 0.6]} />
                        <meshStandardMaterial color="#eef1f5" metalness={0.1} roughness={0.55} />
                    </mesh>

                    {/* structural ribs & fasteners */}
                    <group>
                        {[ -0.4, 0, 0.4 ].map((x,i) => (
                            <mesh key={i} position={[x, -0.05, -0.48]}>
                                <boxGeometry args={[0.08, 0.02, 0.9]} />
                                <meshStandardMaterial color="#222831" metalness={0.9} roughness={0.45} />
                            </mesh>
                        ))}
                    </group>

                    {/* star trackers / optical sensors */}
                    <mesh position={[0.35, 0.42, 0]}>
                        <sphereGeometry args={[0.08, 12, 12]} />
                        <meshStandardMaterial color="#111827" metalness={0.9} roughness={0.2} />
                    </mesh>
                </group>

                {/* Solar arrays */}
                <group>
                    {visuals.trussArms && [1, -1].map(side => (
                        <SolarWing key={side} side={side} inner={0.55} length={2.6} height={0.42} segments={4} color={visuals.panelColor || '#0b2a6b'} />
                    ))}
                    {visuals.truss && [1, -1].map(side => (
                        <SolarWing key={side} side={side} inner={0.55} length={1.9} height={0.4} segments={3} color={visuals.panelColor || '#083344'} />
                    ))}
                    {visuals.bigDish && (
                        <>
                            {[1, -1].map(side => (
                                <SolarWing key={side} side={side} inner={0.5} length={1.3} height={0.34} segments={2} color={visuals.panelColor || '#0b2a6b'} />
                            ))}
                            <group position={[0, 0.05, 1.25]} rotation={[-Math.PI / 2, 0, 0]}>
                                <mesh>
                                    <sphereGeometry args={[0.75, 48, 16, 0, Math.PI * 2, 0, 0.75]} />
                                    <meshStandardMaterial color="#f4f5f7" metalness={0.2} roughness={0.35} side={THREE.DoubleSide} />
                                </mesh>
                                <mesh position={[0, 0.56, 0]}>
                                    <cylinderGeometry args={[0.015, 0.015, 0.38, 6]} />
                                    <meshStandardMaterial color="#d1d5db" metalness={0.9} roughness={0.3} />
                                </mesh>
                                <mesh position={[0, 0.37, 0]} rotation={[Math.PI, 0, 0]}>
                                    <coneGeometry args={[0.06, 0.1, 12]} />
                                    <meshStandardMaterial color="#9ca3af" metalness={0.9} roughness={0.3} />
                                </mesh>
                            </group>
                        </>
                    )}
                    {!visuals.trussArms && !visuals.truss && !visuals.bigDish && [1, -1].map(side => (
                        <SolarWing key={side} side={side} inner={visuals.compactCyl ? 0.6 : 0.5} length={visuals.compactCyl ? 1.1 : 1.6} height={0.32} segments={2} color={visuals.panelColor || '#0b2a6b'} />
                    ))}
                </group>

                {/* Antennas / payloads */}
                <group>
                    {/* L-band dome or triple dome for Zenith-1 */}
                    {visuals.tag === 'Z1-CP' ? (
                        <group position={[0, 0.6, 0]}>
                            <mesh>
                                <sphereGeometry args={[0.22, 16, 12]} />
                                <meshStandardMaterial color="#f3e7c2" metalness={0.9} roughness={0.12} />
                            </mesh>
                        </group>
                    ) : (
                        <group position={[0, 0.58, 0]}>
                            <mesh>
                                <cylinderGeometry args={[0.12, 0.14, 0.18, 12]} />
                                <meshStandardMaterial color={visuals.detailColor || '#111827'} metalness={0.95} roughness={0.08} />
                            </mesh>
                        </group>
                    )}

                    {/* small dish / helix */}
                    {visuals.type === 'meridian' && (
                        <group position={[0.5, 0.12, 0.4]} rotation={[0.6, -0.2, 0]}>
                            <mesh>
                                <torusGeometry args={[0.12, 0.03, 8, 24]} />
                                <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
                            </mesh>
                        </group>
                    )}

                    {/* altimeter sensor underside for benchmark */}
                    {visuals.type === 'benchmark' && (
                        <group position={[0, -0.6, 0]}>
                            <mesh>
                                <boxGeometry args={[0.3, 0.08, 0.3]} />
                                <meshStandardMaterial color="#e6e1d5" metalness={0.85} roughness={0.18} />
                            </mesh>
                        </group>
                    )}
                </group>

                {/* small blinking navigation strobes */}
                <group position={[0.9, 0.35, 0]}>
                    <mesh>
                        <sphereGeometry args={[0.05, 8, 8]} />
                        <meshStandardMaterial color={hovered ? '#ffffff' : '#ff2d55'} emissive={hovered ? '#ffffff' : '#ff2d55'} emissiveIntensity={hovered ? 1.5 : 0.8} />
                    </mesh>
                </group>
                <group position={[-0.9, -0.2, 0]}>
                    <mesh>
                        <sphereGeometry args={[0.04, 8, 8]} />
                        <meshStandardMaterial color="#ffffff" emissive={'#ffffff'} emissiveIntensity={0.5} />
                    </mesh>
                </group>

                {/* L-band pulse emitter (subtle) */}
                <group position={[0, -0.4, 0]}>
                    <mesh ref={pulseRef}>
                        <sphereGeometry args={[0.12, 12, 12]} />
                        <meshStandardMaterial color="#60a5fa" emissive="#60a5fa" emissiveIntensity={0.12} transparent opacity={0.6} />
                    </mesh>
                </group>

                {/* tiny retroreflector for Zenith-1 */}
                {visuals.tag === 'Z1-CP' && (
                    <mesh position={[0, -0.9, 0]}>
                        <icosahedronGeometry args={[0.08, 0]} />
                        <meshStandardMaterial color="#f5f3c6" metalness={0.98} roughness={0.05} />
                    </mesh>
                )}

                {/* subtle shadow-caster below */}
                <mesh position={[0, -1.9, 0]} rotation={[-Math.PI/2,0,0]}>
                    <ringGeometry args={[0.35, 0.9, 32]} />
                    <meshBasicMaterial color="black" transparent opacity={0.06} />
                </mesh>
            </group>

            {/* Hover tooltip using Html */}
            {hovered && (
                <TooltipHtml>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
                        <div style={{ fontWeight: 700 }}>{satellite.name}</div>
                        <div style={{ fontSize: 11, color: '#9ca3af' }}>{satellite.description}</div>
                        <div style={{ fontSize: 11, color: '#9ca3af' }}>Signal: <span style={{ color: '#60a5fa' }}>L-band • {Math.floor(60 + (Math.abs(satellite.position) % 40))}%</span></div>
                    </div>
                </TooltipHtml>
            )}
        </group>
    );
}

function SceneContent({ satellites, selectedIndex, signedIn }) {
    const targetX = satellites[selectedIndex]?.position || 0;
    const controlsRef = useRef();
    
    useFrame((state) => {
        if (controlsRef.current) {
            const currentX = controlsRef.current.target.x;
            const nextX = THREE.MathUtils.lerp(currentX, targetX, 0.05);
            
            // Move target
            controlsRef.current.target.set(nextX, 0, 0);
            // Move camera to maintain relative offset
            state.camera.position.x = nextX;
            
            controlsRef.current.update();
        }
    });

    return (
        <>
            <SpaceEnvironment />
            <ambientLight intensity={0.08} />
            <hemisphereLight args={['#bcd4ff', '#1a1030', 0.35]} />
            <directionalLight position={[6, 4, 5]} intensity={2.6} color="#fff6e8" />
            <directionalLight position={[-5, -2, -4]} intensity={0.6} color="#4f8cff" />
            <spotLight position={[targetX, -5, 0]} intensity={2} color="#4c1d95" angle={1} penumbra={1} />
            <Stars radius={150} depth={50} count={5000} factor={4} saturation={0} fade speed={1} />
            
            {satellites.map((sat, idx) => (
                 <group key={sat.id}>
                    <SatelliteModel satellite={sat} isSelected={idx === selectedIndex} />
                    <group position={[sat.position, 0, 0]}>
                         <Earth index={idx} />
                    </group>
                 </group>
            ))}
            <PassportHub satellites={satellites} signedIn={signedIn} />

            <OrbitControls 
                ref={controlsRef}
                enableZoom={false} 
                enablePan={false} 
                maxPolarAngle={Math.PI / 1.8} 
                minPolarAngle={Math.PI / 3}
                rotateSpeed={0.5}
            />
        </>
    );
}

export function ZenithScene({ satellites, selectedIndex }) {
    const signedIn = usePassportSignedIn();
    return (
        <div className="w-full h-[60vh] md:h-full absolute top-0 left-0 z-0 pointer-events-none">
            <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 6], fov: 40 }}>
                <SceneContent satellites={satellites} selectedIndex={selectedIndex} signedIn={signedIn} />
            </Canvas>
        </div>
    );
}
