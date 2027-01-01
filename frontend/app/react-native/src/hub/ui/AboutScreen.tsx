import React from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { Text } from '../../ui/Text';
import { theme, themed } from '../../theme';
import { aboutRows, type AboutInfo } from '../about';
import { appSide } from '../appUpdate';
import { appVersion } from '../storage';
import { HubBar, HubCard, hubStyles } from './common';
import { UpdateAppButton } from './UpdateApp';

function aboutInfo(): AboutInfo {
  const platform = (Constants.platform ?? {}) as { android?: { versionCode?: number }; ios?: { buildNumber?: string } };
  return {
    version: appVersion(),
    build: Platform.OS === 'android' ? platform.android?.versionCode : platform.ios?.buildNumber,
    mateuVersion: appSide().mateuVersion,
  };
}

/** "About Mateu": which app and which Mateu this phone runs, and where a newer one comes from. */
export function AboutScreen({ onClose }: { onClose: () => void }) {
  return (
    <View style={hubStyles.screen}>
      <HubBar title="About Mateu" onNavigate={onClose} navigateIcon="close" navigateLabel="Close" />
      <ScrollView contentContainerStyle={hubStyles.body}>
        <HubCard>
          {aboutRows(aboutInfo()).map((r) => (
            <View key={r.label} style={styles.row} accessible accessibilityLabel={`${r.label}: ${r.value}`}>
              <Text style={styles.label}>{r.label}</Text>
              <Text style={styles.value} selectable>{r.value}</Text>
            </View>
          ))}
        </HubCard>
        <UpdateAppButton style={styles.wide} />
      </ScrollView>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  row: { paddingVertical: 6 },
  label: { fontSize: 12, color: theme.muted }, // M3 labelMedium — the type scale has no 13 (RN-23)
  value: { fontSize: 16, color: theme.ink },
  wide: { alignSelf: 'stretch' },
}));
