import { Redirect } from 'expo-router';
import type { ComponentType } from 'react';

import { uiPreviewEnabled } from '../../src/ui-preview-gate';

const Preview: ComponentType | null = __DEV__ ? require('../../src/ui-preview').Preview : null;

export default function PreviewRoute() {
  return uiPreviewEnabled && Preview ? <Preview /> : <Redirect href="/" />;
}
