import React, { useRef, useState } from 'react';
import { View, Text, TouchableOpacity, Modal, ScrollView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronDown, X } from 'lucide-react-native';
import { useTheme, makeStyles } from '../../theme';
import { MONTHS, MAX_AGE, ageFromDob, daysInMonth, dobError, todayInIndia } from '../../utils/dateOfBirth';

const ROW_HEIGHT = 48;
const LIST_HEIGHT = 340;

type Option = { value: number; label: string };

// One of the three boxes: opens a list, scrolled to the chosen value (or `startAt`).
function Picker({ label, shown, value, options, startAt, onSelect, flex }: {
  label: string; shown: string; value: number | null; options: Option[]; startAt?: number; onSelect: (v: number) => void; flex: number;
}) {
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const list = useRef<ScrollView>(null);

  const scrollToChoice = () => {
    const index = options.findIndex((o) => o.value === (value ?? startAt));
    if (index > 0) list.current?.scrollTo({ y: Math.max(0, (index - 2) * ROW_HEIGHT), animated: false });
  };

  return (
    <>
      <TouchableOpacity
        style={[s.field, { flex }]}
        activeOpacity={0.8}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label} of birth${shown ? `, ${shown}` : ''}`}
      >
        <Text style={[s.fieldText, !shown && s.placeholder]} numberOfLines={1}>{shown || label}</Text>
        <ChevronDown size={16} color={colors.textFaint} />
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={s.overlay} activeOpacity={1} onPress={() => setOpen(false)}>
          <TouchableOpacity style={[s.sheet, Platform.OS !== 'web' && { paddingBottom: Math.max(28, insets.bottom + 20) }]} activeOpacity={1}>
            <View style={s.sheetHead}>
              <Text style={s.sheetTitle}>{label} of birth</Text>
              <TouchableOpacity onPress={() => setOpen(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Close">
                <X size={22} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView ref={list} style={{ maxHeight: LIST_HEIGHT }} onContentSizeChange={scrollToChoice}>
              {options.map((o) => (
                <TouchableOpacity key={o.value} style={s.option} onPress={() => { onSelect(o.value); setOpen(false); }} accessibilityRole="button">
                  <Text style={[s.optionText, value === o.value && s.optionActive]}>{o.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </>
  );
}

// Day, Month and Year boxes with the age worked out below. `value` is "YYYY-MM-DD", or
// '' until all three are chosen. The age is for showing only: the backend works it out
// from the date of birth.
export function DateOfBirthField({ value, onChange }: { value: string; onChange: (dob: string) => void }) {
  const s = useStyles();
  const [y0, m0, d0] = value ? value.split('-').map(Number) : [null, null, null];
  const [day, setDay] = useState<number | null>(d0);
  const [month, setMonth] = useState<number | null>(m0);
  const [year, setYear] = useState<number | null>(y0);

  const thisYear = Number(todayInIndia().slice(0, 4));
  // Until a year is chosen, allow 29 February.
  const maxDay = (m: number | null, y: number | null) => (m ? daysInMonth(m, y ?? 2000) : 31);

  const update = (d: number | null, m: number | null, y: number | null) => {
    // e.g. 31 with February: the day has to be chosen again.
    const realDay = d && d <= maxDay(m, y) ? d : null;
    setDay(realDay);
    setMonth(m);
    setYear(y);
    onChange(realDay && m && y ? `${y}-${String(m).padStart(2, '0')}-${String(realDay).padStart(2, '0')}` : '');
  };

  const days = Array.from({ length: maxDay(month, year) }, (_, i) => ({ value: i + 1, label: String(i + 1) }));
  const months = MONTHS.map((label, i) => ({ value: i + 1, label }));
  const years = Array.from({ length: MAX_AGE + 1 }, (_, i) => ({ value: thisYear - i, label: String(thisYear - i) }));

  const error = dobError(value);

  return (
    <View>
      <View style={s.row}>
        <Picker label="Day" shown={day ? String(day) : ''} value={day} options={days} onSelect={(d) => update(d, month, year)} flex={1} />
        <Picker label="Month" shown={month ? MONTHS[month - 1].slice(0, 3) : ''} value={month} options={months} onSelect={(m) => update(day, m, year)} flex={1.25} />
        <Picker label="Year" shown={year ? String(year) : ''} value={year} options={years} startAt={thisYear - 25} onSelect={(y) => update(day, month, y)} flex={1.2} />
      </View>
      {error ? (
        <Text style={s.errorText}>{error}</Text>
      ) : value ? (
        <Text style={s.age}>Age: {ageFromDob(value)}</Text>
      ) : (
        <Text style={s.hint}>Choose the day, month and year to save your details.</Text>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', gap: 8 },
  field: { minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4, backgroundColor: c.inputBg, borderWidth: 1, borderColor: c.border, borderRadius: 14, paddingHorizontal: 12, height: 52 },
  fieldText: { flex: 1, fontSize: 15, color: c.text, fontWeight: '600' },
  placeholder: { color: c.textFaint, fontWeight: '500' },
  age: { fontSize: 14, color: c.text, fontWeight: '700', marginTop: 8, marginLeft: 2 },
  hint: { fontSize: 12, color: c.textMuted, fontWeight: '600', marginTop: 8, marginLeft: 2 },
  errorText: { fontSize: 12, color: c.danger, fontWeight: '600', marginTop: 8, marginLeft: 2 },

  overlay: { flex: 1, backgroundColor: c.overlay, justifyContent: 'flex-end' },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, paddingBottom: 28, maxWidth: 560, width: '100%', alignSelf: 'center' },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sheetTitle: { fontSize: 17, fontWeight: '900', color: c.text },
  option: { height: ROW_HEIGHT, justifyContent: 'center', paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: c.border },
  optionText: { fontSize: 15, color: c.text, fontWeight: '600' },
  optionActive: { color: '#15803d', fontWeight: '800' },
}));
