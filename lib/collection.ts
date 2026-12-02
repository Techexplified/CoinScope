import AsyncStorage from "@react-native-async-storage/async-storage";
import { ScanRecord } from "./scanHistory";

const COLLECTION_KEY = "@coin_scope_collection";

// Get all coins in the collection
export const getCollection = async (): Promise<ScanRecord[]> => {
  try {
    const data = await AsyncStorage.getItem(COLLECTION_KEY);
    return data ? JSON.parse(data) : [];
  } catch (error) {
    console.error("Failed to fetch collection", error);
    return [];
  }
};

// Add a scanned coin to the collection
export const addToCollection = async (record: ScanRecord) => {
  try {
    const current = await getCollection();
    // Prevent adding duplicates
    if (!current.find((item) => item.id === record.id)) {
      const updated = [record, ...current];
      await AsyncStorage.setItem(COLLECTION_KEY, JSON.stringify(updated));
    }
  } catch (error) {
    console.error("Failed to add to collection", error);
  }
};

// Remove a coin from the collection
export const removeFromCollection = async (id: string) => {
  try {
    const current = await getCollection();
    const updated = current.filter((item) => item.id !== id);
    await AsyncStorage.setItem(COLLECTION_KEY, JSON.stringify(updated));
  } catch (error) {
    console.error("Failed to remove from collection", error);
  }
};


/** Persist a complete collection snapshot, used by the import/restore flow. */
export const saveCollectionRecords = async (records: ScanRecord[]): Promise<void> => {
  await AsyncStorage.setItem(COLLECTION_KEY, JSON.stringify(records));
};
