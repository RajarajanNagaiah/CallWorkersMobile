import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, View } from "react-native";
import { tr } from "../i18n";

/** Same colour as the native splash (app.config.ts → expo-splash-screen) so the hand-over is invisible. */
export const SPLASH_BACKGROUND = "#FFFFFF";
const MIN_VISIBLE_MS = 1800;

/**
 * Brand intro shown over the app while it starts (like Uber / Ola): the MaasilV mark pops in, pulses twice with a
 * ripple ring, the name and tagline fade in, then everything fades into the app once `ready` is true.
 */
export function AnimatedSplash({ ready }: { ready: boolean }) {
  const [gone, setGone] = useState(false);
  const [introDone, setIntroDone] = useState(false);

  const [markScale] = useState(() => new Animated.Value(0.6));
  const [markOpacity] = useState(() => new Animated.Value(0));
  const [ring] = useState(() => new Animated.Value(0));
  const [words] = useState(() => new Animated.Value(0));
  const [screen] = useState(() => new Animated.Value(1));

  useEffect(() => {
    let cancelled = false;
    const started = Date.now();
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      const pulse = Animated.sequence([
        Animated.parallel([
          Animated.timing(markScale, { toValue: 1.1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(markOpacity, { toValue: 0.6, duration: 260, useNativeDriver: true })
        ]),
        Animated.parallel([
          Animated.timing(markScale, { toValue: 1, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          Animated.timing(markOpacity, { toValue: 1, duration: 260, useNativeDriver: true })
        ])
      ]);
      const intro = reduce
        ? Animated.parallel([
            Animated.timing(markOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
            Animated.timing(markScale, { toValue: 1, duration: 0, useNativeDriver: true }),
            Animated.timing(words, { toValue: 1, duration: 200, useNativeDriver: true })
          ])
        : Animated.sequence([
            Animated.parallel([
              Animated.spring(markScale, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }),
              Animated.timing(markOpacity, { toValue: 1, duration: 220, useNativeDriver: true })
            ]),
            Animated.parallel([
              Animated.loop(pulse, { iterations: 2 }),
              Animated.loop(
                Animated.sequence([
                  Animated.timing(ring, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
                  Animated.timing(ring, { toValue: 0, duration: 0, useNativeDriver: true })
                ]),
                { iterations: 2 }
              ),
              Animated.timing(words, { toValue: 1, duration: 500, delay: 300, useNativeDriver: true })
            ])
          ]);
      intro.start(() => {
        const wait = Math.max(0, MIN_VISIBLE_MS - (Date.now() - started));
        setTimeout(() => !cancelled && setIntroDone(true), wait);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [markOpacity, markScale, ring, words]);

  // Fade out into the app once both the intro and the app are ready.
  useEffect(() => {
    if (!ready || !introDone) return;
    Animated.timing(screen, { toValue: 0, duration: 320, useNativeDriver: true }).start(() => setGone(true));
  }, [ready, introDone, screen]);

  if (gone) return null;

  const ringScale = ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.6] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.45, 0] });
  const wordsY = words.interpolate({ inputRange: [0, 1], outputRange: [16, 0] });

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, { opacity: screen }]}
      pointerEvents={introDone && ready ? "none" : "auto"}
      // The JS splash is on screen → the native splash (same picture) can go.
      onLayout={() => SplashScreen.hide()}
      accessible
      accessibilityLabel={tr("MaasilV. One Tap. Right Worker.")}
    >
      <View style={styles.markBox}>
        <Animated.View style={[styles.ring, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]} />
        <Animated.Image
          source={require("../../assets/splash-icon.png")}
          style={[styles.mark, { opacity: markOpacity, transform: [{ scale: markScale }] }]}
          resizeMode="contain"
        />
      </View>
      <Animated.View style={{ opacity: words, transform: [{ translateY: wordsY }], alignItems: "center" }}>
        <Image source={require("../../assets/splash-wordmark.png")} style={styles.wordmark} resizeMode="contain" />
        <Image source={require("../../assets/splash-tagline.png")} style={styles.tagline} resizeMode="contain" />
      </Animated.View>
    </Animated.View>
  );
}

// Keeps the native splash up until the JS splash has drawn its first frame (called once, at import).
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const MARK = 220;
const styles = StyleSheet.create({
  root: { backgroundColor: SPLASH_BACKGROUND, alignItems: "center", justifyContent: "center", zIndex: 1000, elevation: 1000 },
  markBox: { width: MARK * 1.7, height: MARK * 1.55, alignItems: "center", justifyContent: "center" },
  mark: { width: MARK, height: MARK },
  ring: {
    position: "absolute",
    width: MARK * 1.05,
    height: MARK * 1.05,
    borderRadius: MARK,
    borderWidth: 6,
    borderColor: "#FF8A3D"
  },
  // splash-wordmark.png / splash-tagline.png keep the logo's exact font and colours (aspect ratios of the PNGs)
  wordmark: { width: 240, height: 240 * 0.2023 },
  tagline: { width: 220, height: 220 * 0.0795, marginTop: 10 }
});
