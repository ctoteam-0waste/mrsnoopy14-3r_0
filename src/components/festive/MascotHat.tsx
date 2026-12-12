import React, { useState } from 'react';
import { Image, View } from 'react-native';
import Svg, { Circle, Ellipse, Path, Rect, G } from 'react-native-svg';
import type { MascotHat as Hat } from '../../theme/festival';

// A festival hat for Earth Buddy, sized and placed for the mascot artwork of `img` px
// (the artwork's box, before any face-crop offset). The theme file picks the hat, so
// it comes and goes with the event and needs no app release.
export function MascotHat({ hat, img, offset }: { hat: Hat; img: number; offset: { left: number; top: number } }) {
  const [failed, setFailed] = useState(false);
  if (hat.kind === 'party') {
    const w = img * 0.32;
    return (
      <View pointerEvents="none" style={{ position: 'absolute', left: offset.left + img * 0.32, top: offset.top - img * 0.15, width: w, height: w * 1.15, transform: [{ rotate: '-6deg' }] }}>
        <Svg width="100%" height="100%" viewBox="0 0 60 69">
          <Path d="M30 8 L54 62 Q30 70 6 62 Z" fill="#facc15" />
          <G opacity={0.9}>
            <Path d="M22 26 L38 26 L41 33 L19 33 Z" fill="#7c3aed" />
            <Path d="M15 42 L45 42 L48 49 L12 49 Z" fill="#7c3aed" />
          </G>
          <Path d="M30 8 L18 36" stroke="#fff7d6" strokeWidth={3} strokeLinecap="round" opacity={0.6} />
          <Ellipse cx={30} cy={62} rx={25} ry={5} fill="#eab308" />
          <Circle cx={30} cy={7} r={7} fill="#f472b6" />
          <Circle cx={28} cy={5} r={2.2} fill="#fff" opacity={0.7} />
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
