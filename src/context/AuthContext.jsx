import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { auth } from '../lib/backend';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let active = true;
    auth
      .getUser()
      .then((u) => active && setUser(u))
      .catch(() => active && setUser(null))
      .finally(() => active && setInitializing(false));

    const unsubscribe = auth.onChange((u) => {
      if (!active) return;
      // 只在用戶身份改變時更新，避免 token 刷新時重新載入資料
      setUser((prev) => (prev?.id === u?.id ? prev : u));
      setInitializing(false);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const signIn = useCallback((username, password) => auth.signIn(username, password), []);
  const signUp = useCallback((username, password) => auth.signUp(username, password), []);
  const signOut = useCallback(() => auth.signOut(), []);

  return (
    <AuthContext.Provider value={{ user, initializing, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
