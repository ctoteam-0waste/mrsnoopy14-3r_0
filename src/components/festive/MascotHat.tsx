import React, { useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import Svg, { Circle, Path, Defs, LinearGradient, RadialGradient, Stop, G } from 'react-native-svg';
import type { MascotHat as Hat } from '../../theme/festival';

// A festival hat for Earth Buddy, sized and placed for the mascot artwork of `img` px
// (the artwork's box, before any face-crop offset). The theme file picks the hat, so
// it comes and goes with the event and needs no app release.
export function MascotHat({ hat, img, offset }: { hat: Hat; img: number; offset: { left: number; top: number } }) {
  const [failed, setFailed] = useState(false);
  // Each copy needs its own gradient id: on the web the same id on two screens clashes.
  const gid = useMemo(() => `kvHat${Math.random().toString(36).slice(2, 8)}`, []);
  if (hat.kind === 'party') {
    // Gold glitter cone with a star on top and a zigzag trim, sitting on the crown.
    const w = img * 0.333;
    return (
      <View pointerEvents="none" style={{ position: 'absolute', left: offset.left + img * 0.267, top: offset.top - img * 0.242, width: w, height: w * 1.15, transform: [{ rotate: '-8deg' }], transformOrigin: '50% 90%' }}>
        <Svg width="100%" height="100%" viewBox="0 0 60 69">
          <Defs>
            <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#fde68a" />
              <Stop offset="0.5" stopColor="#f59e0b" />
              <Stop offset="1" stopColor="#b45309" />
            </LinearGradient>
          </Defs>
          <Path d="M30 9 L53 60 Q30 67 7 60 Z" fill={`url(#${gid})`} />
          <Path d="M30 9 L20 40" stroke="#fff7d6" strokeWidth={2.4} strokeLinecap="round" opacity={0.7} />
          <Circle cx={24} cy={44} r={1.4} fill="#ffffff" />
          <Circle cx={36} cy={34} r={1.2} fill="#ffffff" />
          <Circle cx={40} cy={50} r={1.5} fill="#ffffff" />
          <Circle cx={29} cy={25} r={1} fill="#ffffff" />
          <Path d="M5 59 l4 6 4-6 4 6 4-6 4 6 4-6 4 6 4-6 4 6 4-6 4 6 4-6" stroke="#fde047" strokeWidth={2.6} fill="none" strokeLinejoin="round" />
          <Path d="M30 0 l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6-5-2.9-5 2.9 1.2-5.6-4.2-3.8 5.6-.6z" fill="#fef08a" stroke="#f59e0b" strokeWidth={0.8} />
        </Svg>
      </View>
    );
  }
  if (hat.kind === 'image') {
    if (failed) return null;
    const w = img * 0.6;
    return (
      <Image
        source={{ uri: hat.uri }}
        onError={() => setFailed(true)}
        resizeMode="contain"
        style={{ position: 'absolute', left: offset.left + img * 0.2, top: offset.top - img * 0.06, width: w, height: w * 0.75 }}
      />
    );
  }
  // Santa hat drawn in the artwork's own 320 px space: a curved fur band on the forehead, the
  // cap over the crown and leaf, flopping to the right; tilted a little.
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: offset.left, top: offset.top - img * 0.2, width: img, height: img * 1.2 }}>
      <Svg width="100%" height="100%" viewBox="0 -64 320 384">
        <Defs>
          <LinearGradient id={`${gid}r`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#f05252" />
            <Stop offset="0.55" stopColor="#dc2626" />
            <Stop offset="1" stopColor="#9f1d1d" />
          </LinearGradient>
          <LinearGradient id={`${gid}w`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset="0.65" stopColor="#f8fafc" />
            <Stop offset="1" stopColor="#d4dbe5" />
          </LinearGradient>
          <RadialGradient id={`${gid}p`} cx="0.38" cy="0.35" r="0.7">
            <Stop offset="0" stopColor="#ffffff" />
            <Stop offset="0.75" stopColor="#f1f5f9" />
            <Stop offset="1" stopColor="#cbd5e1" />
          </RadialGradient>
        </Defs>
        <G transform="rotate(-8 150 70)">
          <Path d="M66 86 C62 22 122 -30 190 -28 C242 -26 276 6 274 50 C262 34 244 28 230 34 C234 52 234 66 234 80 Q150 18 66 86 Z" fill={`url(#${gid}r)`} />
          <Path d="M88 60 C96 18 134 -12 184 -14" stroke="#fca5a5" strokeWidth={7} strokeLinecap="round" fill="none" opacity={0.5} />
          <Path d="M230 34 C242 28 258 32 270 44" stroke="#7f1d1d" strokeWidth={4} strokeLinecap="round" fill="none" opacity={0.3} />
          <Path d="M64 86 Q150 22 236 80" stroke={`url(#${gid}w)`} strokeWidth={28} strokeLinecap="round" fill="none" />
          <Path d="M66 98 Q150 36 236 92" stroke="#cbd5e1" strokeWidth={3} strokeLinecap="round" fill="none" opacity={0.7} />
          <Circle cx={272} cy={56} r={17} fill={`url(#${gid}p)`} />
        </G>
      </Svg>
    </View>
  );
}
