import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppButton from './AppButton';
import { getCurrentCoordinates, reverseGeocode } from '../services/location';
import {
  sanitizeCoordinate,
  getDistanceKm,
  formatCoordinates,
  DEFAULT_BENGALURU_COORDINATES,
} from '../utils/coordinates';
import { buildMapLibreHtml } from '../utils/mapLibreHtml';
import { colors, fonts } from '../theme';
import { rs } from '../responsive';

let WebViewComponent = null;
if (Platform.OS !== 'web') {
  try {
    const mod = require('react-native-webview');
    WebViewComponent = mod.WebView || mod.default || null;
  } catch (e) {
    WebViewComponent = null;
  }
}

const MAP_LOAD_TIMEOUT_MS = 12000;
const GEOCODE_DEBOUNCE_MS = 900;
const MIN_GEOCODE_MOVE_KM = 0.015; // 15 meters threshold to avoid redundant Nominatim requests

export default function LocationPickerModal({
  visible,
  initialLocation,
  onConfirm,
  onClose,
}) {
  const webViewRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const lastGeocodedCoordRef = useRef(null);
  const geocodeReqIdRef = useRef(0);

  const resolvedInitialCoord = useMemo(() => {
    return sanitizeCoordinate(initialLocation) || DEFAULT_BENGALURU_COORDINATES;
  }, [initialLocation?.latitude, initialLocation?.longitude]);

  const [selectedCoord, setSelectedCoord] = useState(resolvedInitialCoord);
  const [address, setAddress] = useState(initialLocation?.address || '');
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const snapshotCoordRef = useRef(resolvedInitialCoord);

  useEffect(() => {
    if (!visible) {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      return;
    }

    const startCoord = sanitizeCoordinate(initialLocation) || DEFAULT_BENGALURU_COORDINATES;
    snapshotCoordRef.current = startCoord;
    setSelectedCoord(startCoord);
    setAddress(initialLocation?.address || '');
    lastGeocodedCoordRef.current = initialLocation?.address ? startCoord : null;
    setMapReady(false);
    setMapError(false);
    setConfirming(false);
    setResolvingAddress(false);
    setRetryNonce((n) => n + 1);
  }, [visible, initialLocation?.latitude, initialLocation?.longitude, initialLocation?.address]);

  const mapHtml = useMemo(() => {
    return buildMapLibreHtml({
      mode: 'picker',
      initialState: { pinCoord: snapshotCoordRef.current },
    });
  }, [retryNonce]);

  const isMapAvailable = Platform.OS !== 'web' && WebViewComponent !== null && !mapError;

  useEffect(() => {
    if (!visible || !isMapAvailable || mapReady) return undefined;
    const timer = setTimeout(() => {
      setMapError(true);
    }, MAP_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [visible, isMapAvailable, mapReady, retryNonce]);

  const shouldGeocodeCoord = useCallback((coord) => {
    if (!lastGeocodedCoordRef.current) return true;
    const movedKm = getDistanceKm(
      lastGeocodedCoordRef.current.latitude,
      lastGeocodedCoordRef.current.longitude,
      coord.latitude,
      coord.longitude
    );
    return movedKm >= MIN_GEOCODE_MOVE_KM;
  }, []);

  const lookupAddressNow = useCallback(async (coord) => {
    const reqId = ++geocodeReqIdRef.current;
    setResolvingAddress(true);
    try {
      const resolved = await reverseGeocode(coord.latitude, coord.longitude);
      if (geocodeReqIdRef.current === reqId) {
        lastGeocodedCoordRef.current = coord;
        setAddress(resolved || '');
      }
      return resolved || '';
    } catch {
      return '';
    } finally {
      if (geocodeReqIdRef.current === reqId) {
        setResolvingAddress(false);
      }
    }
  }, []);

  const scheduleReverseGeocode = useCallback(
    (coord) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (!shouldGeocodeCoord(coord)) return;

      setResolvingAddress(true);
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        lookupAddressNow(coord);
      }, GEOCODE_DEBOUNCE_MS);
    },
    [shouldGeocodeCoord, lookupAddressNow]
  );

  const handleWebViewMessage = useCallback(
    (event) => {
      try {
        const msg = JSON.parse(event?.nativeEvent?.data || '{}');
        if (msg.type === 'mapReady') {
          setMapReady(true);
          setMapError(false);
        } else if (msg.type === 'mapError') {
          setMapError(true);
        } else if (msg.type === 'pinSelected') {
          const clean = sanitizeCoordinate({ latitude: msg.latitude, longitude: msg.longitude });
          if (clean) {
            setSelectedCoord(clean);
            scheduleReverseGeocode(clean);
          }
        }
      } catch {
        // ignore malformed bridge message
      }
    },
    [scheduleReverseGeocode]
  );

  const handleUseMyGps = useCallback(async () => {
    setLocatingGps(true);
    try {
      const gps = await getCurrentCoordinates();
      const clean = sanitizeCoordinate(gps);
      if (!clean) return;
      setSelectedCoord(clean);
      if (webViewRef.current && mapReady) {
        webViewRef.current.injectJavaScript(
          `window.__pawSOS && window.__pawSOS.setPin(${JSON.stringify({ ...clean, recenter: true })}); true;`
        );
      }
      if (shouldGeocodeCoord(clean)) {
        await lookupAddressNow(clean);
      }
    } catch {
      Alert.alert(
        'GPS Unavailable',
        'Could not get your current GPS position. You can still drag the pin or tap on the map.'
      );
    } finally {
      setLocatingGps(false);
    }
  }, [mapReady, shouldGeocodeCoord, lookupAddressNow]);

  const handleConfirm = useCallback(async () => {
    if (confirming) return;
    setConfirming(true);
    try {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      let finalAddress = address;
      if (shouldGeocodeCoord(selectedCoord)) {
        finalAddress = await lookupAddressNow(selectedCoord);
      }
      onConfirm({
        latitude: selectedCoord.latitude,
        longitude: selectedCoord.longitude,
        address: finalAddress || '',
      });
    } finally {
      setConfirming(false);
    }
  }, [confirming, address, selectedCoord, shouldGeocodeCoord, lookupAddressNow, onConfirm]);

  const NativeWebView = WebViewComponent;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerSideBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>

          <Text maxFontSizeMultiplier={1.3} style={styles.headerTitle}>
            Pin Animal Location
          </Text>

          <TouchableOpacity
            onPress={handleUseMyGps}
            disabled={locatingGps}
            style={[styles.headerSideBtn, styles.gpsPill]}
          >
            {locatingGps ? (
              <ActivityIndicator size="small" color={colors.forest} />
            ) : (
              <Text style={styles.gpsText}>📍 My GPS</Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.instructionBar}>
          <Text maxFontSizeMultiplier={1.3} style={styles.instructionText}>
            Tap anywhere on the map or drag the 📍 pin to where the animal is located.
          </Text>
        </View>

        {/* Map Canvas or Safe Fallback */}
        <View style={styles.mapWrap}>
          {isMapAvailable ? (
            <>
              <NativeWebView
                ref={webViewRef}
                key={retryNonce}
                source={{ html: mapHtml, baseUrl: 'https://tiles.openfreemap.org' }}
                originWhitelist={['*']}
                style={styles.webview}
                javaScriptEnabled={true}
                domStorageEnabled={true}
                mixedContentMode="compatibility"
                androidLayerType="hardware"
                scrollEnabled={false}
                onMessage={handleWebViewMessage}
                onError={() => setMapError(true)}
                onHttpError={(e) => {
                  if (!mapReady && (e?.nativeEvent?.statusCode || 0) >= 400) {
                    setMapError(true);
                  }
                }}
                onRenderProcessGone={() => setMapError(true)}
              />
              {!mapReady ? (
                <View style={styles.loadingOverlay}>
                  <ActivityIndicator size="large" color={colors.forest} />
                  <Text style={styles.loadingText}>Loading OpenFreeMap...</Text>
                </View>
              ) : null}
            </>
          ) : (
            <View style={styles.fallbackBox}>
              <Text style={styles.fallbackEmoji}>🗺️</Text>
              <Text style={styles.fallbackTitle}>
                {Platform.OS === 'web'
                  ? 'Interactive Map Unavailable on Web'
                  : 'Interactive Map Unavailable Offline'}
              </Text>
              <Text style={styles.fallbackDesc}>
                You can still use "My GPS" above or confirm the currently captured coordinates below.
              </Text>
              {Platform.OS !== 'web' && WebViewComponent ? (
                <AppButton
                  title="↻ Retry Map"
                  size="sm"
                  variant="outline"
                  onPress={() => {
                    setMapReady(false);
                    setMapError(false);
                    setRetryNonce((n) => n + 1);
                  }}
                />
              ) : null}
            </View>
          )}
        </View>

        {/* Bottom Confirmation Card */}
        <View style={styles.footer}>
          <Text maxFontSizeMultiplier={1.3} style={styles.coordsLabel}>
            Selected Coordinates: {formatCoordinates(selectedCoord.latitude, selectedCoord.longitude)}
          </Text>

          <View style={styles.addressRow}>
            {resolvingAddress ? (
              <ActivityIndicator size="small" color={colors.forest} style={{ marginRight: 8 }} />
            ) : null}
            <Text maxFontSizeMultiplier={1.3} style={styles.addressValue} numberOfLines={2}>
              {resolvingAddress
                ? 'Finding street name...'
                : address || 'Exact coordinates captured (street name unavailable here).'}
            </Text>
          </View>

          <AppButton
            title={confirming ? 'Saving Location...' : 'Confirm Pin Location'}
            onPress={handleConfirm}
            loading={confirming}
            disabled={confirming}
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FAFBF8',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerSideBtn: {
    minWidth: 74,
    paddingVertical: 6,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: rs(14),
    fontWeight: '600',
    color: colors.muted,
  },
  headerTitle: {
    fontFamily: fonts.display,
    fontSize: rs(19),
    color: colors.forestDark,
  },
  gpsPill: {
    backgroundColor: colors.sage,
    borderRadius: 14,
  },
  gpsText: {
    fontSize: rs(12),
    fontWeight: '700',
    color: colors.forest,
  },
  instructionBar: {
    backgroundColor: '#EEF5F0',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  instructionText: {
    fontSize: rs(12),
    color: colors.forestDark,
    textAlign: 'center',
    fontWeight: '500',
  },
  mapWrap: {
    flex: 1,
    backgroundColor: '#EEF3EE',
    position: 'relative',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 10,
    fontSize: rs(13),
    color: colors.forest,
    fontWeight: '600',
  },
  fallbackBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  fallbackEmoji: {
    fontSize: rs(40),
    marginBottom: 10,
  },
  fallbackTitle: {
    fontFamily: fonts.display,
    fontSize: rs(20),
    color: colors.forestDark,
    marginBottom: 8,
    textAlign: 'center',
  },
  fallbackDesc: {
    fontSize: rs(13),
    color: colors.muted,
    textAlign: 'center',
    lineHeight: rs(19),
    marginBottom: 16,
  },
  footer: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  coordsLabel: {
    fontSize: rs(12),
    fontWeight: '700',
    color: colors.gold,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 38,
    marginBottom: 12,
  },
  addressValue: {
    flex: 1,
    fontSize: rs(14),
    fontWeight: '600',
    color: colors.ink,
    lineHeight: rs(19),
  },
});
