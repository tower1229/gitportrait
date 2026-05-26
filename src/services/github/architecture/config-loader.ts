/**
 * Config Loader
 *
 * 加载配置文件（signal-project-type-map.json, signal-alias-map.json）
 */

import signalProjectTypeMap from "@/shared/config/signal-project-type-map.json";
import signalAliasMap from "@/shared/config/signal-alias-map.json";

/**
 * 信号到项目类型映射配置
 */
export interface SignalProjectTypeMapping {
  [signalName: string]: {
    types: string[];
    weightMultiplier: number;
  };
}

/**
 * 信号别名映射配置
 */
export interface SignalAliasMapping {
  [alias: string]: string;
}

/**
 * 加载信号到项目类型映射配置
 */
export function loadSignalProjectTypeMap(): SignalProjectTypeMapping {
  return signalProjectTypeMap as SignalProjectTypeMapping;
}

/**
 * 加载信号别名映射配置
 */
export function loadSignalAliasMap(): SignalAliasMapping {
  return signalAliasMap as SignalAliasMapping;
}

