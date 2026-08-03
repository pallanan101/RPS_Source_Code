import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Animated, StyleSheet, Text, Platform } from 'react-native';
import { useAuth } from './AuthContext';

// Matches your existing API URL
const API_URL = 'https://www.rps-mgmtools.online:16908';


interface SocketContextType {
  socket: Socket | null;
}

const SocketContext = createContext<SocketContextType>({ socket: null });

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const { user } = useAuth(); // We only want to connect if the user is authenticated
  
  // Global Notification State
  const [toast, setToast] = useState<{title: string, message: string, type: 'success' | 'error' | 'info'} | null>(null);
  const translateY = useRef(new Animated.Value(-150)).current; // Start hidden above screen

  const showToast = (title: string, message: string, type: 'success' | 'error' | 'info') => {
    setToast({ title, message, type });
    
    // Slide down, pause, slide up
    Animated.sequence([
      Animated.timing(translateY, { toValue: Platform.OS === 'ios' ? 60 : 30, duration: 400, useNativeDriver: true }),
      Animated.delay(3500),
      Animated.timing(translateY, { toValue: -150, duration: 300, useNativeDriver: true })
    ]).start(() => {
      setToast(null);
    });
  };

  useEffect(() => {
    let newSocket: Socket;

    const initSocket = async () => {
      if (!user) {
        if (socket) {
          socket.disconnect();
          setSocket(null);
        }
        return;
      }

      const token = await AsyncStorage.getItem('token');
      if (!token) return;

      // Connect to the backend using the user's VIP token
      newSocket = io(API_URL, { auth: { token } });

      newSocket.on('connect', () => console.log('🟢 Mobile Foreground Socket Connected!'));
      newSocket.on('disconnect', () => console.log('🔴 Mobile Foreground Socket Disconnected!'));

      // --- GLOBAL EVENT LISTENERS ---
      
      newSocket.on('client-disconnected', (client) => {
        showToast('⚠️ Router Offline', `${client.pppoe_username} just lost connection.`, 'error');
      });

      newSocket.on('client-connected', (client) => {
        showToast('🟢 Router Restored', `${client.pppoe_username} is back online!`, 'success');
      });

      setSocket(newSocket);
    };

    initSocket();

    return () => {
      if (newSocket) newSocket.disconnect();
    };
  }, [user]);

  return (
    <SocketContext.Provider value={{ socket }}>
      {children}
      
      {/* GLOBAL TOAST OVERLAY */}
      <Animated.View style={[
        styles.toastContainer, 
        { transform: [{ translateY }] },
        toast?.type === 'error' ? styles.toastError : styles.toastSuccess
      ]}>
        <Text style={styles.toastTitle}>{toast?.title}</Text>
        <Text style={styles.toastMessage}>{toast?.message}</Text>
      </Animated.View>
    </SocketContext.Provider>
  );
};

export const useSocket = () => useContext(SocketContext);

const styles = StyleSheet.create({
  toastContainer: { position: 'absolute', top: 0, left: 20, right: 20, padding: 16, borderRadius: 16, zIndex: 9999, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.4, shadowRadius: 6, elevation: 8 },
  toastError: { backgroundColor: '#ef4444' },
  toastSuccess: { backgroundColor: '#10b981' },
  toastTitle: { color: '#ffffff', fontWeight: '900', fontSize: 16, letterSpacing: 0.5 },
  toastMessage: { color: '#ffffff', fontSize: 13, marginTop: 4, fontWeight: '500' }
});