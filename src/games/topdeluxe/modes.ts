/** The map modes of Top Savaşı Deluxe. Every map in every mode is made from a random seed. */

export type ModeId = 'tepeler' | 'adalar' | 'kale' | 'yanardag' | 'buzul' | 'magara' | 'portal' | 'uzay';

export interface Mode {
  id: ModeId;
  name: string;
  icon: string;
  /** What is special here, one short sentence. */
  rule: string;
  /** Wind compared with the level's normal wind. */
  wind: number;
  /** Crates on the field at the same time. */
  crates: number;
}

export const MODES: Record<ModeId, Mode> = {
  tepeler: { id: 'tepeler', name: 'Yeşil Tepeler', icon: '🌄', rule: 'Klasik savaş, ama her yer sandık dolu.', wind: 1, crates: 4 },
  adalar: { id: 'adalar', name: 'Adalar', icon: '🏝️', rule: 'Altındaki ada yıkılırsa denize batar, elenirsin.', wind: 1, crates: 2 },
  kale: { id: 'kale', name: 'Kale Kuşatması', icon: '🏰', rule: 'Toplar surların arkasında; tuğlalar kolay yıkılır.', wind: 1, crates: 2 },
  yanardag: { id: 'yanardag', name: 'Yanardağ', icon: '🌋', rule: 'Dağ sık sık patlar; ⚠️ işaretli yerlere lav düşer.', wind: 1, crates: 2 },
  buzul: { id: 'buzul', name: 'Buzul', icon: '❄️', rule: 'Sert rüzgâr eser, patlama topları buzda kaydırır.', wind: 1.5, crates: 2 },
  magara: { id: 'magara', name: 'Kristal Mağara', icon: '🦇', rule: 'Alçaktan at: tavana çarpan mermi aşağıya taş yağdırır.', wind: 0, crates: 2 },
  portal: { id: 'portal', name: 'Portal Vadisi', icon: '🌀', rule: 'Birinden giren öbüründen çıkar; portallar her atışta yer değiştirir.', wind: 0.5, crates: 2 },
  uzay: { id: 'uzay', name: 'Uzay Üssü', icon: '🪐', rule: 'Kara delik mermiyi büker, boşluğa düşen elenir.', wind: 0, crates: 2 },
};

export const MODE_IDS = Object.keys(MODES) as ModeId[];
