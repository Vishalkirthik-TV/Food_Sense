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
