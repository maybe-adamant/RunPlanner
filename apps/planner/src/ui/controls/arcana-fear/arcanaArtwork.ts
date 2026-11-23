import card1 from './assets/ChanneledCast.webp';
import card2 from './assets/HealthRegen.webp';
import card3 from './assets/LowManaDamageBonus.webp';
import card4 from './assets/CastCount.webp';
import card5 from './assets/SorceryRegenUpgrade.webp';
import card6 from './assets/CastBuff.webp';
import card7 from './assets/BonusHealth.webp';
import card8 from './assets/BonusDodge.webp';
import card9 from './assets/ManaOverTime.webp';
import card10 from './assets/MagicCrit.webp';
import card11 from './assets/SprintShield.webp';
import card12 from './assets/LastStand.webp';
import card13 from './assets/MaxHealthPerRoom.webp';
import card14 from './assets/StatusVulnerability.webp';
import card15 from './assets/ChanneledBlock.webp';
import card16 from './assets/DoorReroll.webp';
import card17 from './assets/StartingGold.webp';
import card18 from './assets/MetaToRunUpgrade.webp';
import card19 from './assets/RarityBoost.webp';
import card20 from './assets/BonusRarity.webp';
import card21 from './assets/TradeOff.webp';
import card22 from './assets/ScreenReroll.webp';
import card23 from './assets/LowHealthBonus.webp';
import card24 from './assets/EpicRarityBoost.webp';
import card25 from './assets/CardDraw.webp';
import icon1 from './assets/ChanneledCastIcon.webp';
import icon2 from './assets/HealthRegenIcon.webp';
import icon3 from './assets/LowManaDamageBonusIcon.webp';
import icon4 from './assets/CastCountIcon.webp';
import icon5 from './assets/SorceryRegenUpgradeIcon.webp';
import icon6 from './assets/CastBuffIcon.webp';
import icon7 from './assets/BonusHealthIcon.webp';
import icon8 from './assets/BonusDodgeIcon.webp';
import icon9 from './assets/ManaOverTimeIcon.webp';
import icon10 from './assets/MagicCritIcon.webp';
import icon11 from './assets/SprintShieldIcon.webp';
import icon12 from './assets/LastStandIcon.webp';
import icon13 from './assets/MaxHealthPerRoomIcon.webp';
import icon14 from './assets/StatusVulnerabilityIcon.webp';
import icon15 from './assets/ChanneledBlockIcon.webp';
import icon16 from './assets/DoorRerollIcon.webp';
import icon17 from './assets/StartingGoldIcon.webp';
import icon18 from './assets/MetaToRunUpgradeIcon.webp';
import icon19 from './assets/RarityBoostIcon.webp';
import icon20 from './assets/BonusRarityIcon.webp';
import icon21 from './assets/TradeOffIcon.webp';
import icon22 from './assets/ScreenRerollIcon.webp';
import icon23 from './assets/LowHealthBonusIcon.webp';
import icon24 from './assets/EpicRarityBoostIcon.webp';
import icon25 from './assets/CardDrawIcon.webp';

/** Each Arcana card's full framed card and its square icon, by card key. */
const arcanaArt = {
  ChanneledCast: { card: card1, icon: icon1 },
  HealthRegen: { card: card2, icon: icon2 },
  LowManaDamageBonus: { card: card3, icon: icon3 },
  CastCount: { card: card4, icon: icon4 },
  SorceryRegenUpgrade: { card: card5, icon: icon5 },
  CastBuff: { card: card6, icon: icon6 },
  BonusHealth: { card: card7, icon: icon7 },
  BonusDodge: { card: card8, icon: icon8 },
  ManaOverTime: { card: card9, icon: icon9 },
  MagicCrit: { card: card10, icon: icon10 },
  SprintShield: { card: card11, icon: icon11 },
  LastStand: { card: card12, icon: icon12 },
  MaxHealthPerRoom: { card: card13, icon: icon13 },
  StatusVulnerability: { card: card14, icon: icon14 },
  ChanneledBlock: { card: card15, icon: icon15 },
  DoorReroll: { card: card16, icon: icon16 },
  StartingGold: { card: card17, icon: icon17 },
  MetaToRunUpgrade: { card: card18, icon: icon18 },
  RarityBoost: { card: card19, icon: icon19 },
  BonusRarity: { card: card20, icon: icon20 },
  TradeOff: { card: card21, icon: icon21 },
  ScreenReroll: { card: card22, icon: icon22 },
  LowHealthBonus: { card: card23, icon: icon23 },
  EpicRarityBoost: { card: card24, icon: icon24 },
  CardDraw: { card: card25, icon: icon25 },
} as const satisfies Readonly<Record<string, { readonly card: string; readonly icon: string }>>;

function artworkByCard(variant: 'card' | 'icon'): Readonly<Record<string, string>> {
  return Object.freeze(
    Object.fromEntries(Object.entries(arcanaArt).map(([key, art]) => [key, art[variant]])),
  );
}

/** Full framed Arcana cards by card key, for where the card itself is the content. */
export const arcanaArtwork = artworkByCard('card');

/** Square Arcana icons by card key, for chip-sized places. */
export const arcanaIconArtwork = artworkByCard('icon');

/** The card key each Arcana card's granted trait is keyed by. */
const arcanaCardByTrait: Readonly<Record<string, keyof typeof arcanaArt>> = {
  ChannelSlowMetaUpgrade: 'ChanneledCast',
  DoorHealMetaUpgrade: 'HealthRegen',
  LowManaDamageMetaupgrade: 'LowManaDamageBonus',
  CastDamageMetaUpgrade: 'CastCount',
  SorceryRegenMetaUpgrade: 'SorceryRegenUpgrade',
  InsideCastBuffMetaUpgrade: 'CastBuff',
  HealthManaBonusMetaUpgrade: 'BonusHealth',
  DodgeBonusMetaUpgrade: 'BonusDodge',
  ManaOverTimeMetaUpgrade: 'ManaOverTime',
  MagicCritMetaUpgrade: 'MagicCrit',
  SprintShieldMetaUpgrade: 'SprintShield',
  LastStandSlowTimeMetaUpgrade: 'LastStand',
  ChamberHealthMetaUpgrade: 'MaxHealthPerRoom',
  EffectVulnerabilityMetaUpgrade: 'StatusVulnerability',
  BossShieldMetaUpgrade: 'ChanneledBlock',
  DoorRerollMetaUpgrade: 'DoorReroll',
  StartingGoldMetaUpgrade: 'StartingGold',
  MetaToRunMetaUpgrade: 'MetaToRunUpgrade',
  RarityBoostMetaUpgrade: 'RarityBoost',
  DuoRarityBoostMetaUpgrade: 'BonusRarity',
  RerollTradeOffMetaUpgrade: 'TradeOff',
  PanelRerollMetaUpgrade: 'ScreenReroll',
  LowHealthBuffMetaUpgrade: 'LowHealthBonus',
  EpicRarityBoostMetaUpgrade: 'EpicRarityBoost',
  BossProgressionMetaUpgrade: 'CardDraw',
};

/** Square Arcana icons by the catalog trait key each card grants. */
export const arcanaTraitArtwork: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(
    Object.entries(arcanaCardByTrait).map(([trait, card]) => [trait, arcanaArt[card].icon]),
  ),
);
