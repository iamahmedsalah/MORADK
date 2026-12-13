import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isolate, useLocale } from './locale';
import { useReducedMotion } from './motion';
import { useTheme } from './theme';
import { Button } from './ui';

export function OfferSheet({ supplier, children }: { supplier: string; children: ReactNode }) {
  const { t, direction } = useLocale();
  const { styles, colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const trigger = useRef<ComponentRef<typeof View>>(null);
  const heading = useRef<ComponentRef<typeof Text>>(null);
  function restore() {
    if (trigger.current) AccessibilityInfo.sendAccessibilityEvent(trigger.current, 'focus');
  }
  function close() {
    setVisible(false);
    if (Platform.OS !== 'ios') requestAnimationFrame(restore);
  }
  return (
    <>
      <Button
        buttonRef={trigger}
        light
        icon="receipt"
        expanded={visible}
        label={t('reviewBasketOffer')}
        accessibilityLabel={t('reviewBasketOffer') + ' · ' + isolate(supplier)}
        onPress={() => setVisible(true)}
      />
      <Modal
        transparent
        visible={visible}
        animationType={reduced ? 'none' : 'slide'}
        onRequestClose={close}
        onDismiss={restore}
        onShow={() => {
          if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
        }}
      >
        <View style={[layout.overlay, { paddingTop: insets.top + 12 }]}>
          <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={close} />
          <View
            accessibilityViewIsModal
            onAccessibilityEscape={close}
            style={[
              layout.panel,
              {
                direction,
                backgroundColor: colors.solid,
                paddingBottom: Math.max(16, insets.bottom),
                paddingHorizontal: Math.max(16, insets.left, insets.right),
              },
            ]}
          >
            <View style={styles.screenHeader}>
              <Text
                accessible
                ref={heading}
                accessibilityRole="header"
                style={[styles.sectionHeading, styles.headerTitle]}
              >
                {t('reviewBasketOffer')}
              </Text>
              <Button iconOnly light label={t('hideBasketOffer')} icon="cancel" onPress={close} />
            </View>
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={layout.content}>
              <Text style={styles.sectionHeading}>{isolate(supplier)}</Text>
              {children}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}
const layout = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(5,12,26,0.54)', justifyContent: 'flex-end', alignItems: 'center' },
  panel: {
    maxHeight: '92%',
    maxWidth: 640,
    width: '100%',
    borderTopStartRadius: 28,
    borderTopEndRadius: 28,
    paddingTop: 14,
    gap: 8,
  },
  content: { gap: 12, paddingBottom: 12 },
});
