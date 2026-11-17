import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { Paths } from 'expo-file-system';

export interface DeviceStorage {
  total: number;
  available: number;
}

function read(): DeviceStorage | null {
  try {
    const total = Paths.totalDiskSpace;
    const available = Paths.availableDiskSpace;
    if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(available)) {
      return null;
    }
    return { total, available };
  } catch {
    return null;
  }
}

/** Whole-device disk figures reported by the OS. These include apps and system data, not just media. */
export function useDeviceStorage(): DeviceStorage | null {
  const [storage, setStorage] = useState<DeviceStorage | null>(() => read());

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setStorage(read());
      }
    });
    return () => subscription.remove();
  }, []);

  return storage;
}
