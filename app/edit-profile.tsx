import { useAppTheme, createAdaptiveStyles, resolveThemeColor as themeColor } from "../lib/theme";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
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
  deleteProfile,
  getProfile,
  saveProfile,
  saveProfilePhotoPermanently,
  UserProfile,
} from "../lib/profile";
import { OB_COLORS, SERIF } from "./components/OnboardingShared";

const LEVELS: CollectorLevel[] = ["Beginner", "Hobbyist", "Expert"];
const USERNAME_REGEX = /^[a-zA-Z0-9._]{3,20}$/;

export default function EditProfileScreen() {
  const appTheme = useAppTheme();
  const router = useRouter();
  const [originalProfile, setOriginalProfile] = useState<UserProfile | null>(null);
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [level, setLevel] = useState<CollectorLevel>("Beginner");
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [countryOpen, setCountryOpen] = useState(false);
  const [countryQuery, setCountryQuery] = useState("");
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getProfile().then((saved) => {
        if (!active || !saved) return;
        setOriginalProfile(saved);
        setFullName(saved.fullName || "");
        setUsername(saved.username || "");
        setPhone(saved.phone || "");
        setCountry(saved.country || DEFAULT_COUNTRY);
        setLevel(saved.level || "Beginner");
        setPhotoUri(saved.photoUri || null);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  const filteredCountries = useMemo(() => {
    const query = countryQuery.trim().toLowerCase();
    return query
      ? COUNTRIES.filter((item) => item.toLowerCase().includes(query))
      : COUNTRIES;
  }, [countryQuery]);

  const initial = (fullName.trim().charAt(0) || "C").toUpperCase();

  const pickPhoto = async (source: "camera" | "gallery") => {
    setPhotoSheetOpen(false);
    try {
      const permission =
        source === "camera"
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert(
          "Permission needed",
          source === "camera"
            ? "Please allow camera access to take a profile photo."
            : "Please allow photo library access to choose a profile photo.",
        );
        return;
      }
      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ["images"],
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.75,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.75,
            });
      if (!result.canceled && result.assets?.[0]?.uri) {
        setPhotoUri(result.assets[0].uri);
      }
    } catch {
      Alert.alert("Couldn't open photos", "Please try again.");
    }
  };

  const handleSave = async () => {
    if (saving) return;
    const cleanedName = fullName.trim();
    const cleanedUsername = username.trim().replace(/^@+/, "");
    let valid = true;

    if (!cleanedName) {
      setNameError("Please enter your full name.");
      valid = false;
    } else {
      setNameError(null);
    }
    if (cleanedUsername && !USERNAME_REGEX.test(cleanedUsername)) {
      setUsernameError("Use 3–20 letters, numbers, dots or underscores.");
      valid = false;
    } else {
      setUsernameError(null);
    }
    if (!valid) return;

    setSaving(true);
    try {
      let savedPhoto = photoUri;
      if (photoUri && photoUri !== originalProfile?.photoUri) {
        savedPhoto = await saveProfilePhotoPermanently(
          photoUri,
          originalProfile?.photoUri,
        );
      }

      const now = Date.now();
      await saveProfile({
        fullName: cleanedName,
        username: cleanedUsername,
        phone: phone.trim(),
        country,
        level,
        photoUri: savedPhoto,
        createdAt: originalProfile?.createdAt || originalProfile?.updatedAt || now,
        updatedAt: now,
      });
      router.back();
    } catch {
      Alert.alert("Couldn't save changes", "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteProfile = () => {
    Alert.alert(
      "Delete account?",
      "This removes your saved profile details and profile photo from this device. Your coin collection and scan history will remain.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteProfile();
              router.replace("/");
            } catch {
              Alert.alert("Couldn't delete profile", "Please try again.");
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "bottom"]}>
      <StatusBar barStyle={appTheme.isDark ? "light-content" : "dark-content"} backgroundColor={appTheme.palette.background} />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backButton}
              activeOpacity={0.75}
              onPress={() => router.back()}
              accessibilityLabel="Go back"
            >
              <Ionicons name="chevron-back" size={22} color={OB_COLORS.ink} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Edit profile</Text>
            <View style={styles.headerBalance} />
          </View>

          <View style={styles.avatarSection}>
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.avatarTouchable}
              onPress={() => setPhotoSheetOpen(true)}
              accessibilityLabel="Change profile photo"
            >
              <View style={styles.avatarCircle}>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.avatarImage} />
                ) : (
                  <Text style={styles.avatarInitial}>{initial}</Text>
                )}
              </View>
              <View style={styles.cameraBadge}>
                <Ionicons name="camera" size={15} color={themeColor("#241B13", "color")} />
              </View>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setPhotoSheetOpen(true)} hitSlop={8}>
              <Text style={styles.changePhotoText}>Change photo</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Full name</Text>
            <View style={[styles.inputBox, nameError && styles.inputError]}>
              <Ionicons name="person-outline" size={19} color={OB_COLORS.muted} />
              <TextInput
                style={styles.input}
                value={fullName}
                onChangeText={(value) => {
                  setFullName(value);
                  if (nameError) setNameError(null);
                }}
                placeholder="Full name"
                placeholderTextColor={themeColor("#928A80", "placeholderTextColor")}
                autoCapitalize="words"
                maxLength={50}
                returnKeyType="next"
              />
            </View>
            {nameError ? <Text style={styles.errorText}>{nameError}</Text> : null}
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Username</Text>
            <View style={[styles.inputBox, usernameError && styles.inputError]}>
              <Text style={styles.atSign}>@</Text>
              <TextInput
                style={styles.input}
                value={username}
                onChangeText={(value) => {
                  setUsername(value.replace(/^@+/, ""));
                  if (usernameError) setUsernameError(null);
                }}
                placeholder="username"
                placeholderTextColor={themeColor("#928A80", "placeholderTextColor")}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={20}
                returnKeyType="next"
              />
            </View>
            {usernameError ? <Text style={styles.errorText}>{usernameError}</Text> : null}
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Phone</Text>
            <View style={styles.inputBox}>
              <Ionicons name="call-outline" size={19} color={OB_COLORS.muted} />
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                placeholder="+91 Add phone number"
                placeholderTextColor={themeColor("#928A80", "placeholderTextColor")}
                keyboardType="phone-pad"
                maxLength={24}
              />
            </View>
          </View>

          <View style={styles.fieldBlock}>
            <Text style={styles.label}>Country</Text>
            <TouchableOpacity
              style={styles.inputBox}
              activeOpacity={0.8}
              onPress={() => {
                setCountryQuery("");
                setCountryOpen(true);
              }}
            >
              <Ionicons name="globe-outline" size={19} color={OB_COLORS.muted} />
              <Text style={styles.selectValue}>{country}</Text>
              <Ionicons name="chevron-down" size={18} color={OB_COLORS.muted} />
            </TouchableOpacity>
          </View>

          <Text style={[styles.label, styles.levelLabel]}>Collector level</Text>
          <View style={styles.levelRow}>
            {LEVELS.map((item) => {
              const selected = item === level;
              return (
                <TouchableOpacity
                  key={item}
                  activeOpacity={0.85}
                  style={[styles.levelChip, selected && styles.levelChipSelected]}
                  onPress={() => setLevel(item)}
                >
                  <Text style={[styles.levelChipText, selected && styles.levelChipTextSelected]}>
                    {item}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={[styles.saveButton, saving && styles.disabledButton]}
            activeOpacity={0.85}
            onPress={handleSave}
            disabled={saving}
          >
            <Text style={styles.saveButtonText}>{saving ? "Saving…" : "Save changes"}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deleteButton}
            activeOpacity={0.8}
            onPress={confirmDeleteProfile}
          >
            <Text style={styles.deleteButtonText}>Delete account</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={photoSheetOpen}
        transparent
        animationType={appTheme.settings.reduceMotion ? "none" : "fade"}
        onRequestClose={() => setPhotoSheetOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setPhotoSheetOpen(false)}>
          <Pressable style={styles.photoSheet} onPress={() => {}}>
            <Text style={styles.sheetTitle}>Profile photo</Text>
            <TouchableOpacity style={styles.sheetOption} onPress={() => pickPhoto("camera")}>
              <Ionicons name="camera-outline" size={21} color={OB_COLORS.brown} />
              <Text style={styles.sheetOptionText}>Take a photo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.sheetOption} onPress={() => pickPhoto("gallery")}>
              <Ionicons name="image-outline" size={21} color={OB_COLORS.brown} />
              <Text style={styles.sheetOptionText}>Choose from gallery</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={countryOpen}
        transparent
        animationType={appTheme.settings.reduceMotion ? "none" : "slide"}
        onRequestClose={() => setCountryOpen(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setCountryOpen(false)}>
          <Pressable style={styles.countrySheet} onPress={() => {}}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Select country</Text>
              <TouchableOpacity onPress={() => setCountryOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={23} color={OB_COLORS.ink} />
              </TouchableOpacity>
            </View>
            <View style={[styles.inputBox, styles.countrySearch]}>
              <Ionicons name="search" size={18} color={OB_COLORS.muted} />
              <TextInput
                value={countryQuery}
                onChangeText={setCountryQuery}
                style={styles.input}
                placeholder="Search country"
                placeholderTextColor={themeColor("#928A80", "placeholderTextColor")}
                autoCorrect={false}
              />
            </View>
            <FlatList
              data={filteredCountries}
              keyExtractor={(item) => item}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.countryRow}
                  onPress={() => {
                    setCountry(item);
                    setCountryOpen(false);
                  }}
                >
                  <Text style={styles.countryText}>{item}</Text>
                  {item === country ? (
                    <Ionicons name="checkmark" size={19} color={OB_COLORS.brown} />
                  ) : null}
                </TouchableOpacity>
              )}
              ListEmptyComponent={<Text style={styles.emptyText}>No matching country</Text>}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = createAdaptiveStyles(StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: OB_COLORS.bg },
  flex: { flex: 1 },
  scrollContent: { paddingHorizontal: 22, paddingBottom: 22 },
  header: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: OB_COLORS.card,
    borderWidth: 1,
    borderColor: OB_COLORS.cardBorder,
  },
  headerTitle: { fontFamily: SERIF, color: OB_COLORS.ink, fontSize: 18, fontWeight: "700" },
  headerBalance: { width: 40 },
  avatarSection: { alignItems: "center", marginTop: 18, marginBottom: 18 },
  avatarTouchable: { position: "relative" },
  avatarCircle: {
    width: 104,
    height: 104,
    borderRadius: 52,
    borderWidth: 2,
    borderColor: OB_COLORS.brown,
    backgroundColor: "#D7DFDC",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImage: { width: "100%", height: "100%", borderRadius: 52 },
  avatarInitial: { fontFamily: SERIF, fontSize: 48, color: OB_COLORS.brown },
  cameraBadge: {
    position: "absolute",
    right: -2,
    bottom: 0,
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: OB_COLORS.brownButton,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: OB_COLORS.bg,
  },
  changePhotoText: { fontFamily: SERIF, fontSize: 14, fontWeight: "700", color: OB_COLORS.brown, marginTop: 10 },
  fieldBlock: { marginTop: 9 },
  label: { fontFamily: SERIF, fontSize: 13, color: OB_COLORS.muted, marginBottom: 5 },
  inputBox: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    backgroundColor: OB_COLORS.card,
    borderWidth: 1,
    borderColor: OB_COLORS.cardBorder,
    borderRadius: 16,
  },
  input: { flex: 1, fontFamily: SERIF, fontSize: 15, color: OB_COLORS.ink, paddingVertical: 0 },
  atSign: { fontFamily: SERIF, color: OB_COLORS.muted, fontSize: 16 },
  inputError: { borderColor: "#B3402A" },
  errorText: { fontFamily: SERIF, color: "#B3402A", fontSize: 11, marginTop: 4 },
  selectValue: { flex: 1, fontFamily: SERIF, fontSize: 15, color: OB_COLORS.ink },
  levelLabel: { marginTop: 22, marginBottom: 8 },
  levelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  levelChip: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 7,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: OB_COLORS.cardBorder,
    backgroundColor: OB_COLORS.card,
    alignItems: "center",
    justifyContent: "center",
  },
  levelChipSelected: { backgroundColor: OB_COLORS.brownButton, borderColor: OB_COLORS.brownButton },
  levelChipText: { fontFamily: SERIF, color: OB_COLORS.ink, fontSize: 13, fontWeight: "700" },
  levelChipTextSelected: { color: "#FFFFFF" },
  saveButton: {
    height: 56,
    borderRadius: 28,
    backgroundColor: OB_COLORS.brownButton,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 25,
  },
  disabledButton: { opacity: 0.65 },
  saveButtonText: { fontFamily: SERIF, color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  deleteButton: { alignItems: "center", paddingVertical: 15 },
  deleteButtonText: { fontFamily: SERIF, color: "#B3402A", fontSize: 14, fontWeight: "700" },
  backdrop: { flex: 1, backgroundColor: "rgba(34,32,28,0.45)", justifyContent: "flex-end" },
  photoSheet: { backgroundColor: OB_COLORS.bg, borderTopLeftRadius: 25, borderTopRightRadius: 25, paddingHorizontal: 22, paddingTop: 20, paddingBottom: 30 },
  sheetTitle: { fontFamily: SERIF, color: OB_COLORS.ink, fontSize: 18, fontWeight: "700", marginBottom: 12 },
  sheetOption: { minHeight: 50, flexDirection: "row", alignItems: "center", gap: 14 },
  sheetOptionText: { fontFamily: SERIF, color: OB_COLORS.ink, fontSize: 15 },
  countrySheet: { height: "76%", backgroundColor: OB_COLORS.bg, borderTopLeftRadius: 25, borderTopRightRadius: 25, paddingHorizontal: 22, paddingTop: 19, paddingBottom: 18 },
  sheetHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  countrySearch: { minHeight: 46, marginBottom: 10 },
  countryRow: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: OB_COLORS.cardBorder },
  countryText: { fontFamily: SERIF, color: OB_COLORS.ink, fontSize: 15 },
  emptyText: { fontFamily: SERIF, color: OB_COLORS.muted, textAlign: "center", paddingVertical: 24 },
}));
