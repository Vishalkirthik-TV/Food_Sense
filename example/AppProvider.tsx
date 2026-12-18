import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider as PaperProvider } from 'react-native-paper';

import App from './App';
import { AppDataProvider } from './src/context/AppContext';
import { AuthProvider } from './src/context/AuthContext';
import { theme } from './src/theme/theme';

const AppProvider = () => {
  return (
    <SafeAreaProvider>
      <PaperProvider theme={theme}>
        <AppDataProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </AppDataProvider>
      </PaperProvider>
    </SafeAreaProvider>
  );
};

export default AppProvider;
