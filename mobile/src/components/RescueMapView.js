import React, { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Linking,
} from 'react-native';
import { colors, fonts } from '../theme';
import { rs } from '../responsive';
import {
  sanitizeCoordinate,
  getDistanceKm,
  formatFriendlyDistance,
} from '../utils/coordinates';
import { buildMapLibreHtml } from '../utils/mapLibreHtml';

// Safely load WebView only on native mobile platforms (react-native-webview does not support web)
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

/**
 * Builds an OS-native or open web map URL without Google Maps Platform keys.
 */
function buildExternalMapUrl(coord, label) {
  const encodedLabel = encodeURIComponent(label);
  return Platform.select({
    ios: `maps:0,0?q=${encodedLabel}@${coord.latitude},${coord.longitude}`,
    android: `geo:0,0?q=${coord.latitude},${coord.longitude}(${encodedLabel})`,
    default: `https://www.openstreetmap.org/?mlat=${coord.latitude}&mlon=${coord.longitude}#map=16/${coord.latitude}/${coord.longitude}`,
  });
}

/**
 * Interactive Rescue Map View
 * Displays Case Emergency Location and Live Responder Movement using MapLibre GL JS + OpenFreeMap
 * inside react-native-webview, with resilient offline/web fallback cards and OS map navigation.
 */
function RescueMapView({
  caseLocation,
  responderLocation,
  isLiveConnected = true,
  caseStatus = 'reported',
  animalType = 'Animal',
  rescuerName = '',
  isRescuer = false,
  style,
}) {
  const webViewRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  // Sanitized coordinates
  const validCaseCoord = useMemo(
    () => sanitizeCoordinate(caseLocation),
    [caseLocation?.latitude, caseLocation?.longitude]
  );
  const validResponderCoord = useMemo(
    () => sanitizeCoordinate(responderLocation),
    [responderLocation?.latitude, responderLocation?.longitude]
  );

  // Compute straight-line Haversine distance between responder and case
  const distanceKm = useMemo(() => {
    if (!validCaseCoord || !validResponderCoord) return null;
    return getDistanceKm(
      validResponderCoord.latitude,
      validResponderCoord.longitude,
      validCaseCoord.latitude,
      validCaseCoord.longitude
    );
  }, [validCaseCoord, validResponderCoord]);

  // Active tracking statuses
  const isConcluded = ['completed', 'cancelled'].includes(caseStatus);
  const isArrived =
    ['reached_location', 'animal_picked_up', 'at_shelter', 'completed'].includes(caseStatus) ||
    (distanceKm !== null && distanceKm <= 0.03);

  const friendlyDistance = formatFriendlyDistance(distanceKm, isArrived);

  const caseTitle = "🐾 Animal's Reported Location";
  const caseDesc = caseLocation?.address || 'This is where the animal was reported.';
  const responderTitle = isRescuer ? '🚑 Your Live Location' : `🚑 ${rescuerName || "Rescuer's Live Location"}`;
  const responderDesc = isArrived
    ? "The rescuer is now at the animal's reported location."
    : friendlyDistance || 'Rescuer on the way';

  const latestMapPayload = useMemo(
    () => ({
      caseCoord: validCaseCoord,
      responderCoord: validResponderCoord,
      caseTitle,
      caseDesc,
      responderTitle,
      responderDesc,
    }),
    [validCaseCoord, validResponderCoord, caseTitle, caseDesc, responderTitle, responderDesc]
  );

  const isInteractiveMapSupported =
    Platform.OS !== 'web' &&
    WebViewComponent !== null &&
    !mapError &&
    Boolean(validCaseCoord || validResponderCoord);

  // Snapshot initial payload when mounting WebView or retrying so live updates never reload WebView
  const initialMapPayloadRef = useRef(null);
  const mapHtml = useMemo(() => {
    initialMapPayloadRef.current = latestMapPayload;
    return buildMapLibreHtml({
      mode: 'tracking',
      initialState: initialMapPayloadRef.current,
    });
  }, [retryNonce, isInteractiveMapSupported]);

  const injectMapCall = useCallback((method, arg) => {
    if (!webViewRef.current) return;
    const serialized = arg !== undefined ? JSON.stringify(arg) : '';
    const script = `window.__pawSOS && window.__pawSOS.${method}(${serialized}); true;`;
    webViewRef.current.injectJavaScript(script);
  }, []);

  // Guard against hung style/tile fetch when offline or behind captive portals
  useEffect(() => {
    if (!isInteractiveMapSupported || mapReady) return undefined;
    const timer = setTimeout(() => {
      setMapError(true);
    }, MAP_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isInteractiveMapSupported, mapReady, retryNonce]);

  // Push live coordinate/label updates directly into MapLibre GL JS without reloading WebView
  useEffect(() => {
    if (!mapReady || !isInteractiveMapSupported) return;
    injectMapCall('updateState', latestMapPayload);
  }, [mapReady, isInteractiveMapSupported, latestMapPayload, injectMapCall]);

  const handleWebViewMessage = useCallback(
    (event) => {
      try {
        const msg = JSON.parse(event?.nativeEvent?.data || '{}');
        if (msg.type === 'mapReady') {
          setMapReady(true);
          setMapError(false);
          injectMapCall('updateState', latestMapPayload);
        } else if (msg.type === 'mapError') {
          setMapError(true);
        }
      } catch (e) {
        // Ignore malformed bridge payloads
      }
    },
    [injectMapCall, latestMapPayload]
  );

  const handleRecenter = useCallback(() => {
    injectMapCall('center');
  }, [injectMapCall]);

  const handleFocusAnimal = useCallback(() => {
    injectMapCall('focusAnimal');
  }, [injectMapCall]);

  const handleFocusRescuer = useCallback(() => {
    injectMapCall('focusRescuer');
  }, [injectMapCall]);

  const handleRetryMap = useCallback(() => {
    initialMapPayloadRef.current = latestMapPayload;
    setMapReady(false);
    setMapError(false);
    setRetryNonce((n) => n + 1);
  }, [latestMapPayload]);

  // Open strictly Animal's Location in device default Maps app
  const openAnimalLocationInMaps = () => {
    if (!validCaseCoord) return;
    const url = buildExternalMapUrl(validCaseCoord, `Animal's Reported Location (${animalType})`);
    Linking.openURL(url).catch((err) => console.log('Could not open animal map:', err));
  };

  // Open strictly Rescuer's Location in device default Maps app
  const openRescuerLocationInMaps = () => {
    if (!validResponderCoord) return;
    const label = isRescuer ? 'My Rescuer Location' : `Rescuer Location: ${rescuerName || 'Responder'}`;
    const url = buildExternalMapUrl(validResponderCoord, label);
    Linking.openURL(url).catch((err) => console.log('Could not open rescuer map:', err));
  };

  // ---------------------------------------------------------------------------
  // Empty / Unavailable State
  // ---------------------------------------------------------------------------
  if (!validCaseCoord && !validResponderCoord) {
    return (
      <View style={[styles.container, styles.emptyContainer, style]}>
        <Text style={styles.emptyIcon}>📍</Text>
        <Text style={styles.emptyTitle}>Location Unavailable</Text>
        <Text style={styles.emptySubtitle}>
          Geographical coordinates have not yet been captured for this rescue case.
        </Text>
      </View>
    );
  }

  // ---------------------------------------------------------------------------
  // Web / Offline / Error Fallback Card (Resilient View)
  // ---------------------------------------------------------------------------
  if (!isInteractiveMapSupported) {
    const rescuerHumanLocation =
      responderLocation?.address || 'Your rescuer is currently near the reported location.';

    return (
      <View style={[styles.container, styles.fallbackContainer, style]}>
        {/* Header bar: Simple status and distance indicator */}
        <View style={styles.fallbackHeader}>
          <View style={styles.badgeRow}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isConcluded ? colors.ink : isLiveConnected ? '#4CAF50' : '#FF9800' },
              ]}
            />
            <Text style={styles.fallbackStatusText}>
              {isConcluded
                ? 'Rescue Completed'
                : isLiveConnected
                ? 'Live Tracking'
                : 'Updating Location'}
            </Text>
          </View>
          {friendlyDistance ? (
            <View style={styles.distanceBadge}>
              <Text style={styles.distanceText}>📍 {friendlyDistance}</Text>
            </View>
          ) : null}
        </View>

        {Platform.OS !== 'web' && mapError ? (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineBannerText}>
              Interactive map unavailable offline or while tiles are blocked. Live details remain active below.
            </Text>
            <TouchableOpacity style={styles.retryMapBtn} onPress={handleRetryMap} activeOpacity={0.8}>
              <Text style={styles.retryMapBtnText}>↻ Retry Map</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* 1. Animal's Reported Location Section */}
        {validCaseCoord ? (
          <View style={styles.locationSectionCard}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionEmoji}>📍</Text>
              <View style={styles.sectionHeaderTexts}>
                <Text style={styles.sectionTitle}>Animal's Location</Text>
                <Text style={styles.addressText}>
                  {caseLocation?.address || 'Reported Location, Bengaluru'}
                </Text>
                <Text style={styles.locationHelpText}>This is where the animal was reported.</Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.actionBtnSecondary}
              onPress={openAnimalLocationInMaps}
              activeOpacity={0.8}
            >
              <Text style={styles.actionBtnSecondaryText}>
                🗺️ Open Animal's Location in Maps
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* 2. Rescuer's Current Location Section */}
        {validResponderCoord ? (
          <View style={[styles.locationSectionCard, styles.rescuerSectionCard]}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionEmoji}>🚑</Text>
              <View style={styles.sectionHeaderTexts}>
                <Text style={styles.sectionTitle}>
                  {isRescuer ? 'Your Current Location' : "Rescuer's Current Location"}
                </Text>
                <Text style={styles.addressText}>
                  {isArrived
                    ? "The rescuer is now at the animal's reported location."
                    : rescuerHumanLocation}
                </Text>
                <View style={styles.liveTrackingRow}>
                  <Text style={styles.liveTrackingDot}>●</Text>
                  <Text style={styles.liveTrackingText}>
                    The rescuer's location updates automatically every few seconds.
                  </Text>
                </View>
                {friendlyDistance ? (
                  <Text style={styles.friendlyDistanceHighlight}>
                    📍 {friendlyDistance}
                  </Text>
                ) : null}
              </View>
            </View>
            <TouchableOpacity
              style={styles.actionBtnPrimary}
              onPress={openRescuerLocationInMaps}
              activeOpacity={0.8}
            >
              <Text style={styles.actionBtnPrimaryText}>
                🧭 Open Rescuer's Location in Maps
              </Text>
            </TouchableOpacity>
          </View>
        ) : !isConcluded ? (
          <View style={[styles.locationSectionCard, styles.unassignedSectionCard]}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionEmoji}>🔍</Text>
              <View style={styles.sectionHeaderTexts}>
                <Text style={styles.sectionTitle}>
                  {caseStatus === 'assigned' ? 'Rescuer Assigned' : 'Finding a Rescuer'}
                </Text>
                <Text style={styles.waitingMainText}>
                  {caseStatus === 'assigned'
                    ? 'Your rescuer has been assigned. Their location will appear when available.'
                    : 'We are looking for someone nearby to help the animal.'}
                </Text>
                <Text style={styles.waitingSubText}>
                  The rescuer's live location is not available yet.
                </Text>
              </View>
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  // ---------------------------------------------------------------------------
  // Interactive MapLibre GL JS + OpenFreeMap WebView Map
  // ---------------------------------------------------------------------------
  const NativeWebView = WebViewComponent;

  return (
    <View style={[styles.container, style]}>
      <View style={styles.mapViewport}>
        <NativeWebView
          ref={webViewRef}
          key={retryNonce}
          source={{ html: mapHtml, baseUrl: 'https://tiles.openfreemap.org' }}
          originWhitelist={['*']}
          style={styles.map}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          mixedContentMode="compatibility"
          androidLayerType="hardware"
          nestedScrollEnabled={true}
          scrollEnabled={false}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          onMessage={handleWebViewMessage}
          onError={() => setMapError(true)}
          onHttpError={(e) => {
            if (!mapReady && (e?.nativeEvent?.statusCode || 0) >= 400) {
              setMapError(true);
            }
          }}
          onRenderProcessGone={() => setMapError(true)}
        />

        {/* Top Overlay: Simple Status & Distance Pill */}
        <View style={styles.topOverlay} pointerEvents="box-none">
          <View style={styles.statusPill}>
            <View
              style={[
                styles.statusDot,
                { backgroundColor: isConcluded ? colors.ink : isLiveConnected ? '#4CAF50' : '#FF9800' },
              ]}
            />
            <Text style={styles.statusPillText}>
              {isConcluded
                ? 'Rescue Completed'
                : isLiveConnected
                ? 'Live Tracking'
                : 'Updating Location'}
            </Text>
          </View>

          {friendlyDistance ? (
            <View style={styles.distancePill}>
              <Text style={styles.distancePillText}>📍 {friendlyDistance}</Text>
            </View>
          ) : !isConcluded ? (
            <View style={styles.waitingPill}>
              <Text style={styles.waitingPillText}>🔍 Finding a Rescuer...</Text>
            </View>
          ) : null}
        </View>

        {/* Bottom On-Map Controls: Center & Marker Focus */}
        <View style={styles.bottomControls} pointerEvents="box-none">
          <TouchableOpacity style={styles.floatingBtn} onPress={handleRecenter} activeOpacity={0.85}>
            <Text style={styles.floatingBtnIcon}>🎯</Text>
            <Text style={styles.floatingBtnText}>Center</Text>
          </TouchableOpacity>

          {validCaseCoord ? (
            <TouchableOpacity style={styles.floatingBtn} onPress={handleFocusAnimal} activeOpacity={0.85}>
              <Text style={styles.floatingBtnIcon}>🐾</Text>
              <Text style={styles.floatingBtnText}>Animal</Text>
            </TouchableOpacity>
          ) : null}

          {validResponderCoord ? (
            <TouchableOpacity
              style={[styles.floatingBtn, styles.mapsExternalBtn]}
              onPress={handleFocusRescuer}
              activeOpacity={0.85}
            >
              <Text style={styles.floatingBtnIcon}>🚑</Text>
              <Text style={[styles.floatingBtnText, { color: '#FFFFFF' }]}>Rescuer</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Loading Overlay */}
        {!mapReady ? (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="small" color={colors.forest} />
            <Text style={styles.loadingOverlayText}>Loading Map...</Text>
          </View>
        ) : null}
      </View>

      {/* External OS Navigation Buttons */}
      <View style={styles.externalActionsBar}>
        {validCaseCoord ? (
          <TouchableOpacity
            style={[styles.externalActionBtn, styles.actionBtnSecondary]}
            onPress={openAnimalLocationInMaps}
            activeOpacity={0.8}
          >
            <Text style={styles.actionBtnSecondaryText}>🗺️ Navigate to Animal</Text>
          </TouchableOpacity>
        ) : null}

        {validResponderCoord ? (
          <TouchableOpacity
            style={[styles.externalActionBtn, styles.actionBtnPrimary]}
            onPress={openRescuerLocationInMaps}
            activeOpacity={0.8}
          >
            <Text style={styles.actionBtnPrimaryText}>🧭 Rescuer in Maps</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 24,
    position: 'relative',
  },
  mapViewport: {
    height: 290,
    width: '100%',
    position: 'relative',
    backgroundColor: '#EEF3EE',
  },
  map: {
    flex: 1,
    width: '100%',
    backgroundColor: 'transparent',
  },
  externalActionsBar: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    backgroundColor: '#FAFAF7',
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  externalActionBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  // ---------------------------------------------------------------------------
  // Empty State Styles
  // ---------------------------------------------------------------------------
  emptyContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#FAFAF7',
  },
  emptyIcon: {
    fontSize: rs(36),
    marginBottom: 8,
  },
  emptyTitle: {
    fontFamily: fonts.display,
    fontSize: rs(20),
    color: colors.ink,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: rs(13),
    color: colors.muted,
    textAlign: 'center',
    lineHeight: rs(18),
  },
  // ---------------------------------------------------------------------------
  // Resilient Fallback Card Styles
  // ---------------------------------------------------------------------------
  fallbackContainer: {
    padding: 16,
    backgroundColor: '#FBFDF9',
  },
  fallbackHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    flexWrap: 'wrap',
    gap: 8,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#FFF5E5',
    borderWidth: 1,
    borderColor: '#F0D5A8',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  offlineBannerText: {
    flex: 1,
    fontSize: rs(12),
    color: colors.ink,
    lineHeight: rs(16),
  },
  retryMapBtn: {
    backgroundColor: colors.forest,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  retryMapBtnText: {
    color: '#FFFFFF',
    fontSize: rs(11),
    fontWeight: '700',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  fallbackStatusText: {
    fontSize: rs(12),
    fontWeight: '700',
    color: colors.ink,
    letterSpacing: 0.2,
  },
  distanceBadge: {
    backgroundColor: colors.sage,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 14,
  },
  distanceText: {
    fontSize: rs(12),
    fontWeight: '700',
    color: colors.forest,
  },
  locationSectionCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  rescuerSectionCard: {
    borderColor: 'rgba(14, 75, 67, 0.22)',
    backgroundColor: '#F7FAF7',
  },
  unassignedSectionCard: {
    backgroundColor: '#FAFAF7',
    borderStyle: 'dashed',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  sectionEmoji: {
    fontSize: rs(20),
    marginRight: 10,
    marginTop: 2,
  },
  sectionHeaderTexts: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: rs(12),
    fontWeight: '700',
    color: colors.soft,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 3,
  },
  addressText: {
    fontSize: rs(14),
    fontWeight: '700',
    color: colors.ink,
    lineHeight: rs(20),
  },
  locationHelpText: {
    fontSize: rs(12),
    color: colors.muted,
    marginTop: 2,
  },
  liveTrackingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  liveTrackingDot: {
    color: '#4CAF50',
    fontSize: rs(10),
    marginRight: 6,
  },
  liveTrackingText: {
    fontSize: rs(12),
    color: colors.forest,
    fontWeight: '600',
  },
  friendlyDistanceHighlight: {
    fontSize: rs(13),
    fontWeight: '700',
    color: colors.forest,
    marginTop: 6,
  },
  waitingMainText: {
    fontSize: rs(13),
    fontWeight: '700',
    color: colors.forest,
    lineHeight: rs(18),
  },
  waitingSubText: {
    fontSize: rs(12),
    color: colors.muted,
    marginTop: 3,
  },
  actionBtnSecondary: {
    backgroundColor: '#EBF3EF',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(14, 75, 67, 0.15)',
  },
  actionBtnSecondaryText: {
    color: colors.forest,
    fontSize: rs(12),
    fontWeight: '700',
    textAlign: 'center',
  },
  actionBtnPrimary: {
    backgroundColor: colors.forest,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: rs(12),
    fontWeight: '700',
    textAlign: 'center',
  },
  // ---------------------------------------------------------------------------
  // Overlays & Floating Controls
  // ---------------------------------------------------------------------------
  topOverlay: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  statusPillText: {
    fontSize: rs(11),
    fontWeight: '700',
    color: colors.ink,
  },
  distancePill: {
    backgroundColor: 'rgba(14, 75, 67, 0.94)',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  distancePillText: {
    fontSize: rs(11),
    fontWeight: '700',
    color: '#FFFFFF',
  },
  waitingPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  waitingPillText: {
    fontSize: rs(11),
    fontWeight: '600',
    color: colors.forest,
  },
  bottomControls: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    flexDirection: 'row',
    gap: 8,
  },
  floatingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 3,
  },
  mapsExternalBtn: {
    backgroundColor: colors.forest,
    borderColor: colors.forest,
  },
  floatingBtnIcon: {
    fontSize: rs(12),
    marginRight: 4,
  },
  floatingBtnText: {
    fontSize: rs(12),
    fontWeight: '700',
    color: colors.ink,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingOverlayText: {
    fontSize: rs(12),
    color: colors.muted,
    marginTop: 6,
    fontWeight: '600',
  },
});

export default memo(RescueMapView);
