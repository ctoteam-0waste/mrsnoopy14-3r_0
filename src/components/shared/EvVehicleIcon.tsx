import React from 'react';
import { SvgXml } from 'react-native-svg';
import { EV_VEHICLE_SVG } from './evVehicleSvg';

export function EvVehicleIcon({ size = 30 }: { size?: number }) {
  return <SvgXml xml={EV_VEHICLE_SVG} width={size} height={size} />;
}
