/**
 * Utilitaires cartes — une seule source de vérité pour le type "carte virtuelle".
 * Le backend renvoie type_carte = 'virtuelle' ; l'app peut mapper en 'virtual_card' pour la navigation.
 */
export function isVirtualCardType(type) {
  if (type == null || type === '') return false;
  const t = String(type).toLowerCase();
  return t === 'virtual' || t === 'virtuelle' || type === 'virtual_card';
}
