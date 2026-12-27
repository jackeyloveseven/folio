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
      {focused ? (
        <View style={[styles.activeBar, { backgroundColor: theme.accent }]} />
      ) : null}
      <Icon
        size={20}
        color={focused ? theme.text : theme.textMuted}
        strokeWidth={focused ? 2.25 : 1.7}
      />
    </View>
  );

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        // Noon Underscore 底栏规范：选中墨黑图标与加粗字，上方方头电光蓝指示条
        tabBarActiveTintColor: theme.text,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: isDesktop
          ? { display: 'none' }
          : {
              backgroundColor: theme.bg,
              borderTopColor: theme.borderSubtle,
              borderTopWidth: StyleSheet.hairlineWidth,
              height: 58,
              paddingTop: 2,
              paddingBottom: 6,
              elevation: 0,
            },
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '700',
          letterSpacing: 0.1,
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
    width: 20,
    height: 3,
    borderRadius: 0,
  },
});
