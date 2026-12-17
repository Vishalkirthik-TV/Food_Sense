import type { ReportIssueType } from '../services/manufacturerCallService';

export type CallManufacturerParams = {
  scanId?: string;
  productName: string;
  brand?: string;
  barcode?: string;
  detectedAllergens?: string[];
  listedIngredients?: string[];
  initialPhone?: string;
};

export type ActiveCallParams = {
  callId: string;
  scanId?: string;
  apiBaseUrl: string;
  simulation: boolean;
  controlUrl: string | null;
  productName: string;
  brand?: string;
  barcode?: string;
  manufacturerPhone: string;
  userTakeoverPhone?: string;
  callerName?: string;
  issueType: ReportIssueType;
  allergens: string[];
  extraNotes?: string;
};

export type RootStackParamList = {
  MainTabs: undefined;
  CallManufacturer: CallManufacturerParams;
  ActiveCall: ActiveCallParams;
};

export type RootTabParamList = {
  Home: undefined;
  Scan: undefined;
  History: undefined;
  Profile: undefined;
};

export type HistoryStackParamList = {
  HistoryList: undefined;
  HistoryDetail: { scanId: string };
};
