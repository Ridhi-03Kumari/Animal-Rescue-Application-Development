import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Image,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import api from '../../services/api';
import socketService, { joinCase } from '../../services/socket';
import ScreenBackground from '../../components/ScreenBackground';
import ScreenHeader from '../../components/ScreenHeader';
import AppButton from '../../components/AppButton';
import RescueMapView from '../../components/RescueMapView';
import { colors, fonts } from '../../theme';
import { rs } from '../../responsive';

export default function CoordinatorCaseDetailScreen({ route, navigation }) {
  const { caseId } = route.params;
  const [caseData, setCaseData] = useState(null);
  const [responderLocation, setResponderLocation] = useState(null);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const socketCleanupRef = useRef(null);

  const fetchCase = useCallback(async () => {
    try {
      const res = await api.getCaseById(caseId);
      const loaded = res.case || res;
      setCaseData(loaded);
      if (loaded?.assignedRescuer?.location?.latitude != null && loaded?.assignedRescuer?.location?.longitude != null) {
        setResponderLocation((prev) => prev || loaded.assignedRescuer.location);
      }
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [caseId]);

  useFocusEffect(
    useCallback(() => {
      fetchCase();
      // Join socket room for realtime updates
      joinCase(
        caseId,
        (data) => {
          if (data && data.case) {
            setCaseData(data.case);
            if (data.case.assignedRescuer?.location?.latitude != null) {
              setResponderLocation((prev) => prev || data.case.assignedRescuer.location);
            }
          } else if (data && data.status) {
            fetchCase();
          }
        },
        (locData) => {
          if (locData && locData.latitude != null && locData.longitude != null) {
            setResponderLocation({ latitude: locData.latitude, longitude: locData.longitude });
          }
        }
      ).then((cleanup) => {
        socketCleanupRef.current = cleanup;
      });

      const unsubConn = socketService.onConnectionChange((connected) => {
        setIsLiveConnected(connected);
      });

      return () => {
        unsubConn();
        if (socketCleanupRef.current) {
          socketCleanupRef.current();
          socketCleanupRef.current = null;
        }
      };
    }, [caseId, fetchCase])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchCase();
  }, [fetchCase]);

  const handleAssign = useCallback(() => {
    navigation.navigate('RescuerSelection', { caseId, caseData });
  }, [navigation, caseId, caseData]);

  const urgencyColor = (u) => {
    const val = String(u || '').toUpperCase();
    if (val === 'HIGH' || val === 'CRITICAL') return colors.red;
    if (val === 'MEDIUM') return colors.orange;
    return colors.forest;
  };

  const formatDate = (d) => {
    if (!d) return '—';
    return new Date(d).toLocaleString();
  };

  const caseLocation =
    caseData?.location?.latitude != null && caseData?.location?.longitude != null
      ? {
          latitude: caseData.location.latitude,
          longitude: caseData.location.longitude,
          address: caseData.location.address,
        }
      : caseData?.location?.coordinates
      ? {
          latitude: caseData.location.coordinates[1],
          longitude: caseData.location.coordinates[0],
          address: caseData.location.address,
        }
      : null;

  const canAssign =
    caseData &&
    !['completed', 'cancelled'].includes(caseData.status);

  const urgencyLabel = caseData?.urgency || caseData?.urgencyLevel;

  if (loading) {
    return (
      <ScreenBackground>
        <ScreenHeader eyebrow="Coordinator" title="Case Detail" />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.forest} />
        </View>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <ScreenHeader
        eyebrow="Coordinator"
        title="Case Detail"
        left={
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <Text style={styles.backText}>‹ Back</Text>
          </TouchableOpacity>
        }
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.forest} />}
      >
        {!!error && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{error}</Text>
            <AppButton title="Retry" size="sm" variant="primary" onPress={onRefresh} style={{ marginTop: 10 }} />
          </View>
        )}

        {caseData && (
          <>
            {/* Header Card */}
            <View style={styles.card}>
              <View style={styles.badgeRow}>
                <StatusBadge label={caseData.status} />
                {urgencyLabel && (
                  <View style={[styles.urgencyBadge, { backgroundColor: urgencyColor(urgencyLabel) }]}>
                    <Text style={styles.urgencyBadgeText}>{String(urgencyLabel).toUpperCase()}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.cardTitle}>{caseData.animalType || 'Animal'} Emergency</Text>
              <Text style={styles.cardSub}>{caseData.description || 'No description'}</Text>

              <View style={styles.infoRow}>
                <InfoItem label="Reported" value={formatDate(caseData.createdAt)} />
                <InfoItem label="Updated" value={formatDate(caseData.updatedAt)} />
              </View>
              {caseData.location?.address && (
                <InfoItem label="Location" value={caseData.location.address} />
              )}
              {caseData.citizen && (
                <InfoItem
                  label="Reported by"
                  value={caseData.citizen.name || caseData.citizen.phone || 'Citizen'}
                />
              )}
            </View>

            {/* Photo & Server Verification Status */}
            {!!caseData.photoUrl && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Reported Photo</Text>
                <Image source={{ uri: caseData.photoUrl }} style={styles.casePhoto} resizeMode="cover" />
                {caseData.photoVerification?.requiresManualReview ? (
                  <View style={styles.reviewAlertBox}>
                    <Text style={styles.reviewAlertTitle}>⚠ Manual Photo Review Needed</Text>
                    <Text style={styles.reviewAlertBody}>
                      {caseData.photoVerification.reason ||
                        'Automated checks could not rule out synthetic or duplicate cues; please inspect visually.'}
                    </Text>
                  </View>
                ) : caseData.photoVerification?.verifiedByServer ? (
                  <Text style={styles.verifiedCaption}>
                    ✓ Verified by server ({caseData.photoVerification.animalType || 'animal'})
                  </Text>
                ) : null}
              </View>
            )}

            {/* Map */}
            {caseLocation && (
              <View style={styles.mapContainer}>
                <RescueMapView
                  caseLocation={caseLocation}
                  responderLocation={responderLocation}
                  isLiveConnected={isLiveConnected}
                  caseStatus={caseData.status}
                  animalType={caseData.animalType || 'Animal'}
                />
              </View>
            )}

            {/* Assigned Rescuer */}
            {caseData.assignedRescuer && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Assigned Rescuer</Text>
                <Text style={styles.rescuerName}>
                  {caseData.assignedRescuer.organizationName ||
                    caseData.assignedRescuer.user?.name ||
                    'Rescuer'}
                </Text>
                {caseData.assignedRescuer.user?.phone && (
                  <Text style={styles.rescuerPhone}>{caseData.assignedRescuer.user.phone}</Text>
                )}
              </View>
            )}

            {/* Timeline */}
            {caseData.timeline && caseData.timeline.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Timeline</Text>
                {[...caseData.timeline].reverse().map((entry, i) => (
                  <View key={i} style={styles.timelineItem}>
                    <View style={styles.timelineDot} />
                    <View style={styles.timelineBody}>
                      <Text style={styles.timelineStatus}>{entry.status?.replace(/_/g, ' ')}</Text>
                      {entry.note && <Text style={styles.timelineNote}>{entry.note}</Text>}
                      <Text style={styles.timelineTime}>{formatDate(entry.timestamp)}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Manual Assign / Reassign */}
            {canAssign && (
              <View style={styles.assignSection}>
                <AppButton
                  title={caseData.assignedRescuer ? 'Reassign Rescuer Manually' : 'Assign Rescuer Manually'}
                  size="lg"
                  variant="primary"
                  onPress={handleAssign}
                />
              </View>
            )}

            {!canAssign && caseData && (
              <View style={styles.infoNote}>
                <Text style={styles.infoNoteText}>
                  Case status "{caseData.status}" does not require manual assignment.
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </ScreenBackground>
  );
}

function StatusBadge({ label }) {
  return (
    <View style={styles.statusBadge}>
      <Text style={styles.statusBadgeText}>{label?.replace(/_/g, ' ')}</Text>
    </View>
  );
}

function InfoItem({ label, value }) {
  return (
    <View style={styles.infoItem}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backBtn: { paddingVertical: 4, paddingRight: 8 },
  backText: { color: '#fff', fontSize: rs(16), fontWeight: '700' },
  errorBanner: { margin: 16, padding: 14, backgroundColor: colors.orangeSoft, borderRadius: 12, borderWidth: 1, borderColor: colors.orange },
  errorText: { color: colors.ink, fontSize: rs(14) },
  card: {
    marginHorizontal: 14,
    marginTop: 14,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 2,
  },
  badgeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  statusBadge: { backgroundColor: colors.sage, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3 },
  statusBadgeText: { color: colors.forest, fontSize: rs(12), fontWeight: '700', textTransform: 'capitalize' },
  urgencyBadge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 3 },
  urgencyBadgeText: { color: '#fff', fontSize: rs(11), fontWeight: '800' },
  cardTitle: { fontSize: rs(20), fontFamily: fonts.display, color: colors.ink, marginBottom: 4 },
  cardSub: { fontSize: rs(14), color: colors.muted, lineHeight: 20 },
  infoRow: { flexDirection: 'row', gap: 16, marginTop: 12, flexWrap: 'wrap' },
  infoItem: { marginTop: 10 },
  infoLabel: { fontSize: rs(11), color: colors.soft, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  infoValue: { fontSize: rs(14), color: colors.ink, marginTop: 2 },
  mapContainer: { marginHorizontal: 14, marginTop: 14, borderRadius: 14, overflow: 'hidden', height: 220 },
  casePhoto: { width: '100%', height: 210, borderRadius: 12, backgroundColor: '#111' },
  verifiedCaption: { marginTop: 8, fontSize: rs(12), fontWeight: '700', color: colors.forest },
  reviewAlertBox: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.orangeSoft,
    borderLeftWidth: 4,
    borderLeftColor: colors.orange,
  },
  reviewAlertTitle: { fontSize: rs(13), fontWeight: '700', color: colors.ink, marginBottom: 2 },
  reviewAlertBody: { fontSize: rs(12), color: colors.muted, lineHeight: 18 },
  sectionTitle: { fontSize: rs(14), fontWeight: '700', color: colors.ink, marginBottom: 10 },
  rescuerName: { fontSize: rs(16), fontWeight: '700', color: colors.forest },
  rescuerPhone: { fontSize: rs(14), color: colors.muted, marginTop: 3 },
  timelineItem: { flexDirection: 'row', marginBottom: 12 },
  timelineDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.forest, marginTop: 4, marginRight: 12 },
  timelineBody: { flex: 1 },
  timelineStatus: { fontSize: rs(14), fontWeight: '700', color: colors.ink, textTransform: 'capitalize' },
  timelineNote: { fontSize: rs(13), color: colors.muted, marginTop: 2 },
  timelineTime: { fontSize: rs(12), color: colors.soft, marginTop: 2 },
  assignSection: { marginHorizontal: 14, marginTop: 20 },
  infoNote: { marginHorizontal: 14, marginTop: 12, padding: 12, backgroundColor: colors.sage, borderRadius: 10 },
  infoNoteText: { color: colors.muted, fontSize: rs(13), textAlign: 'center' },
});

