import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioShell } from '../../src/app/StudioShell';
import { useStudioStore } from '../../src/state/useStudioStore';

vi.mock('../../src/scene/RoomCanvas', () => ({
  RoomCanvas: () => <div data-testid="mock-room-canvas">3D Viewport</div>,
}));

describe('StudioShell UI controls', () => {
  beforeEach(() => {
    useStudioStore.getState().exitPresentationMode();
    useStudioStore.getState().resetView();
    useStudioStore.getState().setQualityProfile('balanced');
  });

  it('switches view modes and updates active state', async () => {
    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().webxrStatus.checked).toBe(true),
    );
    const topDownBtn = screen.getByRole('button', { name: /Top-Down/i });
    fireEvent.click(topDownBtn);
    expect(useStudioStore.getState().viewMode).toBe('top-down');

    const roomBtn = screen.getByRole('button', { name: /Room View/i });
    fireEvent.click(roomBtn);
    expect(useStudioStore.getState().viewMode).toBe('room');
  });

  it('selects furniture from inventory and displays provenance in inspector', async () => {
    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().webxrStatus.checked).toBe(true),
    );
    fireEvent.click(screen.getByRole('button', { name: /Queen Bed/i }));
    expect(useStudioStore.getState().selectedItemId).toBe('bed-queen-01');
    expect(screen.getByText(/Modern Upholstered Queen Bed/i)).toBeInTheDocument();
    expect(screen.getByText(/CC-BY 3.0/i)).toBeInTheDocument();
  });

  it('updates quality profile and collapses sidebars', async () => {
    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().webxrStatus.checked).toBe(true),
    );
    const select = screen.getByLabelText(/Graphics Quality Profile/i);
    fireEvent.change(select, { target: { value: 'high' } });
    expect(useStudioStore.getState().qualityProfile).toBe('high');

    fireEvent.click(screen.getByLabelText(/Collapse room inventory panel/i));
    expect(useStudioStore.getState().leftSidebarOpen).toBe(false);
  });

  it('enters and exits presentation mode restoring sidebars', async () => {
    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().webxrStatus.checked).toBe(true),
    );
    fireEvent.click(screen.getByRole('button', { name: /Present/i }));
    expect(useStudioStore.getState().isPresentationMode).toBe(true);
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Exit Presentation/i }));
    expect(useStudioStore.getState().isPresentationMode).toBe(false);
    expect(screen.getByRole('banner')).toBeInTheDocument();
  });
});
