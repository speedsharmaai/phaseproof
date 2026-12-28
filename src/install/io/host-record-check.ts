// Whether what hosts.json holds about a tool can be used to look for, or take out, its entries.
import { installedFiles, type InstalledFile } from '../../phase/io';

const isUsable = (file: InstalledFile): boolean => {
  if (file['kind'] !== 'hooks') return true;
  const at = file['at'];
  const isPlaced = at === undefined || at === null || Array.isArray(at);
  return isPlaced && (!file['existed'] || typeof file['before'] === 'string');
};

export const isDamaged = (record: unknown): boolean => !installedFiles(record).every(isUsable);
