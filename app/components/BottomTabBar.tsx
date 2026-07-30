import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

export type TabKey = "home" | "collection" | "scan" | "explore" | "profile";

const TABS: {
  key: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: string;
}[] = [
  { key: "home", label: "Home", icon: "home", route: "/" },
  {
    key: "collection",
    label: "Collection",
    icon: "layers-outline",
    route: "/collection",
  },
  { key: "scan", label: "Scan", icon: "camera", route: "/" },
  {
    key: "explore",
    label: "Explore",
    icon: "compass-outline",
    route: "/explore",
  },
  {
    key: "profile",
    label: "Profile",
    icon: "person-outline",
    route: "/profile",
  },
];

export default function BottomTabBar({ active }: { active: TabKey }) {
  const router = useRouter();

  return (
    <View style={styles.tabBar}>
      {TABS.map((tab) => {
        const isActive = tab.key === active;
        const isCenter = tab.key === "scan";

        return (
          <TouchableOpacity
            key={tab.key}
            style={styles.tabItem}
            activeOpacity={0.7}
            onPress={() => router.push(tab.route as any)}
          >
            {isCenter ? (
              <View style={styles.tabCenterCircle}>
                <Ionicons name={tab.icon} size={22} color="#FFFFFF" />
              </View>
            ) : (
              <Ionicons
                name={tab.icon}
                size={22}
                color={isActive ? "#C9963B" : "#9A9A9A"}
              />
            )}
            <Text
              style={[
                styles.tabLabel,
                (isActive || isCenter) && styles.tabLabelActive,
              ]}
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "flex-start",
    paddingTop: 10,
    paddingBottom: 18,
    backgroundColor: "#FFFFFF",
    borderTopWidth: 1,
    borderTopColor: "#F0F0F0",
  },
  tabItem: {
    alignItems: "center",
    minWidth: 56,
  },
  tabLabel: {
    fontSize: 10,
    color: "#9A9A9A",
    marginTop: 4,
  },
  tabLabelActive: {
    color: "#C9963B",
    fontWeight: "600",
  },
  tabCenterCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#C9963B",
    alignItems: "center",
    justifyContent: "center",
    marginTop: -22,
    borderWidth: 4,
    borderColor: "#FFFFFF",
  },
});
