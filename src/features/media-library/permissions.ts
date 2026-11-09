import { Linking } from 'react-native';
import {
  getPermissionsAsync,
  presentPermissionsPickerAsync,
  requestPermissionsAsync,
} from 'expo-media-library/legacy';

import type { PermissionSnapshot } from '@/types';

export async function readPhotoPermission(): Promise<PermissionSnapshot> {
  const response = await getPermissionsAsync(false, ['photo']);
  return toSnapshot(response.status, response.accessPrivileges, response.canAskAgain);
}

export async function requestPhotoPermission(): Promise<PermissionSnapshot> {
  const response = await requestPermissionsAsync(false, ['photo']);
  return toSnapshot(response.status, response.accessPrivileges, response.canAskAgain);
}

export async function expandLimitedSelection(): Promise<void> {
  await presentPermissionsPickerAsync(['photo']);
}

export async function openSystemSettings(): Promise<void> {
  await Linking.openSettings();
}

function toSnapshot(
  status: string,
  accessPrivileges: 'all' | 'limited' | 'none' | undefined,
  canAskAgain: boolean,
): PermissionSnapshot {
  if (status === 'granted' && accessPrivileges === 'limited') {
    return { access: 'limited', canAskAgain };
  }

  if (status === 'granted') {
    return { access: 'granted', canAskAgain };
  }

  if (status === 'undetermined') {
    return { access: 'undetermined', canAskAgain };
  }

  return { access: 'denied', canAskAgain };
}
