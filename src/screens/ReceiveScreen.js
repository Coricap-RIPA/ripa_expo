/**
 * Écran "Recevoir" — Affiche le QR code personnel (token payee) pour que quelqu'un puisse me payer.
 * Format QR : ripa://p/{token}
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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import QRCode from 'react-native-qrcode-svg';
import { colors } from '../constants/theme';
import { useApi } from '../context/ApiContext';
import * as api from '../services/api';

export function ReceiveScreen({ navigation }) {
  const { token } = useApi();
  const [loading, setLoading] = useState(true);
  const [qrUri, setQrUri] = useState(null);
  const [error, setError] = useState(null);

  const loadToken = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getPayeeToken(token);
      if (res.success && res.data?.token) {
        setQrUri('ripa://p/' + res.data.token);
      } else {
        setError('Impossible de générer le QR.');
      }
    } catch (e) {
      setError(e.message || 'Erreur réseau.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadToken();
  }, [loadToken]);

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

        <View style={styles.content}>
          <Text style={styles.subtitle}>Montrez ce QR pour recevoir un paiement</Text>
          {loading ? (
            <View style={styles.loaderWrap}>
              <ActivityIndicator size="large" color={colors.secondary} />
            </View>
          ) : error ? (
            <View style={styles.errorBox}>
              <FontAwesome5 name="exclamation-circle" size={48} color="#c62828" style={styles.errorIcon} />
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity style={styles.retryBtn} onPress={loadToken} activeOpacity={0.85}>
                <Text style={styles.retryBtnText}>Réessayer</Text>
              </TouchableOpacity>
            </View>
          ) : qrUri ? (
            <View style={styles.qrCard}>
              <LinearGradient
                colors={['#2d1b4e', '#1a0d2e']}
                style={styles.qrCardGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <View style={styles.qrWrap}>
                  <QRCode value={qrUri} size={220} color="#1a0d2e" backgroundColor="#fff" />
                </View>
                <Text style={styles.qrHint}>RIPA — Scannez pour payer</Text>
              </LinearGradient>
            </View>
          ) : null}
        </View>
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
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  subtitle: {
    fontSize: 16,
    color: '#6B6B6B',
    textAlign: 'center',
    marginBottom: 28,
    fontWeight: '600',
  },
  loaderWrap: { padding: 40 },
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
  qrCard: {
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 20,
    elevation: 12,
  },
  qrCardGradient: {
    padding: 28,
    alignItems: 'center',
    borderRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  qrWrap: {
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 20,
    marginBottom: 16,
  },
  qrHint: { color: 'rgba(255,255,255,0.9)', fontSize: 14, fontWeight: '600' },
});
