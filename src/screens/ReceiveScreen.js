/**
 * Écran "Recevoir" — QR personnel avec moyen de réception encapsulé (ripa://p/{token}?d=...)
 * Un seul moyen disponible → QR direct. Plusieurs → choix puis QR ; préférence sauvegardée (chiffrée) côté API.
 */
import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  StatusBar,
  Alert,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import QRCode from 'react-native-qrcode-svg';
import { colors } from '../constants/theme';
import { useApi } from '../context/ApiContext';
import * as api from '../services/api';

const DESTINATION_LABELS = {
  carte_virtuelle: { label: 'Carte virtuelle RIPA', icon: 'credit-card' },
  mobile_money: { label: 'Mobile Money', icon: 'mobile-alt' },
  compte_bancaire: { label: 'Compte bancaire', icon: 'university' },
};

function buildPayeeQrUri(token, destinationType) {
  if (!token) return null;
  if (destinationType) {
    return `ripa://p/${token}?d=${encodeURIComponent(destinationType)}`;
  }
  return `ripa://p/${token}`;
}

export function ReceiveScreen({ navigation }) {
  const { token } = useApi();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [ctx, setCtx] = useState(null);
  const [selectedDest, setSelectedDest] = useState(null);
  const [qrUri, setQrUri] = useState(null);
  const [savingPref, setSavingPref] = useState(false);

  const applyDestination = useCallback(
    async (dest, persistPreference) => {
      if (!ctx?.token || !dest) return;
      if (persistPreference) {
        setSavingPref(true);
        try {
          await api.savePayeeQrPreference(token, dest);
        } catch (e) {
          Alert.alert('Erreur', e.message || 'Impossible d’enregistrer la préférence.');
          setSavingPref(false);
          return;
        }
        setSavingPref(false);
      }
      setSelectedDest(dest);
      setQrUri(buildPayeeQrUri(ctx.token, dest));
    },
    [ctx, token]
  );

  const loadContext = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    setQrUri(null);
    setSelectedDest(null);
    setCtx(null);
    try {
      const res = await api.getPayeeQrContext(token);
      if (!res.success || !res.data) {
        setError('Impossible de charger le contexte QR.');
        setLoading(false);
        return;
      }
      const d = res.data;
      const available = d.available_destination_types || [];
      if (available.length === 0) {
        setError('Ajoutez au moins un moyen de réception (carte virtuelle, Mobile Money ou compte bancaire) pour générer un QR.');
        setLoading(false);
        return;
      }
      setCtx({
        token: d.token,
        available_destination_types: available,
        implicit_destination: d.implicit_destination,
        saved_destination_type: d.saved_destination_type,
      });

      if (d.implicit_destination) {
        setSelectedDest(d.implicit_destination);
        setQrUri(buildPayeeQrUri(d.token, d.implicit_destination));
      } else if (d.saved_destination_type && available.includes(d.saved_destination_type)) {
        setSelectedDest(d.saved_destination_type);
        setQrUri(buildPayeeQrUri(d.token, d.saved_destination_type));
      } else if (available.length === 1) {
        const only = available[0];
        setSelectedDest(only);
        setQrUri(buildPayeeQrUri(d.token, only));
      }
    } catch (e) {
      setError(e.message || 'Erreur réseau.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadContext();
  }, [loadContext]);

  const onPickDestination = (dest) => {
    applyDestination(dest, true);
  };

  const onChangeReception = () => {
    setQrUri(null);
    setSelectedDest(null);
  };

  const available = ctx?.available_destination_types || [];
  const showPicker = !qrUri && available.length > 1;

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <LinearGradient colors={[colors.primary, '#3d0f5c']} style={styles.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBack} hitSlop={12}>
            <FontAwesome5 name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Recevoir</Text>
          <View style={styles.headerRight} />
        </LinearGradient>

        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.subtitle}>Montrez ce QR pour recevoir un paiement sur le moyen choisi.</Text>

          {loading ? (
            <View style={styles.loaderWrap}>
              <ActivityIndicator size="large" color={colors.secondary} />
            </View>
          ) : error ? (
            <View style={styles.errorBox}>
              <FontAwesome5 name="exclamation-circle" size={48} color="#c62828" style={styles.errorIcon} />
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={loadContext} activeOpacity={0.85}>
                <Text style={styles.retryBtnText}>Réessayer</Text>
              </TouchableOpacity>
            </View>
          ) : showPicker ? (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Choisir le moyen de réception</Text>
              <Text style={styles.cardSub}>Ce choix sera mémorisé (sécurisé) et intégré au QR.</Text>
              {available.map((type) => {
                const info = DESTINATION_LABELS[type] || { label: type, icon: 'wallet' };
                return (
                  <TouchableOpacity
                    key={type}
                    style={styles.destRow}
                    onPress={() => onPickDestination(type)}
                    disabled={savingPref}
                    activeOpacity={0.85}
                  >
                    <View style={styles.destIconWrap}>
                      <FontAwesome5 name={info.icon} size={22} color={colors.primary} />
                    </View>
                    <Text style={styles.destLabel}>{info.label}</Text>
                    <FontAwesome5 name="chevron-right" size={14} color="#B0B0B0" />
                  </TouchableOpacity>
                );
              })}
              {savingPref ? <ActivityIndicator color={colors.secondary} style={{ marginTop: 16 }} /> : null}
            </View>
          ) : qrUri ? (
            <View style={styles.qrCard}>
              <LinearGradient colors={['#2d1b4e', '#1a0d2e']} style={styles.qrCardGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                <View style={styles.qrWrap}>
                  <QRCode value={qrUri} size={220} color="#1a0d2e" backgroundColor="#fff" />
                </View>
                <Text style={styles.qrHint}>RIPA — Scannez pour payer</Text>
                {selectedDest ? (
                  <Text style={styles.qrDestLabel}>{DESTINATION_LABELS[selectedDest]?.label || selectedDest}</Text>
                ) : null}
              </LinearGradient>
              {available.length > 1 ? (
                <TouchableOpacity style={styles.changeBtn} onPress={onChangeReception} activeOpacity={0.85}>
                  <FontAwesome5 name="exchange-alt" size={16} color={colors.primary} style={styles.changeBtnIcon} />
                  <Text style={styles.changeBtnText}>Changer le moyen de réception</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FAFAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  headerBack: { padding: 8 },
  headerTitle: { color: '#fff', fontSize: 20, fontWeight: 'bold' },
  headerRight: { width: 36 },
  scroll: { paddingHorizontal: 24, paddingBottom: 40, paddingTop: 8 },
  subtitle: {
    fontSize: 16,
    color: '#6B6B6B',
    textAlign: 'center',
    marginBottom: 24,
    fontWeight: '600',
  },
  loaderWrap: { padding: 40, alignItems: 'center' },
  errorBox: { alignItems: 'center', padding: 24 },
  errorIcon: { marginBottom: 16 },
  errorText: { color: '#c62828', fontSize: 16, textAlign: 'center', marginBottom: 20 },
  retryBtn: {
    backgroundColor: colors.secondary,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 14,
  },
  retryBtnText: { color: colors.tertiary, fontSize: 16, fontWeight: '700' },
  card: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: colors.fourth, marginBottom: 8 },
  cardSub: { fontSize: 14, color: '#6B6B6B', marginBottom: 16 },
  destRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#F5F5F7',
    marginBottom: 10,
  },
  destIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#E8E0FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  destLabel: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.fourth },
  qrCard: {
    borderRadius: 28,
    overflow: 'visible',
    alignItems: 'center',
  },
  qrCardGradient: {
    width: '100%',
    padding: 28,
    alignItems: 'center',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 12,
  },
  qrWrap: {
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 20,
    marginBottom: 16,
  },
  qrHint: { color: 'rgba(255,255,255,0.9)', fontSize: 14, fontWeight: '600' },
  qrDestLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 8, fontWeight: '600' },
  changeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    paddingVertical: 14,
    paddingHorizontal: 20,
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'rgba(39,3,69,0.15)',
  },
  changeBtnIcon: { marginRight: 10 },
  changeBtnText: { fontSize: 16, fontWeight: '700', color: colors.primary },
});
