import React from 'react';
import { View } from 'react-native';
import Svg, { Path, Ellipse, Circle, G, Defs, LinearGradient, Stop, Polygon, ClipPath } from 'react-native-svg';
import { Recycle } from 'lucide-react-native';

// Wreath colours, light to dark, per league.
const WREATH: Record<string, [string, string]> = {
  'Eco Starter': ['#7ddc3a', '#2f9e1f'],
  'Eco Rider': ['#8be36b', '#3aa646'],
  'Eco Warrior': ['#ffd23f', '#d9930a'],
  'Eco Crusader': ['#4cc9f5', '#0b84c4'],
  'Eco Champion': ['#4ade80', '#15803d'],
  'Eco Guardian': ['#ffd23f', '#d9930a'],
};

// Leaves up each side of the emblem: angle from the bottom, on a circle round the centre.
const LEAVES = [18, 40, 62, 84, 106, 128];
function Wreath({ id }: { id: string }) {
  const side = (dir: 1 | -1) => LEAVES.map((a) => {
    const rad = (a * Math.PI) / 180;
    const x = 50 + dir * 40 * Math.sin(rad);
    const y = 52 + 40 * Math.cos(rad);
    return (
      <G key={`${dir}-${a}`} transform={`rotate(${dir * -a} ${x} ${y})`}>
        <Ellipse cx={x + dir * 2} cy={y - 4} rx={8} ry={3.7} fill={`url(#${id})`} transform={`rotate(${dir * 28} ${x} ${y})`} />
        <Ellipse cx={x + dir * 2} cy={y + 4} rx={8} ry={3.7} fill={`url(#${id})`} transform={`rotate(${dir * -28} ${x} ${y})`} />
      </G>
    );
  });
  return <G>{side(1)}{side(-1)}</G>;
}

function Emblem({ name }: { name: string }) {
  switch (name) {
    case 'Eco Starter': // shield with a leaf
      return (
        <G>
          <Path d="M50 22 L73 30 V50 C73 64 63 73 50 79 C37 73 27 64 27 50 V30 Z" fill="#14532d" stroke="#7ddc3a" strokeWidth={4} strokeLinejoin="round" />
          <Path d="M39 62 C36 46 46 37 64 36 C65 54 56 65 43 60 M39 65 L53 48" fill="#7ddc3a" stroke="#14532d" strokeWidth={1.6} strokeLinecap="round" />
        </G>
      );
    case 'Eco Warrior': // sun
      return (
        <G>
          {Array.from({ length: 8 }, (_, i) => (
            <Path key={i} d="M50 23 L54 32 H46 Z" fill="#ffc21a" transform={`rotate(${i * 45} 50 50)`} />
          ))}
          <Circle cx={50} cy={50} r={14} fill="#ffc21a" />
        </G>
      );
    case 'Eco Crusader': // wind turbine
      return (
        <G>
          <Path d="M48.5 50 L46 80 H54 L51.5 50 Z" fill="#6fc6ec" />
          {[0, 120, 240].map((a) => <Path key={a} d="M50 48 C45 40 47 28 50 21 C53 28 54 40 50 48 Z" fill="#a9e2fb" stroke="#0b84c4" strokeWidth={1.4} transform={`rotate(${a} 50 48)`} />)}
          <Circle cx={50} cy={48} r={3.6} fill="#0b84c4" />
        </G>
      );
    case 'Eco Champion': // cut gem
      return (
        <G>
          <Polygon points="50,18 73,31 73,59 50,76 27,59 27,31" fill="#4f46e5" />
          <Polygon points="50,18 73,31 60,38 40,38 27,31" fill="#60c8ff" />
          <Polygon points="27,31 40,38 36,56 27,59" fill="#3b82f6" />
          <Polygon points="73,31 60,38 64,56 73,59" fill="#4f5df0" />
          <Polygon points="40,38 60,38 64,56 50,64 36,56" fill="#6d5cf6" />
          <Polygon points="27,59 36,56 50,64 50,76" fill="#5b21b6" />
          <Polygon points="73,59 64,56 50,64 50,76" fill="#7c3aed" />
        </G>
      );
    case 'Eco Guardian': // globe with a crown
      return (
        <G>
          <Defs><ClipPath id="lg-globe"><Circle cx={50} cy={54} r={21} /></ClipPath></Defs>
          <Circle cx={50} cy={54} r={21} fill="#1d8fe0" />
          <G clipPath="url(#lg-globe)">
            <Path d="M34 38 C44 34 52 40 47 48 C43 54 36 52 32 58 C26 52 28 42 34 38 Z" fill="#3fbf5f" />
            <Path d="M56 46 C66 42 74 50 70 60 C66 70 56 70 55 62 C54 56 50 52 56 46 Z" fill="#3fbf5f" />
            <Path d="M38 64 C44 62 48 68 45 76 C38 76 34 70 38 64 Z" fill="#3fbf5f" />
          </G>
          <Path d="M35 29 L32 11 L42 19 L50 7 L58 19 L68 11 L65 29 Z" fill="#ffc21a" stroke="#d9930a" strokeWidth={1.2} strokeLinejoin="round" />
        </G>
      );
    default:
      return null; // Eco Rider uses the recycle icon, drawn over the wreath
  }
}

// A league's emblem inside a laurel wreath (KAR-1335).
export function LeagueBadge({ name, size = 56 }: { name: string; size?: number }) {
  const [light, deep] = WREATH[name] || WREATH['Eco Starter'];
  const id = `lg-${name.replace(/\s/g, '')}`;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100" style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={light} />
            <Stop offset="1" stopColor={deep} />
          </LinearGradient>
        </Defs>
        <Wreath id={id} />
        <Emblem name={name} />
      </Svg>
      {/* Own layer: on web the absolute Svg would otherwise paint over the icon. */}
      {name === 'Eco Rider' && <View style={{ position: 'absolute', zIndex: 1 }}><Recycle size={Math.round(size * 0.48)} color="#5fce58" strokeWidth={2.4} /></View>}
    </View>
  );
}
