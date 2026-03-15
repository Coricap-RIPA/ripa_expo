/**
 * Écran de scan du QR code du destinataire (ripa://p/{token})
 * Ouvre la caméra, scanne un QR, extrait le token et retourne au flux Payer.
 */
import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome5 } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { colors } from '../constants/theme';

const RIPA_QR_PREFIX = 'ripa://p/';

export function ScanQRScreen({ navigation }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);

  useEffect(() => {
    if (permission === null) {
      requestPermission();
    }
  }, [permission, requestPermission]);

  const handleBarCodeScanned = ({ type, data }) => {
    if (scanned) return;
    const raw = (data || '').trim();
    let token = raw;
    if (raw.startsWith(RIPA_QR_PREFIX)) {
      token = raw.slice(RIPA_QR_PREFIX.length);
    }
    if (token.length < 10) return;
    setScanned(true);
    navigation.navigate('Pay', { scannedPayeeToken: token });
  };

  if (!permission) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.message}>Chargement des permissions…</Text>
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.center}>
        <FontAwesome5 name="camera" size={48} color={colors.secondary} style={styles.icon} />
        <Text style={styles.title}>Accès à la caméra</Text>
        <Text style={styles.message}>RIPA a besoin de la caméra pour scanner le QR du destinataire.</Text>
        <TouchableOpacity style={styles.allowBtn} onPress={requestPermission} activeOpacity={0.85}>
          <Text style={styles.allowBtnText}>Autoriser</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.cancelBtn} onPress={() => navigation.goBack()} activeOpacity={0.85}>
          <Text style={styles.cancelBtnText}>Annuler</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />
      <View style={styles.container}>
        <CameraView
          style={StyleSheet.absoluteFillObject}
          facing="back"
          onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
          barcodeScannerSettings={{
            barcodeTypes: ['qr'],
          }}
        />
        <SafeAreaView style={styles.overlay} edges={['top']}>
          <TouchableOpacity style={styles.closeBtn} onPress={() => navigation.goBack()} hitSlop={16}>
            <FontAwesome5 name="times" size={24} color="#fff" />
          </TouchableOpacity>
          <View style={styles.finderWrap}>
            <View style={styles.finder} />
          </View>
          <Text style={styles.hint}>Cadrez le QR code du receveur</Text>
        </SafeAreaView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  overlay: { flex: 1, justifyContent: 'space-between', alignItems: 'center' },
  closeBtn: {
    alignSelf: 'flex-end',
    marginRight: 20,
    marginTop: 8,
    padding: 12,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderRadius: 24,
  },
  finderWrap: {
    width: 260,
    height: 260,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.7)',
    backgroundColor: 'transparent',
  },
  finder: { flex: 1 },
  hint: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 40,
    textShadowColor: 'rgba(0,0,0,0.8)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: colors.primary },
  icon: { marginBottom: 20 },
  title: { color: '#fff', fontSize: 20, fontWeight: 'bold', marginBottom: 12 },
  message: { color: 'rgba(255,255,255,0.9)', fontSize: 16, textAlign: 'center', marginBottom: 24 },
  allowBtn: {
    backgroundColor: colors.secondary,
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 16,
    marginBottom: 12,
  },
  allowBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  cancelBtn: { paddingVertical: 12 },
  cancelBtnText: { color: 'rgba(255,255,255,0.8)', fontSize: 16 },
});
