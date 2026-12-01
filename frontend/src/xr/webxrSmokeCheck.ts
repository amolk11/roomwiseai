import type { WebXRCapabilityStatus } from '../types/room';

export interface XRProbeTarget {
  xr?: {
    isSessionSupported: (mode: XRSessionMode) => Promise<boolean>;
  };
}

/**
 * Performs a non-blocking WebXR Device API capability probe.
 * Clearly distinguishes API availability from verified headset hardware support.
 */
export async function probeWebXRCapability(
  nav: XRProbeTarget | undefined = typeof navigator !== 'undefined'
    ? (navigator as unknown as XRProbeTarget)
    : undefined,
  secure: boolean = typeof window !== 'undefined' ? window.isSecureContext : false,
): Promise<WebXRCapabilityStatus> {
  if (!nav || !nav.xr) {
    return {
      checked: true,
      apiAvailable: false,
      isSecureContext: secure,
      immersiveVrSupported: false,
      summary: 'WebXR API unavailable',
      detail:
        'This browser does not expose navigator.xr. Immersive VR sessions (planned for v0.7.0) require a WebXR-capable browser.',
    };
  }

  if (!secure) {
    return {
      checked: true,
      apiAvailable: true,
      isSecureContext: false,
      immersiveVrSupported: false,
      summary: 'WebXR requires HTTPS',
      detail:
        'navigator.xr is present, but WebXR immersive sessions require a secure HTTPS or localhost origin.',
    };
  }

  try {
    const supported = await nav.xr.isSessionSupported('immersive-vr');
    return {
      checked: true,
      apiAvailable: true,
      isSecureContext: true,
      immersiveVrSupported: supported,
      summary: supported ? 'WebXR API ready (headset unverified)' : 'WebXR API present (no VR runtime)',
      detail: supported
        ? 'Browser reports immersive-vr capability; physical headset verification and XR locomotion are scheduled for v0.7.0.'
        : 'navigator.xr is available, but no active immersive-vr headset runtime was detected on this system.',
    };
  } catch {
    return {
      checked: true,
      apiAvailable: true,
      isSecureContext: secure,
      immersiveVrSupported: false,
      summary: 'WebXR probe blocked',
      detail: 'WebXR capability query was denied by browser permissions policy.',
    };
  }
}
