import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAppTheme } from "../lib/theme";
import { SERIF } from "./components/OnboardingShared";

const ANDROID_PACKAGE_ID = "com.explifiedapps.CoinScope";
const PLAY_STORE_MARKET_URL = `market://details?id=${ANDROID_PACKAGE_ID}`;
const PLAY_STORE_WEB_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE_ID}`;

const FAQ_ITEMS = [
  {
    question: "Why scan both sides?",
    answer:
      "The year and mint are often on one side and the design on the other. The back is optional.",
  },
  {
    question: "How is a coin identified?",
    answer:
      "CoinScope analyses the coin photos with AI and uses visible details such as the design, country, denomination and year to suggest a match. Clear, well-lit photos help improve the result.",
  },
  {
    question: "Are the values exact?",
    answer:
      "No. Values are estimates for guidance, not guaranteed prices. A coin's actual value can vary with its condition, rarity, demand and the market.",
  },
  {
    question: "Move my collection to a new phone",
    answer:
      "Your collection is currently stored on this device. CoinScope does not yet offer cloud sync or a direct phone-to-phone transfer, so your collection may not move automatically to a new device.",
  },
  {
    question: "Where are my downloads?",
    answer:
      "Open your profile menu and tap Downloads to see reports saved from CoinScope. Removing an entry from that list does not remove the file saved in your phone's storage.",
  },
  {
    question: "How do I switch to dark mode?",
    answer:
      "Open your profile menu, choose Appearance, and select Dark. You can also choose Light or System.",
  },
];

export default function HelpFeedbackScreen() {
  const router = useRouter();
  const { palette, settings } = useAppTheme();
  const [expandedIndex, setExpandedIndex] = useState<number | null>(0);
  const [selectedRating, setSelectedRating] = useState(0);
  const [ratingPromptVisible, setRatingPromptVisible] = useState(false);

  const openPlayStore = async () => {
    setRatingPromptVisible(false);
    try {
      await Linking.openURL(PLAY_STORE_MARKET_URL);
    } catch {
      try {
        await Linking.openURL(PLAY_STORE_WEB_URL);
      } catch {
        // Keep the app usable if the device cannot open the store link.
      }
    }
  };

  const chooseRating = (rating: number) => {
    setSelectedRating(rating);
    setRatingPromptVisible(true);
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: palette.background }]}
      edges={["top", "bottom"]}
    >
      <StatusBar
        barStyle={palette.mode === "dark" ? "light-content" : "dark-content"}
        backgroundColor={palette.background}
      />

      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={[
            styles.backButton,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Ionicons name="chevron-back" size={23} color={palette.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: palette.text }]}>Help &amp; feedback</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View
          style={[
            styles.faqCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          {FAQ_ITEMS.map((item, index) => {
            const expanded = expandedIndex === index;
            const isLast = index === FAQ_ITEMS.length - 1;
            return (
              <View key={item.question}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  onPress={() => setExpandedIndex(expanded ? null : index)}
                  style={styles.questionRow}
                >
                  <Text style={[styles.questionText, { color: palette.text }]}>
                    {item.question}
                  </Text>
                  <Ionicons
                    name={expanded ? "chevron-up" : "chevron-down"}
                    size={19}
                    color={expanded ? palette.accent : palette.muted}
                  />
                </Pressable>

                {expanded ? (
                  <Text style={[styles.answerText, { color: palette.muted }]}>
                    {item.answer}
                  </Text>
                ) : null}

                {!isLast ? (
                  <View
                    style={[styles.questionDivider, { backgroundColor: palette.divider }]}
                  />
                ) : null}
              </View>
            );
          })}
        </View>

        <View style={styles.feedbackSection}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Feedback</Text>
          <View
            style={[
              styles.ratingCard,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.ratingPrompt, { color: palette.muted }]}>
              How is your experience with CoinScope?
            </Text>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((star) => (
                <Pressable
                  key={star}
                  accessibilityRole="button"
                  accessibilityLabel={`Rate ${star} out of 5 stars`}
                  onPress={() => chooseRating(star)}
                  hitSlop={8}
                  style={styles.starButton}
                >
                  <Ionicons
                    name={star <= selectedRating ? "star" : "star-outline"}
                    size={34}
                    color={palette.accent}
                  />
                </Pressable>
              ))}
            </View>
          </View>
        </View>

        <Text style={[styles.footer, { color: palette.muted }]}>
          CoinScope v2.0 · Terms · Privacy
        </Text>
      </ScrollView>

      <Modal
        transparent
        visible={ratingPromptVisible}
        animationType={settings.reduceMotion ? "none" : "fade"}
        onRequestClose={() => setRatingPromptVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setRatingPromptVisible(false)}
            accessibilityLabel="Close rating prompt"
          />
          <View
            style={[
              styles.ratingDialog,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <View style={styles.dialogStars}>
              {Array.from({ length: 5 }, (_, index) => (
                <Ionicons
                  key={index}
                  name={index < selectedRating ? "star" : "star-outline"}
                  size={20}
                  color={palette.accent}
                />
              ))}
            </View>
            <Text style={[styles.dialogTitle, { color: palette.text }]}>
              Thanks for your feedback!
            </Text>
            <Text style={[styles.dialogMessage, { color: palette.muted }]}>
              You selected {selectedRating} out of 5 stars. Would you like to rate CoinScope on Google Play?
            </Text>
            <View style={styles.dialogActions}>
              <Pressable
                onPress={() => setRatingPromptVisible(false)}
                style={[
                  styles.dialogButton,
                  styles.laterButton,
                  { borderColor: palette.border, backgroundColor: palette.tile },
                ]}
              >
                <Text style={[styles.dialogButtonText, { color: palette.text }]}>Maybe later</Text>
              </Pressable>
              <Pressable
                onPress={() => void openPlayStore()}
                style={[styles.dialogButton, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.dialogButtonText, { color: palette.white }]}>Rate now</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    minHeight: 76,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontFamily: SERIF,
    fontSize: 19,
    fontWeight: "700",
  },
  headerSpacer: {
    width: 46,
  },
  content: {
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 30,
  },
  faqCard: {
    borderWidth: 1,
    borderRadius: 22,
    paddingHorizontal: 17,
    paddingVertical: 3,
  },
  questionRow: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  questionText: {
    flex: 1,
    fontFamily: SERIF,
    fontSize: 15.5,
    fontWeight: "700",
  },
  answerText: {
    fontFamily: SERIF,
    fontSize: 14,
    lineHeight: 20,
    paddingRight: 4,
    paddingBottom: 18,
  },
  questionDivider: {
    height: StyleSheet.hairlineWidth,
    width: "100%",
  },
  feedbackSection: {
    marginTop: 30,
  },
  sectionTitle: {
    fontFamily: SERIF,
    fontSize: 18,
    fontWeight: "700",
    marginHorizontal: 8,
    marginBottom: 12,
  },
  ratingCard: {
    borderWidth: 1,
    borderRadius: 21,
    paddingHorizontal: 18,
    paddingVertical: 18,
    alignItems: "center",
  },
  ratingPrompt: {
    fontFamily: SERIF,
    fontSize: 14,
    marginBottom: 12,
  },
  starsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  starButton: {
    padding: 2,
  },
  footer: {
    fontFamily: SERIF,
    fontSize: 12,
    textAlign: "center",
    marginTop: 28,
    marginBottom: 8,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 26,
    backgroundColor: "rgba(0,0,0,0.48)",
  },
  ratingDialog: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    alignItems: "center",
  },
  dialogStars: {
    flexDirection: "row",
    gap: 4,
    marginBottom: 13,
  },
  dialogTitle: {
    fontFamily: SERIF,
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  dialogMessage: {
    fontFamily: SERIF,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 8,
  },
  dialogActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 22,
    width: "100%",
  },
  dialogButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  laterButton: {},
  dialogButtonText: {
    fontFamily: SERIF,
    fontSize: 14,
    fontWeight: "700",
  },
});
