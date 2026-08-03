import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { jwtDecode } from 'jwt-decode';

interface AuthContextType {
  user: any;
  setUser: (user: any) => void;
  isLoading: boolean;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadUser = async () => {
      try {
        const token = await AsyncStorage.getItem('token');
        if (token) {
          const decoded: any = jwtDecode(token);
          
          if (decoded.exp && decoded.exp * 1000 < Date.now()) {
            await AsyncStorage.removeItem('token');
            await AsyncStorage.removeItem('role');
          } else {
            const payload = decoded.user || decoded;
            setUser({
              username: payload.name || decoded.sub || 'User',
              role: payload.role || 'user',
              id: payload.id
            });
          }
        }
      } catch (e) {
        console.error("Invalid token on mobile:", e);
        await AsyncStorage.removeItem('token');
      } finally {
        setIsLoading(false);
      }
    };
    loadUser();
  }, []);

  const logout = async () => {
    await AsyncStorage.removeItem('token');
    await AsyncStorage.removeItem('role');
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, setUser, isLoading, logout }}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};