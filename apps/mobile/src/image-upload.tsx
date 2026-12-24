import { expectData, type OrganizationMediaItem, type OrganizationMediaKind } from '@moradk/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from './icons';
import { useLocale } from './locale';
import { Result } from './screens';
import { session } from './session';
import { Glass, useTheme } from './theme';
import { Button, Copy, InfoBadge, Loading, Problem } from './ui';

function resolveMime(asset: ImagePicker.ImagePickerAsset): OrganizationMediaItem['contentType'] {
  const mime = asset.mimeType?.toLowerCase();
  if (mime === 'image/png') return 'image/png';
  if (mime === 'image/webp') return 'image/webp';
  return 'image/jpeg';
}

export function MediaUploadSection({
  title,
  kind = 'document',
  max = 5,
  disabled = false,
}: {
  title?: string;
  kind?: OrganizationMediaKind;
  max?: number;
  disabled?: boolean;
}) {
  const { t, direction, number } = useLocale();
  const { colors, styles } = useTheme();
  const client = useQueryClient();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<unknown>();

  const queryKey = ['organization-media', kind] as const;
  const media = useQuery({
    queryKey,
    queryFn: async ({ signal }) =>
      expectData(await session.api.GET('/organizations/current/media', { signal, params: { query: { kind } } })),
  });
  const images = media.data?.items ?? [];
  const canAdd = !disabled && !busy && images.length < max;

  async function pick(source: 'camera' | 'gallery') {
    setPermissionDenied(false);
    setProblem(undefined);
    const permission =
      source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setPermissionDenied(true);
      return;
    }
    const options: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.72,
      allowsEditing: true,
      aspect: [1, 1],
    };
    const result =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    setPickerOpen(false);
    if (result.canceled || !result.assets.length) return;

    setBusy(true);
    try {
      const asset = result.assets[0];
      const response = await fetch(asset.uri);
      const bytes = await response.arrayBuffer();
      await session.uploadOrganizationMedia(bytes, resolveMime(asset), kind);
      await client.invalidateQueries({ queryKey });
    } catch (error) {
      setProblem(error);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (busy || disabled) return;
    setBusy(true);
    setProblem(undefined);
    try {
      expectData(
        await session.api.DELETE('/organizations/current/media/{id}', {
          params: { path: { id } },
        }),
      );
      await client.invalidateQueries({ queryKey });
    } catch (error) {
      setProblem(error);
    } finally {
      setBusy(false);
    }
  }

  async function makePrimary(item: OrganizationMediaItem) {
    if (busy || disabled || item.isPrimary) return;
    setBusy(true);
    setProblem(undefined);
    try {
      expectData(
        await session.api.PUT('/organizations/current/media/{id}/primary', {
          params: { path: { id: item.id } },
        }),
      );
      await client.invalidateQueries({ queryKey });
    } catch (error) {
      setProblem(error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Glass style={[styles.card, { gap: 10 }]}>
      <View style={styles.spread}>
        <View style={[styles.row, { gap: 6 }]}>
          <AppIcon name="gallery" size={18} color={colors.primary} />
          <Copy strong>{title ?? t('mediaUploadTitle')}</Copy>
        </View>
        <Text style={[styles.strong, styles.muted, { fontSize: 12, fontVariant: ['tabular-nums'] }]}>
          {t('mediaCount', { count: number(images.length), max: number(max) })}
        </Text>
      </View>

      <Result result={media} cached={!!media.data}>
        <View style={[layout.grid, { direction }]}>
          {canAdd && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('mediaAddPhoto')}
              onPress={() => setPickerOpen(!pickerOpen)}
              style={({ pressed }) => [
                layout.slot,
                layout.addSlot,
                { backgroundColor: colors.selected, borderColor: colors.primary },
                pressed && { opacity: 0.82 },
              ]}
            >
              <AppIcon name="gallery" size={22} color={colors.primary} />
              <Text style={[styles.strong, { fontSize: 11, color: colors.primary }]}>{t('mediaAddPhoto')}</Text>
            </Pressable>
          )}

          {images.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={item.isPrimary ? t('mediaPrimary') : t('mediaUploadTitle')}
              disabled={disabled || busy}
              onPress={() => void makePrimary(item)}
              style={[layout.slot, { borderColor: item.isPrimary ? colors.primary : colors.hairline, borderWidth: 1 }]}
            >
              <Image source={{ uri: item.dataUrl }} style={layout.thumb} resizeMode="cover" />
              {item.isPrimary && (
                <View style={[layout.primaryBadge, { backgroundColor: colors.primary }]}>
                  <Text style={[styles.strong, { fontSize: 10, color: colors.onPrimary }]}>{t('mediaPrimary')}</Text>
                </View>
              )}
              {!disabled && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('mediaRemovePhoto')}
                  disabled={busy}
                  onPress={() => void remove(item.id)}
                  style={layout.removeBtn}
                >
                  <AppIcon name="cancel" size={13} color="#FFFFFF" />
                </Pressable>
              )}
            </Pressable>
          ))}
        </View>
      </Result>

      {pickerOpen && canAdd && (
        <View style={[styles.row, { flexWrap: 'nowrap' }]}>
          <View style={{ flex: 1 }}>
            <Button icon="camera" light label={t('mediaCamera')} onPress={() => void pick('camera')} />
          </View>
          <View style={{ flex: 1 }}>
            <Button icon="gallery" label={t('mediaGallery')} onPress={() => void pick('gallery')} />
          </View>
        </View>
      )}

      {busy && <Loading label={t('working')} />}
      {permissionDenied && <InfoBadge icon="warning" tone="warning" label={t('mediaPermissionDenied')} />}
      {problem !== undefined && <Problem error={problem} />}
    </Glass>
  );
}

const layout = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slot: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: 16,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  addSlot: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    gap: 4,
    padding: 6,
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  primaryBadge: {
    position: 'absolute',
    bottom: 6,
    start: 6,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
  },
  removeBtn: {
    position: 'absolute',
    top: 6,
    end: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
