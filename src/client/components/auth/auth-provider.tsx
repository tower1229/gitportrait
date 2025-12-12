
import { ReactNode, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useAutoTriggerExtendedData } from "@/hooks/use-extended-data";

interface AuthProviderProps {
  children: ReactNode;
}

// 扩展数据自动获取组件
function ExtendedDataAutoFetcher() {
  useAutoTriggerExtendedData();
  return null;
}

// 自定义会话监测组件
function SessionMonitor() {
  const { user, isAuthenticated, isLoading, signOut } = useAuth();

  useEffect(() => {
    // 当会话加载完成后，检查用户数据完整性
    if (!isLoading && isAuthenticated) {
      // 检查用户数据是否完整
      if (!user || !user.id || user.id === "") {
        console.warn("User data incomplete, signing out...");
        signOut();
      }
    }
  }, [user, isAuthenticated, isLoading, signOut]);

  return null;
}

// Better Auth 不需要 Provider 包装，直接渲染子组件
export function AuthProvider({ children }: AuthProviderProps) {
  return (
    <>
      <SessionMonitor />
      <ExtendedDataAutoFetcher />
      {children}
    </>
  );
}
