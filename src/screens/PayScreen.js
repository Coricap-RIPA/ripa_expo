/**
 * Écran Payer — Wizard Scan & Pay / C2C (Phase 1 B2C)
 * Flux : 1) Source → 2) Moyen de réception → 3) Destinataire (QR ou contact) → 4) Montant → 5) Confirmation PIN
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
  FlatList,
  Pressable,
  Animated,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Contacts from 'expo-contacts';
import { colors } from '../constants/theme';
import { useApi } from '../context/ApiContext';
import * as api from '../services/api';
import { parseRipaPayQr } from '../utils/ripaQr';

const DEFAULT_COUNTRY_CODE = '+243';

/** Normalise un numéro pour l'envoi au backend (indicatif pays + numéro). */
function normalizePhoneWithCountryCode(phoneStr) {
  const digits = (phoneStr || '').replace(/\D/g, '');
  if (digits.length === 0) return '';
  if (phoneStr.trim().startsWith('+')) return '+' + digits;
  if (digits.length <= 9 && (digits.startsWith('9') || digits.startsWith('8'))) return DEFAULT_COUNTRY_CODE + digits;
  if (digits.startsWith('243')) return '+' + digits;
  if (digits.startsWith('0') && digits.length >= 10) return DEFAULT_COUNTRY_CODE + digits.slice(1);
  return DEFAULT_COUNTRY_CODE + digits;
}

const STEPS = [
  { key: 1, title: 'Payer avec', short: 'Source' },
  { key: 2, title: 'Réception', short: 'Réception' },
  { key: 3, title: 'Destinataire', short: 'Destinataire' },
  { key: 4, title: 'Montant', short: 'Montant' },
  { key: 5, title: 'Confirmer', short: 'Confirmer' },
];

const DESTINATION_LABELS = {
  carte_virtuelle: { label: 'Carte virtuelle RIPA', icon: 'credit-card' },
  mobile_money: { label: 'Mobile Money', icon: 'mobile-alt' },
  compte_bancaire: { label: 'Compte bancaire', icon: 'university' },
};

export function PayScreen({ navigation, route }) {
  const { token } = useApi();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(1);
  const [sources, setSources] = useState([]);
  const [loadingSources, setLoadingSources] = useState(true);
  const [selectedSource, setSelectedSource] = useState(null);
  const [destinationType, setDestinationType] = useState(null);
  const [recipientMode, setRecipientMode] = useState(null);
  const [payeeToken, setPayeeToken] = useState('');
  const [payeePhone, setPayeePhone] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);
  const [amount, setAmount] = useState('');
  const [libelle, setLibelle] = useState('');
  const [pin, setPin] = useState('');
  const [submitLoading, setSubmitLoading] = useState(false);
  const [contactPickerVisible, setContactPickerVisible] = useState(false);
  const [contactsList, setContactsList] = useState([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactSearchQuery, setContactSearchQuery] = useState('');
  const [paymentErrorModal, setPaymentErrorModal] = useState({ visible: false, message: '', raw: '' });
  const [paymentSuccessModal, setPaymentSuccessModal] = useState({ visible: false, amount: 0, reference: '' });
  const successScale = useRef(new Animated.Value(0)).current;
  const successOpacity = useRef(new Animated.Value(0)).current;

  const amountNum = parseFloat(amount.replace(/,/, '.')) || 0;

  const filteredContacts = contactSearchQuery.trim() === ''
    ? contactsList
    : contactsList.filter((c) => {
        const name = [c.firstName, c.lastName].filter(Boolean).join(' ').toLowerCase();
        const phone = (c.phoneNumbers?.[0]?.number || '').replace(/\D/g, '');
        const q = contactSearchQuery.trim().toLowerCase().replace(/\D/g, '');
        return name.includes(contactSearchQuery.trim().toLowerCase()) || (q.length > 0 && phone.includes(q));
      });

  const applyLookupResult = useCallback(
    (res) => {
      if (res.success && res.data) {
        setLookupResult(res.data);
        if (res.data.found && res.data.has_requested_destination) {
          setStep(4);
          return;
        }
        if (res.data.found) {
          setStep(3);
          return;
        }
        setTimeout(() => {
          Alert.alert(
            'Destinataire non trouvé',
            (res.data.message || 'Destinataire non trouvé ou token expiré.') + ' Vous pouvez rescanner un autre QR ou saisir le token à la main.',
            [{ text: 'OK' }, { text: 'Rescanner', onPress: () => navigation.navigate('ScanQR') }]
          );
        }, 300);
      } else {
        setLookupResult({ found: false, message: res.message || 'Erreur de vérification.' });
        setTimeout(
          () => Alert.alert('Erreur', res.message || 'Erreur de vérification.', [{ text: 'OK' }, { text: 'Rescanner', onPress: () => navigation.navigate('ScanQR') }]),
          300
        );
      }
    },
    [navigation]
  );

  useFocusEffect(
    useCallback(() => {
      const uri = route.params?.scannedPayeeUri;
      const legacy = route.params?.scannedPayeeToken;
      if (!token) return;

      if (uri) {
        navigation.setParams({ scannedPayeeUri: undefined });
        const { token: payToken, destination_type: destFromQr } = parseRipaPayQr(uri);
        if (!payToken || payToken.length < 10) {
          setTimeout(() => Alert.alert('QR invalide', 'Ce QR RIPA est invalide ou incomplet.'), 300);
          return;
        }
        setPayeeToken(payToken);
        setRecipientMode('qr');
        setLookupResult(null);
        setLookupLoading(true);
        const destType = destFromQr || destinationType || 'mobile_money';
        setDestinationType(destType);
        api
          .payeeLookup(token, { token: payToken, destination_type: destType })
          .then((res) => applyLookupResult(res))
          .catch((e) => {
            setLookupResult({ found: false, message: e.message || 'Erreur réseau.' });
            setTimeout(
              () =>
                Alert.alert('Erreur', e.message || 'Erreur réseau.', [
                  { text: 'OK' },
                  { text: 'Rescanner', onPress: () => navigation.navigate('ScanQR') },
                ]),
              300
            );
          })
          .finally(() => setLookupLoading(false));
        return;
      }

      if (!legacy) return;
      navigation.setParams({ scannedPayeeToken: undefined });
      setPayeeToken(legacy);
      setRecipientMode('qr');
      setLookupResult(null);
      setLookupLoading(true);
      const destType = destinationType || 'mobile_money';
      if (!destinationType) setDestinationType(destType);
      api
        .payeeLookup(token, { token: legacy, destination_type: destType })
        .then((res) => applyLookupResult(res))
        .catch((e) => {
          setLookupResult({ found: false, message: e.message || 'Erreur réseau.' });
          setTimeout(
            () =>
              Alert.alert('Erreur', e.message || 'Erreur réseau.', [
                { text: 'OK' },
                { text: 'Rescanner', onPress: () => navigation.navigate('ScanQR') },
              ]),
            300
          );
        })
        .finally(() => setLookupLoading(false));
    }, [route.params?.scannedPayeeUri, route.params?.scannedPayeeToken, token, destinationType, navigation, applyLookupResult])
  );
  const pinOk = pin.length === 5 && /^[0-9]+$/.test(pin);

  const loadSources = useCallback(async () => {
    if (!token) return;
    setLoadingSources(true);
    try {
      const res = await api.getPaymentSources(token);
      if (res.success && res.data?.sources) setSources(res.data.sources);
    } catch (_) {
      setSources([]);
    } finally {
      setLoadingSources(false);
    }
  }, [token]);

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  /** Une seule source → sauter l’étape 1 */
  useEffect(() => {
    if (loadingSources || sources.length !== 1) return;
    if (step !== 1) return;
    setSelectedSource(sources[0]);
    setStep(2);
  }, [loadingSources, sources, step]);

  // Animation modale succès paiement (scale + opacity)
  useEffect(() => {
    if (!paymentSuccessModal.visible) {
      successScale.setValue(0);
      successOpacity.setValue(0);
      return;
    }
    successOpacity.setValue(0);
    successScale.setValue(0);
    Animated.sequence([
      Animated.parallel([
        Animated.timing(successOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.spring(successScale, {
          toValue: 1.15,
          friction: 4,
          tension: 120,
          useNativeDriver: true,
        }),
      ]),
      Animated.spring(successScale, {
        toValue: 1,
        friction: 5,
        tension: 80,
        useNativeDriver: true,
      }),
    ]).start();
  }, [paymentSuccessModal.visible]);

  // Après scan QR on arrive à l'étape 3 sans avoir choisi la source : sélectionner la première par défaut pour que le récap soit complet
  useEffect(() => {
    if (step >= 3 && !selectedSource && sources.length > 0) {
      setSelectedSource(sources[0]);
    }
  }, [step, selectedSource, sources]);

  const canGoNext = () => {
    if (step === 1) return selectedSource != null;
    if (step === 2) return destinationType != null;
    if (step === 3) return lookupResult?.found === true && lookupResult?.has_requested_destination;
    if (step === 4) return amountNum > 0 && amountNum <= 999999;
    if (step === 5) return pinOk;
    return false;
  };

  const runPayeeLookupByToken = useCallback(
    async (tokenValue, destType) => {
      let t = (tokenValue || '').trim();
      if (t.startsWith('ripa://p/')) t = t.slice('ripa://p/'.length);
      if (!t || !destType || !token) return;
      setLookupLoading(true);
      setLookupResult(null);
      try {
        const res = await api.payeeLookup(token, { token: t, destination_type: destType });
        if (res.success && res.data) setLookupResult(res.data);
        else setLookupResult({ found: false, message: res.message || 'Erreur lookup' });
      } catch (e) {
        setLookupResult({ found: false, message: e.message || 'Erreur lookup' });
      } finally {
        setLookupLoading(false);
      }
    },
    [token]
  );

  const onLookupByToken = () => runPayeeLookupByToken(payeeToken, destinationType);

  const onSelectAlternativeDestinationAndVerify = (type) => {
    setDestinationType(type);
    setLookupResult(null);
    setLookupLoading(true);
    runPayeeLookupByToken(payeeToken, type);
  };

  const onLookupByPhone = async () => {
    const phone = normalizePhoneWithCountryCode((payeePhone || '').trim());
    if (!phone || !destinationType || !token) return;
    setLookupLoading(true);
    setLookupResult(null);
    try {
      const res = await api.payeeLookup(token, { phone, destination_type: destinationType });
      if (res.success && res.data) setLookupResult(res.data);
    } catch (e) {
      setLookupResult({ found: false, message: e.message || 'Erreur lookup' });
    } finally {
      setLookupLoading(false);
    }
  };

  const onSelectAlternativeDestination = (type) => {
    setDestinationType(type);
    setLookupResult(null);
  };

  const openContactPicker = useCallback(async () => {
    const { status } = await Contacts.requestPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission requise', 'Autorisez l\'accès aux contacts pour choisir un destinataire.');
      return;
    }
    setContactSearchQuery('');
    setContactsLoading(true);
    setContactPickerVisible(true);
    try {
      const { data } = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.PhoneNumbers],
        sort: Contacts.SortTypes.FirstName,
      });
      const withPhone = (data || []).filter((c) => c.phoneNumbers && c.phoneNumbers.length > 0);
      setContactsList(withPhone);
    } catch (e) {
      Alert.alert('Erreur', 'Impossible de charger les contacts.');
      setContactPickerVisible(false);
    } finally {
      setContactsLoading(false);
    }
  }, []);

  const onPickContact = (contact) => {
    setContactPickerVisible(false);
    const first = contact.phoneNumbers?.[0]?.number;
    if (first) {
      const normalized = normalizePhoneWithCountryCode(first);
      setPayeePhone(normalized);
    }
  };

  const onSubmit = async () => {
    if (!token || !selectedSource || !destinationType || amountNum <= 0 || !pinOk) return;
    let payeeTokenTrim = (payeeToken || '').trim();
    let phone = (payeePhone || '').trim().replace(/\s/g, '');
    if (phone && !phone.startsWith('+')) phone = '+' + phone;
    if (!payeeTokenTrim && !phone) {
      Alert.alert('Erreur', 'Destinataire manquant.');
      return;
    }
    if (payeeTokenTrim.startsWith('ripa://p/')) payeeTokenTrim = payeeTokenTrim.slice('ripa://p/'.length);
    setSubmitLoading(true);
    try {
      const body = {
        source_type: selectedSource.source_type,
        source_id: selectedSource.id,
        destination_type: destinationType,
        amount: amountNum,
        pin,
      };
      if (payeeTokenTrim) body.payee_token = payeeTokenTrim;
      else body.payee_phone = phone;
      if (libelle.trim()) body.libelle = libelle.trim();
      const res = await api.paymentSubmit(token, body);
      console.log('[API] Réponse paiement (payment/submit)', res);
      if (res.success) {
        setPaymentSuccessModal({
          visible: true,
          amount: res.data?.amount ?? amountNum,
          reference: res.data?.reference ?? '',
        });
      } else {
        setPaymentErrorModal({
          visible: true,
          message: res.message || 'Paiement refusé.',
          raw: typeof res === 'object' ? JSON.stringify(res, null, 2) : String(res),
        });
      }
    } catch (e) {
      setPaymentErrorModal({
        visible: true,
        message: e.message || 'Échec du paiement.',
        raw: e.raw != null ? String(e.raw) : '',
      });
    } finally {
      setSubmitLoading(false);
    }
  };

  const renderStepIndicator = () => (
    <View style={styles.stepRow}>
      {STEPS.map((s, i) => (
        <View key={s.key} style={styles.stepDotWrap}>
          <View style={[styles.stepDot, step >= s.key && styles.stepDotActive]} />
          {i < STEPS.length - 1 && <View style={[styles.stepLine, step > s.key && styles.stepLineActive]} />}
        </View>
      ))}
    </View>
  );

  const renderStep1 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Avec quel compte payer ?</Text>
      {loadingSources ? (
        <ActivityIndicator size="large" color={colors.secondary} style={styles.loader} />
      ) : sources.length === 0 ? (
        <Text style={styles.emptyText}>Aucun compte enregistré. Ajoutez une carte, un Mobile Money ou un compte bancaire depuis l’accueil.</Text>
      ) : (
        sources.map((src) => (
          <TouchableOpacity
            key={`${src.source_type}-${src.id}`}
            style={[styles.cardOption, selectedSource?.id === src.id && selectedSource?.source_type === src.source_type && styles.cardOptionSelected]}
            onPress={() => {
              setSelectedSource(src);
              setStep(2);
            }}
            activeOpacity={0.8}
          >
            <View style={styles.cardOptionLeft}>
              <View style={styles.cardOptionIconWrap}>
                <FontAwesome5 name={src.source_type === 'carte_virtuelle' || src.source_type === 'carte_physique' ? 'credit-card' : src.source_type === 'mobile_money' ? 'mobile-alt' : 'university'} size={22} color={colors.primary} />
              </View>
              <View>
                <Text style={styles.cardOptionLabel}>{src.label}</Text>
                {src.balance != null && <Text style={styles.cardOptionSub}>Solde : {Number(src.balance).toFixed(2)} $</Text>}
              </View>
            </View>
            {selectedSource?.id === src.id && selectedSource?.source_type === src.source_type && (
              <FontAwesome5 name="check-circle" size={22} color={colors.secondary} />
            )}
          </TouchableOpacity>
        ))
      )}
    </View>
  );

  const renderStep2 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Le destinataire recevra sur</Text>
      <TouchableOpacity
        style={styles.scanQrStep2Btn}
        onPress={() => navigation.navigate('ScanQR')}
        activeOpacity={0.85}
      >
        <LinearGradient colors={[colors.secondary, '#7c6cf5']} style={styles.scanQrStep2Gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          <FontAwesome5 name="qrcode" size={22} color="#fff" style={styles.scanQrStep2Icon} />
          <View style={styles.scanQrStep2TextWrap}>
            <Text style={styles.scanQrStep2Title}>Scanner un code QR</Text>
            <Text style={styles.scanQrStep2Sub}>Destinataire et moyen de réception inclus dans le QR</Text>
          </View>
          <FontAwesome5 name="chevron-right" size={16} color="rgba(255,255,255,0.9)" />
        </LinearGradient>
      </TouchableOpacity>
      <Text style={styles.step2Or}>ou choisir un moyen</Text>
      {['carte_virtuelle', 'mobile_money', 'compte_bancaire'].map((type) => {
        const info = DESTINATION_LABELS[type];
        return (
          <TouchableOpacity
            key={type}
            style={[styles.cardOption, destinationType === type && styles.cardOptionSelected]}
            onPress={() => {
              setDestinationType(type);
              setStep(3);
            }}
            activeOpacity={0.8}
          >
            <View style={styles.cardOptionLeft}>
              <View style={styles.cardOptionIconWrap}>
                <FontAwesome5 name={info.icon} size={22} color={colors.primary} />
              </View>
              <Text style={styles.cardOptionLabel}>{info.label}</Text>
            </View>
            {destinationType === type && <FontAwesome5 name="check-circle" size={22} color={colors.secondary} />}
          </TouchableOpacity>
        );
      })}
    </View>
  );

  const renderStep3 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Choisir le destinataire</Text>
      {!recipientMode ? (
        <View style={styles.recipientModeRow}>
          <TouchableOpacity style={styles.recipientModeBtn} onPress={() => navigation.navigate('ScanQR')} activeOpacity={0.85}>
            <FontAwesome5 name="qrcode" size={32} color={colors.primary} style={styles.recipientModeIcon} />
            <Text style={styles.recipientModeLabel}>Scanner le QR</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.recipientModeBtn} onPress={() => setRecipientMode('contact')} activeOpacity={0.85}>
            <FontAwesome5 name="user-friends" size={32} color={colors.primary} style={styles.recipientModeIcon} />
            <Text style={styles.recipientModeLabel}>Numéro (contact)</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <TouchableOpacity style={styles.backModeBtn} onPress={() => { setRecipientMode(null); setLookupResult(null); setPayeeToken(''); setPayeePhone(''); }}>
            <FontAwesome5 name="arrow-left" size={14} color={colors.primary} />
            <Text style={styles.backModeText}>Changer</Text>
          </TouchableOpacity>
          {recipientMode === 'qr' ? (
            <>
              {lookupLoading ? (
                <View style={styles.qrVerifyLoadingWrap}>
                  <ActivityIndicator size="large" color={colors.secondary} />
                  <Text style={styles.qrVerifyLoadingText}>Vérification du destinataire...</Text>
                </View>
              ) : lookupResult != null ? (
                <View style={styles.stepContent}>
                  <View style={[styles.lookupBox, !lookupResult.found && styles.lookupBoxError]}>
                    {lookupResult.found && lookupResult.has_requested_destination ? (
                      <>
                        <FontAwesome5 name="check-circle" size={24} color="#2E7D32" style={styles.lookupIcon} />
                        <Text style={styles.lookupTitle}>Prêt à recevoir</Text>
                        <Text style={styles.lookupName}>{lookupResult.display_name || 'Destinataire RIPA'}</Text>
                        <Text style={styles.lookupSub}>{lookupResult.destination_label}</Text>
                      </>
                    ) : lookupResult.found && !lookupResult.has_requested_destination ? (
                      <>
                        <Text style={styles.lookupTitle}>Ce destinataire peut recevoir sur :</Text>
                        <Text style={styles.lookupName}>{lookupResult.display_name || 'Destinataire RIPA'}</Text>
                        <View style={styles.altDestRow}>
                          {(lookupResult.available_destination_types || []).map((t) => (
                            <TouchableOpacity key={t} style={styles.altDestChip} onPress={() => onSelectAlternativeDestinationAndVerify(t)} activeOpacity={0.85}>
                              <Text style={styles.altDestChipText}>{DESTINATION_LABELS[t]?.label || t}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </>
                    ) : (
                      <>
                        <FontAwesome5 name="times-circle" size={24} color="#c62828" style={styles.lookupIcon} />
                        <Text style={styles.lookupTitle}>Destinataire non trouvé</Text>
                        <Text style={styles.lookupSub}>{lookupResult.message || 'Non inscrit sur RIPA ou token expiré.'}</Text>
                        <View style={styles.qrErrorActions}>
                          <TouchableOpacity style={styles.qrRescanBtn} onPress={() => navigation.navigate('ScanQR')} activeOpacity={0.85}>
                            <FontAwesome5 name="qrcode" size={18} color={colors.tertiary} style={styles.qrRescanIcon} />
                            <Text style={styles.qrRescanText}>Rescanner un QR</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.qrManualBtn} onPress={() => { setLookupResult(null); setPayeeToken(''); }} activeOpacity={0.85}>
                            <Text style={styles.qrManualText}>Saisir le token à la main</Text>
                          </TouchableOpacity>
                        </View>
                      </>
                    )}
                  </View>
                </View>
              ) : (
                <View style={styles.inputGroup}>
                  <TouchableOpacity style={styles.scanCameraBtn} onPress={() => navigation.navigate('ScanQR')} activeOpacity={0.85}>
                    <FontAwesome5 name="camera" size={22} color={colors.tertiary} style={styles.scanCameraIcon} />
                    <Text style={styles.scanCameraText}>Ouvrir la caméra pour scanner</Text>
                  </TouchableOpacity>
                  <Text style={styles.inputLabel}>Ou coller le token (ripa://p/...)</Text>
                  <TextInput
                    style={styles.input}
                    value={payeeToken}
                    onChangeText={setPayeeToken}
                    placeholder="ripa://p/xxx"
                    placeholderTextColor="#999"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <View style={styles.verifyBtnWrap}>
                    <TouchableOpacity style={[styles.verifyBtn, lookupLoading && styles.primaryBtnDisabled]} onPress={onLookupByToken} disabled={lookupLoading || !payeeToken.trim()} activeOpacity={0.85}>
                      <LinearGradient colors={[colors.secondary, '#7c6cf5']} style={styles.verifyBtnGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                        {lookupLoading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.verifyBtnText}>Vérifier</Text>}
                      </LinearGradient>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </>
          ) : (
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Numéro du destinataire (+243...)</Text>
              <TextInput
                style={styles.input}
                value={payeePhone}
                onChangeText={setPayeePhone}
                placeholder="+243 9XX XXX XXX"
                placeholderTextColor="#999"
                keyboardType="phone-pad"
              />
              <TouchableOpacity style={styles.pickContactBtn} onPress={openContactPicker} activeOpacity={0.85}>
                <FontAwesome5 name="address-book" size={18} color={colors.primary} style={styles.pickContactIcon} />
                <Text style={styles.pickContactText}>Choisir dans le répertoire</Text>
              </TouchableOpacity>
              <View style={styles.verifyBtnWrap}>
                <TouchableOpacity style={[styles.verifyBtn, lookupLoading && styles.primaryBtnDisabled]} onPress={onLookupByPhone} disabled={lookupLoading || !payeePhone.trim()} activeOpacity={0.85}>
                  <LinearGradient colors={[colors.secondary, '#7c6cf5']} style={styles.verifyBtnGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                    {lookupLoading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.verifyBtnText}>Vérifier</Text>}
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </View>
          )}
          {lookupResult != null && recipientMode === 'contact' && (
            <View style={[styles.lookupBox, !lookupResult.found && styles.lookupBoxError]}>
              {lookupResult.found ? (
                <>
                  {lookupResult.has_requested_destination ? (
                    <>
                      <FontAwesome5 name="check-circle" size={24} color="#2E7D32" style={styles.lookupIcon} />
                      <Text style={styles.lookupTitle}>Prêt à recevoir</Text>
                      <Text style={styles.lookupName}>{lookupResult.display_name || 'Destinataire RIPA'}</Text>
                      <Text style={styles.lookupSub}>{lookupResult.destination_label}</Text>
                    </>
                  ) : (
                    <>
                      <Text style={styles.lookupTitle}>Ce destinataire peut recevoir sur :</Text>
                      <Text style={styles.lookupName}>{lookupResult.display_name || 'Destinataire RIPA'}</Text>
                      <View style={styles.altDestRow}>
                        {(lookupResult.available_destination_types || []).map((t) => (
                          <TouchableOpacity key={t} style={styles.altDestChip} onPress={() => onSelectAlternativeDestination(t)}>
                            <Text style={styles.altDestChipText}>{DESTINATION_LABELS[t]?.label || t}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </>
                  )}
                </>
              ) : (
                <>
                  <FontAwesome5 name="times-circle" size={24} color="#c62828" style={styles.lookupIcon} />
                  <Text style={styles.lookupTitle}>Destinataire non trouvé</Text>
                  <Text style={styles.lookupSub}>{lookupResult.message || 'Non inscrit sur RIPA ou token expiré.'}</Text>
                </>
              )}
            </View>
          )}
        </>
      )}
    </View>
  );

  const renderStep4 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Montant</Text>
      <View style={styles.inputGroup}>
        <Text style={styles.inputLabel}>Montant ($)</Text>
        <TextInput
          style={[styles.input, styles.amountInput]}
          value={amount}
          onChangeText={setAmount}
          placeholder="0.00"
          placeholderTextColor="#999"
          keyboardType="decimal-pad"
        />
        <Text style={styles.inputLabel}>Libellé (optionnel)</Text>
        <TextInput
          style={styles.input}
          value={libelle}
          onChangeText={setLibelle}
          placeholder="Ex: Remboursement"
          placeholderTextColor="#999"
        />
      </View>
    </View>
  );

  const renderStep5 = () => (
    <View style={styles.stepContent}>
      <Text style={styles.stepTitle}>Récapitulatif</Text>
      <View style={styles.recapCard}>
        <View style={styles.recapRow}>
          <Text style={styles.recapLabel}>Payer avec</Text>
          <Text style={styles.recapValue}>{selectedSource?.label}</Text>
        </View>
        <View style={styles.recapRow}>
          <Text style={styles.recapLabel}>Réception</Text>
          <Text style={styles.recapValue}>{DESTINATION_LABELS[destinationType]?.label}</Text>
        </View>
        <View style={styles.recapRow}>
          <Text style={styles.recapLabel}>Destinataire</Text>
          <Text style={styles.recapValue}>{lookupResult?.display_name || '—'}</Text>
        </View>
        <View style={[styles.recapRow, styles.recapRowAmount]}>
          <Text style={styles.recapLabel}>Montant</Text>
          <Text style={styles.recapAmount}>{amountNum.toFixed(2)} $</Text>
        </View>
      </View>
      <View style={styles.inputGroup}>
        <Text style={styles.inputLabel}>Confirmez avec votre PIN (5 chiffres)</Text>
        <TextInput
          style={styles.input}
          value={pin}
          onChangeText={setPin}
          placeholder="•••••"
          placeholderTextColor="#999"
          keyboardType="number-pad"
          secureTextEntry
          maxLength={5}
        />
      </View>
      <TouchableOpacity
        style={[styles.submitBtnWrap, (!pinOk || submitLoading) && styles.primaryBtnDisabled]}
        onPress={onSubmit}
        disabled={!pinOk || submitLoading}
        activeOpacity={0.9}
      >
        <LinearGradient colors={[colors.secondary, '#7c6cf5']} style={styles.submitBtnGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          {submitLoading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.submitBtnText}>Envoyer le paiement</Text>}
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );

  const renderCurrentStep = () => {
    switch (step) {
      case 1: return renderStep1();
      case 2: return renderStep2();
      case 3: return renderStep3();
      case 4: return renderStep4();
      case 5: return renderStep5();
      default: return null;
    }
  };

  const goNext = () => {
    if (step === 3 && lookupResult?.found && !lookupResult?.has_requested_destination) return;
    if (step < 5) setStep(step + 1);
  };

  const goBack = () => {
    if (step === 1) {
      navigation.goBack();
      return;
    }
    if (step === 2) {
      if (sources.length === 1) {
        navigation.goBack();
      } else {
        setStep(1);
      }
      return;
    }
    if (step > 1) setStep(step - 1);
    else navigation.goBack();
  };

  return (
    <>
      <StatusBar barStyle="light-content" backgroundColor={colors.primary} />
      <SafeAreaView style={styles.safe} edges={['top']}>
        <LinearGradient colors={[colors.primary, '#3d0f5c']} style={styles.header} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          <TouchableOpacity onPress={goBack} style={styles.headerBack} hitSlop={12}>
            <FontAwesome5 name="arrow-left" size={20} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Payer</Text>
          <View style={styles.headerRight} />
        </LinearGradient>
        {renderStepIndicator()}
        <KeyboardAvoidingView style={styles.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={80}>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {renderCurrentStep()}
          </ScrollView>
          {step < 5 && (
            <View style={[styles.footerBtns, { paddingBottom: Math.max(insets.bottom, 16) + 16 }]}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={goBack} activeOpacity={0.8}>
                <Text style={styles.secondaryBtnText}>{step === 1 ? 'Annuler' : 'Retour'}</Text>
              </TouchableOpacity>
              {(step === 3 || step === 4) && (
                <TouchableOpacity
                  style={[styles.nextBtnWrap, !canGoNext() && styles.primaryBtnDisabled]}
                  onPress={goNext}
                  disabled={!canGoNext()}
                  activeOpacity={0.9}
                >
                  <LinearGradient colors={[colors.secondary, '#7c6cf5']} style={styles.nextBtnGradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                    <Text style={styles.nextBtnText}>Suivant</Text>
                    <FontAwesome5 name="arrow-right" size={16} color="#fff" style={styles.nextBtnIcon} />
                  </LinearGradient>
                </TouchableOpacity>
              )}
            </View>
          )}
        </KeyboardAvoidingView>

        <Modal visible={contactPickerVisible} animationType="slide" transparent>
          <Pressable style={styles.contactModalOverlay} onPress={() => setContactPickerVisible(false)}>
            <View style={styles.contactModalContent}>
              <View style={styles.contactModalHeader}>
                <Text style={styles.contactModalTitle}>Choisir un contact</Text>
                <TouchableOpacity onPress={() => setContactPickerVisible(false)} hitSlop={12}>
                  <FontAwesome5 name="times" size={20} color={colors.fourth} />
                </TouchableOpacity>
              </View>
              <View style={styles.contactSearchWrap}>
                <FontAwesome5 name="search" size={16} color="#999" style={styles.contactSearchIcon} />
                <TextInput
                  style={styles.contactSearchInput}
                  value={contactSearchQuery}
                  onChangeText={setContactSearchQuery}
                  placeholder="Nom ou numéro..."
                  placeholderTextColor="#999"
                  autoCorrect={false}
                />
              </View>
              {contactsLoading ? (
                <ActivityIndicator size="large" color={colors.secondary} style={styles.contactModalLoader} />
              ) : (
                <FlatList
                  data={filteredContacts}
                  keyExtractor={(item, index) => item.id || `c-${index}`}
                  renderItem={({ item }) => {
                    const name = [item.firstName, item.lastName].filter(Boolean).join(' ') || 'Sans nom';
                    const phone = item.phoneNumbers?.[0]?.number || '';
                    return (
                      <TouchableOpacity style={styles.contactRow} onPress={() => onPickContact(item)} activeOpacity={0.7}>
                        <View style={styles.contactRowAvatar}>
                          <Text style={styles.contactRowAvatarText}>{name.charAt(0).toUpperCase()}</Text>
                        </View>
                        <View style={styles.contactRowBody}>
                          <Text style={styles.contactRowName}>{name}</Text>
                          <Text style={styles.contactRowPhone}>{phone}</Text>
                        </View>
                        <FontAwesome5 name="chevron-right" size={14} color="#B0B0B0" />
                      </TouchableOpacity>
                    );
                  }}
                  ListEmptyComponent={<Text style={styles.contactEmpty}>{contactSearchQuery ? 'Aucun résultat' : 'Aucun contact avec numéro'}</Text>}
                />
              )}
            </View>
          </Pressable>
        </Modal>

        <Modal visible={paymentErrorModal.visible} transparent animationType="fade">
          <Pressable style={styles.paymentErrorOverlay} onPress={() => setPaymentErrorModal((p) => ({ ...p, visible: false }))}>
            <View style={styles.paymentErrorBox} onStartShouldSetResponder={() => true}>
              <Text style={styles.paymentErrorTitle}>Erreur paiement</Text>
              <Text style={styles.paymentErrorMessage}>{paymentErrorModal.message}</Text>
              {paymentErrorModal.raw ? (
                <>
                  <Text style={styles.paymentErrorRawLabel}>Réponse brute serveur :</Text>
                  <ScrollView style={styles.paymentErrorRawScroll} nestedScrollEnabled>
                    <Text style={styles.paymentErrorRawText} selectable>{paymentErrorModal.raw}</Text>
                  </ScrollView>
                </>
              ) : null}
              <TouchableOpacity style={styles.paymentErrorBtn} onPress={() => setPaymentErrorModal((p) => ({ ...p, visible: false }))} activeOpacity={0.85}>
                <Text style={styles.paymentErrorBtnText}>Fermer</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Modal>

        <Modal visible={paymentSuccessModal.visible} transparent animationType="fade">
          <View style={styles.paymentSuccessOverlay}>
            <Animated.View style={[styles.paymentSuccessBox, { opacity: successOpacity }]}>
              <Animated.View style={[styles.paymentSuccessIconWrap, { transform: [{ scale: successScale }] }]}>
                <FontAwesome5 name="check-circle" size={72} color="#2E7D32" />
              </Animated.View>
              <Text style={styles.paymentSuccessTitle}>Paiement effectué !</Text>
              <Text style={styles.paymentSuccessAmount}>{Number(paymentSuccessModal.amount).toFixed(2)} $</Text>
              <Text style={styles.paymentSuccessSub}>envoyé avec succès</Text>
              {paymentSuccessModal.reference ? (
                <Text style={styles.paymentSuccessRef}>Réf. {paymentSuccessModal.reference}</Text>
              ) : null}
              <TouchableOpacity
                style={styles.paymentSuccessBtn}
                onPress={() => {
                  setPaymentSuccessModal((p) => ({ ...p, visible: false }));
                  navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
                }}
                activeOpacity={0.9}
              >
                <Text style={styles.paymentSuccessBtnText}>Retour à l'accueil</Text>
                <FontAwesome5 name="home" size={18} color={colors.tertiary} style={{ marginLeft: 10 }} />
              </TouchableOpacity>
            </Animated.View>
          </View>
        </Modal>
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
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 8,
  },
  stepDotWrap: { flexDirection: 'row', alignItems: 'center' },
  stepDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#ccc',
  },
  stepDotActive: { backgroundColor: colors.secondary },
  stepLine: {
    width: 24,
    height: 2,
    backgroundColor: '#ccc',
    marginHorizontal: 2,
  },
  stepLineActive: { backgroundColor: colors.secondary },
  body: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 24 },
  stepContent: { paddingTop: 8 },
  stepTitle: { fontSize: 18, fontWeight: '700', color: colors.fourth, marginBottom: 16 },
  loader: { marginVertical: 24 },
  emptyText: { color: '#6B6B6B', fontSize: 14, lineHeight: 20 },
  cardOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.tertiary,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 3,
  },
  cardOptionSelected: { borderColor: colors.secondary },
  cardOptionLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  cardOptionIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#E8E0FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  cardOptionLabel: { color: colors.fourth, fontSize: 16, fontWeight: '700', marginBottom: 2 },
  cardOptionSub: { color: '#6B6B6B', fontSize: 12 },
  recipientModeRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  recipientModeBtn: {
    flex: 1,
    backgroundColor: colors.tertiary,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(165,154,247,0.35)',
  },
  recipientModeIcon: { marginBottom: 10 },
  recipientModeLabel: { color: colors.fourth, fontSize: 14, fontWeight: '600' },
  backModeBtn: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 8 },
  backModeText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  qrVerifyLoadingWrap: { alignItems: 'center', paddingVertical: 40 },
  qrVerifyLoadingText: { marginTop: 16, fontSize: 16, color: '#6B6B6B', fontWeight: '600' },
  qrErrorActions: { marginTop: 20, gap: 12 },
  qrRescanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 14,
  },
  qrRescanIcon: { marginRight: 10 },
  qrRescanText: { color: colors.tertiary, fontSize: 15, fontWeight: '700' },
  qrManualBtn: { paddingVertical: 12, alignItems: 'center' },
  qrManualText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  scanCameraBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    paddingVertical: 18,
    paddingHorizontal: 24,
    borderRadius: 16,
    marginBottom: 20,
  },
  scanCameraIcon: { marginRight: 12 },
  scanCameraText: { color: colors.tertiary, fontSize: 16, fontWeight: '700' },
  inputGroup: { marginBottom: 16 },
  inputLabel: { color: colors.fourth, fontSize: 14, fontWeight: '600', marginBottom: 8 },
  input: {
    backgroundColor: colors.tertiary,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: colors.fourth,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
  },
  amountInput: { fontSize: 24, fontWeight: '700' },
  pickContactBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 14,
    paddingHorizontal: 20,
    backgroundColor: 'rgba(165,154,247,0.12)',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'rgba(165,154,247,0.35)',
  },
  pickContactIcon: { marginRight: 10 },
  pickContactText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  verifyBtnWrap: { marginTop: 24 },
  verifyBtn: { borderRadius: 16, overflow: 'hidden', shadowColor: colors.secondary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 8, elevation: 6 },
  verifyBtnGradient: { paddingVertical: 18, paddingHorizontal: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 16 },
  verifyBtnText: { color: colors.tertiary, fontSize: 17, fontWeight: '800' },
  primaryBtn: {
    backgroundColor: colors.secondary,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
  },
  primaryBtnDisabled: { opacity: 0.5 },
  primaryBtnText: { color: colors.tertiary, fontSize: 16, fontWeight: '700' },
  submitBtnWrap: { marginTop: 20, borderRadius: 18, overflow: 'hidden', shadowColor: colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 8 },
  submitBtnGradient: { paddingVertical: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  submitBtnText: { color: colors.tertiary, fontSize: 18, fontWeight: '800' },
  nextBtnWrap: { borderRadius: 18, overflow: 'hidden', shadowColor: colors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 8 },
  nextBtnGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 18, paddingHorizontal: 32, borderRadius: 18 },
  nextBtnText: { color: colors.tertiary, fontSize: 17, fontWeight: '800', marginRight: 10 },
  nextBtnIcon: {},
  secondaryBtn: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  secondaryBtnText: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  lookupBox: {
    backgroundColor: '#E8F5E9',
    borderRadius: 14,
    padding: 16,
    marginTop: 16,
    borderWidth: 1,
    borderColor: 'rgba(46,125,50,0.3)',
  },
  lookupBoxError: { backgroundColor: '#FFEBEE', borderColor: 'rgba(198,40,40,0.3)' },
  lookupIcon: { marginBottom: 8 },
  lookupTitle: { color: colors.fourth, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  lookupName: { color: colors.fourth, fontSize: 15, fontWeight: '600', marginBottom: 2 },
  lookupSub: { color: '#6B6B6B', fontSize: 13 },
  altDestRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  altDestChip: {
    backgroundColor: colors.secondary,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  altDestChipText: { color: colors.tertiary, fontSize: 14, fontWeight: '600' },
  recapCard: {
    backgroundColor: colors.tertiary,
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  recapRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(0,0,0,0.06)' },
  recapRowAmount: { borderBottomWidth: 0, marginTop: 4 },
  recapLabel: { color: '#6B6B6B', fontSize: 14 },
  recapValue: { color: colors.fourth, fontSize: 15, fontWeight: '600' },
  recapAmount: { color: colors.primary, fontSize: 22, fontWeight: 'bold' },
  scanQrStep2Btn: { marginBottom: 16, borderRadius: 16, overflow: 'hidden' },
  scanQrStep2Gradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: 16,
  },
  scanQrStep2Icon: { marginRight: 14 },
  scanQrStep2TextWrap: { flex: 1 },
  scanQrStep2Title: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  scanQrStep2Sub: { color: 'rgba(255,255,255,0.88)', fontSize: 12, marginTop: 4 },
  step2Or: {
    textAlign: 'center',
    color: '#6B6B6B',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 12,
  },
  footerBtns: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: colors.tertiary,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.06)',
  },
  contactModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  contactModalContent: {
    backgroundColor: colors.tertiary,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '80%',
    paddingBottom: 32,
  },
  contactModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  contactModalTitle: { fontSize: 18, fontWeight: '800', color: colors.fourth },
  contactSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginVertical: 12,
    backgroundColor: '#f0f0f0',
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  contactSearchIcon: { marginRight: 10 },
  contactSearchInput: { flex: 1, paddingVertical: 14, fontSize: 16, color: colors.fourth },
  contactModalLoader: { padding: 40 },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.05)',
  },
  contactRowAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(165,154,247,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  contactRowAvatarText: { color: colors.primary, fontSize: 18, fontWeight: 'bold' },
  contactRowBody: { flex: 1 },
  contactRowName: { color: colors.fourth, fontSize: 16, fontWeight: '700', marginBottom: 2 },
  contactRowPhone: { color: '#6B6B6B', fontSize: 14 },
  contactEmpty: { textAlign: 'center', color: '#6B6B6B', padding: 24 },
  paymentErrorOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  paymentErrorBox: { backgroundColor: colors.tertiary, borderRadius: 20, padding: 24, maxHeight: '85%' },
  paymentErrorTitle: { color: '#c62828', fontSize: 18, fontWeight: 'bold', marginBottom: 10, textAlign: 'center' },
  paymentErrorMessage: { color: colors.fourth, fontSize: 15, marginBottom: 12, textAlign: 'center' },
  paymentErrorRawLabel: { color: '#6B6B6B', fontSize: 12, fontWeight: '600', marginBottom: 6 },
  paymentErrorRawScroll: { maxHeight: 200, backgroundColor: '#f5f5f7', borderRadius: 12, padding: 12, marginBottom: 16 },
  paymentErrorRawText: { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace', fontSize: 11, color: colors.fourth },
  paymentErrorBtn: { backgroundColor: colors.primary, paddingVertical: 14, borderRadius: 14, alignItems: 'center' },
  paymentErrorBtnText: { color: colors.tertiary, fontSize: 16, fontWeight: 'bold' },
  paymentSuccessOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  paymentSuccessBox: { backgroundColor: colors.tertiary, borderRadius: 28, padding: 32, alignItems: 'center', width: '100%', maxWidth: 340 },
  paymentSuccessIconWrap: { marginBottom: 20 },
  paymentSuccessTitle: { color: colors.fourth, fontSize: 22, fontWeight: '800', marginBottom: 8 },
  paymentSuccessAmount: { color: '#2E7D32', fontSize: 36, fontWeight: 'bold', marginBottom: 4 },
  paymentSuccessSub: { color: '#6B6B6B', fontSize: 16, marginBottom: 8 },
  paymentSuccessRef: { color: '#9E9E9E', fontSize: 12, marginBottom: 24 },
  paymentSuccessBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.primary, paddingVertical: 16, paddingHorizontal: 28, borderRadius: 18 },
  paymentSuccessBtnText: { color: colors.tertiary, fontSize: 17, fontWeight: 'bold' },
});
