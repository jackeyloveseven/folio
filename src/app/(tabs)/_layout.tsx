import React from 'react';
import { Tabs } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { BookOpen, Compass, Feather, FolderKanban } from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { DESKTOP_BREAKPOINT } from '@/components/layout/AdaptiveShell';

export default function TabsLayout() {
  const { theme } = useApp();
  const { width } = useWindowDimensions();
  const isDesktop = width >= DESKTOP_BREAKPOINT;

  const renderTabIcon = (
    Icon: typeof BookOpen,
    focused: boolean
  ) => (
    <View style={styles.iconWrap}>
      {focused && (
        <View style={[styles.activeBar, { backgroundColor: theme.accent }]} />
      )}
      <Icon
        size={20}
        color={focused ? theme.accent : theme.textMuted}
        strokeWidth={focused ? 2.1 : 1.75}
      />
    </View>
  );

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: isDesktop
          ? { display: 'none' }
          : {
              backgroundColor: theme.bg,
              borderTopColor: theme.borderSubtle,
              borderTopWidth: 1,
              height: 60,
              paddingTop: 2,
              paddingBottom: 7,
              elevation: 0,
            },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
          letterSpacing: 0.2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: '今日轻读',
          tabBarIcon: ({ focused }) => renderTabIcon(BookOpen, focused),
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: '知识体系',
          tabBarIcon: ({ focused }) => renderTabIcon(FolderKanban, focused),
        }}
      />
      <Tabs.Screen
        name="sources"
        options={{
          title: '来源体系',
          tabBarIcon: ({ focused }) => renderTabIcon(Compass, focused),
        }}
      />
      <Tabs.Screen
        name="notes"
        options={{
          title: '高亮笔记',
          tabBarIcon: ({ focused }) => renderTabIcon(Feather, focused),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 4,
    width: 44,
  },
  activeBar: {
    position: 'absolute',
    top: -3,
    width: 18,
    height: 2.5,
    borderRadius: 99,
  },
});
