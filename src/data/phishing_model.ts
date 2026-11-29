import rawModelData from './phishing_model.json';

export interface PhishingModelEvaluation {
  cvFolds: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  rocAuc: number;
  englishSamples: number;
  arabicSamples: number;
  phishingSamples: number;
  legitimateSamples: number;
}

export interface PhishingModelData {
  modelVersion: string;
  trainedSamples: number;
  numFeatures: number;
  supportedLanguages?: string[];
  intercept: number;
  evaluation?: PhishingModelEvaluation;
  vocabulary: Record<string, number>;
  idf: number[];
  coefficients: number[];
}

export const PHISHING_MODEL: PhishingModelData = rawModelData as PhishingModelData;
