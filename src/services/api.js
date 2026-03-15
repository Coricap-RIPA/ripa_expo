/**
 * Client API RIPA – communication avec le backend (contrôleur Apiapp)
 * Base URL : adapter selon l'environnement (Expo / émulateur / device).
 * En prod : utiliser une variable d'environnement (ex. EXPO_PUBLIC_API_URL).
 */
const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.48.151/ripa/index.php/api/app';
/**
 * Effectue une requête vers l'API RIPA.
 * @param {string} endpoint - Ex: '/register', '/verify-otp', '/login'
 * @param {object} options - { method, body, token }
 * @returns {Promise<object>} - Réponse JSON (data, message, success)
 */
export async function apiRequest(endpoint, options = {}) {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;
  const config = {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  };
  if (options.body && (options.method === 'POST' || options.method === 'PUT')) {
    config.body = JSON.stringify(options.body);
  }
  if (options.token) {
    config.headers.Authorization = `Bearer ${options.token}`;
  }

  const response = await fetch(url, config);
  const raw = await response.text();

  let data = {};
  try {
    const trimmed = raw.replace(/^\s+|\s+$/g, '').replace(/^\uFEFF/, '');
    if (trimmed.length) data = JSON.parse(trimmed);
  } catch (_) {
    if (!response.ok) {
      const err = new Error(raw.slice(0, 100) || `Erreur ${response.status}`);
      err.status = response.status;
      err.raw = raw;
      throw err;
    }
    const err = new Error('Réponse serveur invalide (pas du JSON). Vérifiez l\'URL de l\'API et les logs serveur.');
    err.status = response.status;
    err.raw = raw;
    throw err;
  }

  if (!response.ok) {
    const message = data.message || data.error || `Erreur ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.errors = data.errors;
    err.raw = raw;
    throw err;
  }

  if (response.ok && data && typeof data.success === 'boolean' && !data.success) {
    const err = new Error(data.message || 'Erreur retournée par le serveur');
    err.status = response.status;
    err.errors = data.errors;
    err.raw = raw;
    throw err;
  }

  if (response.ok && (response.status === 200 || response.status === 201) && (!data || !data.data) && endpoint.includes('register')) {
    const err = new Error('Inscription : le serveur a répondu mais sans données. Vérifiez l\'URL de l\'API (EXPO_PUBLIC_API_URL) et qu\'aucune erreur PHP ne s\'affiche avant le JSON.');
    err.status = response.status;
    err.raw = raw;
    throw err;
  }

  return data;
}

/** Inscription : nom, post_nom, prenom, tel (avec +), pin (5 chiffres) */
export function register(body) {
  return apiRequest('/register', { method: 'POST', body });
}

/** Vérification OTP → retourne token + user (connexion automatique) */
export function verifyOtp(userId, otpCode) {
  return apiRequest('/verify-otp', { method: 'POST', body: { user_id: userId, otp_code: otpCode } });
}

/** Renvoyer un code OTP */
export function resendOtp(userId) {
  return apiRequest('/resend-otp', { method: 'POST', body: { user_id: userId } });
}

/** Connexion : phone (avec +), pin (5 chiffres) */
export function login(phone, pin) {
  return apiRequest('/login', { method: 'POST', body: { phone, pin } });
}

/** Vérifier si le token est encore valide (au démarrage de l'app) */
export function verifyToken(token) {
  return apiRequest('/verify-token', { method: 'GET', token });
}

/** Déverrouiller avec le PIN (token stocké + PIN 5 chiffres) */
export function verifyPin(token, pin) {
  return apiRequest('/verify-pin', { method: 'POST', body: { pin }, token });
}

/** Liste des comptes mobile money (token requis) */
export function getAccounts(token) {
  return apiRequest('/accounts', { method: 'GET', token });
}

/** Ajouter un compte mobile money — num_compte avec +, pin (5 chiffres) */
export function addAccount(token, numCompte, pin) {
  return apiRequest('/accounts/add', { method: 'POST', body: { num_compte: numCompte, pin }, token });
}

/** Supprimer un compte mobile money — id, pin */
export function deleteAccount(token, id, pin) {
  return apiRequest('/accounts/delete', { method: 'POST', body: { id, pin }, token });
}

/** Mettre à jour un compte mobile money (ex: défaut) — id, is_default, pin */
export function updateAccount(token, id, is_default, pin) {
  return apiRequest('/accounts/update', { method: 'POST', body: { id, is_default, pin }, token });
}

/** Liste des comptes bancaires */
export function getBankAccounts(token) {
  return apiRequest('/accounts/bank', { method: 'GET', token });
}

/** Ajouter un compte bancaire — nom_banque, num_compte, pin */
export function addBankAccount(token, nom_banque, num_compte, pin) {
  return apiRequest('/accounts/bank/add', { method: 'POST', body: { nom_banque, num_compte, pin }, token });
}

/** Modifier un compte bancaire — id, nom_banque?, num_compte?, pin */
export function updateBankAccount(token, id, data, pin) {
  return apiRequest('/accounts/bank/update', { method: 'POST', body: { id, ...data, pin }, token });
}

/** Supprimer un compte bancaire — id, pin */
export function deleteBankAccount(token, id, pin) {
  return apiRequest('/accounts/bank/delete', { method: 'POST', body: { id, pin }, token });
}

/** Liste des cartes (token requis) */
export function getCards(token) {
  return apiRequest('/cards', { method: 'GET', token });
}

/** Enregistrer une carte physique — pan, expiry (MM/YY), cvv, pin. KYC requis. */
export function registerCard(token, pan, expiry, cvv, pin) {
  return apiRequest('/cards/register', { method: 'POST', body: { pan, expiry, cvv, pin }, token });
}

/** Commander une carte virtuelle — brand: 'visa'|'mastercard', pin. KYC + Mobile Money requis. */
export function orderVirtualCard(token, brand, pin) {
  return apiRequest('/cards/order-virtual', { method: 'POST', body: { brand, pin }, token });
}

/** Supprimer une carte — id, pin */
export function deleteCard(token, id, pin) {
  return apiRequest('/cards/delete', { method: 'POST', body: { id, pin }, token });
}

/** Recharger la carte virtuelle depuis Mobile Money — card_id, account_id, amount, pin (simulation Onafriq) */
export function cardRecharge(token, cardId, accountId, amount, pin) {
  return apiRequest('/cards/recharge', { method: 'POST', body: { card_id: cardId, account_id: accountId, amount, pin }, token });
}

/** Retrait carte virtuelle vers Mobile Money — card_id, account_id, amount, pin (simulation Onafriq) */
export function cardWithdraw(token, cardId, accountId, amount, pin) {
  return apiRequest('/cards/withdraw', { method: 'POST', body: { card_id: cardId, account_id: accountId, amount, pin }, token });
}

/** Récupérer le statut KYC (token requis) */
export function getKyc(token) {
  return apiRequest('/kyc', { method: 'GET', token });
}

/** Soumettre le KYC — nom, post_nom, prenom, date_naissance, adresse, photo_piece_identite, photo_utilisateur (base64) */
export function submitKyc(token, data) {
  return apiRequest('/kyc/submit', { method: 'POST', body: data, token });
}

/** Liste des notifications (token requis). Option: unread_only=1 */
export function getNotifications(token, unreadOnly = false) {
  const q = unreadOnly ? '?unread_only=1' : '';
  return apiRequest(`/notifications${q}`, { method: 'GET', token });
}

/** Marquer notifications comme lues — body: { ids: [1,2] } ou { all: true } */
export function markNotificationsRead(token, body) {
  return apiRequest('/notifications/read', { method: 'POST', body, token });
}

/** Transactions récentes (paiements, réceptions, transferts, recharge/décharge carte). limit optionnel (défaut 20). */
export function getRecentTransactions(token, limit = 20) {
  return apiRequest(`/transactions/recent?limit=${limit}`, { method: 'GET', token });
}

/** Contacts récents (20 max) — personnes avec qui l'utilisateur a eu des transactions C2C. */
export function getRecentContacts(token, limit = 20) {
  return apiRequest(`/transactions/recent-contacts?limit=${limit}`, { method: 'GET', token });
}

/** Transactions avec un contact donné (envoyées + reçues). */
export function getTransactionsWithContact(token, contactId) {
  return apiRequest(`/transactions/with-contact?contact_id=${encodeURIComponent(contactId)}`, { method: 'GET', token });
}

/** Historique global avec filtres : type (all|sent|received), date_from, date_to, limit, offset. */
export function getTransactionsHistory(token, { type = 'all', date_from, date_to, limit = 50, offset = 0 } = {}) {
  const params = new URLSearchParams({ type, limit: String(limit), offset: String(offset) });
  if (date_from) params.set('date_from', date_from);
  if (date_to) params.set('date_to', date_to);
  return apiRequest(`/transactions/history?${params.toString()}`, { method: 'GET', token });
}

// ========== Paiement B2C (Scan & Pay, C2C) ==========

/** Liste unifiée des comptes source pour "Payer avec" (cartes + MM + bancaires). */
export function getPaymentSources(token) {
  return apiRequest('/payment/sources', { method: 'GET', token });
}

/** Récupérer ou créer le token payee pour afficher le QR (ripa://p/{token}). */
export function getPayeeToken(token) {
  return apiRequest('/payee/token', { method: 'GET', token });
}

/** Lookup destinataire par token (QR) ou phone (contact) + type de réception. */
export function payeeLookup(token, { token: payeeToken, phone, destination_type }) {
  const body = { destination_type };
  if (payeeToken) body.token = payeeToken;
  else if (phone) body.phone = phone;
  return apiRequest('/payee/lookup', { method: 'POST', body, token });
}

/** Soumettre un paiement C2C. payee_token OU payee_phone, source_type, source_id, destination_type, amount, pin [, libelle]. */
export function paymentSubmit(token, { source_type, source_id, payee_token, payee_phone, destination_type, amount, pin, libelle }) {
  const body = { source_type, source_id, destination_type, amount, pin };
  if (payee_token) body.payee_token = payee_token;
  else if (payee_phone) body.payee_phone = payee_phone;
  if (libelle) body.libelle = libelle;
  return apiRequest('/payment/submit', { method: 'POST', body, token });
}
