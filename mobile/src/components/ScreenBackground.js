import React from 'react';
import { View, ScrollView, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme';
import { Brush, Dots, Paw, Bone } from './Doodles';

// Cream page with a sage brush stroke, green leaf dots and outline doodles.
//
// - `header`: a <ScreenHeader /> dark band shown at the top.
// - `scroll`: wraps the page in a ScrollView so the header band scrolls away with the content.
//   `contentStyle` styles the column under the header, `refreshControl` enables pull-to-refresh.
// - `keyboardAware`: wraps the scrolling form in KeyboardAvoidingView so controls remain reachable when typing.
// - `style` applies to the body area (used to centre short, non-scrolling screens).
export default function ScreenBackground({
  header,
  scroll = false,
  keyboardAware = false,
  contentStyle,
  refreshControl,
  style,
  children,
}) {
  const insets = useSafeAreaInsets();

  const scrollNode = (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={{ flexGrow: 1, paddingBottom: Math.max(insets.bottom, 12) }}
      refreshControl={refreshControl}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      showsVerticalScrollIndicator={false}
    >
      {header}
      <View style={contentStyle}>{children}</View>
    </ScrollView>
  );

  return (
    <View style={styles.root}>
      {!scroll && header}
      <View style={[styles.body, style]}>
        {header ? (
          <Brush style={styles.brushBottomLeft} />
        ) : (
          <>
            <Brush style={styles.brushTopLeft} />
            <Dots color={colors.forest} style={styles.dotsTopRight} />
            <Paw size={58} color={colors.doodleLight} style={styles.pawBottomLeft} />
            <Bone length={96} color={colors.doodleLight} bg={colors.cream} style={styles.boneRight} />
          </>
        )}

        {scroll ? (
          keyboardAware ? (
            <KeyboardAvoidingView
              style={styles.scroll}
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            >
              {scrollNode}
            </KeyboardAvoidingView>
          ) : (
            scrollNode
          )
        ) : (
          children
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.cream,
  },
  body: {
    flex: 1,
    overflow: 'hidden',
  },
  scroll: {
    flex: 1,
  },
  brushBottomLeft: {
    position: 'absolute',
    left: -190,
    bottom: -170,
  },
  brushTopLeft: {
    position: 'absolute',
    left: -150,
    top: -140,
  },
  dotsTopRight: {
    position: 'absolute',
    top: 60,
    right: 10,
  },
  pawBottomLeft: {
    position: 'absolute',
    left: 26,
    bottom: 44,
  },
  boneRight: {
    position: 'absolute',
    right: 18,
    bottom: 150,
    transform: [{ rotate: '-28deg' }],
  },
});
