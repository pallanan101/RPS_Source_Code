import React, { useState } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, Alert, KeyboardAvoidingView, Platform, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { jwtDecode } from 'jwt-decode';
import { useAuth } from '../context/AuthContext';
import { useRouter } from 'expo-router';

const API_URL = 'https://www.rps-mgmtools.online:16908';

export default function LoginScreen() {
  const { setUser } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [stayLoggedIn, setStayLoggedIn] = useState(false);

  const handleLogin = async () => {
    if (!username || !password) {
      Alert.alert('Error', 'Please enter both username and password.');
      return;
    }

    setLoading(true);
    try {
      const response = await axios.post(`${API_URL}/api/auth/login`, {
        username,
        password,
        stayLoggedIn
      });

      const { token, role } = response.data;
      
      // Exact mirroring of the web Login.jsx logic
      if (role === 'admin' || role === 'tech') {
        await AsyncStorage.setItem('token', token);
        await AsyncStorage.setItem('role', role);
        
        const decoded: any = jwtDecode(token);
        setUser({
          username: decoded.user?.name || decoded.sub || 'User',
          role: role,
          id: decoded.user?.id
        });
        
        // Explicitly force navigation to the dashboard
        router.replace('/(tabs)');
      } else {
        Alert.alert('🚫 ACCESS DENIED', 'This portal is for HQ Admins & Techs only.');
      }

    } catch (error: any) {
      Alert.alert('Login Failed', error.response?.data?.error || 'Cannot connect to server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>RPS Management</Text>
          <Text style={styles.subtitle}>Mobile Control Center</Text>
        </View>
        
        <View style={styles.form}>
          <Text style={styles.label}>Username</Text>
          <TextInput style={styles.input} placeholder="Enter username" placeholderTextColor="#6b7280" value={username} onChangeText={setUsername} autoCapitalize="none" />
          
          <Text style={styles.label}>Password</Text>
          <TextInput style={styles.input} placeholder="Enter password" placeholderTextColor="#6b7280" secureTextEntry value={password} onChangeText={setPassword} />
          
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Stay Logged In</Text>
            <Switch 
              value={stayLoggedIn} 
              onValueChange={setStayLoggedIn}
              trackColor={{ false: '#374151', true: '#2563eb' }}
            />
          </View>

          <TouchableOpacity style={[styles.button, loading && { opacity: 0.7 }]} onPress={handleLogin} disabled={loading}>
            <Text style={styles.buttonText}>{loading ? 'Connecting...' : 'Sign In'}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  content: { flex: 1, justifyContent: 'center', padding: 24 },
  header: { alignItems: 'center', marginBottom: 48 },
  title: { fontSize: 36, fontWeight: '900', color: '#ffffff', marginBottom: 8, textAlign: 'center' },
  subtitle: { fontSize: 16, color: '#9ca3af' },
  form: { width: '100%' },
  label: { color: '#d1d5db', fontSize: 14, fontWeight: '600', marginBottom: 8, marginLeft: 4, textTransform: 'uppercase' },
  input: { width: '100%', backgroundColor: '#1f2937', borderColor: '#374151', borderWidth: 1, color: '#ffffff', padding: 16, borderRadius: 12, marginBottom: 20, fontSize: 16 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4, marginBottom: 24 },
  switchLabel: { color: '#d1d5db', fontSize: 14, fontWeight: '600' },
  button: { width: '100%', backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center', marginTop: 10 },
  buttonText: { color: '#ffffff', fontWeight: 'bold', fontSize: 18 }
});