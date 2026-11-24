import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { setPendingImage } from "../lib/pendingImage";
import { SERIF } from "./components/OnboardingShared";

// ---------- Theme ----------

const C = {
  bg: "#0E1312",
  pill: "#1B2120",
  button: "#252B2A",
  copper: "#CC8B5C",
  copperDark: "#94602F",
  white: "#F4F1EC",
  muted: "#9BA3A0",
  shutter: "#ECE7E0",
  dialog: "#F6F4EF",
  dialogButton: "#EBE4DA",
};

type Side = "front" | "back";

type Shot = {
  uri: string;
  base64: string | null;
  mimeType: string;
};

const MAX_EDGE = 1024;

const HELP_ROWS: { icon: keyof typeof Ionicons.glyphMap; text: string }[] = [
  { icon: "camera-outline", text: "Shutter: photograph the front" },
  { icon: "sync-outline", text: "Flip the coin, capture the back" },
  { icon: "image-outline", text: "Gallery: pick from phone photos" },
  { icon: "bulb-outline", text: "Bright light, coin flat, no glare" },
  { icon: "flash-outline", text: "Flash: torch on or off" },
];

// The preview is a square "cover" crop of the camera stream, so the photo is
// cropped to the same centered square before it goes to the analysis step.
async function toSquareShot(
  uri: string,
  width: number,
  height: number,
): Promise<Shot> {
  try {
    const edge = Math.min(width, height);
    const actions: ImageManipulator.Action[] = [
      {
        crop: {
          originX: Math.round((width - edge) / 2),
          originY: Math.round((height - edge) / 2),
          width: edge,
          height: edge,
        },
      },
    ];
    if (edge > MAX_EDGE) actions.push({ resize: { width: MAX_EDGE } });

    const out = await ImageManipulator.manipulateAsync(uri, actions, {
      compress: 0.7,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    return { uri: out.uri, base64: out.base64 ?? null, mimeType: "image/jpeg" };
  } catch {
    // Fall back to the uncropped photo rather than losing the capture.
    return { uri, base64: null, mimeType: "image/jpeg" };
  }
}

// ---------- Screen ----------

export default function ScanScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const cameraRef = useRef<CameraView>(null);

  const [permission, requestPermission, getPermission] =
    useCameraPermissions();

  const [side, setSide] = useState<Side>("front");
  const [front, setFront] = useState<Shot | null>(null);
  const [back, setBack] = useState<Shot | null>(null);
  const [flashOn, setFlashOn] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [helpVisible, setHelpVisible] = useState(false);

  const askedRef = useRef(false);
  const prevGrantedRef = useRef<boolean | null>(null);

  const frameSize = Math.min(width - 64, 330);
  const needsPermission = permission !== null && !permission.granted;

  // Ask for camera access once, right when the screen opens. This is the
  // system's own prompt, so the user only ever sees one permission dialog.
  useEffect(() => {
    if (!permission || permission.granted || askedRef.current) return;
    if (!permission.canAskAgain) return;
    askedRef.current = true;
    void requestPermission();
  }, [permission, requestPermission]);

  // Show "How scanning works" right after access is granted (not on later
  // visits where access was already given).
  useEffect(() => {
    if (permission === null) return;
    if (prevGrantedRef.current === false && permission.granted) {
      setHelpVisible(true);
    }
    prevGrantedRef.current = permission.granted;
  }, [permission]);

  // Pick up a permission change made in system settings.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void getPermission();
    });
    return () => sub.remove();
  }, [getPermission]);

  const finish = (frontShot: Shot, backShot: Shot | null) => {
    setPendingImage({
      uri: frontShot.uri,
      base64: frontShot.base64,
      mimeType: frontShot.mimeType,
      backUri: backShot?.uri ?? null,
      backBase64: backShot?.base64 ?? null,
      backMimeType: backShot?.mimeType ?? null,
    });
    router.replace("/scan-result");
  };

  // Called whenever a photo (camera or gallery) is available for the active side.
  const commitShot = (shot: Shot) => {
    if (side === "front") {
      if (back) {
        finish(shot, back);
      } else {
        setFront(shot);
        setSide("back");
      }
    } else if (front) {
      finish(front, shot);
    }
  };

  const takePhoto = async () => {
    if (busy || !cameraReady || !cameraRef.current) return;
    setBusy(true);
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
      const shot = await toSquareShot(photo.uri, photo.width, photo.height);
      commitShot(shot);
    } catch {
      Alert.alert("Couldn't take photo", "Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const pickFromGallery = async () => {
    if (busy) return;
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Photo library permission needed",
        "Please enable photo library access in your device settings to upload a coin image.",
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
      base64: true,
    });

    if (!result.canceled && result.assets?.length) {
      const asset = result.assets[0];
      commitShot({
        uri: asset.uri,
        base64: asset.base64 ?? null,
        mimeType: asset.mimeType ?? "image/jpeg",
      });
    }
  };

  const onAllowCamera = async () => {
    if (permission && !permission.canAskAgain) {
      // The system won't show its prompt again, so send them to settings.
      Linking.openSettings().catch(() => {});
      return;
    }
    await requestPermission();
  };

  const isFront = side === "front";

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.roundButton}
            activeOpacity={0.8}
            onPress={() => router.back()}
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={22} color={C.white} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Scan coin</Text>
          <TouchableOpacity
            style={styles.roundButton}
            activeOpacity={0.8}
            onPress={() => setHelpVisible(true)}
            accessibilityLabel="Help"
          >
            <Ionicons name="help" size={22} color={C.white} />
          </TouchableOpacity>
        </View>

        {/* Front / Back tabs */}
        <View style={styles.stepsPill}>
          <TouchableOpacity
            style={styles.step}
            activeOpacity={0.8}
            onPress={() => setSide("front")}
          >
            <View
              style={[
                styles.stepCircle,
                (isFront || front) && styles.stepCircleActive,
              ]}
            >
              {front && !isFront ? (
                <Ionicons name="checkmark" size={16} color="#FFFFFF" />
              ) : (
                <Text style={styles.stepNumber}>1</Text>
              )}
            </View>
            <Text style={[styles.stepLabel, !isFront && styles.stepLabelDim]}>
              Front
            </Text>
          </TouchableOpacity>

          <View style={styles.stepConnector} />

          <TouchableOpacity
            style={styles.step}
            activeOpacity={0.8}
            disabled={!front}
            onPress={() => setSide("back")}
          >
            <View
              style={[styles.stepCircle, !isFront && styles.stepCircleActive]}
            >
              {back && isFront ? (
                <Ionicons name="checkmark" size={16} color="#FFFFFF" />
              ) : (
                <Text style={styles.stepNumber}>2</Text>
              )}
            </View>
            <Text style={[styles.stepLabel, isFront && styles.stepLabelDim]}>
              Back <Text style={styles.stepOptional}>(optional)</Text>
            </Text>
          </TouchableOpacity>
        </View>

        {/* Viewfinder */}
        <View style={styles.viewfinderArea}>
          <View
            style={[styles.frame, { width: frameSize, height: frameSize }]}
          >
            {permission?.granted ? (
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing="back"
                mode="picture"
                enableTorch={flashOn}
                onCameraReady={() => setCameraReady(true)}
              />
            ) : (
              <View style={styles.cameraPlaceholder}>
                <Ionicons name="camera-outline" size={40} color="#3A4442" />
                {needsPermission && (
                  <>
                    <Text style={styles.placeholderText}>
                      Camera access is off
                    </Text>
                    <TouchableOpacity
                      style={styles.placeholderButton}
                      activeOpacity={0.85}
                      onPress={onAllowCamera}
                    >
                      <Text style={styles.placeholderButtonText}>
                        {permission?.canAskAgain
                          ? "Allow camera"
                          : "Open settings"}
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}

            {/* Coin guide */}
            <View
              pointerEvents="none"
              style={[
                styles.guideCircle,
                {
                  width: frameSize * 0.82,
                  height: frameSize * 0.82,
                  borderRadius: (frameSize * 0.82) / 2,
                },
              ]}
            />

            {/* Corner brackets */}
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <View style={[styles.bracket, styles.bracketTL]} />
              <View style={[styles.bracket, styles.bracketTR]} />
              <View style={[styles.bracket, styles.bracketBL]} />
              <View style={[styles.bracket, styles.bracketBR]} />
            </View>

            {busy && (
              <View style={styles.busyOverlay}>
                <ActivityIndicator size="large" color={C.white} />
              </View>
            )}
          </View>
        </View>

        {/* Instruction */}
        <View style={styles.hintWrap}>
          <View style={styles.hintPill}>
            <Text style={styles.hintText}>
              Place the {isFront ? "FRONT" : "BACK"} side in the frame
            </Text>
          </View>

          {front ? (
            <TouchableOpacity
              style={styles.skipButton}
              activeOpacity={0.8}
              onPress={() => finish(front, back)}
            >
              <Text style={styles.skipText}>
                {back ? "Identify coin" : "Skip back side & identify"}
              </Text>
              <Ionicons name="arrow-forward" size={14} color={C.copper} />
            </TouchableOpacity>
          ) : (
            <View style={styles.skipSpacer} />
          )}
        </View>

        {/* Controls */}
        <View style={styles.controls}>
          <View style={styles.controlColumn}>
            <TouchableOpacity
              style={styles.squareButton}
              activeOpacity={0.8}
              onPress={pickFromGallery}
              accessibilityLabel="Choose from gallery"
            >
              <Ionicons name="image-outline" size={22} color={C.white} />
            </TouchableOpacity>
            <Text style={styles.controlLabel}>Gallery</Text>
          </View>

          <TouchableOpacity
            style={[
              styles.shutterOuter,
              (busy || !cameraReady || !permission?.granted) &&
                styles.shutterDisabled,
            ]}
            activeOpacity={0.85}
            onPress={takePhoto}
            disabled={busy || !cameraReady || !permission?.granted}
            accessibilityLabel="Take photo"
          >
            <View style={styles.shutterInner} />
          </TouchableOpacity>

          <View style={styles.controlColumn}>
            <TouchableOpacity
              style={styles.squareButton}
              activeOpacity={0.8}
              onPress={() => setFlashOn((on) => !on)}
              accessibilityLabel="Toggle flash"
            >
              <Ionicons
                name={flashOn ? "flash" : "flash-outline"}
                size={22}
                color={flashOn ? C.copper : C.white}
              />
            </TouchableOpacity>
            <Text style={styles.controlLabel}>
              {flashOn ? "Flash on" : "Flash off"}
            </Text>
          </View>
        </View>
      </SafeAreaView>

      {/* How scanning works */}
      <Modal
        visible={helpVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setHelpVisible(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setHelpVisible(false)}
          />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>How scanning works</Text>

            {HELP_ROWS.map((row) => (
              <View key={row.text} style={styles.sheetRow}>
                <View style={styles.sheetIconTile}>
                  <Ionicons name={row.icon} size={20} color={C.copperDark} />
                </View>
                <Text style={styles.sheetRowText}>{row.text}</Text>
              </View>
            ))}

            <TouchableOpacity
              style={styles.gotItButton}
              activeOpacity={0.85}
              onPress={() => setHelpVisible(false)}
            >
              <Text style={styles.gotItText}>Got it</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ---------- Styles ----------

const BRACKET = 34;
const BRACKET_INSET = 10;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: C.bg,
  },
  safe: {
    flex: 1,
  },

  // Header
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  roundButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.button,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: "700",
    color: C.white,
  },

  // Steps
  stepsPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: C.pill,
    borderRadius: 22,
    paddingVertical: 9,
    paddingHorizontal: 14,
    marginTop: 18,
  },
  step: {
    flexDirection: "row",
    alignItems: "center",
  },
  stepCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: "#C8C4BD",
    alignItems: "center",
    justifyContent: "center",
  },
  stepCircleActive: {
    backgroundColor: C.copper,
    borderColor: C.copper,
  },
  stepNumber: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  stepLabel: {
    fontFamily: SERIF,
    fontSize: 15,
    fontWeight: "700",
    color: C.white,
    marginLeft: 8,
  },
  stepLabelDim: {
    color: C.muted,
  },
  stepOptional: {
    fontSize: 12,
    fontWeight: "400",
    color: C.muted,
  },
  stepConnector: {
    width: 34,
    marginHorizontal: 10,
    borderTopWidth: 1.5,
    borderStyle: "dotted",
    borderColor: "#5B6461",
  },

  // Viewfinder
  viewfinderArea: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  frame: {
    borderRadius: 26,
    overflow: "hidden",
    backgroundColor: "#151B1A",
    alignItems: "center",
    justifyContent: "center",
  },
  cameraPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  guideCircle: {
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.55)",
  },
  bracket: {
    position: "absolute",
    width: BRACKET,
    height: BRACKET,
    borderColor: C.white,
  },
  bracketTL: {
    top: BRACKET_INSET,
    left: BRACKET_INSET,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 10,
  },
  bracketTR: {
    top: BRACKET_INSET,
    right: BRACKET_INSET,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 10,
  },
  bracketBL: {
    bottom: BRACKET_INSET,
    left: BRACKET_INSET,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 10,
  },
  bracketBR: {
    bottom: BRACKET_INSET,
    right: BRACKET_INSET,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 10,
  },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },

  // Instruction
  hintWrap: {
    alignItems: "center",
    paddingHorizontal: 20,
  },
  hintPill: {
    backgroundColor: "#0A0E0D",
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 24,
  },
  hintText: {
    fontFamily: SERIF,
    fontSize: 15,
    fontWeight: "700",
    color: C.white,
  },
  skipButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 36,
    marginTop: 10,
  },
  skipText: {
    fontSize: 13,
    fontWeight: "600",
    color: C.copper,
  },
  skipSpacer: {
    height: 36,
    marginTop: 10,
  },

  // Controls
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 32,
    paddingTop: 14,
    paddingBottom: 18,
  },
  controlColumn: {
    width: 72,
    alignItems: "center",
  },
  squareButton: {
    width: 54,
    height: 54,
    borderRadius: 16,
    backgroundColor: C.button,
    alignItems: "center",
    justifyContent: "center",
  },
  controlLabel: {
    fontFamily: SERIF,
    fontSize: 12,
    color: C.muted,
    marginTop: 8,
  },
  shutterOuter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: C.copper,
    alignItems: "center",
    justifyContent: "center",
  },
  shutterInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: C.shutter,
  },
  shutterDisabled: {
    opacity: 0.5,
  },

  // Camera access off
  placeholderText: {
    fontFamily: SERIF,
    fontSize: 14,
    color: C.muted,
    marginTop: 12,
  },
  placeholderButton: {
    backgroundColor: C.copper,
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 20,
    marginTop: 14,
  },
  placeholderButtonText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: "#22201C",
  },

  // How scanning works sheet
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: "#F1ECE4",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 28,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#CFC6BA",
    marginBottom: 18,
  },
  sheetTitle: {
    fontFamily: SERIF,
    fontSize: 21,
    fontWeight: "700",
    color: "#22201C",
    marginBottom: 14,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 7,
  },
  sheetIconTile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#E7DFD3",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  sheetRowText: {
    flex: 1,
    fontFamily: SERIF,
    fontSize: 15,
    color: "#22201C",
  },
  gotItButton: {
    backgroundColor: "#91603A",
    borderRadius: 24,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 18,
  },
  gotItText: {
    fontFamily: SERIF,
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
});