/**
 * Historique global des transactions — filtres type (Tous / Envoyés / Reçus), période, design UX moderne.
 */
import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  FlatList,
  Modal,
  Pressable,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../constants/theme';
import { useApi } from '../context/ApiContext';
import * as api from '../services/api';

const FILTER_TYPES = [
  { key: 'all', label: 'Toutes', icon: 'list' },
  { key: 'sent', label: 'Envoyées', icon: 'arrow-up' },
  { key: 'received', label: 'Reçues', icon: 'arrow-down' },
];

const PERIOD_PRESETS = [
  { key: 'week', label: '7 jours', days: 7 },
  { key: 'month', label: '30 jours', days: 30 },
  { key: 'quarter', label: '3 mois', days: 90 },
  { key: 'all', label: 'Tout', days: null },
];

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function getIconForTransaction(tx) {
  const isCredit = tx.is_credit === true || tx.direction === 'received' || tx.type === 'recharge';
  if (tx.type === 'recharge') return { name: 'credit-card', color: '#1565C0' };
  if (tx.type === 'retrait') return { name: 'wallet', color: '#6A1B9A' };
  if (tx.type === 'paiement_c2c' || tx.type === 'payment') return { name: 'hand-holding-usd', color: isCredit ? '#2E7D32' : '#c62828' };
  return { name: isCredit ? 'arrow-down' : 'arrow-up', color: isCredit ? '#2E7D32' : '#c62828' };
}

export function TransactionHistoryScreen({ navigation }) {
  const { token } = useApi();
  const [typeFilter, setTypeFilter] = useState('all');
  const [periodKey, setPeriodKey] = useState('month');
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [periodModalVisible, setPeriodModalVisible] = useState(false);

  const { date_from, date_to } = useMemo(() => {
    const preset = PERIOD_PRESETS.find((p) => p.key === periodKey);
    if (!preset || preset.days == null) return { date_from: null, date_to: null };
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - preset.days);
    return {
      date_from: from.toISOString().slice(0, 10),
      date_to: to.toISOString().slice(0, 10),
    };
  }, [periodKey]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.getTransactionsHistory(token, {
        type: typeFilter,
        date_from,
        date_to,
        limit: 100,
        offset: 0,
      });
      if (res.success && res.data) {
        setList(res.data.transactions ?? []);
      } else {
        setList([]);
      }
    } catch (_) {
      setList([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, typeFilter, date_from, date_to]);

  React.useEffect(() => {
    load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  const periodLabel = PERIOD_PRESETS.find((p) => p.key === periodKey)?.label ?? 'Période';

  React.useEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const renderItem = ({ item: tx }) => {
    const isCredit = tx.is_credit === true || tx.direction === 'received' || tx.type === 'recharge';
    const icon = getIconForTransaction(tx);
    return (
      <View style={styles.card}>
        <View style={[styles.cardIconWrap, { backgroundColor: isCredit ? '#E8F5E9' : '#FFEBEE' }]}>
          <FontAwesome5 name={icon.name} size={18} color={icon.color} />
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.cardLabel}>{tx.label || 'Transaction'}</Text>
          <Text style={styles.cardDate}>{formatDate(tx.date)}</Text>
        </View>
        <Text style={[styles.cardAmount, isCredit ? styles.cardAmountCredit : styles.cardAmountDebit]}>
          {isCredit ? '+' : '-'}{typeof tx.amount === 'number' ? tx.amount.toFixed(2) : tx.amount ?? '0'} $
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />
      <LinearGradient colors={[colors.primary, '#3d0f5c']} style={styles.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBack} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <FontAwesome5 name="arrow-left" size={20} color={colors.tertiary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Historique des transactions</Text>
        <View style={styles.headerSpacer} />
      </LinearGradient>
      {/* Filtres type — chips */}
      <View style={styles.filterRow}>
        {FILTER_TYPES.map((f) => (
          <TouchableOpacity
            key={f.key}
            style={[styles.chip, typeFilter === f.key && styles.chipActive]}
            onPress={() => setTypeFilter(f.key)}
            activeOpacity={0.8}
          >
            <FontAwesome5 name={f.icon} size={14} color={typeFilter === f.key ? colors.tertiary : colors.primary} style={styles.chipIcon} />
            <Text style={[styles.chipText, typeFilter === f.key && styles.chipTextActive]}>{f.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {/* Période */}
      <TouchableOpacity style={styles.periodButton} onPress={() => setPeriodModalVisible(true)} activeOpacity={0.85}>
        <FontAwesome5 name="calendar-alt" size={16} color={colors.primary} style={styles.periodIcon} />
        <Text style={styles.periodText}>{periodLabel}</Text>
        <FontAwesome5 name="chevron-down" size={12} color="#6B6B6B" />
      </TouchableOpacity>

      {loading && list.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Chargement…</Text>
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(item) => item.id || String(Math.random())}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <FontAwesome5 name="receipt" size={48} color="#B0B0B0" style={styles.emptyIcon} />
              <Text style={styles.emptyTitle}>Aucune transaction</Text>
              <Text style={styles.emptySub}>Modifiez les filtres ou la période</Text>
            </View>
          }
        />
      )}

      <Modal visible={periodModalVisible} transparent animationType="fade">
        <Pressable style={styles.modalOverlay} onPress={() => setPeriodModalVisible(false)}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Période</Text>
            {PERIOD_PRESETS.map((p) => (
              <TouchableOpacity
                key={p.key}
                style={[styles.modalOption, periodKey === p.key && styles.modalOptionActive]}
                onPress={() => {
                  setPeriodKey(p.key);
                  setPeriodModalVisible(false);
                }}
              >
                <Text style={[styles.modalOptionText, periodKey === p.key && styles.modalOptionTextActive]}>{p.label}</Text>
                {periodKey === p.key ? <FontAwesome5 name="check" size={14} color={colors.tertiary} /> : null}
              </TouchableOpacity>
            ))}
            <TouchableOpacity style={styles.modalCancel} onPress={() => setPeriodModalVisible(false)}>
              <Text style={styles.modalCancelText}>Fermer</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAFAFC' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  headerBack: { padding: 8 },
  headerTitle: { color: colors.tertiary, fontSize: 18, fontWeight: 'bold', flex: 1, textAlign: 'center' },
  headerSpacer: { width: 36 },
  filterRow: { flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 10 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: colors.tertiary,
    borderWidth: 2,
    borderColor: 'rgba(39,3,69,0.2)',
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipIcon: { marginRight: 8 },
  chipText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  chipTextActive: { color: colors.tertiary },
  periodButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 14,
    backgroundColor: colors.tertiary,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  periodIcon: { marginRight: 10 },
  periodText: { flex: 1, color: colors.fourth, fontSize: 15, fontWeight: '600' },
  listContent: { padding: 16, paddingBottom: 32 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 12, color: '#6B6B6B', fontSize: 14 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.tertiary,
    borderRadius: 18,
    padding: 18,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.04)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  cardIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  cardBody: { flex: 1 },
  cardLabel: { color: colors.fourth, fontSize: 16, fontWeight: '600' },
  cardDate: { color: '#6B6B6B', fontSize: 12, marginTop: 4 },
  cardAmount: { fontSize: 17, fontWeight: '700' },
  cardAmountCredit: { color: '#2E7D32' },
  cardAmountDebit: { color: '#c62828' },
  empty: { alignItems: 'center', paddingVertical: 48 },
  emptyIcon: { marginBottom: 16 },
  emptyTitle: { color: colors.fourth, fontSize: 18, fontWeight: '600', marginBottom: 8 },
  emptySub: { color: '#6B6B6B', fontSize: 14 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    backgroundColor: colors.tertiary,
    borderRadius: 24,
    padding: 24,
  },
  modalTitle: { color: colors.fourth, fontSize: 18, fontWeight: 'bold', marginBottom: 16 },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginBottom: 6,
  },
  modalOptionActive: { backgroundColor: 'rgba(39,3,69,0.1)' },
  modalOptionText: { color: colors.fourth, fontSize: 16 },
  modalOptionTextActive: { color: colors.primary, fontWeight: '600' },
  modalCancel: { marginTop: 16, paddingVertical: 12, alignItems: 'center' },
  modalCancelText: { color: '#6B6B6B', fontSize: 15 },
});
