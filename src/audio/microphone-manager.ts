/**
 * Microphone Manager
 * Handles audio device enumeration, permission requests, and AudioContext management
 * for the channel-based speaker detection pipeline.
 */
export interface MicrophoneDevice {
  deviceId: string;
  kind: 'audioinput' | 'audiooutput';
  label: string;
}

export enum MicState {
  Idle = 'idle',
  Starting = 'starting',
  Active = 'active',
  Stopping = 'stopping',
  Error = 'error',
}

/**
 * Options passed to startTracking()
 */
export interface StartTrackingOptions {
  deviceId: string;
  onLevelsUpdate: (levels: [number, number]) => void;
  onStateUpdate: (state: 'host' | 'guest' | 'silence') => void;
  onError: (error: string) => void;
}

/**
 * Tracking status returned to UI
 */
export interface TrackingStatus {
  state: 'host' | 'guest' | 'silence';
  levels: [number, number]; // [hostLevel, guestLevel], 0 to 1
  micState: MicState;
  deviceLabel: string;
  error?: string;
}

/**
 * Default tracking status
 */
export const createDefaultTrackingStatus = (
  deviceLabel: string
): TrackingStatus => ({
  state: 'silence',
  levels: [0, 0],
  micState: MicState.Idle,
  deviceLabel,
});

/**
 * Enumerates all available audio-input devices.
 * Returns devices with labels - note that labels may be empty until
 * permission is granted, so we refresh after permission.
 */
export async function listMicrophones(): Promise<MicrophoneDevice[]> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d) => ({
        deviceId: d.deviceId,
        kind: 'audioinput' as const,
        label: d.label || 'Unnamed Microphone',
      }));
  } catch (err) {
    console.error('Error enumerating microphones:', err);
    return [];
  }
}