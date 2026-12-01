import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioShell } from '../../src/app/StudioShell';
import { useStudioStore } from '../../src/state/useStudioStore';

vi.mock('../../src/scene/RoomCanvas', () => ({
  RoomCanvas: () => <div data-testid="mock-room-canvas">3D Viewport</div>,
}));

describe('StudioShell v0.2.0 Editor Controls', () => {
  beforeEach(() => {
    localStorage.clear();
    useStudioStore.getState().exitPresentationMode();
    useStudioStore.getState().resetHistoryForTest();
    useStudioStore.getState().resetView();
    useStudioStore.getState().setQualityProfile('balanced');
    useStudioStore.setState({ leftSidebarOpen: true, rightSidebarOpen: true });
  });

  it('switches view modes and updates active state', async () => {
    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().webxrStatus.checked).toBe(true),
    );
    fireEvent.click(screen.getByRole('button', { name: /Top-Down/i }));
    expect(useStudioStore.getState().viewMode).toBe('top-down');

    fireEvent.click(screen.getByRole('button', { name: /Room View/i }));
    expect(useStudioStore.getState().viewMode).toBe('room');
  });

  it('searches, filters, and adds floor furniture from Catalog tab', async () => {
    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().webxrStatus.checked).toBe(true),
    );

    const initialCount = useStudioStore.getState().project.furniture.length;
    fireEvent.click(screen.getByRole('tab', { name: /Catalog/i }));

    // Search for armchair
    const search = screen.getByLabelText(/Search furniture catalog/i);
    fireEvent.change(search, { target: { value: 'armchair' } });
    expect(screen.getByText('Lounge Reading Armchair')).toBeInTheDocument();
    expect(screen.queryByText('Modern Upholstered Queen Bed')).not.toBeInTheDocument();

    // Add to room
    fireEvent.click(screen.getByRole('button', { name: /Add to Room/i }));
    expect(useStudioStore.getState().project.furniture).toHaveLength(initialCount + 1);
    expect(useStudioStore.getState().canUndo).toBe(true);

    // Filter Lighting shows read-only surface/ceiling items without Add buttons
    fireEvent.change(search, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^Lighting$/i }));
    expect(screen.getByText('Stone & Linen Bedside Lamp')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add to Room/i })).not.toBeInTheDocument();
  });

  it('edits numeric transform in inspector, validates out-of-bounds, and supports Undo/Redo', async () => {
    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().webxrStatus.checked).toBe(true),
    );

    fireEvent.click(screen.getByRole('button', { name: /Study Chair/i }));
    const xInput = screen.getByLabelText('Position X (m)') as HTMLInputElement;

    // Invalid out-of-bounds input shows validation feedback without creating Undo entry
    fireEvent.change(xInput, { target: { value: '99' } });
    fireEvent.keyDown(xInput, { key: 'Enter' });
    expect(screen.getAllByText(/Outside room boundary/i).length).toBeGreaterThanOrEqual(1);
    expect(useStudioStore.getState().canUndo).toBe(false);

    // Valid edit commits atomically
    fireEvent.change(xInput, { target: { value: '2.50' } });
    fireEvent.keyDown(xInput, { key: 'Enter' });
    expect(useStudioStore.getState().canUndo).toBe(true);
    expect(
      useStudioStore.getState().project.furniture.find((f) => f.id === 'chair-study-01')
        ?.position[0],
    ).toBeCloseTo(2.5, 2);

    // Escape cancels unsaved draft (re-query because commit remounts keyed inspector)
    const activeYawInput = screen.getByLabelText('Yaw Rotation (deg)') as HTMLInputElement;
    fireEvent.change(activeYawInput, { target: { value: '180' } });
    fireEvent.keyDown(activeYawInput, { key: 'Escape' });
    expect((screen.getByLabelText('Yaw Rotation (deg)') as HTMLInputElement).value).toBe('0');

    // Undo / Redo toolbar buttons
    const undoBtn = screen.getByRole('button', { name: 'Undo' });
    const redoBtn = screen.getByRole('button', { name: 'Redo' });
    expect(undoBtn).toBeEnabled();
    expect(redoBtn).toBeDisabled();

    fireEvent.click(undoBtn);
    expect(
      useStudioStore.getState().project.furniture.find((f) => f.id === 'chair-study-01')
        ?.position[0],
    ).toBeCloseTo(3.26, 2);
    expect(redoBtn).toBeEnabled();

    fireEvent.click(redoBtn);
    expect(
      useStudioStore.getState().project.furniture.find((f) => f.id === 'chair-study-01')
        ?.position[0],
    ).toBeCloseTo(2.5, 2);
  });

  it('duplicates and deletes floor items, toggles snap, and isolates keyboard shortcuts inside inputs', async () => {
    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().webxrStatus.checked).toBe(true),
    );

    const startCount = useStudioStore.getState().project.furniture.length;
    fireEvent.click(screen.getByRole('button', { name: /Study Chair/i }));

    // Typing Ctrl+D / Delete inside input must NOT trigger editor shortcuts
    const xInput = screen.getByLabelText('Position X (m)');
    fireEvent.keyDown(xInput, { key: 'd', ctrlKey: true });
    expect(useStudioStore.getState().project.furniture).toHaveLength(startCount);

    // Duplicate via inspector button
    fireEvent.click(screen.getByRole('button', { name: /Duplicate/i }));
    expect(useStudioStore.getState().project.furniture).toHaveLength(startCount + 1);

    // Delete via inspector button
    fireEvent.click(screen.getByRole('button', { name: /Delete/i }));
    expect(useStudioStore.getState().project.furniture).toHaveLength(startCount);

    // Snap toggle
    const snapBtn = screen.getByRole('button', { name: /Snap/i });
    fireEvent.click(snapBtn);
    expect(useStudioStore.getState().snapEnabled).toBe(false);
  });

  it('communicates placement restriction for surface/wall/ceiling items and confirms Restore Default Room', async () => {
    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().webxrStatus.checked).toBe(true),
    );

    // Selecting surface-mounted lamp shows restriction notice and disables Duplicate/Delete
    fireEvent.click(screen.getByRole('button', { name: /Bedside Lamp \(South\)/i }));
    expect(screen.getByText(/SURFACE-Mounted Restriction/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Duplicate/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Delete/i })).toBeDisabled();

    // Add an item so room differs from default, then Restore Default Room
    fireEvent.click(screen.getByRole('tab', { name: /Catalog/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /Add to Room/i })[0]!);
    const modifiedCount = useStudioStore.getState().project.furniture.length;

    fireEvent.click(screen.getByRole('tab', { name: /Inventory/i }));
    fireEvent.click(screen.getByRole('button', { name: /Restore Default Room/i }));
    fireEvent.click(screen.getByRole('button', { name: /Restore Default$/i }));
    expect(useStudioStore.getState().project.furniture).toHaveLength(modifiedCount - 1);

    // Undo restores modified room
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(useStudioStore.getState().project.furniture).toHaveLength(modifiedCount);
  });

  it('updates quality profile, collapses sidebars, and enters/exits presentation mode', async () => {
    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().webxrStatus.checked).toBe(true),
    );
    const select = screen.getByLabelText(/Graphics Quality Profile/i);
    fireEvent.change(select, { target: { value: 'high' } });
    expect(useStudioStore.getState().qualityProfile).toBe('high');

    fireEvent.click(screen.getByLabelText(/Collapse room inventory panel/i));
    expect(useStudioStore.getState().leftSidebarOpen).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: /Present/i }));
    expect(useStudioStore.getState().isPresentationMode).toBe(true);
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Exit Presentation/i }));
    expect(useStudioStore.getState().isPresentationMode).toBe(false);
    expect(screen.getByRole('banner')).toBeInTheDocument();
  });

  it('protects unsupported future-schema localStorage payloads from overwrite on edits', async () => {
    const futureRaw = JSON.stringify({
      schemaVersion: '2.0.0',
      id: 'future-room',
      name: 'Future Room',
    });
    window.localStorage.setItem('roomwise-ai:project:v1', futureRaw);

    render(<StudioShell />);
    await waitFor(() =>
      expect(useStudioStore.getState().autosaveProtected).toBe(true),
    );

    // Trigger an in-session edit
    fireEvent.click(screen.getByRole('tab', { name: /Catalog/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /Add to Room/i })[0]!);
    useStudioStore.getState().flushPendingSave();

    // Future schema payload must still be preserved verbatim
    expect(window.localStorage.getItem('roomwise-ai:project:v1')).toBe(futureRaw);
  });
});
