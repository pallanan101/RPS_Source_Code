import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const API_URL = 'https://www.rps-mgmtools.online:16908';

export default function PlansScreen() {
  const [plans, setPlans] = useState<any[]>([]);
  const [unrecordedProfiles, setUnrecordedProfiles] = useState<string[]>([]);
  const [formData, setFormData] = useState({ name: '', price: '', mikrotik_profile: '' });
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const fetchPlans = async () => {
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/clients/plans`, { headers: { Authorization: `Bearer ${token}` } });
      setPlans(res.data);
    } catch (err) { console.error('Failed to fetch plans'); }
  };

  const fetchUnrecordedProfiles = async () => {
    setSyncing(true);
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/clients/unrecorded-profiles`, { headers: { Authorization: `Bearer ${token}` } });
      setUnrecordedProfiles(res.data);
    } catch (err) { Alert.alert('Error', 'Failed to sync profiles from router.'); }
    finally { setSyncing(false); }
  };

  useEffect(() => { fetchPlans(); fetchUnrecordedProfiles(); }, []);

  const handleAddPlan = async () => {
    if (!formData.name || !formData.price || !formData.mikrotik_profile) return Alert.alert('Error', 'All fields are required.');
    setLoading(true);
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.post(`${API_URL}/api/clients/plans`, formData, { headers: { Authorization: `Bearer ${token}` } });
      setFormData({ name: '', price: '', mikrotik_profile: '' });
      fetchPlans(); fetchUnrecordedProfiles();
      Alert.alert('Success', 'Speed plan created!');
    } catch (err: any) { Alert.alert('Error', err.response?.data?.error || 'Failed to add plan'); }
    finally { setLoading(false); }
  };

  const handleDelete = async (id: number) => {
    Alert.alert("Delete Plan?", "Are you sure you want to delete this plan?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
          try {
            const token = await AsyncStorage.getItem('token');
            await axios.delete(`${API_URL}/api/clients/plans/${id}`, { headers: { Authorization: `Bearer ${token}` } });
            fetchPlans(); fetchUnrecordedProfiles();
          } catch (err: any) { Alert.alert('Error', err.response?.data?.error || 'Failed to delete plan.'); }
      }}
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        
        <View style={styles.card}>
          <Text style={styles.cardTitle}>⚡ Create Speed Plan</Text>
          
          <TextInput style={styles.input} placeholder="Plan Name (e.g. Fiber 50Mbps)" placeholderTextColor="#6b7280" value={formData.name} onChangeText={t => setFormData({...formData, name: t})} />
          <TextInput style={styles.input} placeholder="Price (₱)" placeholderTextColor="#6b7280" keyboardType="numeric" value={formData.price} onChangeText={t => setFormData({...formData, price: t})} />
          
          <Text style={styles.label}>Select Target Router Profile:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom: 16}}>
            {syncing && <ActivityIndicator size="small" color="#60a5fa" style={{marginRight: 10}} />}
            {unrecordedProfiles.length === 0 && !syncing ? <Text style={{color: '#9ca3af', fontStyle: 'italic'}}>No unlinked profiles found.</Text> : null}
            {unrecordedProfiles.map(prof => (
              <TouchableOpacity key={prof} onPress={() => setFormData({...formData, mikrotik_profile: prof})} style={[styles.chip, formData.mikrotik_profile === prof && styles.chipActive]}>
                <Text style={[styles.chipText, formData.mikrotik_profile === prof && styles.chipTextActive]}>{prof}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <TouchableOpacity style={[styles.btnPrimary, {opacity: !formData.mikrotik_profile ? 0.5 : 1}]} disabled={loading || !formData.mikrotik_profile} onPress={handleAddPlan}>
            <Text style={styles.btnPrimaryText}>{loading ? 'Saving...' : '➕ Add Plan'}</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.cardTitle, {marginTop: 10, marginBottom: 12}]}>Active Pricing Tiers</Text>
        {plans.map(plan => (
          <View key={plan.id} style={styles.planCard}>
            <View style={{flex: 1}}>
              <Text style={{color: '#fff', fontWeight: 'bold', fontSize: 18}}>{plan.name}</Text>
              <Text style={{color: '#34d399', fontWeight: 'bold', marginTop: 2}}>₱{parseFloat(plan.price).toLocaleString()}</Text>
              <Text style={{color: '#60a5fa', fontSize: 12, marginTop: 4, fontFamily: 'monospace'}}>Target: {plan.mikrotik_profile}</Text>
            </View>
            <TouchableOpacity onPress={() => handleDelete(plan.id)} style={{backgroundColor: '#7f1d1d', padding: 8, borderRadius: 8}}>
              <Text style={{color: '#fca5a5', fontWeight: 'bold', fontSize: 12}}>Delete</Text>
            </TouchableOpacity>
          </View>
        ))}

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  content: { padding: 16 },
  card: { backgroundColor: '#1f2937', padding: 20, borderRadius: 16, borderWidth: 1, borderColor: '#374151', marginBottom: 16 },
  cardTitle: { fontSize: 20, fontWeight: 'bold', color: '#fff', marginBottom: 16 },
  input: { backgroundColor: '#111827', borderColor: '#374151', borderWidth: 1, color: '#fff', padding: 14, borderRadius: 12, marginBottom: 12, fontSize: 16 },
  label: { color: '#9ca3af', fontSize: 12, fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 8 },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: '#111827', borderWidth: 1, borderColor: '#374151', marginRight: 10 },
  chipActive: { borderColor: '#3b82f6', backgroundColor: 'rgba(59, 130, 246, 0.2)' },
  chipText: { color: '#9ca3af', fontWeight: 'bold' },
  chipTextActive: { color: '#60a5fa' },
  btnPrimary: { backgroundColor: '#2563eb', padding: 16, borderRadius: 12, alignItems: 'center' },
  btnPrimaryText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  planCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1f2937', padding: 16, borderRadius: 12, borderWidth: 1, borderColor: '#374151', marginBottom: 10 }
});