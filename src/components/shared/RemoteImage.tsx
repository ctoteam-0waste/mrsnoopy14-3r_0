import React, { useEffect, useState } from 'react';
import { Image, View, Platform, ImageStyle, StyleProp, ViewStyle } from 'react-native';
import { SvgUri } from 'react-native-svg';
import { remoteImage } from '../../utils/remoteImage';

const isSvg = (uri: string) => /\.svg($|\?)/i.test(uri);

// A remote cover picture. On iOS and Android <Image> can't draw SVG files, so those go
// through react-native-svg. With no picture, or one that fails to load, the fallback
// colour fills the space instead of leaving it blank.
export function RemoteImage({ uri, style, fallbackColor }: {
  uri: string | null | undefined;
  style: StyleProp<ImageStyle>;
  fallbackColor: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);

  const box = style as StyleProp<ViewStyle>;
  if (!uri || failed) return <View style={[box, { backgroundColor: fallbackColor }]} />;
  if (isSvg(uri) && Platform.OS !== 'web') {
    return (
      <View style={[box, { overflow: 'hidden', backgroundColor: fallbackColor }]}>
        <SvgUri uri={uri} width="100%" height="100%" preserveAspectRatio="xMidYMid slice" onError={() => setFailed(true)} />
      </View>
    );
  }
  return <Image source={remoteImage(uri)} style={style} resizeMode="cover" onError={() => setFailed(true)} />;
}
