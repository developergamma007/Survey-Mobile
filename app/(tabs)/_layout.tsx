import { useEffect } from 'react';
import { AppState } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAdminAuth } from '../../contexts/AdminAuthContext';
import { syncOfflineQueueWithStoredToken } from '../../helpers/offlineQueue';
import { surveyTheme } from '../../constants/surveyTheme';

export default function TabLayout() {
  const { isAdminAuthenticated, isSurveyorLoggedIn } = useAdminAuth();

  useEffect(() => {
    if (!isSurveyorLoggedIn) return;
    void syncOfflineQueueWithStoredToken();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncOfflineQueueWithStoredToken();
    });
    const timer = setInterval(() => {
      void syncOfflineQueueWithStoredToken();
    }, 20000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [isSurveyorLoggedIn]);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#059669',
        tabBarStyle: { backgroundColor: '#ffffff' },
        sceneStyle: { flex: 1, width: '100%', backgroundColor: surveyTheme.pageBg },
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: 'Survey',
          href: isAdminAuthenticated ? null : undefined,
          tabBarIcon: ({ color }) => <Ionicons name="clipboard-outline" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="logs"
        options={{
          title: 'Logs',
          href: isAdminAuthenticated ? null : undefined,
          tabBarIcon: ({ color }) => <Ionicons name="list-outline" size={24} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Account',
          tabBarIcon: ({ color }) => <Ionicons name="shield-outline" size={24} color={color} />,
        }}
      />
      <Tabs.Screen name="responses" options={{ href: null, headerShown: false }} />
      <Tabs.Screen name="wards" options={{ href: null, headerShown: false }} />
    </Tabs>
  );
}
