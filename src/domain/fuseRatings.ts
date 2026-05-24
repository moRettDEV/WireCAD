/**
 * Стандартные номиналы автомобильных плавких предохранителей
 * с цветовой маркировкой ATO/Mini blade fuse (ISO 8820).
 */

export interface FuseRating {
  /** Строковый номинал, напр. '15 A' */
  label: string;
  /** HEX-цвет согласно стандарту ATO blade */
  color: string;
}

/** Полный список доступных номиналов */
export const FUSE_RATINGS: FuseRating[] = [
  { label: '5 A',   color: '#c8a96e' },  // tan / светло-коричневый
  { label: '7.5 A', color: '#a0522d' },  // brown / коричневый
  { label: '10 A',  color: '#ff3830' },  // red / красный
  { label: '15 A',  color: '#3b82f6' },  // blue / синий
  { label: '20 A',  color: '#ffcc00' },  // yellow / жёлтый
  { label: '25 A',  color: '#d8d8d8' },  // natural / белый
  { label: '30 A',  color: '#22c55e' },  // green / зелёный
  { label: '40 A',  color: '#f97316' },  // orange / оранжевый
];

/**
 * Возвращает цвет предохранителя по его номиналу.
 * При неизвестном номинале возвращает синий (15 A default).
 */
export const getFuseRatingColor = (rating: string): string =>
  FUSE_RATINGS.find((r) => r.label === rating)?.color ?? '#3b82f6';
