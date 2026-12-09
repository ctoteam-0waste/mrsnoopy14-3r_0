import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path, Ellipse, ClipPath, Defs, LinearGradient, Stop, G, Rect } from 'react-native-svg';

// A WhatsApp-style default avatar that reflects the user's gender: a white
// silhouette (face + shoulders) with hair — short for male, shoulder-length for
// female — on a saturated gender-coloured circle. Everything (including the
// optional white ring) is drawn inside the SVG so the fill reaches the edge
// with no gap. Reads well on both the green header and the white profile card.
type Gender = string | null | undefined;

const HAIR = 'rgba(15,23,42,0.4)'; // dark, semi-transparent — reads as hair on the white face
const BODY = '#ffffff';

function grad(gender: Gender): [string, string] {
  const g = String(gender || '').toLowerCase();
  if (g === 'male') return ['#60a5fa', '#2563eb'];
  if (g === 'female') return ['#f472b6', '#db2777'];
  return ['#34d399', '#059669']; // other / not specified — brand green
}

export function UserAvatar({ gender, size = 48, ring }: { gender?: Gender; size?: number; ring?: boolean }) {
  const [c1, c2] = grad(gender);
  const female = String(gender || '').toLowerCase() === 'female';
  const uid = useMemo(() => Math.random().toString(36).slice(2, 8), []);
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <ClipPath id={`clip-${uid}`}><Circle cx="50" cy="50" r="50" /></ClipPath>
          <LinearGradient id={`bg-${uid}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c1} />
            <Stop offset="1" stopColor={c2} />
          </LinearGradient>
        </Defs>

        {/* Gender-coloured disc — fills edge to edge */}
        <G clipPath={`url(#clip-${uid})`}>
          <Rect x="0" y="0" width="100" height="100" fill={`url(#bg-${uid})`} />

          {/* Shoulders — wide rounded body, clipped by the disc at the bottom */}
          <Ellipse cx="50" cy="98" rx="33" ry="35" fill={BODY} />

          {female ? (
            <>
              {/* Hair behind the head + two locks onto the shoulders */}
              <Circle cx="50" cy="35" r="19" fill={HAIR} />
              <Ellipse cx="32" cy="50" rx="6.5" ry="13" fill={HAIR} />
              <Ellipse cx="68" cy="50" rx="6.5" ry="13" fill={HAIR} />
              <Circle cx="50" cy="38" r="15" fill={BODY} />
            </>
          ) : (
            <>
              <Circle cx="50" cy="37" r="16" fill={BODY} />
              {/* Short hair cap */}
              <Path d="M34 37 C34 22 66 22 66 37 C61 29 56 26 50 26 C44 26 39 29 34 37 Z" fill={HAIR} />
            </>
          )}
        </G>

        {/* Optional white ring, drawn inside the disc edge so no background shows through */}
        {ring && <Circle cx="50" cy="50" r="47" fill="none" stroke="#ffffff" strokeWidth="5" opacity={0.95} />}
      </Svg>
    </View>
  );
}
