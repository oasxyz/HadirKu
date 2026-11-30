import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { GlassCard } from '@/components/ui';
import { Palette } from '@/constants/theme';

const DAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
] as const;
const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
] as const;

const MONTH_INDEX_ROWS = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [9, 10, 11],
] as const;

const EXPANDED_BODY_HEIGHT = 294;
const COMPACT_BODY_HEIGHT = 68;

type CalendarViewMode = 'days' | 'months' | 'years';

interface DayCellItem {
  dateStr: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function toDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateString(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

function getMonday(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function chunkIntoRows<T>(items: readonly T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

export interface ExpandableCalendarProps {
  selectedDate: string; // Format YYYY-MM-DD
  onSelectDate: (date: string) => void;
  markedDates?: ReadonlySet<string> | string[]; // Daftar tanggal YYYY-MM-DD yang memiliki sesi
}

export function ExpandableCalendar({
  selectedDate,
  onSelectDate,
  markedDates = [],
}: ExpandableCalendarProps) {
  const todayDate = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => toDateString(todayDate), [todayDate]);
  const [isExpanded, setIsExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<CalendarViewMode>('days');
  const [cursorDate, setCursorDate] = useState<Date>(() => parseDateString(selectedDate));
  const [yearPageStart, setYearPageStart] = useState<number>(
    () => parseDateString(selectedDate).getFullYear() - 4,
  );

  const markedSet = useMemo(
    () => (markedDates instanceof Set ? markedDates : new Set(markedDates)),
    [markedDates],
  );

  const currentYear = cursorDate.getFullYear();
  const currentMonth = cursorDate.getMonth();

  // Mode ringkas: selalu 1 baris (7 kolom)
  const weekRows = useMemo<DayCellItem[][]>(() => {
    const monday = getMonday(cursorDate);
    const days = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + idx);
      return {
        dateStr: toDateString(d),
        dayNumber: d.getDate(),
        inCurrentMonth: d.getMonth() === currentMonth,
      };
    });
    return [days];
  }, [cursorDate, currentMonth]);

  // Mode penuh: selalu 6 baris x 7 kolom (42 sel) agar tinggi tidak pernah berubah antar-bulan
  const monthRows = useMemo<DayCellItem[][]>(() => {
    const firstOfMonth = new Date(currentYear, currentMonth, 1);
    const startMonday = getMonday(firstOfMonth);
    const cells = Array.from({ length: 42 }, (_, idx) => {
      const d = new Date(startMonday);
      d.setDate(startMonday.getDate() + idx);
      return {
        dateStr: toDateString(d),
        dayNumber: d.getDate(),
        inCurrentMonth: d.getMonth() === currentMonth,
      };
    });
    return chunkIntoRows(cells, 7);
  }, [currentYear, currentMonth]);

  const yearRows = useMemo<number[][]>(() => {
    const years = Array.from({ length: 12 }, (_, idx) => yearPageStart + idx);
    return chunkIntoRows(years, 3);
  }, [yearPageStart]);

  const isShowingToday =
    selectedDate === todayStr &&
    currentMonth === todayDate.getMonth() &&
    currentYear === todayDate.getFullYear();

  function handleToggleMonthPicker() {
    if (viewMode === 'months') {
      setViewMode('days');
    } else {
      setIsExpanded(true);
      setViewMode('months');
    }
  }

  function handleToggleYearPicker() {
    if (viewMode === 'years') {
      setViewMode('days');
    } else {
      setIsExpanded(true);
      setYearPageStart(currentYear - 4);
      setViewMode('years');
    }
  }

  function handleToggleExpand() {
    if (viewMode !== 'days') {
      setViewMode('days');
      return;
    }
    setIsExpanded((prev) => !prev);
  }

  function handleNavigate(direction: -1 | 1) {
    if (viewMode === 'years') {
      setYearPageStart((prev) => prev + direction * 12);
      return;
    }
    if (viewMode === 'months') {
      const next = new Date(cursorDate);
      next.setFullYear(currentYear + direction, currentMonth, 1);
      setCursorDate(next);
      return;
    }
    const next = new Date(cursorDate);
    if (isExpanded) {
      next.setMonth(currentMonth + direction, 1);
    } else {
      next.setDate(next.getDate() + direction * 7);
    }
    setCursorDate(next);
  }

  function handleSelectMonth(monthIdx: number) {
    const next = new Date(cursorDate);
    next.setFullYear(currentYear, monthIdx, 1);
    setCursorDate(next);
    setViewMode('days');
  }

  function handleSelectYear(year: number) {
    const next = new Date(cursorDate);
    next.setFullYear(year, currentMonth, 1);
    setCursorDate(next);
    setViewMode('days');
  }

  function handleJumpToday() {
    const now = new Date();
    setCursorDate(now);
    setViewMode('days');
    onSelectDate(toDateString(now));
  }

  function handleDayPress(dateStr: string) {
    onSelectDate(dateStr);
    setCursorDate(parseDateString(dateStr));
  }

  const rowsToRender = isExpanded ? monthRows : weekRows;

  return (
    <GlassCard style={styles.card}>
      {/* Zona 1: Header 1 baris terkunci (lebar pil tetap, tidak pernah wrap) */}
      <View style={styles.headerRow}>
        <View style={styles.selectorGroup}>
          <Pressable
            onPress={handleToggleMonthPicker}
            accessibilityRole="button"
            accessibilityLabel="Pilih bulan"
            style={[
              styles.selectorPill,
              styles.monthPill,
              viewMode === 'months' && styles.selectorPillActive,
            ]}>
            <Text
              numberOfLines={1}
              style={[
                styles.selectorPillText,
                viewMode === 'months' && styles.selectorPillTextActive,
              ]}>
              {MONTH_NAMES[currentMonth]}
            </Text>
            <Ionicons
              name={viewMode === 'months' ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={viewMode === 'months' ? '#FFFFFF' : Palette.ink}
            />
          </Pressable>

          <Pressable
            onPress={handleToggleYearPicker}
            accessibilityRole="button"
            accessibilityLabel="Pilih tahun"
            style={[
              styles.selectorPill,
              styles.yearPill,
              viewMode === 'years' && styles.selectorPillActive,
            ]}>
            <Text
              numberOfLines={1}
              style={[
                styles.selectorPillText,
                styles.tabularText,
                viewMode === 'years' && styles.selectorPillTextActive,
              ]}>
              {currentYear}
            </Text>
            <Ionicons
              name={viewMode === 'years' ? 'chevron-up' : 'chevron-down'}
              size={14}
              color={viewMode === 'years' ? '#FFFFFF' : Palette.ink}
            />
          </Pressable>
        </View>

        <View style={styles.navGroup}>
          <Pressable
            onPress={() => handleNavigate(-1)}
            accessibilityRole="button"
            accessibilityLabel="Sebelumnya"
            style={styles.navButton}>
            <Ionicons name="chevron-back" size={17} color={Palette.ink} />
          </Pressable>
          <Pressable
            onPress={() => handleNavigate(1)}
            accessibilityRole="button"
            accessibilityLabel="Berikutnya"
            style={styles.navButton}>
            <Ionicons name="chevron-forward" size={17} color={Palette.ink} />
          </Pressable>
        </View>
      </View>

      {/* Zona 2: Area isi bertinggi tetap sehingga pindah bulan/mode bebas loncat */}
      <View style={isExpanded ? styles.expandedBody : styles.compactBody}>
        {viewMode === 'months' ? (
          <View style={styles.pickerGrid}>
            {MONTH_INDEX_ROWS.map((row, rIdx) => (
              <View key={`m-row-${rIdx}`} style={styles.pickerRow}>
                {row.map((monthIdx) => {
                  const active = monthIdx === currentMonth;
                  return (
                    <Pressable
                      key={MONTH_SHORT[monthIdx]}
                      onPress={() => handleSelectMonth(monthIdx)}
                      style={[styles.pickerCell, active && styles.pickerCellActive]}>
                      <Text
                        style={[styles.pickerCellText, active && styles.pickerCellTextActive]}>
                        {MONTH_SHORT[monthIdx]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        ) : viewMode === 'years' ? (
          <View style={styles.pickerGrid}>
            {yearRows.map((row, rIdx) => (
              <View key={`y-row-${rIdx}`} style={styles.pickerRow}>
                {row.map((yr) => {
                  const active = yr === currentYear;
                  return (
                    <Pressable
                      key={yr}
                      onPress={() => handleSelectYear(yr)}
                      style={[styles.pickerCell, active && styles.pickerCellActive]}>
                      <Text
                        style={[
                          styles.pickerCellText,
                          styles.tabularText,
                          active && styles.pickerCellTextActive,
                        ]}>
                        {yr}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.daysContainer}>
            <View style={styles.dayLabelsRow}>
              {DAY_LABELS.map((label) => (
                <View key={label} style={styles.dayColHeader}>
                  <Text style={styles.dayLabel}>{label}</Text>
                </View>
              ))}
            </View>

            <View style={styles.weeksContainer}>
              {rowsToRender.map((week, wIdx) => (
                <View key={`wk-${wIdx}`} style={styles.weekRow}>
                  {week.map((item) => {
                    const isSelected = item.dateStr === selectedDate;
                    const isToday = item.dateStr === todayStr;
                    const hasSession = markedSet.has(item.dateStr);

                    return (
                      <Pressable
                        key={item.dateStr}
                        onPress={() => handleDayPress(item.dateStr)}
                        style={styles.dayCol}>
                        <View
                          style={[
                            styles.dayCircle,
                            isSelected && styles.dayCircleSelected,
                            !isSelected && isToday && styles.dayCircleToday,
                          ]}>
                          <Text
                            style={[
                              styles.dayNumber,
                              styles.tabularText,
                              isExpanded && !item.inCurrentMonth && styles.dayNumberMuted,
                              isSelected && styles.dayNumberSelected,
                            ]}>
                            {item.dayNumber}
                          </Text>
                        </View>
                        <View
                          style={[
                            styles.sessionDot,
                            hasSession &&
                              (isSelected ? styles.sessionDotSelected : styles.sessionDotActive),
                          ]}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        )}
      </View>

      {/* Zona 3: Footer tetap (tinggi konstan, tidak menggeser header) */}
      <View style={styles.footerRow}>
        {isShowingToday ? (
          <View style={styles.todayStaticBadge}>
            <View style={styles.todayIndicatorDot} />
            <Text style={styles.todayStaticText}>Hari ini</Text>
          </View>
        ) : (
          <Pressable
            onPress={handleJumpToday}
            accessibilityRole="button"
            accessibilityLabel="Kembali ke hari ini"
            style={({ pressed }) => [styles.todayChip, pressed && styles.todayChipDitekan]}>
            <Text style={styles.todayChipText}>Ke hari ini</Text>
          </Pressable>
        )}

        <Pressable
          onPress={handleToggleExpand}
          accessibilityRole="button"
          accessibilityLabel={
            viewMode !== 'days'
              ? 'Kembali ke tampilan tanggal'
              : isExpanded
                ? 'Ringkas ke tampilan minggu'
                : 'Perluas ke tampilan bulan'
          }
          style={styles.expandToggleBtn}>
          <Text style={styles.expandToggleText}>
            {viewMode !== 'days'
              ? 'Lihat Tanggal'
              : isExpanded
                ? 'Tampilan Minggu'
                : 'Tampilan Bulan'}
          </Text>
          <Ionicons
            name={viewMode !== 'days' || isExpanded ? 'chevron-up' : 'chevron-down'}
            size={14}
            color={Palette.textSecondary}
          />
        </Pressable>
      </View>
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 12,
    padding: 16,
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 36,
    justifyContent: 'space-between',
  },
  selectorGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  selectorPill: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    height: 34,
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  monthPill: {
    width: 118,
  },
  yearPill: {
    width: 76,
  },
  selectorPillActive: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  selectorPillText: {
    color: Palette.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  selectorPillTextActive: {
    color: '#FFFFFF',
  },
  tabularText: {
    fontVariant: ['tabular-nums'],
  },
  navGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  navButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderColor: Palette.border,
    borderRadius: 999,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  compactBody: {
    height: COMPACT_BODY_HEIGHT,
  },
  expandedBody: {
    height: EXPANDED_BODY_HEIGHT,
  },
  pickerGrid: {
    flex: 1,
    gap: 10,
    justifyContent: 'space-between',
  },
  pickerRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
  pickerCell: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: Palette.border,
    borderRadius: 14,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
  },
  pickerCellActive: {
    backgroundColor: Palette.ink,
    borderColor: Palette.ink,
  },
  pickerCellText: {
    color: Palette.text,
    fontSize: 13,
    fontWeight: '600',
  },
  pickerCellTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  daysContainer: {
    flex: 1,
  },
  dayLabelsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 20,
    marginBottom: 4,
  },
  dayColHeader: {
    alignItems: 'center',
    flex: 1,
  },
  dayLabel: {
    color: Palette.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  weeksContainer: {
    flex: 1,
    justifyContent: 'space-between',
  },
  weekRow: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 43,
  },
  dayCol: {
    alignItems: 'center',
    flex: 1,
    height: 43,
    justifyContent: 'center',
  },
  dayCircle: {
    alignItems: 'center',
    borderColor: 'transparent',
    borderRadius: 17,
    borderWidth: 1.5,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  dayCircleSelected: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  dayCircleToday: {
    borderColor: Palette.primary,
  },
  dayNumber: {
    color: Palette.text,
    fontSize: 13,
    fontWeight: '600',
  },
  dayNumberMuted: {
    color: Palette.textMuted,
    opacity: 0.45,
  },
  dayNumberSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sessionDot: {
    borderRadius: 999,
    height: 5,
    marginTop: 2,
    width: 5,
  },
  sessionDotActive: {
    backgroundColor: Palette.primary,
  },
  sessionDotSelected: {
    backgroundColor: Palette.primary,
  },
  footerRow: {
    alignItems: 'center',
    borderTopColor: Palette.border,
    borderTopWidth: 1,
    flexDirection: 'row',
    height: 34,
    justifyContent: 'space-between',
    paddingTop: 6,
  },
  todayStaticBadge: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    height: 26,
    paddingHorizontal: 4,
  },
  todayIndicatorDot: {
    backgroundColor: Palette.primary,
    borderRadius: 999,
    height: 6,
    width: 6,
  },
  todayStaticText: {
    color: Palette.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  // Gaya ubin tebal (sama dengan kotak status di kotak-tebal.tsx), bisa ditekan.
  todayChip: {
    alignItems: 'center',
    backgroundColor: '#FDE8FA',
    borderColor: '#F4BDEC',
    borderRadius: 9,
    borderWidth: 1.5,
    boxShadow: '0 2px 0 #F4BDEC',
    height: 26,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  todayChipDitekan: {
    boxShadow: 'none',
    transform: [{ translateY: 2 }],
  },
  todayChipText: {
    color: '#A8129A',
    fontSize: 12,
    fontWeight: '700',
  },
  expandToggleBtn: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    height: 26,
    paddingHorizontal: 6,
  },
  expandToggleText: {
    color: Palette.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
});
