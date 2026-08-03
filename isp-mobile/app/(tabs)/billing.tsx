import React, { useState, useEffect } from 'react';
import { StyleSheet, Text, View, FlatList, TouchableOpacity, ActivityIndicator, Alert, Modal, TextInput, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';

const API_URL = 'https://www.rps-mgmtools.online:16908';

export default function BillingScreen() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'unpaid' | 'paid'>('unpaid');

  // Payment Modal State
  const [paymentModal, setPaymentModal] = useState({ isOpen: false, data: null as any });
  const [paymentForm, setPaymentForm] = useState({ payment_method: 'Cash', reference_number: '' });
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<number>>(new Set());
  const [shouldRestore, setShouldRestore] = useState(false);

  const fetchInvoices = async () => {
    setLoading(true);
    try {
      const token = await AsyncStorage.getItem('token');
      const res = await axios.get(`${API_URL}/api/billing/invoices`, { headers: { Authorization: `Bearer ${token}` } });
      setInvoices(res.data);
    } catch (err) { Alert.alert('Error', 'Failed to load invoices.'); } 
    finally { setLoading(false); }
  };

  useEffect(() => { fetchInvoices(); }, []);

  const handleGenerateInvoices = async () => {
    Alert.alert("Generate Bills?", "Generate monthly invoices for all active clients?", [
      { text: "Cancel", style: "cancel" },
      { text: "Generate", onPress: async () => {
        try {
          const token = await AsyncStorage.getItem('token');
          const res = await axios.post(`${API_URL}/api/billing/generate`, {}, { headers: { Authorization: `Bearer ${token}` } });
          Alert.alert('Success', res.data.message);
          fetchInvoices();
        } catch (err) { Alert.alert("Error", "Failed to generate invoices."); }
      }}
    ]);
  };

  const handleOpenPayment = (group: any) => {
    const allIds = group.items.map((i: any) => i.invoice_id);
    setSelectedInvoiceIds(new Set(allIds));
    setPaymentModal({ isOpen: true, data: group });
    setShouldRestore(true); 
  };

  const toggleInvoiceSelection = (id: number) => {
    const newSet = new Set(selectedInvoiceIds);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    setSelectedInvoiceIds(newSet);
    if (paymentModal.data) setShouldRestore(newSet.size === paymentModal.data.items.length);
  };

  const handleProcessPayment = async () => {
    if (selectedInvoiceIds.size === 0) return Alert.alert("Error", "Select at least one month to pay.");
    try {
      const token = await AsyncStorage.getItem('token');
      await axios.post(`${API_URL}/api/billing/pay-bulk`, {
        invoice_ids: Array.from(selectedInvoiceIds),
        payment_method: paymentForm.payment_method,
        reference_number: paymentForm.reference_number,
        should_restore: shouldRestore
      }, { headers: { Authorization: `Bearer ${token}` } });
      
      Alert.alert('Success', `Processed ${selectedInvoiceIds.size} payment(s)!`);
      setPaymentModal({ isOpen: false, data: null });
      fetchInvoices();
    } catch (err) { Alert.alert("Error", "Payment processing failed."); }
  };

  // Grouping Logic
  const unpaidGroups = invoices.filter(inv => inv.invoice_status === 'unpaid').reduce((acc: any, inv) => {
    if (!acc[inv.sub_id]) acc[inv.sub_id] = { ...inv, total_due: 0, count: 0, items: [] };
    acc[inv.sub_id].total_due += parseFloat(inv.amount_due);
    acc[inv.sub_id].count += 1;
    acc[inv.sub_id].items.push(inv);
    return acc;
  }, {});
  
  Object.values(unpaidGroups).forEach((group: any) => {
    group.items.sort((a: any, b: any) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime());
  });

  const unpaidList = Object.values(unpaidGroups);
  const paidList = invoices.filter(inv => inv.invoice_status === 'paid');

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>💸 Billing</Text>
        <TouchableOpacity onPress={handleGenerateInvoices} style={styles.actionBtn}>
          <Text style={styles.actionBtnText}>📄 Generate Bills</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tabContainer}>
        <TouchableOpacity onPress={() => setActiveTab('unpaid')} style={[styles.tab, activeTab === 'unpaid' && styles.activeTabUnpaid]}>
          <Text style={[styles.tabText, activeTab === 'unpaid' && styles.activeTabTextUnpaid]}>Pending</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setActiveTab('paid')} style={[styles.tab, activeTab === 'paid' && styles.activeTabPaid]}>
          <Text style={[styles.tabText, activeTab === 'paid' && styles.activeTabTextPaid]}>Paid</Text>
        </TouchableOpacity>
      </View>

      {loading ? <ActivityIndicator size="large" color="#3b82f6" style={{marginTop: 50}} /> : (
        <FlatList
          data={activeTab === 'unpaid' ? unpaidList : paidList}
          keyExtractor={item => activeTab === 'unpaid' ? `unpaid-${(item as any).sub_id}` : `paid-${(item as any).invoice_id}`}
          contentContainerStyle={{ padding: 16 }}
          renderItem={({ item }: { item: any }) => {
            let statusText = 'Current Bill';
            let isLate = false;
            
            if (activeTab === 'unpaid' && item.items && item.items.length > 0) {
              const oldestDate = new Date(item.items[0].due_date);
              const today = new Date();
              today.setHours(0, 0, 0, 0);
              oldestDate.setHours(0, 0, 0, 0);
              isLate = today > oldestDate;
              
              const diffTime = today.getTime() - oldestDate.getTime();
              const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
              
              if (item.count > 1) {
                statusText = `${item.count} Months Behind`;
              } else if (isLate) {
                statusText = diffDays < 30 ? `${diffDays} Day${diffDays !== 1 ? 's' : ''} Late` : '1 Month Behind';
              }
            }

            return (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.clientName}>{item.first_name} {item.last_name}</Text>
                  {activeTab === 'unpaid' ? (
                    <Text style={[styles.amountDue, (!isLate && item.count === 1) && {color: '#34d399'}]}>₱{item.total_due.toLocaleString()}</Text>
                  ) : (
                    <Text style={styles.amountPaid}>₱{parseFloat(item.amount_due).toLocaleString()}</Text>
                  )}
                </View>
                <Text style={styles.detailText}>{item.plan_name} • {item.pppoe_username}</Text>
                
                {activeTab === 'unpaid' ? (
                  <View style={styles.cardFooter}>
                    <Text style={[styles.warnText, (!isLate && item.count === 1) && {color: '#34d399'}]}>{statusText}</Text>
                    <TouchableOpacity onPress={() => handleOpenPayment(item)} style={styles.payBtn}>
                      <Text style={styles.payBtnText}>Receive Payment</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={styles.paidDate}>Paid on {new Date(item.date_paid).toLocaleDateString()}</Text>
                )}
              </View>
            );
          }}
        />
      )}

      {/* Payment Modal */}
      <Modal visible={paymentModal.isOpen} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
             <Text style={styles.modalTitle}>Process Payment</Text>
             {paymentModal.data && (
               <Text style={styles.modalSubtitle}>{paymentModal.data.first_name} {paymentModal.data.last_name}</Text>
             )}
             <TouchableOpacity style={[styles.payBtn, {marginTop: 20}]} onPress={handleProcessPayment}>
               <Text style={styles.payBtnText}>Confirm ({selectedInvoiceIds.size}) Payments</Text>
             </TouchableOpacity>
             <TouchableOpacity style={[styles.payBtn, {backgroundColor: '#374151', marginTop: 10}]} onPress={() => setPaymentModal({isOpen: false, data: null})}>
               <Text style={styles.payBtnText}>Cancel</Text>
             </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111827' },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: '#374151', backgroundColor: '#1f2937', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 24, fontWeight: 'bold', color: '#ffffff' },
  actionBtn: { backgroundColor: '#2563eb', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  actionBtnText: { color: '#fff', fontWeight: 'bold' },
  tabContainer: { flexDirection: 'row', padding: 16, gap: 10 },
  tab: { flex: 1, padding: 12, borderRadius: 8, alignItems: 'center', backgroundColor: '#1f2937', borderWidth: 1, borderColor: '#374151' },
  activeTabUnpaid: { backgroundColor: 'rgba(239, 68, 68, 0.2)', borderColor: '#ef4444' },
  activeTabTextUnpaid: { color: '#ef4444' },
  activeTabPaid: { backgroundColor: 'rgba(16, 185, 129, 0.2)', borderColor: '#10b981' },
  activeTabTextPaid: { color: '#34d399' },
  tabText: { color: '#9ca3af', fontWeight: 'bold' },
  card: { backgroundColor: '#1f2937', padding: 16, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: '#374151' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  clientName: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
  amountDue: { fontSize: 18, fontWeight: 'bold', color: '#f87171' },
  amountPaid: { fontSize: 18, fontWeight: 'bold', color: '#34d399' },
  detailText: { color: '#9ca3af', fontSize: 14, marginBottom: 12 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#374151', paddingTop: 12 },
  warnText: { color: '#fb923c', fontSize: 12, fontWeight: 'bold' },
  payBtn: { backgroundColor: '#10b981', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  payBtnText: { color: '#fff', fontWeight: 'bold' },
  paidDate: { color: '#6b7280', fontSize: 12, fontStyle: 'italic', borderTopWidth: 1, borderTopColor: '#374151', paddingTop: 12 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 20 },
  modalContent: { backgroundColor: '#1f2937', borderRadius: 16, padding: 20, borderWidth: 1, borderColor: '#374151' },
  modalTitle: { fontSize: 20, fontWeight: 'bold', color: '#fff' },
  modalSubtitle: { fontSize: 14, color: '#9ca3af', marginBottom: 16 }
});