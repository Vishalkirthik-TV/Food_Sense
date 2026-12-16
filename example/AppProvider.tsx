import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider as PaperProvider } from 'react-native-paper';

import App from './App';
import { AppDataProvider } from './src/context/AppContext';
import { theme } from './src/theme/theme';

const AppProvider = () => {
  return (
    <SafeAreaProvider>
      <PaperProvider theme={theme}>
        <AppDataProvider>
          <App />
        </AppDataProvider>
      </PaperProvider>
    </SafeAreaProvider>
  );
};

export default AppProvider;
