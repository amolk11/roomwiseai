import type { QualityProfile } from '../types/room';

export interface QualitySettings {
  label: string;
  description: string;
  dpr: [number, number];
  shadowMapSize: number;
  contactShadows: boolean;
  contactShadowResolution: number;
  envResolution: number;
  maxAnisotropy: number;
}

export const QUALITY_PROFILES: Record<QualityProfile, QualitySettings> = {
  performance: {
    label: 'Performance',
    description: '1× DPR, 1024px shadows, lightweight fill',
    dpr: [1, 1],
    shadowMapSize: 1024,
    contactShadows: false,
    contactShadowResolution: 256,
    envResolution: 128,
    maxAnisotropy: 2,
  },
  balanced: {
    label: 'Balanced',
    description: 'Up to 1.5× DPR, 2048px soft shadows, contact occlusion',
    dpr: [1, 1.5],
    shadowMapSize: 2048,
    contactShadows: true,
    contactShadowResolution: 512,
    envResolution: 256,
    maxAnisotropy: 4,
  },
  high: {
    label: 'High Quality',
    description: 'Up to 2× DPR, 4096px shadows, crisp PBR detail',
    dpr: [1, 2],
    shadowMapSize: 4096,
    contactShadows: true,
    contactShadowResolution: 1024,
    envResolution: 512,
    maxAnisotropy: 8,
  },
};
