import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '@/store/AppContext';
import { AdaptiveShell } from '@/components/layout/AdaptiveShell';
import { IngestModal } from '@/components/ingest/IngestModal';
import { LaunchSplash } from '@/components/ui/LaunchSplash';

const RootNavigator = () => {
  const { theme, prefs } = useApp();

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <AdaptiveShell>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.bg },
            animation: 'slide_from_right',
            animationDuration: 220,
            gestureEnabled: true,
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="collection/[id]" />
          <Stack.Screen name="read/[id]" />
          <Stack.Screen name="settings" />
        </Stack>
      </AdaptiveShell>
      <IngestModal />
      {prefs.enableLaunchSplash !== false ? <LaunchSplash theme={theme} /> : null}
    </>
  );
};

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <RootNavigator />
      </AppProvider>
    </SafeAreaProvider>
  );
}
