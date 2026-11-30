import { useAppTheme, createAdaptiveStyles, resolveThemeColor as themeColor } from "../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { COUNTRIES, DEFAULT_COUNTRY } from "../lib/countries";
import {
  CollectorLevel,
  getProfile,
  saveProfile,
  saveProfilePhotoPermanently,
} from "../lib/profile";
import {
  finishOnboarding,
  OB_COLORS,
  SERIF,
} from "./components/OnboardingShared";

const LEVELS: CollectorLevel[] = ["Beginner", "Hobbyist", "Expert"];

const FIELD_BG = "#FAF8F4";
const FIELD_BORDER = "#DDD5C8";
const ERROR_COLOR = "#B3402A";
const USERNAME_REGEX = /^[a-zA-Z0-9._]{3,20}$/;

// ---------- Small building blocks ----------

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.fieldBlock}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

function SheetOption({
  icon,
  label,
  destructive,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  destructive?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.sheetOption} onPress={onPress}>
      <Ionicons
        name={icon}
        size={22}
        color={destructive ? ERROR_COLOR : OB_COLORS.brown}
      />
      <Text
        style={[styles.sheetOptionText, destructive && { color: ERROR_COLOR }]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

// ---------- Screen ----------

export default function OnboardingProfileScreen() {
  const appTheme = useAppTheme();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [level, setLevel] = useState<CollectorLevel>("Beginner");
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  const [nameError, setNameError] = useState<string | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);

  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [countryOpen, setCountryOpen] = useState(false);
  const [countryQuery, setCountryQuery] = useState("");
  const [saving, setSaving] = useState(false);

  // Pre-fill if a profile was already saved (e.g. onboarding is shown again in dev).
  const [savedPhotoUri, setSavedPhotoUri] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    getProfile().then((p) => {
      if (!p || cancelled) return;
      setFullName(p.fullName ?? "");
      setUsername(p.username ?? "");
      setCountry(p.country || DEFAULT_COUNTRY);
      setLevel(p.level ?? "Beginner");
      setPhotoUri(p.photoUri ?? null);
      setSavedPhotoUri(p.photoUri ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredCountries = useMemo(() => {
    const q = countryQuery.trim().toLowerCase();
    return q ? COUNTRIES.filter((c) => c.toLowerCase().includes(q)) : COUNTRIES;
  }, [countryQuery]);

  // ----- Photo -----

  const pickFromCamera = async () => {
    setPhotoSheetOpen(false);
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Camera permission needed",
        "Please enable camera access in your device settings to take a profile photo.",
      );
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!result.canceled && result.assets?.length) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const pickFromGallery = async () => {
    setPhotoSheetOpen(false);
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Photo library permission needed",
        "Please enable photo library access in your device settings to choose a profile photo.",
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (!result.canceled && result.assets?.length) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  // ----- Submit -----

  const handleCreate = async () => {
    if (saving) return;

    const name = fullName.trim();
    const handle = username.trim().replace(/^@+/, "");

    let valid = true;
    if (!name) {
      setNameError("Please enter your name.");
      valid = false;
    } else {
      setNameError(null);
    }
    if (handle && !USERNAME_REGEX.test(handle)) {
      setUsernameError("Use 3–20 letters, numbers, dots or underscores.");
      valid = false;
    } else {
      setUsernameError(null);
    }
    if (!valid) return;

    setSaving(true);
    try {
      let storedPhoto: string | null = null;
      if (photoUri) {
        storedPhoto = await saveProfilePhotoPermanently(photoUri, savedPhotoUri);
      }
      await saveProfile({
        fullName: name,
        username: handle,
        country,
        level,
        photoUri: storedPhoto,
        updatedAt: Date.now(),
      });
      await finishOnboarding(router);
    } catch {
      setSaving(false);
      Alert.alert(
        "Couldn't save profile",
        "Something went wrong while saving your details. Please try again, or skip for now.",
      );
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar barStyle={appTheme.isDark ? "light-content" : "dark-content"} backgroundColor={appTheme.palette.background} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
              hitSlop={8}
              accessibilityLabel="Go back"
            >
              <Ionicons name="chevron-back" size={22} color={OB_COLORS.ink} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Create profile</Text>
          </View>

          <Text style={styles.subtitle}>Set up your collector profile</Text>

          {/* Avatar */}
          <View style={styles.avatarWrap}>
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.avatar}
              onPress={() => setPhotoSheetOpen(true)}
              accessibilityLabel="Add profile photo"
            >
              {photoUri ? (
                <Image source={{ uri: photoUri }} style={styles.avatarImage} />
              ) : (
                <Ionicons
                  name="camera-outline"
                  size={30}
                  color={OB_COLORS.brown}
                />
              )}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setPhotoSheetOpen(true)} hitSlop={8}>
              <Text style={styles.addPhotoText}>
                {photoUri ? "Change photo" : "Add photo"}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Full name */}
          <Field label="Full name" error={nameError}>
            <View style={[styles.inputBox, nameError && styles.inputBoxError]}>
              <Ionicons name="person-outline" size={22} color={themeColor("#7B746A", "color")} />
              <TextInput
                style={styles.input}
                value={fullName}
                onChangeText={(t) => {
                  setFullName(t);
                  if (nameError) setNameError(null);
                }}
                placeholder="Your full name"
                placeholderTextColor={themeColor("#9A9288", "placeholderTextColor")}
                autoCapitalize="words"
                autoCorrect={false}
                maxLength={50}
                returnKeyType="next"
              />
            </View>
          </Field>

          {/* Username */}
          <Field label="Username" error={usernameError}>
            <View
              style={[styles.inputBox, usernameError && styles.inputBoxError]}
            >
              <TextInput
                style={[styles.input, { marginLeft: 4 }]}
                value={username}
                onChangeText={(t) => {
                  setUsername(t);
                  if (usernameError) setUsernameError(null);
                }}
                placeholder="@username"
                placeholderTextColor={themeColor("#9A9288", "placeholderTextColor")}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={21}
                returnKeyType="done"
              />
            </View>
          </Field>

          {/* Country */}
          <Field label="Country">
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.inputBox}
              onPress={() => {
                setCountryQuery("");
                setCountryOpen(true);
              }}
            >
              <Ionicons name="globe-outline" size={22} color={themeColor("#7B746A", "color")} />
              <Text style={[styles.input, styles.selectText]} numberOfLines={1}>
                {country}
              </Text>
              <Ionicons name="chevron-down" size={20} color={themeColor("#7B746A", "color")} />
            </TouchableOpacity>
          </Field>

          {/* Collector level */}
          <Text style={[styles.label, { marginTop: 22 }]}>Collector level</Text>
          <View style={styles.chipsRow}>
            {LEVELS.map((l) => {
              const selected = l === level;
              return (
                <TouchableOpacity
                  key={l}
                  activeOpacity={0.85}
                  style={[styles.chip, selected && styles.chipSelected]}
                  onPress={() => setLevel(l)}
                >
                  <Text
                    style={[styles.chipText, selected && styles.chipTextSelected]}
                  >
                    {l}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={{ flex: 1, minHeight: 28 }} />

          {/* Actions */}
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.primaryButton, saving && { opacity: 0.7 }]}
            onPress={handleCreate}
            disabled={saving}
          >
            <Text style={styles.primaryButtonText}>Create profile</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.skipButton}
            onPress={() => finishOnboarding(router)}
            disabled={saving}
          >
            <Text style={styles.skipText}>Skip for now</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Photo options sheet */}
      <Modal
        visible={photoSheetOpen}
        transparent
        animationType={appTheme.settings.reduceMotion ? "none" : "fade"}
        onRequestClose={() => setPhotoSheetOpen(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setPhotoSheetOpen(false)}
        >
          <Pressable style={styles.sheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>Profile photo</Text>
            <SheetOption
              icon="camera-outline"
              label="Take a photo"
              onPress={pickFromCamera}
            />
            <SheetOption
              icon="image-outline"
              label="Choose from gallery"
              onPress={pickFromGallery}
            />
            {photoUri ? (
              <SheetOption
                icon="trash-outline"
                label="Remove photo"
                destructive
                onPress={() => {
                  setPhotoUri(null);
                  setPhotoSheetOpen(false);
                }}
              />
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Country picker */}
      <Modal
        visible={countryOpen}
        transparent
        animationType={appTheme.settings.reduceMotion ? "none" : "slide"}
        onRequestClose={() => setCountryOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setCountryOpen(false)}>
          <Pressable style={[styles.sheet, styles.countrySheet]} onPress={() => {}}>
            <View style={styles.sheetHeaderRow}>
              <Text style={styles.sheetTitle}>Select country</Text>
              <TouchableOpacity onPress={() => setCountryOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={24} color={OB_COLORS.ink} />
              </TouchableOpacity>
            </View>

            <View style={[styles.inputBox, { height: 48, marginBottom: 8 }]}>
              <Ionicons name="search" size={20} color={themeColor("#7B746A", "color")} />
              <TextInput
                style={styles.input}
                value={countryQuery}
                onChangeText={setCountryQuery}
                placeholder="Search country"
                placeholderTextColor={themeColor("#9A9288", "placeholderTextColor")}
                autoCorrect={false}
              />
            </View>

            <FlatList
              data={filteredCountries}
              keyExtractor={(item) => item}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <Text style={styles.emptyText}>No matching country</Text>
              }
              renderItem={({ item }) => {
                const selected = item === country;
                return (
                  <TouchableOpacity
                    style={styles.countryRow}
                    onPress={() => {
                      setCountry(item);
                      setCountryOpen(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.countryText,
                        selected && { color: OB_COLORS.brown, fontWeight: "700" },
                      ]}
                    >
                      {item}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark" size={20} color={OB_COLORS.brown} />
                    ) : null}
                  </TouchableOpacity>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = createAdaptiveStyles(StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: OB_COLORS.bg,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 16,
  },

  // header
  header: {
    height: 56,
    justifyContent: "center",
    marginTop: 4,
  },
  backButton: {
    position: "absolute",
    left: 0,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: OB_COLORS.card,
    borderWidth: 1,
    borderColor: OB_COLORS.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: "700",
    color: OB_COLORS.ink,
    textAlign: "center",
  },
  subtitle: {
    fontFamily: SERIF,
    fontSize: 14,
    color: OB_COLORS.muted,
    textAlign: "center",
    marginTop: 14,
  },

  // avatar
  avatarWrap: {
    alignItems: "center",
    marginTop: 14,
    marginBottom: 14,
  },
  avatar: {
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: OB_COLORS.tile,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: OB_COLORS.brown,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImage: {
    width: "100%",
    height: "100%",
  },
  addPhotoText: {
    fontFamily: SERIF,
    fontSize: 14,
    fontWeight: "700",
    color: OB_COLORS.brown,
    marginTop: 12,
  },

  // fields
  fieldBlock: {
    marginTop: 8,
  },
  label: {
    fontFamily: SERIF,
    fontSize: 13,
    color: OB_COLORS.muted,
    marginBottom: 6,
  },
  inputBox: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    backgroundColor: FIELD_BG,
    borderWidth: 1,
    borderColor: FIELD_BORDER,
    borderRadius: 18,
  },
  inputBoxError: {
    borderColor: ERROR_COLOR,
  },
  input: {
    flex: 1,
    fontFamily: SERIF,
    fontSize: 17,
    color: OB_COLORS.ink,
    paddingVertical: 0,
  },
  selectText: {
    textAlignVertical: "center",
  },
  errorText: {
    fontFamily: SERIF,
    fontSize: 12,
    color: ERROR_COLOR,
    marginTop: 4,
    marginLeft: 4,
  },

  // chips
  chipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  chip: {
    height: 46,
    paddingHorizontal: 18,
    borderRadius: 23,
    backgroundColor: FIELD_BG,
    borderWidth: 1,
    borderColor: FIELD_BORDER,
    alignItems: "center",
    justifyContent: "center",
  },
  chipSelected: {
    backgroundColor: OB_COLORS.brownButton,
    borderColor: OB_COLORS.brownButton,
  },
  chipText: {
    fontFamily: SERIF,
    fontSize: 14,
    fontWeight: "700",
    color: OB_COLORS.ink,
  },
  chipTextSelected: {
    color: "#FFFFFF",
  },

  // actions
  primaryButton: {
    height: 58,
    borderRadius: 29,
    backgroundColor: OB_COLORS.brownButton,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    fontFamily: SERIF,
    fontSize: 17,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  skipButton: {
    alignItems: "center",
    paddingVertical: 18,
  },
  skipText: {
    fontFamily: SERIF,
    fontSize: 15,
    fontWeight: "700",
    color: OB_COLORS.muted,
  },

  // sheets
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(34,32,28,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: OB_COLORS.bg,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 28,
  },
  countrySheet: {
    height: "72%",
  },
  sheetHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  sheetTitle: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: "700",
    color: OB_COLORS.ink,
    marginBottom: 6,
  },
  sheetOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 16,
  },
  sheetOptionText: {
    fontFamily: SERIF,
    fontSize: 16,
    color: OB_COLORS.ink,
  },
  countryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: FIELD_BORDER,
  },
  countryText: {
    fontFamily: SERIF,
    fontSize: 16,
    color: OB_COLORS.ink,
  },
  emptyText: {
    fontFamily: SERIF,
    fontSize: 14,
    color: OB_COLORS.muted,
    textAlign: "center",
    paddingVertical: 24,
  },
}));

// Note: the default export above is the route; nothing else is exported.
