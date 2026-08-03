import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, FlatList, TouchableOpacity, SafeAreaView, ActivityIndicator, Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const API_URL = 'https://www.rps-mgmtools.online:16908';

export default function StaffScreen() {
  const [staff, setStaff] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchStaff = async () => {
    setLoading(true);
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/staff`, { headers: { Authorization: `Bearer ${token}` } });
      setStaff(res.data);
    } catch (err) { Alert.alert('Error', 'Failed to load staff data'); }
    finally { setLoading(false); }
  };

  useEffect(() => { fetchStaff(); }, []);

  const handlePayout = async (staffId: number, name: string, amount: string) => {
    Alert.alert("Process Payout?", `Mark ₱${amount} as paid for ${name}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Confirm", onPress: async () => {
        try {
          const token = await AsyncStorage.getItem('token');
          await axios.put(`${API_URL}/api/staff/${staffId}/payout`, {}, { headers: { Authorization: `Bearer ${token}` } });
          Alert.alert('Success', 'Payout complete!');
          fetchStaff();
        } catch (err) { Alert.alert('Error', 'Failed to process payout.'); }
      }}
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>👷‍♂️ Field Staff</Text>
      </View>

      {loading ? <ActivityIndicator size="large" color="#3b82f6" style={{marginTop: 50}} /> : (
        <FlatList
          data={staff}
          keyExtractor={item => item.id.toString()}
          contentContainerStyle={{ padding: 16 }}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.name}>{item.first_name} {item.last_name}</Text>
                <Text style={styles.role}>{item.staff_type}</Text>
              </View>
              <Text style={styles.phone}>📞 {item.phone}</Text>
              
              <View style={styles.footer}>
                <Text style={styles.commission}>Pending: <Text style={styles.money}>₱{parseFloat(item.unpaid_commissions).toLocaleString()}</Text></Text>
                <TouchableOpacity disabled={parseFloat(item.unpaid_commissions) <= 0} onPress={() => handlePayout(item.id, item.first_name, item.unpaid_commissions)} style={[styles.btn, parseFloat(item.unpaid_commissions) <= 0 && {opacity: 0.3}]}>
                  <Text style={styles.btnText}>💸 Payout</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: '#374151', backgroundColor: '#1f2937' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#ffffff' },
  card: { backgroundColor: '#1f2937', padding: 16, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: '#374151' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  name: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
  role: { color: '#60a5fa', fontWeight: 'bold', fontSize: 12, textTransform: 'uppercase' },
  phone: { color: '#9ca3af', marginBottom: 12 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#374151', paddingTop: 12 },
  commission: { color: '#9ca3af', fontSize: 12 },
  money: { color: '#10b981', fontWeight: 'bold', fontSize: 16 },
  btn: { backgroundColor: '#10b981', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  btnText: { color: '#fff', fontWeight: 'bold', fontSize: 12 }
});