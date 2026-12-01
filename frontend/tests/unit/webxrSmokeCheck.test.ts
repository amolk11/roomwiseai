import { describe, expect, it } from 'vitest';
import { probeWebXRCapability } from '../../src/xr/webxrSmokeCheck';

describe('probeWebXRCapability', () => {
  it('reports unavailable when navigator.xr is absent', async () => {
    const res = await probeWebXRCapability({} as Navigator, true);
    expect(res.apiAvailable).toBe(false);
    expect(res.immersiveVrSupported).toBe(false);
  });

  it('reports secure context requirement when not HTTPS', async () => {
    const fakeNav = {
      xr: { isSessionSupported: async () => true },
    };
    const res = await probeWebXRCapability(fakeNav as never, false);
    expect(res.apiAvailable).toBe(true);
    expect(res.isSecureContext).toBe(false);
    expect(res.immersiveVrSupported).toBe(false);
  });

  it('reports API ready with unverified headset disclaimer when supported', async () => {
    const fakeNav = {
      xr: { isSessionSupported: async () => true },
    };
    const res = await probeWebXRCapability(fakeNav as never, true);
    expect(res.apiAvailable).toBe(true);
    expect(res.immersiveVrSupported).toBe(true);
    expect(res.summary).toContain('unverified');
  });
});
