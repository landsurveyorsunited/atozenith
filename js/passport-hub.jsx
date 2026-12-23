import React, { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line, useTexture } from '@react-three/drei';
import { readSignedIn, signInWithPassport, SESSION_KEY } from './passport-session.js';

// Passport hub: one gold disc in the scene, linked to every satellite by a beam.
// Signed in: beams glow gold. Signed out: beams dim and dash; clicking the hub signs in.

const GOLD = '#f59e0b';
const DIM = '#6b7280';
export const HUB_POS = [16, 1.3, -3];

// True while the visitor has a Passport session. The SDK badge announces changes with
// a non-bubbling "passport-session" event, so listen in the capture phase on window.
export function usePassportSignedIn() {
    const [signedIn, setSignedIn] = useState(readSignedIn);
    useEffect(() => {
        const onSession = (e) => setSignedIn(!!e.detail);
        window.addEventListener('passport-session', onSession, true);
        return () => window.removeEventListener('passport-session', onSession, true);
    }, []);
    return signedIn;
}

export function PassportHub({ satellites, signedIn }) {
    const groupRef = useRef();
    const ringRef = useRef();
    const tex = useTexture('./a-to-z_sticker.svg');

    useFrame((state) => {
        const t = state.clock.elapsedTime;
        if (groupRef.current) groupRef.current.rotation.y = Math.sin(t * 0.6) * 0.5;
        if (ringRef.current) ringRef.current.rotation.z = t * 0.25;
    });

    const color = signedIn ? GOLD : DIM;
    const signIn = (e) => { e.stopPropagation(); if (!signedIn) signInWithPassport(); };

    return (
        <group>
            <group position={HUB_POS}>
                <group ref={groupRef}>
                    <mesh rotation={[Math.PI / 2, 0, 0]} onClick={signIn}>
                        <cylinderGeometry args={[0.9, 0.9, 0.08, 64]} />
                        <meshStandardMaterial color={color} metalness={0.9} roughness={0.25} emissive={signedIn ? GOLD : '#000000'} emissiveIntensity={signedIn ? 0.25 : 0} />
                    </mesh>
                    <mesh position={[0, 0, 0.05]} onClick={signIn}>
                        <planeGeometry args={[1.1, 1.1 / 1.544]} />
                        <meshBasicMaterial map={tex} transparent toneMapped={false} />
                    </mesh>
                </group>
                <mesh ref={ringRef} rotation={[Math.PI / 2, 0, 0]}>
                    <torusGeometry args={[1.25, 0.03, 16, 96]} />
                    <meshStandardMaterial color={color} metalness={0.9} roughness={0.3} emissive={signedIn ? GOLD : '#000000'} emissiveIntensity={signedIn ? 0.4 : 0} />
                </mesh>
            </group>

            {satellites.map((sat) => (
                <Line
                    key={'beam-' + sat.id}
                    points={[HUB_POS, [sat.position, 0, 0]]}
                    color={color}
                    lineWidth={signedIn ? 1.4 : 1}
                    dashed={!signedIn}
                    dashSize={0.25}
                    gapSize={0.2}
                    transparent
                    opacity={signedIn ? 0.85 : 0.3}
                />
            ))}
        </group>
    );
}
