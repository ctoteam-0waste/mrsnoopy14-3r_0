import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, FlatList, ScrollView,
  ActivityIndicator, Keyboard, Modal,
  StatusBar, Platform, KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MapPin, ArrowLeft, Navigation2, Home, Briefcase, MapPinned, Pencil, X } from 'lucide-react-native';
import * as Location from 'expo-location';
import { mapService, MapSuggestion } from '../../services/mapService';
import { MapPicker } from './MapPicker';
import { isWithinServiceArea, GURUGRAM_CENTER } from '../../utils/serviceArea';
import { useTheme, makeStyles } from '../../theme';

export interface AddressDetails {
  houseNo: string;
  building?: string;
  landmark?: string;
  receiverName?: string;
  receiverPhone?: string;
  label?: string; // 'Home' | 'Work' | 'Other'
  area: string;   // reverse-geocoded area address
  fullAddress: string;
  coordinates: [number, number];
}

function suggestionKey(item: MapSuggestion): string {
  return item.eLoc || `${item.lat}-${item.lng}`;
}

// Compose the flat address string the backend stores today, from all detail parts.
// The backend only persists `fullAddress`, so receiver contact is folded in here
// (otherwise it would be dropped) — this reaches the agent on the booking.
function composeFullAddress(
  houseNo: string, building: string, area: string, landmark: string,
  receiverName: string, receiverPhone: string,
): string {
  const parts = [houseNo.trim(), building.trim(), area].filter(Boolean);
  let full = parts.join(', ');
  if (landmark.trim()) full += ` (near ${landmark.trim()})`;
  const contact = [receiverName.trim(), receiverPhone.trim()].filter(Boolean).join(' ');
  if (contact) full += ` — Contact: ${contact}`;
  return full;
}

// Used only when no GPS/profile coordinate is available yet. This was the India
// centroid, which at street zoom opened the map on empty land in Madhya Pradesh,
// outside the service area — Confirm stayed disabled, so a first-time user could
// only add an address by searching. Start inside the service area instead.
const DEFAULT_CENTER: [number, number] = [GURUGRAM_CENTER.lon, GURUGRAM_CENTER.lat];

const LABELS = [
  { key: 'Home', icon: Home },
  { key: 'Work', icon: Briefcase },
  { key: 'Other', icon: MapPinned },
];

interface AddressSearchProps {
  visible: boolean;
  onDismiss?: () => void;
  onSelect: (address: string, coords: [number, number], details?: AddressDetails) => void;
  onCancel: () => void;
  userCoords?: [number, number] | null;
  initialDetails?: Partial<AddressDetails>;
  // Edit: opens on the details form at userCoords, with initialArea as the location.
  editing?: boolean;
  initialArea?: string;
}

export function AddressSearch({ visible, onSelect, onCancel, onDismiss, userCoords, initialDetails, editing, initialArea }: AddressSearchProps) {
  const styles = useStyles();
  const { colors, isDark } = useTheme();
  const [step, setStep] = useState<'map' | 'details'>('map');

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<MapSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [center, setCenter] = useState<[number, number]>(userCoords || DEFAULT_CENTER);
  const [resolvedAddress, setResolvedAddress] = useState('');
  const [resolvedCoords, setResolvedCoords] = useState<[number, number] | null>(null);
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [isOutOfServiceArea, setIsOutOfServiceArea] = useState(false);
  // The map is created only after the open effect has set this session's start
  // point. Mounted in the same render as `visible`, it was built on the previous
  // (or India-centroid) center, so the pin sat outside Gurugram while the sheet
  // showed the right address.
  const [mapMounted, setMapMounted] = useState(false);

  // Details form
  const [houseNo, setHouseNo] = useState('');
  const [building, setBuilding] = useState('');
  const [landmark, setLandmark] = useState('');
  const [receiverName, setReceiverName] = useState('');
  const [receiverPhone, setReceiverPhone] = useState('');
  const [label, setLabel] = useState('Home');
  const [toast, setToast] = useState<string | null>(null);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const geocodeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<TextInput>(null);

  // On a slow network replies can arrive out of order. Each request takes a
  // sequence number and only the newest one may touch state, so a late reply
  // for an old pin / old query can't overwrite the current one.
  const geocodeSeqRef = useRef(0);
  const searchSeqRef = useRef(0);
  const [geocodeFailed, setGeocodeFailed] = useState(false);
  const lastGeocodeCoordsRef = useRef<[number, number] | null>(null);

  const reverseGeocodeCenter = useCallback((coords: [number, number]) => {
    if (geocodeDebounceRef.current) clearTimeout(geocodeDebounceRef.current);
    lastGeocodeCoordsRef.current = coords;
    const seq = ++geocodeSeqRef.current;
    setGeocodeFailed(false);
    geocodeDebounceRef.current = setTimeout(async () => {
      setIsGeocoding(true);
      try {
        const result = await mapService.reverseGeocode(coords[1], coords[0]);
        if (seq !== geocodeSeqRef.current) return;
        const address = result.formattedAddress || [result.locality, result.city, result.state].filter(Boolean).join(', ');
        setResolvedAddress(address);
        setResolvedCoords(coords);
        setIsOutOfServiceArea(!isWithinServiceArea(coords[1], coords[0]));
      } catch (e: any) {
        if (seq !== geocodeSeqRef.current) return;
        console.error('[AddressSearch] Reverse geocode error:', e?.response?.status, e?.code || e?.message);
        setResolvedAddress('');
        setResolvedCoords(null);
        setIsOutOfServiceArea(false);
        setGeocodeFailed(true);
      } finally {
        if (seq === geocodeSeqRef.current) setIsGeocoding(false);
      }
    }, 350);
  }, []);

  const retryGeocode = () => {
    if (lastGeocodeCoordsRef.current) reverseGeocodeCenter(lastGeocodeCoordsRef.current);
  };

  // Reset state whenever modal opens
  useEffect(() => {
    if (visible) {
      setStep('map');
      setQuery('');
      setSuggestions([]);
      setError(null);
      setToast(null);
      setIsOutOfServiceArea(false);
      setHouseNo(initialDetails?.houseNo || '');
      setBuilding(initialDetails?.building || '');
      setLandmark(initialDetails?.landmark || '');
      setReceiverName(initialDetails?.receiverName || '');
      setReceiverPhone(initialDetails?.receiverPhone || '');
      setLabel(initialDetails?.label || 'Home');
      const start = (userCoords && typeof userCoords[0] === 'number' && typeof userCoords[1] === 'number')
        ? userCoords
        : DEFAULT_CENTER;
      setCenter(start);
      beforeMapRef.current = null;
      if (editing && userCoords && initialArea) {
        setResolvedCoords(userCoords);
        setResolvedAddress(initialArea);
        setIsOutOfServiceArea(!isWithinServiceArea(userCoords[1], userCoords[0]));
        setStep('details');
      } else {
        reverseGeocodeCenter(start);
      }
      setMapMounted(true);

      // No coordinate passed in (e.g. first address from Profile): if location
      // permission was already granted, move to the phone's last known position.
      // Never prompts — the GPS button still asks when the user wants it.
      if (start === DEFAULT_CENTER && Platform.OS !== 'web') {
        let cancelled = false;
        (async () => {
          try {
            const { status } = await Location.getForegroundPermissionsAsync();
            if (status !== 'granted') return;
            const loc = await Location.getLastKnownPositionAsync();
            if (cancelled || !loc) return;
            const coords: [number, number] = [loc.coords.longitude, loc.coords.latitude];
            setCenter(coords);
            reverseGeocodeCenter(coords);
          } catch {
            // Stay on the default centre; search and drag still work.
          }
        })();
        return () => { cancelled = true; };
      }
    } else {
      setMapMounted(false);
    }
  }, [visible]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = query.trim();
    const seq = ++searchSeqRef.current;
    if (trimmed.length < 2) {
      setSuggestions([]);
      setError(null);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const lat = center[1];
        const lng = center[0];
        const results = await mapService.autosuggest(trimmed, lat, lng);
        if (seq !== searchSeqRef.current) return; // a newer search is in flight
        setSuggestions(results);
        setError(results.length === 0 ? 'No results found. Try a different keyword.' : null);
      } catch (e: any) {
        if (seq !== searchSeqRef.current) return;
        console.error('[AddressSearch] Autosuggest error:', e?.response?.status, e?.response?.data, e?.code || e?.message);
        setSuggestions([]);
        setError(!e?.response
          ? 'Weak connection — search could not reach the server. Please try again.'
          : 'Search failed. Check your connection and try again.');
      } finally {
        if (seq === searchSeqRef.current) setIsSearching(false);
      }
    }, 300);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query]);

  const handleUseCurrentLocation = async () => {
    setIsLocating(true);
    setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('Location permission denied.');
        return;
      }
      // A GPS fix can hang indoors / on weak signal; cap it and fall back to the
      // last known position rather than spinning forever.
      let loc: Location.LocationObject | null = null;
      try {
        loc = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('GPS timeout')), 15000)),
        ]);
      } catch (gpsErr) {
        loc = await Location.getLastKnownPositionAsync().catch(() => null);
        if (!loc) throw gpsErr;
      }
      const coords: [number, number] = [loc.coords.longitude, loc.coords.latitude];
      setCenter(coords);
      reverseGeocodeCenter(coords);
    } catch (e: any) {
      console.error('[AddressSearch] GPS error:', e?.message);
      setError('Could not detect your location. Try searching or dragging the map.');
    } finally {
      setIsLocating(false);
    }
  };

  const handleSelect = async (item: MapSuggestion) => {
    Keyboard.dismiss();
    setSuggestions([]);
    setQuery('');

    if (typeof item.lat === 'number' && typeof item.lng === 'number' && !Number.isNaN(item.lat) && !Number.isNaN(item.lng)) {
      const coords: [number, number] = [item.lng, item.lat];
      setCenter(coords);
      reverseGeocodeCenter(coords);
      return;
    }

    setResolvingKey(suggestionKey(item));
    setError(null);
    try {
      const detail = await mapService.placeDetail(item.eLoc);
      const coords: [number, number] = [detail.lng, detail.lat];
      setCenter(coords);
      reverseGeocodeCenter(coords);
    } catch (e: any) {
      console.error('[AddressSearch] Place detail error:', e?.response?.status, e?.response?.data?.message);
      setError('Could not fetch exact location for this place. Try dragging the map instead.');
    } finally {
      setResolvingKey(null);
    }
  };

  const handleCancel = () => {
    Keyboard.dismiss();
    onCancel();
  };

  // While editing, the map is opened from the form; leaving it without confirming
  // puts the pin back where it was.
  const beforeMapRef = useRef<{ coords: [number, number] | null; address: string } | null>(null);
  const openMapFromDetails = () => {
    if (editing) {
      beforeMapRef.current = { coords: resolvedCoords, address: resolvedAddress };
      if (resolvedCoords) setCenter(resolvedCoords);
    }
    setStep('map');
  };
  const handleMapBack = () => {
    const before = beforeMapRef.current;
    if (!editing || !before) return handleCancel();
    Keyboard.dismiss();
    beforeMapRef.current = null;
    if (geocodeDebounceRef.current) clearTimeout(geocodeDebounceRef.current);
    geocodeSeqRef.current++;
    setIsGeocoding(false);
    setResolvedCoords(before.coords);
    setResolvedAddress(before.address);
    if (before.coords) {
      setCenter(before.coords);
      setIsOutOfServiceArea(!isWithinServiceArea(before.coords[1], before.coords[0]));
    }
    setStep('details');
  };

  // Map step → go to details form
  const handleConfirmLocation = () => {
    if (!resolvedCoords || !resolvedAddress || isOutOfServiceArea) return;
    Keyboard.dismiss();
    beforeMapRef.current = null;
    setStep('details');
  };

  // Details step → compose and return
  const handleSaveDetails = () => {
    if (!resolvedCoords) return;
    if (!houseNo.trim()) {
      setToast('Please enter your house / flat number');
      return;
    }
    if (!receiverName.trim()) {
      setToast('Please enter the receiver name');
      return;
    }
    if (receiverName.trim().length < 2) {
      setToast('Receiver name needs at least 2 characters');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(receiverPhone.trim())) {
      setToast('Please enter a valid 10-digit receiver mobile number');
      return;
    }
    const fullAddress = composeFullAddress(houseNo, building, resolvedAddress, landmark, receiverName, receiverPhone);
    const details: AddressDetails = {
      houseNo: houseNo.trim(),
      building: building.trim() || undefined,
      landmark: landmark.trim() || undefined,
      receiverName: receiverName.trim() || undefined,
      receiverPhone: receiverPhone.trim() || undefined,
      label,
      area: resolvedAddress,
      fullAddress,
      coordinates: resolvedCoords,
    };
    onSelect(fullAddress, resolvedCoords, details);
  };

  const showEmpty = query.trim().length >= 2 && !isSearching && suggestions.length === 0;
  const showOverlay = suggestions.length > 0 || !!error || showEmpty;

  // ────────────────────────────── DETAILS STEP ──────────────────────────────
  if (step === 'details') {
    return (
      <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={handleCancel} onDismiss={onDismiss}>
        <StatusBar backgroundColor={colors.bg} barStyle={isDark ? 'light-content' : 'dark-content'} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
          <View style={styles.topBar}>
            <TouchableOpacity onPress={editing ? handleCancel : () => setStep('map')} style={styles.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <ArrowLeft size={22} color={colors.text} />
            </TouchableOpacity>
            <Text style={styles.detailsTitle}>{editing ? 'Edit address' : 'Add address details'}</Text>
          </View>

          <ScrollView contentContainerStyle={styles.detailsScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* Selected location banner */}
            <View style={styles.locBanner}>
              <View style={styles.locBannerIcon}>
                <MapPin size={18} color="#16a34a" />
              </View>
              <Text style={styles.locBannerText} numberOfLines={2}>{resolvedAddress}</Text>
              <TouchableOpacity onPress={openMapFromDetails} style={styles.locChangeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Pencil size={13} color="#16a34a" />
                <Text style={styles.locChangeText}>Change</Text>
              </TouchableOpacity>
            </View>

            <Field label="House / Flat / Block No." required value={houseNo} onChangeText={setHouseNo} placeholder="e.g. 42, Flat 3B" autoFocus maxLength={ADDRESS_LIMITS.houseNo} />
            <Field label="Apartment / Building / Society (optional)" value={building} onChangeText={setBuilding} placeholder="e.g. Green Valley Apartments" maxLength={ADDRESS_LIMITS.building} />
            <Field label="Landmark (optional)" value={landmark} onChangeText={setLandmark} placeholder="e.g. near IIT main gate" maxLength={ADDRESS_LIMITS.landmark} />
            <Field label="Receiver's name" required value={receiverName} onChangeText={setReceiverName} placeholder="Who should the agent ask for?" maxLength={ADDRESS_LIMITS.receiverName} />
            <Field
              label="Receiver's mobile number"
              required
              value={receiverPhone}
              onChangeText={(t) => setReceiverPhone(t.replace(/[^0-9]/g, '').slice(0, 10))}
              placeholder="10-digit mobile number"
              keyboardType="phone-pad"
              error={receiverPhone.length === 10 && !/^[6-9]/.test(receiverPhone) ? 'Enter a valid mobile number starting with 6, 7, 8 or 9' : undefined}
            />

            <Text style={styles.fieldLabel}>Save address as</Text>
            <View style={styles.labelRow}>
              {LABELS.map(({ key, icon: Icon }) => {
                const active = label === key;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.labelPill, active && styles.labelPillActive]}
                    onPress={() => setLabel(key)}
                    activeOpacity={0.8}
                  >
                    <Icon size={16} color={active ? '#15803d' : colors.textMuted} />
                    <Text style={[styles.labelPillText, active && styles.labelPillTextActive]}>{key}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>

          <SafeAreaView edges={['bottom']} style={styles.bottomSheet}>
            <TouchableOpacity style={styles.confirmBtn} onPress={handleSaveDetails} activeOpacity={0.85}>
              <Text style={styles.confirmBtnText}>{editing ? 'Save changes' : 'Save address'}</Text>
            </TouchableOpacity>
          </SafeAreaView>

          {/* Centered dismissible validation toast (in-app, not a browser alert) */}
          {!!toast && (
            <View style={styles.toastOverlay}>
              <View style={styles.toastCard}>
                <View style={styles.toastIcon}><Text style={styles.toastIconText}>!</Text></View>
                <Text style={styles.toastText}>{toast}</Text>
                <TouchableOpacity onPress={() => setToast(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <X size={18} color={colors.textFaint} />
                </TouchableOpacity>
              </View>
            </View>
          )}
        </KeyboardAvoidingView>
      </Modal>
    );
  }

  // ────────────────────────────── MAP STEP ──────────────────────────────
  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={handleMapBack} onDismiss={onDismiss}>
      <StatusBar backgroundColor={colors.bg} barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={styles.screen}>
        {/* ── Top bar ── */}
        <View style={styles.topBar}>
          <TouchableOpacity onPress={handleMapBack} style={styles.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <ArrowLeft size={22} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.searchBox}>
            <TextInput
              ref={inputRef}
              style={styles.searchInput}
              value={query}
              onChangeText={(t) => setQuery(t)}
              placeholder="Search area, street, landmark..."
              placeholderTextColor={colors.textFaint}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {isSearching && (
              <ActivityIndicator size="small" color="#16a34a" style={styles.searchSpinner} />
            )}
            {!isSearching && query.length > 0 && (
              <TouchableOpacity onPress={() => { setQuery(''); setSuggestions([]); setError(null); }} style={styles.clearBtn}>
                <Text style={styles.clearX}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* ── Map body ── */}
        <View style={styles.mapBody}>
          {mapMounted && (
            <MapPicker center={center} onCenterChange={(coords) => { setCenter(coords); reverseGeocodeCenter(coords); }} />
          )}

          {!showOverlay && (
            <TouchableOpacity
              style={styles.gpsFab}
              onPress={handleUseCurrentLocation}
              disabled={isLocating}
              activeOpacity={0.8}
            >
              {isLocating ? (
                <ActivityIndicator size="small" color="#16a34a" />
              ) : (
                <Navigation2 size={18} color="#16a34a" />
              )}
            </TouchableOpacity>
          )}

          {showOverlay && (
            <View style={styles.suggestionsOverlay}>
              {suggestions.length > 0 && (
                <FlatList
                  data={suggestions}
                  keyExtractor={(item) => suggestionKey(item)}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  ItemSeparatorComponent={() => <View style={styles.rowSep} />}
                  renderItem={({ item }) => {
                    const isResolving = resolvingKey === suggestionKey(item);
                    return (
                      <TouchableOpacity
                        style={styles.resultRow}
                        onPress={() => handleSelect(item)}
                        activeOpacity={0.6}
                        disabled={resolvingKey !== null}
                      >
                        <View style={styles.resultIconWrap}>
                          {isResolving ? (
                            <ActivityIndicator size="small" color="#16a34a" />
                          ) : (
                            <MapPin size={16} color="#16a34a" />
                          )}
                        </View>
                        <View style={styles.resultText}>
                          <Text style={styles.resultName} numberOfLines={1}>{item.placeName}</Text>
                          {!!item.address && (
                            <Text style={styles.resultAddr} numberOfLines={2}>{item.address}</Text>
                          )}
                        </View>
                      </TouchableOpacity>
                    );
                  }}
                />
              )}
              {(error || showEmpty) && (
                <View style={styles.emptyState}>
                  <Text style={styles.emptyIcon}>📍</Text>
                  <Text style={styles.emptyText}>{error || 'No results found.'}</Text>
                </View>
              )}
            </View>
          )}
        </View>

        {/* ── Bottom sheet: resolved address + confirm ── */}
        {!showOverlay && (
          <SafeAreaView edges={['bottom']} style={styles.bottomSheet}>
            <View style={styles.addressRow}>
              <MapPin size={18} color="#16a34a" />
              <Text style={styles.addressText} numberOfLines={2}>
                {isGeocoding ? 'Locating address...' : (resolvedAddress || (geocodeFailed ? 'Couldn’t load the address — weak connection.' : 'Move the map to select a location'))}
              </Text>
              {geocodeFailed && !isGeocoding && (
                <TouchableOpacity onPress={retryGeocode} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={styles.retryText}>Retry</Text>
                </TouchableOpacity>
              )}
            </View>
            {isOutOfServiceArea && (
              <View style={styles.outOfAreaBanner}>
                <Text style={styles.outOfAreaText}>
                  Sorry, we currently operate only in Gurugram and nearby areas within 50km. This location is outside our service area.
                </Text>
              </View>
            )}
            <TouchableOpacity
              style={[styles.confirmBtn, (!resolvedCoords || isGeocoding || isOutOfServiceArea) && styles.confirmBtnDisabled]}
              disabled={!resolvedCoords || isGeocoding || isOutOfServiceArea}
              onPress={handleConfirmLocation}
              activeOpacity={0.85}
            >
              <Text style={styles.confirmBtnText}>Confirm location</Text>
            </TouchableOpacity>
          </SafeAreaView>
        )}
      </View>
    </Modal>
  );
}

// Address field limits (characters). Pasted text longer than this is cut off by
// maxLength, and the field says so.
const ADDRESS_LIMITS = { houseNo: 50, building: 80, landmark: 80, receiverName: 50 };

function Field({
  label, value, onChangeText, placeholder, required, autoFocus, keyboardType, error, maxLength,
}: {
  label: string; value: string; onChangeText: (t: string) => void; placeholder?: string;
  required?: boolean; autoFocus?: boolean; keyboardType?: any; error?: string; maxLength?: number;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>
        {label}{required ? <Text style={styles.required}> *</Text> : null}
      </Text>
      <TextInput
        style={[styles.fieldInput, !!error && styles.fieldInputError]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        autoFocus={autoFocus}
        keyboardType={keyboardType}
        maxLength={maxLength}
      />
      {!!error && <Text style={styles.fieldError}>{error}</Text>}
      {!error && !!maxLength && value.length >= maxLength && (
        <Text style={styles.fieldHint}>Up to {maxLength} characters.</Text>
      )}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: {
    flex: 1,
    backgroundColor: c.bg,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 24 : 50,
  },

  // Top bar
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  backBtn: { padding: 4 },
  detailsTitle: { fontSize: 17, fontWeight: '800', color: c.text },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: c.inputBg,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: c.border,
  },
  searchInput: { flex: 1, fontSize: 15, color: c.text, fontWeight: '500', paddingVertical: 0 },
  searchSpinner: { marginLeft: 8 },
  clearBtn: { padding: 4, marginLeft: 4 },
  clearX: { fontSize: 13, color: c.textFaint, fontWeight: '700' },

  // Map body
  mapBody: { flex: 1, position: 'relative' },
  gpsFab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: c.shadow,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },

  // Suggestions overlay
  suggestionsOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.bg },
  rowSep: { height: 1, backgroundColor: c.border, marginLeft: 70 },
  resultRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, gap: 14 },
  resultIconWrap: { width: 36, height: 36, borderRadius: 18, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' },
  resultText: { flex: 1 },
  resultName: { fontSize: 14, fontWeight: '700', color: c.text },
  resultAddr: { fontSize: 12, color: c.textMuted, marginTop: 2, lineHeight: 17 },
  emptyState: { alignItems: 'center', paddingTop: 48, gap: 10 },
  emptyIcon: { fontSize: 36 },
  emptyText: { fontSize: 14, color: c.textMuted, textAlign: 'center', paddingHorizontal: 32 },

  // Bottom sheet
  bottomSheet: {
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.border,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  addressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 14 },
  // Always two lines tall, so the sheet (and the map above it) keeps its size while
  // the text switches between "Locating address..." and the address.
  addressText: { flex: 1, fontSize: 14, fontWeight: '600', color: c.text, lineHeight: 20, minHeight: 40 },
  retryText: { fontSize: 13, fontWeight: '800', color: '#16a34a', lineHeight: 20 },
  outOfAreaBanner: { backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', borderRadius: 12, padding: 12, marginBottom: 14 },
  outOfAreaText: { fontSize: 13, fontWeight: '600', color: '#dc2626', lineHeight: 18 },
  confirmBtn: { backgroundColor: '#16a34a', borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  confirmBtnDisabled: { backgroundColor: '#a7d7b8' },
  confirmBtnText: { color: 'white', fontSize: 15, fontWeight: '800' },

  toastOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, pointerEvents: 'box-none' },
  toastCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: 16, paddingVertical: 16, paddingHorizontal: 18, maxWidth: 420, width: '100%', borderWidth: 1, borderColor: '#fecaca', shadowColor: c.shadow, shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.18, shadowRadius: 28, elevation: 12 },
  toastIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#fee2e2', alignItems: 'center', justifyContent: 'center' },
  toastIconText: { color: '#dc2626', fontSize: 17, fontWeight: '900' },
  toastText: { flex: 1, color: c.text, fontSize: 14, fontWeight: '600', lineHeight: 20 },

  // Details form
  detailsScroll: { padding: 20, paddingBottom: 32, maxWidth: 640, width: '100%', alignSelf: 'center' },
  locBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: c.primarySoft, borderRadius: 14, padding: 14, marginBottom: 22,
    borderWidth: 1, borderColor: '#dcfce7',
  },
  locBannerIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#dcfce7', alignItems: 'center', justifyContent: 'center' },
  locBannerText: { flex: 1, fontSize: 13, fontWeight: '600', color: c.primary, lineHeight: 18 },
  locChangeBtn: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  locChangeText: { fontSize: 12, fontWeight: '800', color: '#16a34a' },

  fieldWrap: { marginBottom: 16 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: c.textMuted, marginBottom: 7 },
  required: { color: '#ef4444' },
  fieldInputError: { borderColor: '#ef4444' },
  fieldError: { color: '#dc2626', fontSize: 12, fontWeight: '600', marginTop: 6 },
  fieldHint: { color: c.textMuted, fontSize: 12, fontWeight: '600', marginTop: 6 },
  fieldInput: {
    backgroundColor: c.inputBg, borderRadius: 12, borderWidth: 1, borderColor: c.border,
    paddingHorizontal: 14, paddingVertical: Platform.OS === 'ios' ? 14 : 11,
    fontSize: 15, color: c.text, fontWeight: '500',
  },

  labelRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  labelPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 100,
    borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surface,
  },
  labelPillActive: { borderColor: '#16a34a', backgroundColor: c.primarySoft },
  labelPillText: { fontSize: 13, fontWeight: '700', color: c.textMuted },
  labelPillTextActive: { color: '#15803d' },

}));
