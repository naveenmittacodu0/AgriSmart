import { File, FileMode } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import { leafHeaderBytes, prepareLeafUpload, validateLeafSize } from './leaf-image';
import type { LeafImage, LeafImageError } from './leaf-image';

type SelectionError = LeafImageError | 'scanCameraDenied' | 'scanCameraSettings' | 'scanPickerFailed';

export type LeafSelection = { image: LeafImage } | { error: SelectionError } | null;

const photoOptions: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: false,
  quality: 1,
};

async function readSelection(result: ImagePicker.ImagePickerResult): Promise<LeafSelection> {
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset?.uri) return { error: 'scanInvalidImage' };

  try {
    const blob = asset.file;
    const file = blob ? null : new File(asset.uri);
    const size = blob?.size ?? file?.size ?? 0;
    const error = validateLeafSize(size, asset.width, asset.height);
    if (error) return { error };

    const metadata = { uri: asset.uri, fileName: asset.fileName, width: asset.width, height: asset.height };
    if (blob) {
      const prefix = await blob.slice(0, leafHeaderBytes).arrayBuffer();
      return prepareLeafUpload({ ...metadata, blob }, size, new Uint8Array(prefix));
    }

    if (!file) return { error: 'scanInvalidImage' };
    const handle = file.open(FileMode.ReadOnly);
    try {
      return prepareLeafUpload({ ...metadata, readBytes: () => file.bytes() }, size, await handle.readBytes(leafHeaderBytes));
    } finally {
      handle.close();
    }
  } catch {
    return { error: 'scanInvalidImage' };
  }
}

export async function selectLeaf(source: 'camera' | 'gallery'): Promise<LeafSelection> {
  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        return { error: permission.canAskAgain ? 'scanCameraDenied' : 'scanCameraSettings' };
      }
      return await readSelection(await ImagePicker.launchCameraAsync(photoOptions));
    }

    // The system photo picker grants access to the chosen photo only.
    return await readSelection(await ImagePicker.launchImageLibraryAsync(photoOptions));
  } catch {
    return { error: 'scanPickerFailed' };
  }
}

export async function recoverLeafSelection(): Promise<LeafSelection> {
  try {
    const result = await ImagePicker.getPendingResultAsync();
    if (!result) return null;
    return 'code' in result ? { error: 'scanPickerFailed' } : await readSelection(result);
  } catch {
    return { error: 'scanPickerFailed' };
  }
}
