import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Platform, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { TouchableOpacity } from '../ui/Touchable';
import { Text } from '../ui/Text';
import { theme, themed } from '../theme';
import { buttonA11y } from '../a11y/a11y';
import { uploadedId } from '../core/uploadEndpoint';
import { followingStart, saysHeight, scrolledTo, shownMessages, type Following } from '../shared/mateuLib';
import { cssToRn } from '../core/cssStyle';
import { MarkdownView } from './MarkdownView';
import { AvatarCircle } from './WireComponents';
import { ComponentRenderer } from './ComponentRenderer';
import { useViewController } from './MateuViewHost';
import { pickFiles } from './pickFiles';

type Dict = Record<string, unknown>;

const str = (v: unknown): string => (v == null ? '' : String(v));
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** An image in a message is its description: nothing an answer names is fetched, nor offered as a link. */
const withoutImages = (markdown: string): string => markdown.replace(/!\[([^\]]*)\]\((?!data:)[^)]*\)/g, '$1');

/** What is kept while the view is drawn anew (every answer mounts it again): the place being read, what
 *  is being written and the files attached. */
interface Attached { key: number; name: string; id?: string }
interface Kept { seen: Following; draft: string; written: string; files: Attached[]; error: string; nextKey: number; draw?: () => void }
const keptByView = new WeakMap<object, Map<string, Kept>>();

function useKept(key: string): Kept {
  const controller = useViewController();
  let all = keptByView.get(controller);
  if (!all) keptByView.set(controller, (all = new Map()));
  let kept = all.get(key);
  if (!kept) all.set(key, (kept = { seen: followingStart, draft: '', written: '', files: [], error: '', nextKey: 0 }));
  const [, setDrawn] = useState(0);
  useLayoutEffect(() => {
    const draw = () => setDrawn((n) => n + 1);
    kept.draw = draw;
    return () => { if (kept.draw === draw) kept.draw = undefined; };
  }, [kept]);
  return kept;
}

/**
 * A MessageList that is a conversation (mateu-conversation.ts): each side its own, dots while one is being
 * written, content and actions inside a message, the end kept in view unless the person goes up, and the
 * box at the bottom. Texts are Markdown with no remote images (MarkdownView draws none at all).
 */
export function ConversationRenderer({ component, metadata: m, state, data }: { component: Dict; metadata: Dict; state: Dict; data?: unknown }) {
  const controller = useViewController();
  const input = m['input'] as Dict | undefined;
  const items = shownMessages(m['items'] as Dict[], { state, data: data ?? controller.rendered.data, appState: controller.session.appState });
  const id = str(component['id']) || 'conversation';
  const kept = useKept(id);
  const [away, setAway] = useState(kept.seen.away);
  const scroller = useRef<ScrollView>(null);
  const touched = useRef(0);
  const size = useRef({ height: 0, view: 0 });
  const window = useWindowDimensions();
  const host = useRef<View>(null);
  const [top, setTop] = useState(160);
  const css = str(component['style']);
  const sized = saysHeight(css);

  const moved = () => { touched.current = Date.now(); };
  // on the web a wheel or a key says the person moved too (the ScrollView passes neither on)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = (scroller.current as unknown as { getScrollableNode?: () => { addEventListener: Function; removeEventListener: Function } } | null)?.getScrollableNode?.();
    if (!node) return;
    node.addEventListener('wheel', moved, { passive: true });
    node.addEventListener('keydown', moved);
    return () => { node.removeEventListener('wheel', moved); node.removeEventListener('keydown', moved); };
  }, []);

  const toEnd = (animated = false) => {
    kept.seen = { top: Math.max(0, size.current.height - size.current.view), height: size.current.height, away: false };
    setAway(false);
    scroller.current?.scrollToEnd({ animated });
  };
  const settle = () => {
    if (!kept.seen.away) toEnd();
    else scroller.current?.scrollTo({ y: kept.seen.top, animated: false });
  };

  // it ends where the screen does, unless its style says a height
  const height = sized ? (cssToRn(css, new Set(['height']))['height'] as number | undefined) : Math.max(320, window.height - top - 16);
  const emptyText = str(m['emptyText']);
  return (
    <View ref={host} style={[styles.host, { height }]} onLayout={() => host.current?.measureInWindow((_x, y) => { if (y > 0 && y < window.height / 2 && Math.abs(y - top) > 2) setTop(y); })}>
      <ScrollView
        ref={scroller}
        style={styles.flex}
        contentContainerStyle={styles.messages}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={32}
        onTouchStart={moved}
        onScrollBeginDrag={moved}
        onMomentumScrollEnd={moved}
        onLayout={(e) => { size.current.view = e.nativeEvent.layout.height; settle(); }}
        onContentSizeChange={(_w, h) => { size.current.height = h; settle(); }}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          // a list being taken off the screen (the view is drawn anew) measures nothing: that says nothing
          if (!contentSize.height || !layoutMeasurement.height) return;
          kept.seen = scrolledTo(kept.seen, { scrollTop: contentOffset.y, scrollHeight: contentSize.height, clientHeight: layoutMeasurement.height },
            Date.now() - touched.current < 600);
          setAway(kept.seen.away);
        }}
      >
        {items.map((item, i) => {
          const mine = item['mine'] === true;
          const writing = item['writing'] === true;
          const content = list(item['content']);
          const actions = list(item['actions']);
          return (
            <View key={str(item['id']) || i} style={[styles.message, mine && styles.mine]}>
              {!mine && <AvatarCircle name={str(item['userName'])} abbreviation={str(item['userAbbr'])} image={str(item['userImg'])} colorIndex={item['userColorIndex'] as number | null} size={32} />}
              <View style={mine ? styles.mineBody : styles.body}>
                {!!(item['userName'] || item['time']) && (
                  <View style={styles.who}>
                    <Text style={styles.name}>{str(item['userName'])}</Text>
                    {!!item['time'] && <Text style={styles.time}>{str(item['time'])}</Text>}
                  </View>
                )}
                {!!item['text'] && (
                  <View style={mine ? styles.bubble : undefined}><MarkdownView value={withoutImages(str(item['text']))} /></View>
                )}
                {writing && <WritingDots />}
                {content.map((c, ci) => <ComponentRenderer key={ci} component={c as never} state={state} data={data as never} />)}
                {actions.length > 0 && (
                  <View style={styles.actions}>{actions.map((c, ci) => <ComponentRenderer key={ci} component={c as never} state={state} data={data as never} />)}</View>
                )}
              </View>
            </View>
          );
        })}
        {items.length === 0 && !!emptyText && <Text style={styles.empty}>{emptyText}</Text>}
      </ScrollView>
      {!!input && (
        <View>
          {away && (
            <TouchableOpacity {...buttonA11y({ label: 'Latest messages' })} style={styles.latest} onPress={() => toEnd(true)}>
              <Text style={styles.latestText}>↓ Latest messages</Text>
            </TouchableOpacity>
          )}
          <MessageBox metadata={input} onSent={() => toEnd()} keptAs={id} />
        </View>
      )}
    </View>
  );
}

function WritingDots() {
  const fade = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(fade, { toValue: 1, duration: 500, useNativeDriver: false }),
      Animated.timing(fade, { toValue: 0.3, duration: 500, useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [fade]);
  return (
    <Animated.View style={[styles.dots, { opacity: fade }]} accessible accessibilityLabel="Writing" accessibilityLiveRegion="polite">
      {[0, 1, 2].map((i) => <View key={i} style={styles.dot} />)}
    </Animated.View>
  );
}

/**
 * Where a message is written. With a keyboard Enter sends and Shift+Enter starts a line; on a phone the
 * return key starts a line and the button sends. Files go to /upload and travel with the message; while
 * `busy` the button stops the answer. What is being written is its own: a redraw does not take it away.
 */
export function MessageBox({ metadata: m, onSent, keptAs }: { metadata: Dict; onSent?: () => void; keptAs?: string }) {
  const controller = useViewController();
  const kept = useKept(`${keptAs ?? str(m['actionId'])}/box`);
  const actionId = str(m['actionId']);
  const stopActionId = str(m['stopActionId']);
  const busy = m['busy'] === true;
  const written = str(m['text']);
  const name = str(m['placeholder']) || 'Message';
  const [tall, setTall] = useState(44);
  const { draft, files, error } = kept;
  const draw = () => kept.draw?.();
  const setDraft = (value: string) => { kept.draft = value; draw(); };
  const uploading = files.some((f) => f.id === undefined);
  const sendable = !busy && !uploading && (draft.trim() !== '' || files.length > 0);

  // what the page puts in the box (a question to ask again): each new text it says replaces what was written
  useEffect(() => {
    if (written === kept.written) return;
    kept.written = written;
    if (written) setDraft(written);
  });

  const attach = async () => {
    for (const file of await pickFiles()) {
      const key = kept.nextKey++;
      kept.files = [...kept.files, { key, name: file.name }];
      kept.error = '';
      draw();
      void uploadedId(controller.session.api, file).then((stored) => {
        if (stored) kept.files = kept.files.map((f) => (f.key === key ? { ...f, id: stored } : f));
        else {
          kept.files = kept.files.filter((f) => f.key !== key);
          kept.error = `${file.name}: the file could not be uploaded.`;
        }
        draw();
      });
    }
  };

  const send = () => {
    if (!sendable || !actionId) return;
    const sent = kept.files.map((f) => ({ id: f.id, name: f.name }));
    void controller.runAction(actionId, { message: kept.draft.trim(), ...(sent.length ? { files: sent } : {}) });
    kept.files = [];
    setDraft('');
    onSent?.();
  };

  return (
    <View style={styles.box}>
      {files.length > 0 && (
        <View style={styles.files}>
          {files.map((f) => (
            <View key={f.key} style={styles.file}>
              <Text style={styles.fileName} numberOfLines={1}>{f.name}{f.id === undefined ? ' …' : ''}</Text>
              <TouchableOpacity {...buttonA11y({ label: `Remove ${f.name}` })} hitSlop={8} onPress={() => { kept.files = kept.files.filter((x) => x.key !== f.key); draw(); }}>
                <Text style={styles.fileName}>✕</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      <View style={styles.row}>
        {m['attachments'] === true && (
          <TouchableOpacity {...buttonA11y({ label: 'Attach files' })} style={styles.round} onPress={() => void attach()}>
            <Text style={styles.plus}>+</Text>
          </TouchableOpacity>
        )}
        <TextInput
          style={[styles.input, { height: draft ? Math.min(160, tall) : 44 }]}
          multiline
          value={draft}
          onChangeText={setDraft}
          onContentSizeChange={(e) => setTall(Math.max(44, e.nativeEvent.contentSize.height))}
          placeholder={name}
          placeholderTextColor={theme.muted}
          accessibilityLabel={name}
          {...(Platform.OS === 'web' ? ({
            rows: 1,
            onKeyPress: (e: { nativeEvent: { key: string; shiftKey?: boolean; isComposing?: boolean }; preventDefault?: () => void }) => {
              const key = e.nativeEvent;
              if (key.key !== 'Enter' || key.shiftKey || key.isComposing) return;
              e.preventDefault?.();
              send();
            },
          } as object) : null)}
        />
        {busy && stopActionId ? (
          <TouchableOpacity {...buttonA11y({ label: 'Stop' })} style={[styles.round, styles.primary]} onPress={() => void controller.runAction(stopActionId)}>
            <View style={styles.stop} />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity {...buttonA11y({ label: 'Send', disabled: !sendable })} style={[styles.round, styles.primary, !sendable && styles.off]} disabled={!sendable} onPress={send}>
            <Text style={styles.primaryText}>➤</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  host: { minHeight: 240, alignSelf: 'stretch' },
  flex: { flex: 1 },
  messages: { padding: 8, gap: 20 },
  message: { flexDirection: 'row', gap: 10 },
  mine: { justifyContent: 'flex-end' },
  body: { flex: 1, gap: 6, minWidth: 0 },
  mineBody: { maxWidth: '85%', alignItems: 'flex-end', gap: 6 },
  who: { flexDirection: 'row', gap: 8, alignItems: 'baseline' },
  name: { fontSize: 14, fontWeight: '700', color: theme.ink },
  time: { fontSize: 12, color: theme.muted },
  bubble: { backgroundColor: theme.background, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { textAlign: 'center', paddingVertical: 48, fontSize: 14, color: theme.muted },
  dots: { flexDirection: 'row', gap: 4, paddingVertical: 4 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: theme.muted },
  latest: { alignSelf: 'center', paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.white },
  latestText: { fontSize: 14, color: theme.ink },
  box: { borderWidth: 1, borderColor: theme.border, borderRadius: 22, padding: 6, marginTop: 6, backgroundColor: theme.white },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  input: { flex: 1, minWidth: 0, fontSize: 16, color: theme.ink, paddingHorizontal: 8, paddingVertical: 11, textAlignVertical: 'top' },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: theme.primary },
  off: { opacity: 0.45 },
  primaryText: { color: theme.onFill, fontSize: 16 },
  stop: { width: 14, height: 14, borderRadius: 2, backgroundColor: theme.onFill },
  plus: { fontSize: 22, color: theme.muted },
  files: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, padding: 4 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: theme.background },
  fileName: { flexShrink: 1, fontSize: 14, color: theme.ink },
  error: { fontSize: 14, color: theme.danger, paddingHorizontal: 8 },
}));
