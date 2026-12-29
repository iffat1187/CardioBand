import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, readLogin, setLoginExpiredHandler, writeLogin } from "./api.js";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [login, setLogin] = useState(readLogin); // { token, user } or null
  const [device, setDevice] = useState(undefined); // undefined until known, null when unpaired
  const [loadError, setLoadError] = useState(null);
  const [notice, setNotice] = useState(null);

  const signOut = useCallback((message = null) => {
    writeLogin(null);
    setLogin(null);
    setDevice(undefined);
    setNotice(message);
  }, []);

  const signIn = useCallback(({ token, user, device: paired }) => {
    writeLogin({ token, user });
    setLogin({ token, user });
    setDevice(paired);
    setNotice(null);
  }, []);

  const refreshDevice = useCallback(async () => {
    setLoadError(null);
    try {
      setDevice((await api("GET", "/devices/me")).device);
    } catch (error) {
      setLoadError(error);
    }
  }, []);

  useEffect(() => setLoginExpiredHandler(() => signOut("Your login has expired. Log in again.")), [signOut]);
  useEffect(() => {
    if (login && device === undefined) refreshDevice();
  }, [login, device, refreshDevice]);

  const value = useMemo(
    () => ({ login, device, setDevice, loadError, notice, signIn, signOut, refreshDevice }),
    [login, device, loadError, notice, signIn, signOut, refreshDevice],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}
