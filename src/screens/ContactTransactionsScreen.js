/**
 * Écran Transactions avec un contact — liste des paiements envoyés et reçus avec ce contact.
 */
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../constants/theme';
import { useApi } from '../context/ApiContext';
import * as api from '../services/api';

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function ContactTransactionsScreen({ navigation, route }) {
  const { token } = useApi();
  const contactId = route.params?.contactId;
  const displayName = route.params?.displayName ?? 'Contact';
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token || contactId == null) return;
    try {
      const res = await api.getTransactionsWithContact(token, contactId);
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
  }, [token, contactId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    load();
  };

  React.useEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  if (loading && list.length === 0) {
    return (
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <LinearGradient colors={[colors.primary, '#3d0f5c']} style={styles.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBack} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
            <FontAwesome5 name="arrow-left" size={20} color={colors.tertiary} />
          </TouchableOpacity>
          <Text style={styles.headerTitle} numberOfLines={1}>{displayName}</Text>
          <View style={styles.headerSpacer} />
        </LinearGradient>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Chargement…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <LinearGradient colors={[colors.primary, '#3d0f5c']} style={styles.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBack} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <FontAwesome5 name="arrow-left" size={20} color={colors.tertiary} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{displayName}</Text>
        <View style={styles.headerSpacer} />
      </LinearGradient>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />}
      >
        <View style={styles.headerCard}>
          <View style={styles.avatarWrap}>
            <Text style={styles.avatarText}>{(displayName || '?').charAt(0).toUpperCase()}</Text>
          </View>
          <Text style={styles.headerName}>{displayName}</Text>
          <Text style={styles.headerSub}>{list.length} transaction{list.length !== 1 ? 's' : ''}</Text>
        </View>

        {list.length === 0 ? (
          <View style={styles.empty}>
            <FontAwesome5 name="exchange-alt" size={40} color="#B0B0B0" style={styles.emptyIcon} />
            <Text style={styles.emptyTitle}>Aucune transaction</Text>
            <Text style={styles.emptySub}>Les échanges avec ce contact apparaîtront ici</Text>
          </View>
        ) : (
          <View style={styles.list}>
            {list.map((tx) => {
              const isCredit = tx.direction === 'received';
              return (
                <View key={tx.id} style={styles.row}>
                  <View style={[styles.rowIconWrap, { backgroundColor: isCredit ? '#E8F5E9' : '#FFEBEE' }]}>
                    <FontAwesome5 name={isCredit ? 'arrow-down' : 'arrow-up'} size={16} color={isCredit ? '#2E7D32' : '#c62828'} />
                  </View>
                  <View style={styles.rowBody}>
                    <Text style={styles.rowLabel}>{tx.libelle || (isCredit ? 'Reçu' : 'Envoyé')}</Text>
                    <Text style={styles.rowDate}>{formatDate(tx.date)}</Text>
                  </View>
                  <Text style={[styles.rowAmount, isCredit ? styles.rowAmountCredit : styles.rowAmountDebit]}>
                    {isCredit ? '+' : '-'}{typeof tx.amount === 'number' ? tx.amount.toFixed(2) : tx.amount ?? '0'} $
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAFAFC' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
  headerBack: { padding: 8 },
  headerTitle: { color: colors.tertiary, fontSize: 18, fontWeight: 'bold', flex: 1, textAlign: 'center' },
  headerSpacer: { width: 36 },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 32 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loadingText: { marginTop: 12, color: '#6B6B6B', fontSize: 14 },
  headerCard: {
    backgroundColor: colors.tertiary,
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.04)',
  },
  avatarWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(165,154,247,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: { color: colors.primary, fontSize: 28, fontWeight: 'bold' },
  headerName: { color: colors.fourth, fontSize: 20, fontWeight: 'bold', marginBottom: 4 },
  headerSub: { color: '#6B6B6B', fontSize: 14 },
  empty: { alignItems: 'center', paddingVertical: 40 },
  emptyIcon: { marginBottom: 16 },
  emptyTitle: { color: colors.fourth, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  emptySub: { color: '#6B6B6B', fontSize: 14 },
  list: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.tertiary,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.04)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  rowIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  rowBody: { flex: 1 },
  rowLabel: { color: colors.fourth, fontSize: 15, fontWeight: '600' },
  rowDate: { color: '#6B6B6B', fontSize: 12, marginTop: 2 },
  rowAmount: { fontSize: 16, fontWeight: '700' },
  rowAmountCredit: { color: '#2E7D32' },
  rowAmountDebit: { color: '#c62828' },
});
