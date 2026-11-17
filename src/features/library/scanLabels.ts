import type { ScanStage } from '@/services/analysisService';

export const SCAN_STAGE_LABELS: Record<ScanStage, string> = {
  library: 'Indexing your library',
  sizes: 'Measuring file sizes',
  images: 'Checking sharpness and exposure',
  duplicates: 'Looking for duplicates',
  similarity: 'Grouping similar photos',
  text: 'Reading screenshot text',
  albums: 'Checking protected albums',
};
