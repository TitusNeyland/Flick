import { Dimensions } from 'react-native';

/**
 * The approved mockups are drawn on a 352pt-wide screen. Every measurement in the design is
 * expressed in that space and multiplied by this factor, so proportions hold on any iPhone
 * (393pt -> 1.116, 430pt -> 1.22) without scaling the interface as a single image.
 */
const DESIGN_WIDTH = 352;
const MIN_SCALE = 1;
const MAX_SCALE = 1.28;

const { width, height } = Dimensions.get('window');

export const SCALE = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Math.min(width, height) / DESIGN_WIDTH));

/** Scales a mockup measurement to this device, snapped to half points. */
export function s(value: number): number {
  return Math.round(value * SCALE * 2) / 2;
}
