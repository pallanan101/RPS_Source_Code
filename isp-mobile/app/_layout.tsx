import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack, useRouter, useSegments, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import 'react-native-reanimated';
import { Platform, LogBox, PermissionsAndroid, Alert } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';

// Silence Expo Go push notification warnings so they don't block the screen
LogBox.ignoreLogs([
  '`expo-notifications` functionality is not fully supported',
  'expo-notifications: Android Push notifications'
]);

import { useColorScheme } from '@/hooks/use-color-scheme';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { SocketProvider, useSocket } from '../context/SocketContext';

// Set up how notifications are handled when the app is running in the foreground
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerForPushNotificationsAsync() {
  // Safely abort on Web if the browser doesn't support Push Notifications
  if (Platform.OS === 'web' && !('serviceWorker' in navigator && 'PushManager' in window)) {
    console.log('Push notifications are not supported in this browser.');
    return undefined;
  }

  // Safely abort if we are running inside the free Expo Go app
  if (Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient') {
    console.log('🔇 Expo Go detected: Skipping push token generation to prevent errors.');
    return undefined;
  }

  let token: string | undefined;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }
  
  // Allow physical devices AND Web browsers
  if (Device.isDevice || Platform.OS === 'web') {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') {
      console.log('Failed to get push token for push notification!');
      return;
    }
    try {
      if (Platform.OS === 'web') {
        // --- WEB PUSH (PWA) REGISTRATION ---
        // We MUST explicitly register our custom service worker for iOS PWA to work
        let registration = await navigator.serviceWorker.getRegistration();
        if (!registration) {
          registration = await navigator.serviceWorker.register('/sw.js');
        }
        await navigator.serviceWorker.ready;
        
        // Convert the Base64 Public Key into a Uint8Array format the browser requires
        const base64String = 'BEFcYnh6f7FTud2pvlozh5ulfMmeC7wXJY_dJ7y5wsvB2qJc0EReGARFBmFqloZu3YKbdYacrnYgJSGn58D2_zM' as string;
        const padding = '='.repeat((4 - base64String.length % 4) % 4);
        const base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');
        const rawData = window.atob(base64);
        const applicationServerKey = new Uint8Array(rawData.length);
        for (let i = 0; i < rawData.length; ++i) applicationServerKey[i] = rawData.charCodeAt(i);
        
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey
        });
        
        // Turn the raw subscription into a string so it can be saved in your database
        token = JSON.stringify(subscription);
      } else {
        // --- NATIVE APP REGISTRATION (Android/iOS) ---
        const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
        if (!projectId) throw new Error('Project ID not found.');
        token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
      }
    } catch (e) {
      console.warn('⚠️ Could not get push token:', e);
    }
  } else {
    console.log('Must use physical device for Push Notifications');
  }
  return token;
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const { user, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const navigationState = useRootNavigationState();
  const { socket } = useSocket();

  // Request necessary Android permissions on startup to prevent crashes
  useEffect(() => {
    if (Platform.OS === 'android') {
      const requestPermissions = async () => {
        try {
          const permissions = [
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
            PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
          ];
          
          // Add notification permission for Android 13+
          if (Number(Platform.Version) >= 33) {
            permissions.push((PermissionsAndroid.PERMISSIONS as any).POST_NOTIFICATIONS);
          }

          await PermissionsAndroid.requestMultiple(permissions);
        } catch (err) {
          console.warn("Permission request error:", err);
        }
      };
      requestPermissions();
    }
  }, []);

  useEffect(() => {
    // Wait until loading is done AND the navigation tree is fully mounted!
    if (isLoading || !navigationState?.key) return;

    const inAuthGroup = segments[0] === 'login';

    if (!user && !inAuthGroup) {
      // Kick unauthenticated users to the login screen
      router.replace('/login');
    } else if (user && inAuthGroup) {
      // Direct authenticated admins/techs to the dashboard
      router.replace('/(tabs)');
    }
  }, [user, isLoading, segments, navigationState?.key]);

  // --- GLOBAL SOCKET LISTENERS ---
  useEffect(() => {
    if (!socket) return;

    const handleConnectionAlert = (data: { message: string }) => {
      Alert.alert('🚨 Network Alert', data.message || 'An ISP uplink may be down.');
    };

    socket.on('connection-alert', handleConnectionAlert);

    return () => {
      socket.off('connection-alert', handleConnectionAlert);
    };
  }, [socket]);


  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <Stack>
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
        <Stack.Screen name="register" options={{ title: 'New Client Installation', presentation: 'modal', headerStyle: { backgroundColor: '#1f2937' }, headerTintColor: '#ffffff' }} />
        <Stack.Screen name="map" options={{ title: 'Infrastructure Map', headerStyle: { backgroundColor: '#1f2937' }, headerTintColor: '#ffffff' }} />
        <Stack.Screen name="plans" options={{ title: 'Pricing Plans', headerStyle: { backgroundColor: '#1f2937' }, headerTintColor: '#ffffff' }} />
        <Stack.Screen name="client-usage" options={{ title: 'Network Analytics', headerStyle: { backgroundColor: '#1f2937' }, headerTintColor: '#ffffff' }} />
        <Stack.Screen name="client/[id]" options={{ title: 'Client Profile', headerStyle: { backgroundColor: '#1f2937' }, headerTintColor: '#ffffff', headerBackTitle: '' }} />
        <Stack.Screen name="record-isp" options={{ title: 'Map ISP Uplink', presentation: 'modal', headerStyle: { backgroundColor: '#1f2937' }, headerTintColor: '#ffffff' }} />
        <Stack.Screen name="staff" options={{ title: 'Staff', headerStyle: { backgroundColor: '#1f2937' }, headerTintColor: '#ffffff' }} />
        <Stack.Screen name="assign-port" options={{ title: 'Assign NAP Box', presentation: 'modal', headerStyle: { backgroundColor: '#1f2937' }, headerTintColor: '#ffffff' }} />
      </Stack>
      <StatusBar style="light" />
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <SocketProvider>
        <RootLayoutNav />
      </SocketProvider>
    </AuthProvider>
  );
}
