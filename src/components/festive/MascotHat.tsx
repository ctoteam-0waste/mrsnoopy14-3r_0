import React, { useMemo, useState } from 'react';
import { Image, View } from 'react-native';
import Svg, { Circle, Path, Rect, Defs, LinearGradient, Stop } from 'react-native-svg';
import type { MascotHat as Hat } from '../../theme/festival';

// A festival hat for Earth Buddy, sized and placed for the mascot artwork of `img` px
// (the artwork's box, before any face-crop offset). The theme file picks the hat, so
// it comes and goes with the event and needs no app release.
export function MascotHat({ hat, img, offset }: { hat: Hat; img: number; offset: { left: number; top: number } }) {
  const [failed, setFailed] = useState(false);
  // Each copy needs its own gradient id: on the web the same id on two screens clashes.
  const gid = useMemo(() => `kvPartyHat${Math.random().toString(36).slice(2, 8)}`, []);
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
  const w = img * 0.58;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: offset.left + img * 0.22, top: offset.top - img * 0.115, width: w, height: w * 0.72 }}>
      <Svg width="100%" height="100%" viewBox="0 0 100 72">
        <Path d="M12 60 C16 30 42 6 68 11 C84 14 94 25 93 40 C88 32 80 28 72 31 C78 41 83 50 87 60 Z" fill="#dc2626" />
        <Path d="M24 50 C30 30 46 16 64 15" stroke="#f87171" strokeWidth={5} strokeLinecap="round" fill="none" opacity={0.75} />
        <Rect x={4} y={50} width={88} height={19} rx={9.5} fill="#ffffff" />
        <Rect x={4} y={60} width={88} height={9} rx={4.5} fill="#e5e7eb" />
        <Circle cx={92} cy={41} r={8} fill="#ffffff" />
        <Circle cx={90} cy={39} r={3} fill="#f8fafc" />
      </Svg>
    </View>
  );
}
