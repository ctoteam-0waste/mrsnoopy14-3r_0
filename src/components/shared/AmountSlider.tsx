import React, { useMemo, useRef, useState } from 'react';
import { View, Text, PanResponder } from 'react-native';
import { formatInr } from '../../services/payout';
import { useTheme, makeStyles } from '../../theme';

const THUMB = 28;

// A slider that only rests on the given amounts. Amounts the user can't take are greyed
// out and can't be dragged to. An amount typed elsewhere that isn't a stop (₹700) leaves
// the thumb, faded, on the stop below it.
export function AmountSlider({ options, value, isDisabled, onChange }: {
  options: number[];
  value: number;
  isDisabled: (amount: number) => boolean;
  onChange: (amount: number) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const track = Math.max(0, width - THUMB);
  const stopX = (i: number) => (track * i) / (options.length - 1);

  // The pan handlers are made once, so they read the latest props from here.
  const live = useRef({ options, value, isDisabled, onChange, track });
  live.current = { options, value, isDisabled, onChange, track };
  const startX = useRef(0);

  const pan = useMemo(() => {
    const moveTo = (x: number) => {
      const { options: opts, isDisabled: off, value: now, onChange: set, track: w } = live.current;
      if (w <= 0) return;
      const at = ((x - THUMB / 2) / w) * (opts.length - 1);
      const open = opts.map((o, i) => ({ o, i })).filter(({ o }) => !off(o));
      if (!open.length) return;
      const nearest = open.reduce((a, b) => (Math.abs(b.i - at) < Math.abs(a.i - at) ? b : a));
      if (nearest.o !== now) set(nearest.o);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => { startX.current = e.nativeEvent.locationX; moveTo(startX.current); },
      onPanResponderMove: (_, g) => moveTo(startX.current + g.dx),
    });
  }, []);

  const allOff = options.every(isDisabled);
  const exact = options.indexOf(value);
  const below = options.reduce((last, o, i) => (o <= value ? i : last), 0);
  const index = exact >= 0 ? exact : below;

  const step = (by: number) => {
    const next = exact >= 0 ? options[exact + by]
      : value < options[0] ? (by > 0 ? options[0] : undefined)
      : options[by > 0 ? below + 1 : below];
    if (next != null && !isDisabled(next)) onChange(next);
  };

  return (
    <View
      style={styles.wrap}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Amount to withdraw"
      accessibilityValue={{ text: value > 0 ? `₹${value}` : 'Not chosen' }}
      accessibilityState={{ disabled: allOff }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      {...pan.panHandlers}
    >
      <View style={styles.bar} pointerEvents="none">
        {value > 0 && <View style={[styles.fill, { width: stopX(index) }]} />}
      </View>
      {width > 0 && options.map((o, i) => (
        <View
          key={o}
          pointerEvents="none"
          style={[styles.stop, { left: THUMB / 2 + stopX(i) - 5 }, value > 0 && i <= index && !isDisabled(o) && { backgroundColor: colors.primary }]}
        />
      ))}
      {width > 0 && !allOff && (
        <View pointerEvents="none" style={[styles.thumb, { left: stopX(index) }, exact < 0 && styles.thumbFaded]} />
      )}
      {width > 0 && options.map((o, i) => (
        <Text
          key={`l${o}`}
          pointerEvents="none"
          style={[
            styles.stopLabel,
            i === 0 ? { left: 0, textAlign: 'left' } : i === options.length - 1 ? { right: 0, textAlign: 'right' } : { left: THUMB / 2 + stopX(i) - 35 },
            i === exact && { color: colors.primary },
            isDisabled(o) && { opacity: 0.4 },
          ]}
        >
          {formatInr(o)}
        </Text>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { height: 68, marginTop: 14, justifyContent: 'flex-start', cursor: 'pointer' as any, userSelect: 'none' as any, touchAction: 'pan-y' as any },
  bar: { position: 'absolute', left: THUMB / 2, right: THUMB / 2, top: 15, height: 6, borderRadius: 3, backgroundColor: c.borderStrong, overflow: 'hidden' },
  fill: { height: 6, backgroundColor: c.primary },
  stop: { position: 'absolute', top: 13, width: 10, height: 10, borderRadius: 5, backgroundColor: c.borderStrong },
  thumb: { position: 'absolute', top: 4, width: THUMB, height: THUMB, borderRadius: THUMB / 2, backgroundColor: c.primary, borderWidth: 4, borderColor: 'white', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 4, elevation: 4 },
  thumbFaded: { backgroundColor: c.textFaint },
  stopLabel: { position: 'absolute', top: 38, width: 70, textAlign: 'center', fontSize: 12, fontWeight: '700', color: c.textMuted },
}));
