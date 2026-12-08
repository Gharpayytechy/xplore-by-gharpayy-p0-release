import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

export interface LocalProfile {
  name: string;
  phone: string;
  preferredArea: string;
  budget: string;
}

export const emptyProfile: LocalProfile = { name: "", phone: "", preferredArea: "", budget: "" };

const storageKey = "gharpayy-xplore-profile-v1";

const Context = createContext<{
  profile: LocalProfile;
  ready: boolean;
  storageError: boolean;
  save: (profile: LocalProfile) => void;
  clear: () => void;
} | null>(null);

export function LocalProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<LocalProfile>(emptyProfile);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LocalProfile>;
        setProfile({
          name: typeof parsed.name === "string" ? parsed.name : "",
          phone: typeof parsed.phone === "string" ? parsed.phone : "",
          preferredArea: typeof parsed.preferredArea === "string" ? parsed.preferredArea : "",
          budget: typeof parsed.budget === "string" ? parsed.budget : "",
        });
      }
    } catch {
      setStorageError(true);
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(storageKey, JSON.stringify(profile));
      } catch {
        setStorageError(true);
      }
  }, [profile, ready]);
  const save = (next: LocalProfile) =>
    setProfile({
      name: next.name.trim().slice(0, 100),
      phone: next.phone.trim().slice(0, 30),
      preferredArea: next.preferredArea,
      budget: next.budget.trim().slice(0, 12),
    });
  return (
    <Context.Provider
      value={{ profile, ready, storageError, save, clear: () => setProfile(emptyProfile) }}
    >
      {children}
    </Context.Provider>
  );
}

export function useLocalProfile() {
  const value = useContext(Context);
  if (!value) throw new Error("LocalProfileProvider is required");
  return value;
}
