import React from 'react';
import { Animated, PanResponder, ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../ui/Touchable';
import { Text } from '../ui/Text';
import { PlanningBlock, PlanningBoard, PlanningResource } from '../api/metadata';
import { useViewController } from './MateuViewHost';
import { blockGesture, computePlanningMove } from './planningDrag';
import { theme, themed } from '../theme';
import { DAY_MS, planningRows, todayDayNumber, type BoardRow } from './timeline';
import { planningAxis, stacked } from '../shared/mateuLib';
import { uiLocale } from '../core/money';
import { buttonA11y } from '../a11y/a11y';

/**
 * Planning board / tape chart (PlanningBoardDto) — READ-ONLY on native: rows = resources (with
 * optional group swimlane captions), columns = days, colored blocks spanning their date ranges.
 * Tapping a block dispatches the board's selectActionId with `{_blockId: block.id}` through the
 * standard action pipeline (same contract as the web's mateu-planning-board). When moveActionId is
 * set, a block is DRAGGABLE (PanResponder): on release the pixel delta becomes a move via the pure
 * `computePlanningMove` and dispatches moveActionId with `{_blockId, _resourceId, _start, _end}` —
 * same payload as the web. A drag under the tap threshold falls back to select.
 *
 * Layout mirrors the Gantt renderer: a fixed-ish left column with the resource labels + a
 * horizontal ScrollView with the day headers and the block lanes, both built from the same
 * resource walk so rows stay aligned.
 */

const DAY_W = 34;
const HOUR_COL_W = 32;
const ROW_H = 34;
const HEADER_H = 34;
const GROUP_H = 24;
const LABEL_W = 110;

export function PlanningBoardRenderer({ metadata }: { metadata: PlanningBoard }) {
  const controller = useViewController();
  const resources = metadata.resources ?? [];
  const blocks = metadata.blocks ?? [];

  // The columns are the web board's own (planningAxis.ts): days, or slots of the hours of a day.
  const axis = planningAxis(metadata, blocks);
  if (resources.length === 0 || !axis) {
    return <Text style={styles.empty}>No planning data.</Text>;
  }
  const colW = axis.byHours ? HOUR_COL_W : DAY_W;
  const laneW = axis.count * colW;
  const todayDay = todayDayNumber();
  const now = axis.now(new Date());

  const rows = planningRows(resources);
  // blocks of a resource at the same time go one under another
  const lanes = new Map(resources.map((resource) => {
    const own = blocks.filter((b) => b.resourceId === resource.id && b.start && b.end)
      .map((block) => ({ block, start: axis.startOf(block.start!), end: Math.max(axis.endOf(block.end!), axis.startOf(block.start!)) }))
      .filter((b) => b.end + 1 > 0 && b.start < axis.count);
    const { line, lines } = stacked(own);
    return [resource.id ?? '', { blocks: own.map((b, i) => ({ ...b, line: line[i]! })), height: lines * ROW_H }];
  }));
  const rowHeight = (row: BoardRow) => (row.kind === 'group' ? GROUP_H : lanes.get(row.resource.id ?? '')?.height ?? ROW_H);

  const days = axis.days.map((d) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));
  const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  const selectBlock = (block: PlanningBlock) => {
    const actionId = metadata.selectActionId;
    if (!actionId) return;
    void controller.runAction(actionId, { _blockId: block.id });
  };

  const moveBlock = (block: PlanningBlock, dx: number, dy: number) => {
    const actionId = metadata.moveActionId;
    if (!actionId) return;
    if (!block.start || !block.end) return;
    const move = computePlanningMove({
      blockId: block.id ?? '',
      originResourceIndex: resources.findIndex((r) => r.id === block.resourceId),
      originStartIdx: axis.startOf(block.start),
      durationDays: axis.endOf(block.end) - axis.startOf(block.start) + 1,
      deltaXpx: dx,
      deltaYpx: dy,
      dayWidthPx: colW,
      laneHeightPx: ROW_H,
      resourceIds: resources.map((r) => r.id ?? ''),
      windowFromIso: '',
      dayCount: axis.count,
      startAt: axis.startAt,
      endAt: axis.endAt,
    });
    if (move) void controller.runAction(actionId, move as unknown as Record<string, unknown>);
  };

  return (
    <View style={styles.board}>
      {/* Fixed left column: corner + swimlane captions + resource labels */}
      <View style={{ width: LABEL_W }}>
        <View style={[styles.corner, { height: HEADER_H }]} />
        {rows.map((row, i) =>
          row.kind === 'group' ? (
            <View key={i} style={[styles.groupLabelCell, { height: GROUP_H }]}>
              <Text style={styles.groupLabel} numberOfLines={1}>{row.label.toUpperCase()}</Text>
            </View>
          ) : (
            <View key={i} style={[styles.labelCell, { height: rowHeight(row) }]}>
              <Text style={styles.label} numberOfLines={1}>{row.resource.label ?? row.resource.id ?? ''}</Text>
            </View>
          ),
        )}
      </View>

      {/* Scrollable day lanes */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ width: laneW }}>
          {/* Day headers */}
          <View style={[styles.headerRow, { height: HEADER_H }]}>
            {axis.byHours && days.flatMap((day, d) => axis.hours.map((hour) => (
              <View key={`${d}-${hour.minutes}`} style={[styles.dayHead, { width: hour.span * colW }]}>
                {days.length > 1 && <Text style={styles.dow}>{day.getUTCDate()}</Text>}
                <Text style={styles.dayNum} numberOfLines={1}>{`${String(Math.floor(hour.minutes / 60)).padStart(2, '0')}:${String(hour.minutes % 60).padStart(2, '0')}`}</Text>
              </View>
            )))}
            {!axis.byHours && days.map((day, i) => {
              const weekend = day.getUTCDay() === 0 || day.getUTCDay() === 6;
              const isToday = day.getTime() / DAY_MS === todayDay;
              return (
                <View key={i} style={[styles.dayHead, { width: colW }, weekend && styles.weekend]}>
                  <Text style={styles.dow}>{DOW[day.getUTCDay()]}</Text>
                  <Text style={[styles.dayNum, isToday && styles.todayNum]}>{day.getUTCDate()}</Text>
                </View>
              );
            })}
          </View>

          {/* One lane per row, group captions spanning the full width */}
          {rows.map((row, i) =>
            row.kind === 'group' ? (
              <View key={i} style={[styles.groupLane, { height: GROUP_H }]} />
            ) : (
              <View key={i} style={[styles.lane, { height: rowHeight(row) }]}>
                {/* Day grid lines */}
                {Array.from({ length: axis.count }, (_, column) => (
                  <View key={column} style={[styles.gridLine, { left: column * colW }]} />
                ))}
                {(lanes.get(row.resource.id ?? '')?.blocks ?? []).map(({ block, start, end, line }, j) => (
                  <DraggableBlock
                    key={block.id ?? j}
                    block={block}
                    spoken={`${block.label ?? block.id}, ${axis.text(block.start!, uiLocale())} – ${axis.text(block.end!, uiLocale())}`}
                    top={line * ROW_H}
                    left={Math.max(0, start) * colW}
                    width={Math.max(4, (Math.min(axis.count, end + 1) - Math.max(0, start)) * colW)}
                    moveEnabled={!!metadata.moveActionId}
                    selectEnabled={!!metadata.selectActionId}
                    onSelect={() => selectBlock(block)}
                    onMove={(dx, dy) => moveBlock(block, dx, dy)}
                  />
                ))}
              </View>
            ),
          )}

          {/* Today marker */}
          {now !== undefined && (
            <View style={[styles.today, { left: now * colW, height: HEADER_H + rows.reduce((h, r) => h + rowHeight(r), 0) }]} />
          )}
        </View>
      </ScrollView>
    </View>
  );
}

/** A planning block: draggable (PanResponder) when moveEnabled, else a plain tap-to-select cell.
 *  A drag under the threshold is treated as a tap → select. */
function DraggableBlock({
  block, spoken, top, left, width, moveEnabled, selectEnabled, onSelect, onMove,
}: {
  block: PlanningBlock;
  spoken: string;
  top: number;
  left: number;
  width: number;
  moveEnabled: boolean;
  selectEnabled: boolean;
  onSelect: () => void;
  onMove: (dx: number, dy: number) => void;
}) {
  const pan = React.useRef(new Animated.ValueXY()).current;
  const gesture = blockGesture({ moveEnabled, selectEnabled });
  // the responder lives as long as the block: it reaches the latest closures through this
  const latest = React.useRef({ onSelect, onMove });
  latest.current = { onSelect, onMove };
  const responder = React.useRef(
    PanResponder.create({
      // a TAP must claim the gesture too (blockGesture): granted only on a move, the release that
      // turns a tap into a selection never came, and a movable board's blocks were unselectable
      onStartShouldSetPanResponder: () => gesture.claimsOnStart,
      onMoveShouldSetPanResponder: (_e, g) => gesture.claimsOnMove(g.dx, g.dy),
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
      onPanResponderRelease: (_e, g) => {
        pan.setValue({ x: 0, y: 0 });
        const outcome = gesture.onRelease(g.dx, g.dy);
        if (outcome === 'select') latest.current.onSelect();
        else if (outcome === 'move') latest.current.onMove(g.dx, g.dy);
      },
    }),
  ).current;

  const label = (
    <Text style={styles.blockLabel} numberOfLines={1}>{block.label ?? ''}</Text>
  );
  const bg = block.color || '#7aa7d9';

  if (!moveEnabled) {
    return (
      <TouchableOpacity
        {...buttonA11y({ label: spoken })}
        style={[styles.block, { top: top + 4, left, width, backgroundColor: bg }]}
        disabled={!selectEnabled}
        onPress={onSelect}
      >
        {label}
      </TouchableOpacity>
    );
  }
  return (
    <Animated.View
      {...responder.panHandlers}
      {...buttonA11y({ label: spoken })}
      style={[styles.block, { top: top + 4, left, width, backgroundColor: bg, transform: pan.getTranslateTransform() }]}
    >
      {label}
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  board: { flexDirection: 'row', borderWidth: 1, borderColor: theme.border, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.white, marginVertical: 8 },
  empty: { fontSize: 14, color: theme.faint, padding: 12 },
  corner: { borderBottomWidth: 1, borderBottomColor: theme.divider },
  labelCell: { justifyContent: 'center', paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider, borderRightWidth: 1, borderRightColor: theme.divider },
  label: { fontSize: 12, color: theme.ink },
  groupLabelCell: { justifyContent: 'center', paddingHorizontal: 10, backgroundColor: theme.background, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
  groupLabel: { fontSize: 11, fontWeight: '600', color: theme.muted, letterSpacing: 0.5 },
  headerRow: { flexDirection: 'row', backgroundColor: theme.background, borderBottomWidth: 1, borderBottomColor: theme.divider },
  dayHead: { alignItems: 'center', justifyContent: 'center', borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: theme.divider },
  weekend: { backgroundColor: theme.divider },
  dow: { fontSize: 11, color: theme.faint, textTransform: 'uppercase' },
  dayNum: { fontSize: 11, fontWeight: '600', color: theme.ink },
  todayNum: { color: theme.primary },
  lane: { position: 'relative', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
  groupLane: { backgroundColor: theme.background, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
  gridLine: { position: 'absolute', top: 0, bottom: 0, width: StyleSheet.hairlineWidth, backgroundColor: theme.divider },
  block: { position: 'absolute', height: ROW_H - 8, borderRadius: 5, justifyContent: 'center', paddingHorizontal: 6 },
  blockLabel: { fontSize: 11, fontWeight: '600', color: theme.onFill },
  today: { position: 'absolute', top: 0, width: 2, backgroundColor: theme.danger, opacity: 0.6 },
}));
