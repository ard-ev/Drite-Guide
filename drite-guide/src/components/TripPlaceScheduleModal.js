import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import CalendarPickerModal from './CalendarPickerModal';
import colors from '../theme/colors';
import { raisedButton } from '../theme/buttons';
import {
  formatDateForDisplay,
  formatDateRangeForDisplay,
  isIsoDate,
  normalizeDateInput,
  parseDisplayDateToIso,
} from '../utils/dateFormat';
import { formatTimeForDisplay, isTime, normalizeTimeInput } from '../utils/timeFormat';
import {
  TRIP_PLACE_NOTE_MAX_LENGTH,
  cleanTripText,
  maskDateInput,
  maskTimeInput,
} from '../utils/tripInput';

export default function TripPlaceScheduleModal({
  visible,
  trip,
  placeName,
  initialValues = null,
  saveLabel = 'Save Visit',
  onClose,
  onSave,
}) {
  const insets = useSafeAreaInsets();
  const [visitDate, setVisitDate] = useState('');
  // Last day of a visit over several days; empty for a one-day visit.
  const [visitEndDate, setVisitEndDate] = useState('');
  const [visitStartTime, setVisitStartTime] = useState('');
  const [visitEndTime, setVisitEndTime] = useState('');
  const [note, setNote] = useState('');
  // Which date the calendar is picking: 'start', 'end' or null (closed).
  const [datePickerTarget, setDatePickerTarget] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isMounted, setIsMounted] = useState(visible);
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(36)).current;

  useEffect(() => {
    if (visible) {
      setIsMounted(true);
      backdropOpacity.setValue(0);
      sheetTranslateY.setValue(42);

      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
      return;
    }

    if (isMounted) {
      Animated.parallel([
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 140,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(sheetTranslateY, {
          toValue: 30,
          duration: 180,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setIsMounted(false);
        }
      });
    }
  }, [backdropOpacity, isMounted, sheetTranslateY, visible]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    setVisitDate(initialValues?.visitDate || initialValues?.visit_date || '');
    setVisitEndDate(initialValues?.visitEndDate || initialValues?.visit_end_date || '');
    setVisitStartTime(formatTimeForDisplay(initialValues?.visitStartTime || initialValues?.visit_start_time));
    setVisitEndTime(formatTimeForDisplay(initialValues?.visitEndTime || initialValues?.visit_end_time));
    setNote(initialValues?.note || '');
    setDatePickerTarget(null);
  }, [initialValues, visible]);

  const closeWithAnimation = (result) => {
    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 140,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 30,
        duration: 180,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      onClose?.(result);
    });
  };

  const validate = () => {
    const normalizedVisitDate = normalizeDateInput(visitDate);
    const normalizedEndDate = normalizeDateInput(visitEndDate);
    const trimmedStartTime = normalizeTimeInput(visitStartTime);
    const trimmedEndTime = normalizeTimeInput(visitEndTime);

    if (normalizedVisitDate && !isIsoDate(normalizedVisitDate)) {
      Alert.alert('Invalid date', 'Use the date format DD.MM.YYYY.');
      return false;
    }

    if (normalizedVisitDate && trip?.start_date && normalizedVisitDate < trip.start_date) {
      Alert.alert('Invalid visit date', 'Visit date must be within the trip date range.');
      return false;
    }

    if (normalizedVisitDate && trip?.end_date && normalizedVisitDate > trip.end_date) {
      Alert.alert('Invalid visit date', 'Visit date must be within the trip date range.');
      return false;
    }

    if (normalizedEndDate && !isIsoDate(normalizedEndDate)) {
      Alert.alert('Invalid date', 'Use the date format DD.MM.YYYY.');
      return false;
    }

    if (normalizedEndDate && !normalizedVisitDate) {
      Alert.alert('Missing visit date', 'Choose the first day before the last day.');
      return false;
    }

    if (normalizedEndDate && normalizedEndDate < normalizedVisitDate) {
      Alert.alert('Invalid visit dates', 'The last day must be on or after the first day.');
      return false;
    }

    if (normalizedEndDate && trip?.end_date && normalizedEndDate > trip.end_date) {
      Alert.alert('Invalid visit date', 'Visit date must be within the trip date range.');
      return false;
    }

    if ((trimmedStartTime || trimmedEndTime) && !normalizedVisitDate) {
      Alert.alert('Missing visit date', 'Choose a visit date before setting a time.');
      return false;
    }

    if (trimmedStartTime && !isTime(trimmedStartTime)) {
      Alert.alert('Invalid time', 'Use the time format HH:mm.');
      return false;
    }

    if (trimmedEndTime && !isTime(trimmedEndTime)) {
      Alert.alert('Invalid time', 'Use the time format HH:mm.');
      return false;
    }

    if ((trimmedStartTime && !trimmedEndTime) || (!trimmedStartTime && trimmedEndTime)) {
      Alert.alert('Missing time', 'Set both start time and end time.');
      return false;
    }

    if (trimmedStartTime && trimmedEndTime && trimmedEndTime < trimmedStartTime) {
      Alert.alert('Invalid time range', 'Visit end time must be after or equal to visit start time.');
      return false;
    }

    if (normalizedVisitDate && trimmedStartTime && trimmedEndTime) {
      const overlappingPlace = (trip?.places || []).filter(Boolean).find((tripPlace) => {
        const tripPlaceId = tripPlace.id;
        const initialTripPlaceId = initialValues?.id;

        if (tripPlaceId && initialTripPlaceId && String(tripPlaceId) === String(initialTripPlaceId)) {
          return false;
        }

        const tripPlaceDate = normalizeDateInput(tripPlace.visitDate || tripPlace.visit_date);
        const tripPlaceEndDate =
          normalizeDateInput(tripPlace.visitEndDate || tripPlace.visit_end_date) || tripPlaceDate;
        const tripPlaceStartTime = normalizeTimeInput(
          tripPlace.visitStartTime || tripPlace.visit_start_time
        );
        const tripPlaceEndTime = normalizeTimeInput(
          tripPlace.visitEndTime || tripPlace.visit_end_time
        );

        if (!tripPlaceDate || !tripPlaceStartTime || !tripPlaceEndTime) {
          return false;
        }

        // The times apply to every day of a visit, so two visits clash when
        // their days overlap and their times overlap.
        const lastDay = normalizedEndDate || normalizedVisitDate;

        return (
          normalizedVisitDate <= tripPlaceEndDate &&
          lastDay >= tripPlaceDate &&
          trimmedStartTime < tripPlaceEndTime &&
          trimmedEndTime > tripPlaceStartTime
        );
      });

      if (overlappingPlace) {
        const overlappingPlaceName = overlappingPlace.place?.name || 'another place';
        Alert.alert(
          'Time already used',
          `This time overlaps with ${overlappingPlaceName}. Choose another time slot.`
        );
        return false;
      }
    }

    return true;
  };

  const handleSave = async () => {
    if (!validate()) {
      return;
    }

    setIsSaving(true);
    const normalizedVisitDate = normalizeDateInput(visitDate);
    const normalizedEndDate = normalizeDateInput(visitEndDate);
    const normalizedStartTime = normalizeTimeInput(visitStartTime);
    const normalizedEndTime = normalizeTimeInput(visitEndTime);
    const result = await onSave({
      visit_date: normalizedVisitDate || null,
      // Only kept for a visit over more than one day.
      visit_end_date:
        normalizedVisitDate && normalizedEndDate && normalizedEndDate !== normalizedVisitDate
          ? normalizedEndDate
          : null,
      visit_start_time: normalizedStartTime || null,
      visit_end_time: normalizedEndTime || null,
      note: note.trim() || null,
    });
    setIsSaving(false);

    if (!result?.success) {
      Alert.alert('Trip update failed', result?.message || 'Visit details could not be saved.');
      return;
    }

    closeWithAnimation(result);
  };

  return (
    <Modal visible={isMounted} transparent animationType="none" onRequestClose={() => closeWithAnimation()}>
      <KeyboardAvoidingView
        style={[styles.modalRoot, Platform.OS === 'android' && { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Animated.View
          style={[styles.backdropOverlay, styles.noPointerEvents, { opacity: backdropOpacity }]}
        />
        <Pressable style={styles.backdropPressArea} onPress={() => closeWithAnimation()} />
        <Animated.View style={[styles.sheet, Platform.OS === 'android' && { paddingBottom: 28 + insets.bottom }, { transform: [{ translateY: sheetTranslateY }] }]}>
          <Pressable onPress={() => null}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Visit Details</Text>
              <Text style={styles.subtitle} numberOfLines={2}>
                {placeName || 'Choose when this place will be visited.'}
              </Text>
            </View>

            <TouchableOpacity style={styles.closeButton} onPress={() => closeWithAnimation()}>
              <Ionicons name="close" size={20} color="#222222" />
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            <Text style={styles.tripRange}>
              {formatDateRangeForDisplay(trip?.start_date, trip?.end_date)}
            </Text>

            <View style={styles.dateRow}>
              <View style={styles.dateField}>
                <Text style={styles.label}>From</Text>
                <View style={styles.dateInputRow}>
                  <TextInput
                    style={[styles.input, styles.dateInput]}
                    value={formatDateForDisplay(visitDate)}
                    onChangeText={(text) => setVisitDate(parseDisplayDateToIso(maskDateInput(text)))}
                    keyboardType="number-pad"
                    maxLength={10}
                    placeholder="12.06.2026"
                    placeholderTextColor="#A1A1AA"
                  />
                  <TouchableOpacity
                    style={styles.calendarButton}
                    activeOpacity={0.86}
                    onPress={() => setDatePickerTarget('start')}
                    accessibilityLabel="Choose the first day"
                  >
                    <Ionicons name="calendar-outline" size={19} color={colors.primary} />
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.dateField}>
                <Text style={styles.label}>
                  Until <Text style={styles.labelHint}>(optional)</Text>
                </Text>
                <View style={styles.dateInputRow}>
                  <TextInput
                    style={[styles.input, styles.dateInput]}
                    value={formatDateForDisplay(visitEndDate)}
                    onChangeText={(text) => setVisitEndDate(parseDisplayDateToIso(maskDateInput(text)))}
                    keyboardType="number-pad"
                    maxLength={10}
                    placeholder="14.06.2026"
                    placeholderTextColor="#A1A1AA"
                  />
                  <TouchableOpacity
                    style={styles.calendarButton}
                    activeOpacity={0.86}
                    onPress={() => setDatePickerTarget('end')}
                    accessibilityLabel="Choose the last day"
                  >
                    <Ionicons name="calendar-outline" size={19} color={colors.primary} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <Text style={styles.dateHint}>
              Set a last day to plan this place over several days. The times apply to each day.
            </Text>

            <View style={styles.timeRow}>
              <View style={styles.timeField}>
                <Text style={styles.label}>Start Time</Text>
                <TextInput
                  style={styles.input}
                  value={formatTimeForDisplay(visitStartTime)}
                  onChangeText={(text) => setVisitStartTime(maskTimeInput(text))}
                  keyboardType="number-pad"
                  maxLength={5}
                  placeholder="10:00"
                  placeholderTextColor="#A1A1AA"
                />
              </View>

              <View style={styles.timeField}>
                <Text style={styles.label}>End Time</Text>
                <TextInput
                  style={styles.input}
                  value={formatTimeForDisplay(visitEndTime)}
                  onChangeText={(text) => setVisitEndTime(maskTimeInput(text))}
                  keyboardType="number-pad"
                  maxLength={5}
                  placeholder="14:00"
                  placeholderTextColor="#A1A1AA"
                />
              </View>
            </View>

            <Text style={styles.label}>Place Note</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={note}
              onChangeText={(text) => setNote(cleanTripText(text, TRIP_PLACE_NOTE_MAX_LENGTH))}
              maxLength={TRIP_PLACE_NOTE_MAX_LENGTH}
              placeholder="Go early before it gets crowded."
              placeholderTextColor="#A1A1AA"
              multiline
            />

            <TouchableOpacity
              style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
              activeOpacity={0.88}
              onPress={handleSave}
              disabled={isSaving}
            >
              <Ionicons name="checkmark" size={20} color="#FFFFFF" />
              <Text style={styles.saveButtonText}>{isSaving ? 'Saving...' : saveLabel}</Text>
            </TouchableOpacity>
          </ScrollView>
        </Pressable>
        </Animated.View>
      </KeyboardAvoidingView>

      <CalendarPickerModal
        visible={Boolean(datePickerTarget)}
        value={datePickerTarget === 'end' ? visitEndDate || visitDate : visitDate}
        minDate={datePickerTarget === 'end' ? visitDate || trip?.start_date : trip?.start_date}
        maxDate={trip?.end_date}
        onClose={() => setDatePickerTarget(null)}
        onSelect={(date) => {
          if (datePickerTarget === 'end') {
            setVisitEndDate(date);
          } else {
            setVisitDate(date);
            // A new first day after the last day would make the range invalid.
            if (visitEndDate && date > visitEndDate) {
              setVisitEndDate('');
            }
          }
          setDatePickerTarget(null);
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdropOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  noPointerEvents: {
    pointerEvents: 'none',
  },
  backdropPressArea: {
    ...StyleSheet.absoluteFillObject,
  },
  sheet: {
    // Tablets and unfolded foldables: a centered sheet instead of a full-width one.
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    maxHeight: '92%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
  },
  scrollContent: {
    paddingBottom: 120,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: '#222222',
  },
  subtitle: {
    marginTop: 5,
    maxWidth: 260,
    fontSize: 14,
    lineHeight: 21,
    color: '#6B7280',
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  tripRange: {
    marginBottom: 16,
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  label: {
    marginBottom: 7,
    fontSize: 13,
    fontWeight: '700',
    color: '#222222',
  },
  input: {
    minHeight: 48,
    backgroundColor: '#F9FAFB',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
    fontSize: 14,
    color: '#222222',
  },
  labelHint: {
    fontWeight: '500',
    color: '#9CA3AF',
  },
  dateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  dateField: {
    flex: 1,
    minWidth: 150,
  },
  dateHint: {
    marginTop: -6,
    marginBottom: 14,
    fontSize: 12,
    lineHeight: 17,
    color: '#6B7280',
  },
  dateInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  dateInput: {
    flex: 1,
    // Lets the field shrink next to its calendar button (web inputs keep a
    // wide default width otherwise).
    minWidth: 0,
    marginBottom: 0,
  },
  calendarButton: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#FDECEC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  timeField: {
    flex: 1,
    minWidth: 130,
  },
  textArea: {
    minHeight: 90,
    textAlignVertical: 'top',
  },
  saveButton: {
    ...raisedButton,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 15,
    gap: 8,
  },
  saveButtonDisabled: {
    opacity: 0.65,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
