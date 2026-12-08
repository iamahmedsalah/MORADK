type Environment = Record<string, string | undefined>;
export type ConfigTarget = 'api' | 'worker' | 'manage' | 'portal' | 'mobile';
export type ConfigIssue = { key: string; code: 'MISSING' | 'INVALID_URL' | 'INVALID_VALUE' };
export type RecommendationRankingPolicy = { version: string; costWeightBps: number; deliveryWeightBps: number };
export function parseRecommendationRankingPolicy(value?: string): RecommendationRankingPolicy | undefined;
export const mobileKeys: readonly string[];
export function readEnv(file: URL | string, inherited?: Environment): Environment;
export function validateConfig(target: ConfigTarget, env: Environment, release?: boolean): ConfigIssue[];
export function reportConfig(target: ConfigTarget, issues: ConfigIssue[]): boolean;
